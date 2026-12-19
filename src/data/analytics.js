import { isRunSport, resolveHrZones } from './stravaAPI';

// ─── Google / Strava Encoded Polyline Decoder ────────────────────────────────
export function decodePolyline(encoded) {
  if (!encoded || typeof encoded !== 'string') return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const dLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

function toDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ─── Activity Training Load Score (Relative Effort or TRIMP estimate) ─────────
export function estimateActivityLoad(activity) {
  if (!activity) return 0;
  if (activity.sufferScore && activity.sufferScore > 0) {
    return Math.round(activity.sufferScore);
  }
  const minutes = (activity.durationSec || 0) / 60;
  if (minutes <= 0) return 0;

  let intensity = 0.75;
  if (activity.avgHR && activity.avgHR > 0) {
    // Map ~115..185 bpm to ~0.45..1.85 load factor
    const hrr = Math.max(0.15, Math.min(1.0, (activity.avgHR - 100) / 85));
    intensity = 0.4 + hrr * 1.45;
  } else if (activity.type === 'HYROX') {
    intensity = 1.25;
  } else if (activity.type === 'Tempo') {
    intensity = 1.15;
  } else if (isRunSport(activity)) {
    intensity = 0.9;
  } else if (activity.type === 'Gym') {
    intensity = 0.65;
  }
  return Math.round(minutes * intensity);
}

// ─── Fitness (CTL) / Fatigue (ATL) / Form (TSB) / ACWR ───────────────────────
export function computeTrainingLoadSeries(activities, daysToDisplay = 90) {
  const dailyLoad = {};
  const dailyKm = {};

  (activities || []).forEach((a) => {
    if (!a?.date) return;
    const load = estimateActivityLoad(a);
    dailyLoad[a.date] = (dailyLoad[a.date] || 0) + load;
    dailyKm[a.date] = (dailyKm[a.date] || 0) + (a.distanceKm || 0);
  });

  // Warm up EMAs over 160 days so current CTL is properly stabilized
  const totalDays = Math.max(daysToDisplay + 70, 160);
  const today = new Date();
  today.setHours(12, 0, 0, 0);

  const ctlDecay = Math.exp(-1 / 42);
  const atlDecay = Math.exp(-1 / 7);
  let ctl = 0;
  let atl = 0;

  const fullSeries = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = toDateKey(d);
    const load = dailyLoad[key] || 0;
    const km = dailyKm[key] || 0;

    ctl = ctl * ctlDecay + load * (1 - ctlDecay);
    atl = atl * atlDecay + load * (1 - atlDecay);
    const tsb = ctl - atl;

    fullSeries.push({
      dateKey: key,
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      load: Math.round(load),
      km: Number(km.toFixed(1)),
      ctl: Number(ctl.toFixed(1)),
      atl: Number(atl.toFixed(1)),
      tsb: Number(tsb.toFixed(1)),
    });
  }

  // Rolling ACWR = acute (last 7 days) ÷ chronic (last 28 days / 4)
  const last7 = fullSeries.slice(-7);
  const last28 = fullSeries.slice(-28);
  const acuteLoad = last7.reduce((s, d) => s + d.load, 0);
  const chronicWeeklyLoad = last28.reduce((s, d) => s + d.load, 0) / 4;
  const acwr = chronicWeeklyLoad > 0 ? Number((acuteLoad / chronicWeeklyLoad).toFixed(2)) : 0;

  const acuteKm = Number(last7.reduce((s, d) => s + d.km, 0).toFixed(1));
  const chronicWeeklyKm = Number((last28.reduce((s, d) => s + d.km, 0) / 4).toFixed(1));

  let acwrStatus = { label: 'Insufficient Data', color: '#64748b', desc: 'Log more sessions to calculate load balance.' };
  if (chronicWeeklyLoad > 0) {
    if (acwr < 0.8) {
      acwrStatus = { label: 'Undertraining', color: '#38bdf8', desc: 'Load is below your 4-week baseline — good for tapering or ramping back up.' };
    } else if (acwr <= 1.3) {
      acwrStatus = { label: 'Sweet Spot', color: '#10b981', desc: 'Optimal progression zone with low injury risk.' };
    } else if (acwr <= 1.5) {
      acwrStatus = { label: 'Caution', color: '#f59e0b', desc: 'Load spiked above baseline — prioritize sleep & easy Z2.' };
    } else {
      acwrStatus = { label: 'High Risk', color: '#f43f5e', desc: 'Acute load is well above chronic base — consider a recovery day.' };
    }
  }

  const latest = fullSeries[fullSeries.length - 1] || { ctl: 0, atl: 0, tsb: 0 };
  return {
    series: fullSeries.slice(-daysToDisplay),
    current: {
      ctl: latest.ctl,
      atl: latest.atl,
      tsb: latest.tsb,
      acuteLoad,
      chronicWeeklyLoad: Math.round(chronicWeeklyLoad),
      acuteKm,
      chronicWeeklyKm,
      acwr,
      acwrStatus,
    },
  };
}

// ─── Morning Daily Distance Prescription (Load + Fatigue + ACWR) ─────────────
export function computeDailyRecommendedDistance(activities, targetDate = new Date()) {
  const target = new Date(targetDate);
  target.setHours(12, 0, 0, 0);
  const todayKey = toDateKey(target);

  const yesterday = new Date(target);
  yesterday.setDate(target.getDate() - 1);
  const yesterdayKey = toDateKey(yesterday);

  const runs = (activities || []).filter((a) => isRunSport(a) && a.date);
  const dailyRunKm = {};
  const dailyLoad = {};

  (activities || []).forEach((a) => {
    if (!a?.date) return;
    dailyLoad[a.date] = (dailyLoad[a.date] || 0) + estimateActivityLoad(a);
    if (isRunSport(a)) {
      dailyRunKm[a.date] = (dailyRunKm[a.date] || 0) + (a.distanceKm || 0);
    }
  });

  // Compute CTL/ATL/TSB and ACWR strictly from days BEFORE today (morning prescription!)
  const ctlDecay = Math.exp(-1 / 42);
  const atlDecay = Math.exp(-1 / 7);
  let ctl = 0;
  let atl = 0;
  const priorDays = [];

  for (let i = 160; i >= 1; i--) {
    const d = new Date(target);
    d.setDate(target.getDate() - i);
    const key = toDateKey(d);
    const load = dailyLoad[key] || 0;
    const km = dailyRunKm[key] || 0;
    ctl = ctl * ctlDecay + load * (1 - ctlDecay);
    atl = atl * atlDecay + load * (1 - atlDecay);
    priorDays.push({ key, dow: d.getDay(), load, km });
  }

  const tsb = Number((ctl - atl).toFixed(1));
  const last6Prior = priorDays.slice(-6); // combined with today forms rolling 7-day window
  const last7Prior = priorDays.slice(-7);
  const last28Prior = priorDays.slice(-28);

  const acuteLoad7 = last7Prior.reduce((s, d) => s + d.load, 0);
  const chronicWeeklyLoad = last28Prior.reduce((s, d) => s + d.load, 0) / 4;
  const acwr = chronicWeeklyLoad > 0 ? Number((acuteLoad7 / chronicWeeklyLoad).toFixed(2)) : 0;

  const prior6Km = last6Prior.reduce((s, d) => s + d.km, 0);
  const chronicWeeklyKm = last28Prior.reduce((s, d) => s + d.km, 0) / 4;
  const chronicDailyKm = chronicWeeklyKm / 7;
  const ranYesterdayKm = Number((dailyRunKm[yesterdayKey] || 0).toFixed(1));
  const yesterdayLoad = Math.round(dailyLoad[yesterdayKey] || 0);
  const ranTodayKm = Number((dailyRunKm[todayKey] || 0).toFixed(1));

  // Weekday weighting learned from athlete's last 8 weeks (with balanced fallback)
  const fallbackWeights = { 0: 1.65, 1: 0.7, 2: 1.0, 3: 0.85, 4: 0.9, 5: 0.7, 6: 0.95 }; // 0=Sun..6=Sat
  const last56 = priorDays.slice(-56);
  const dowTotals = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const dowCounts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  last56.forEach((d) => {
    dowTotals[d.dow] += d.km;
    dowCounts[d.dow] += 1;
  });
  const avg56Daily = last56.reduce((s, d) => s + d.km, 0) / Math.max(1, last56.length);
  const todayDow = target.getDay();
  let weekdayFactor = fallbackWeights[todayDow];
  if (avg56Daily >= 1 && dowCounts[todayDow] >= 4) {
    const learned = (dowTotals[todayDow] / dowCounts[todayDow]) / avg56Daily;
    weekdayFactor = Math.max(0.55, Math.min(1.75, learned * 0.65 + fallbackWeights[todayDow] * 0.35));
  }

  // Compute readiness multiplier from previous ACWR, TSB, and yesterday's effort
  let multiplier = 1.0;
  const reasons = [];
  let intensity = { label: 'Easy Z2', color: '#10b981' };

  if (chronicWeeklyLoad > 0) {
    if (acwr > 1.5) {
      multiplier *= 0.4;
      reasons.push(`High ACWR (${acwr.toFixed(2)})`);
      intensity = { label: 'Rest / Recovery', color: '#f43f5e' };
    } else if (acwr > 1.3) {
      multiplier *= 0.68;
      reasons.push(`Elevated ACWR (${acwr.toFixed(2)})`);
      intensity = { label: 'Easy Cutback', color: '#f59e0b' };
    } else if (acwr >= 0.8) {
      multiplier *= 1.04;
      reasons.push(`ACWR ${acwr.toFixed(2)} optimal`);
      intensity = { label: 'Steady / Quality OK', color: '#10b981' };
    } else {
      multiplier *= 1.15;
      reasons.push(`Low ACWR (${acwr.toFixed(2)}) — room to build`);
      intensity = { label: 'Progressive OK', color: '#38bdf8' };
    }
  }

  if (tsb < -20) {
    multiplier *= 0.6;
    reasons.push(`Heavy fatigue (TSB ${tsb})`);
    intensity = { label: 'Rest / Shakeout', color: '#f43f5e' };
  } else if (tsb < -10) {
    multiplier *= 0.8;
    reasons.push(`Moderate fatigue (TSB ${tsb})`);
    if (intensity.color === '#10b981' || intensity.color === '#38bdf8') {
      intensity = { label: 'Easy Z2 Only', color: '#f59e0b' };
    }
  } else if (tsb > 12) {
    multiplier *= 1.12;
    reasons.push(`Fresh legs (TSB +${tsb})`);
  } else {
    reasons.push(`Form TSB ${tsb >= 0 ? `+${tsb}` : tsb}`);
  }

  if (ranYesterdayKm >= 15 || (chronicDailyKm > 1 && ranYesterdayKm >= chronicDailyKm * 2) || yesterdayLoad >= 110) {
    multiplier *= 0.58;
    reasons.push(`After ${ranYesterdayKm}km yesterday`);
    if (intensity.color !== '#f43f5e') {
      intensity = { label: 'Post-Long Easy', color: '#38bdf8' };
    }
  }

  // Compute target km & ACWR 1.3 safety ceiling
  const roundHalf = (n) => Math.round(n * 2) / 2;
  const maxByAcwr = chronicWeeklyKm > 0 ? Math.max(0, chronicWeeklyKm * 1.3 - prior6Km) : 12;

  let recommendedKm = 0;
  let maxSafeKm = 0;
  let minKm = 0;

  if (runs.length < 3 || chronicWeeklyKm < 3) {
    recommendedKm = 4;
    minKm = 3;
    maxSafeKm = 6;
    intensity = { label: 'Base Builder', color: '#38bdf8' };
    reasons.splice(0, reasons.length, 'Starter recommendation (low recent volume)');
  } else if (acwr > 1.55 && tsb < -18) {
    recommendedKm = 0;
    minKm = 0;
    maxSafeKm = roundHalf(Math.min(4, maxByAcwr));
    intensity = { label: 'Rest Day', color: '#f43f5e' };
  } else {
    const rawTarget = chronicDailyKm * weekdayFactor * multiplier;
    const softCap = Math.max(8, chronicWeeklyKm * 0.35);
    maxSafeKm = roundHalf(Math.min(softCap, Math.max(3, maxByAcwr)));
    recommendedKm = roundHalf(Math.max(0, Math.min(rawTarget, maxSafeKm)));
    minKm = roundHalf(Math.max(0, recommendedKm * 0.8));
    if (recommendedKm < 1.5) {
      recommendedKm = 0;
      minKm = 0;
      intensity = { label: 'Rest Day', color: '#f43f5e' };
    }
  }

  if (todayDow === 0 && recommendedKm >= 10 && intensity.color === '#10b981') {
    intensity = { label: 'Long Run Z2', color: '#38bdf8' };
  }

  const remainingKm = Number(Math.max(0, recommendedKm - ranTodayKm).toFixed(1));
  const completed = recommendedKm > 0 && ranTodayKm >= recommendedKm;
  const overAllowance = maxSafeKm > 0 && ranTodayKm > maxSafeKm;

  return {
    todayKey,
    dayLabel: target.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    recommendedKm,
    minKm,
    maxSafeKm,
    ranTodayKm,
    remainingKm,
    ranYesterdayKm,
    chronicWeeklyKm: Number(chronicWeeklyKm.toFixed(1)),
    tsb,
    ctl: Number(ctl.toFixed(1)),
    atl: Number(atl.toFixed(1)),
    acwr,
    intensity,
    completed,
    overAllowance,
    summary: reasons.join(' · '),
  };
}

// ─── Yearly Activity Consistency Heatmap (Strava + Gym Logs) ─────────────────
export function buildConsistencyHeatmap(activities, gymLogsByDate = {}) {
  const byDate = {};

  (activities || []).forEach((a) => {
    if (!a?.date) return;
    if (!byDate[a.date]) byDate[a.date] = { km: 0, stravaCount: 0, gymCount: 0, minutes: 0 };
    byDate[a.date].km += a.distanceKm || 0;
    byDate[a.date].stravaCount += 1;
    byDate[a.date].minutes += Math.round((a.durationSec || 0) / 60);
  });

  Object.entries(gymLogsByDate || {}).forEach(([dateKey, entry]) => {
    const doneCount = (entry?.sessions || []).filter((s) => s.completed).length;
    if (doneCount === 0) return;
    if (!byDate[dateKey]) byDate[dateKey] = { km: 0, stravaCount: 0, gymCount: 0, minutes: 0 };
    byDate[dateKey].gymCount += doneCount;
  });

  const today = new Date();
  today.setHours(12, 0, 0, 0);
  // Start 52 weeks ago aligned to Monday
  const start = new Date(today);
  start.setDate(today.getDate() - 363);
  const dow = start.getDay();
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  start.setDate(start.getDate() + offsetToMon);

  const weeks = [];
  let cursor = new Date(start);
  let activeDays = 0;
  let longestStreak = 0;
  let currentStreak = 0;

  while (cursor <= today) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const key = toDateKey(cursor);
      const isFuture = cursor > today;
      const cell = byDate[key] || { km: 0, stravaCount: 0, gymCount: 0, minutes: 0 };
      const score = cell.km + cell.gymCount * 5;
      let level = 0;
      if (!isFuture && (cell.stravaCount > 0 || cell.gymCount > 0)) {
        activeDays += 1;
        currentStreak += 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
        if (score >= 18) level = 4;
        else if (score >= 10) level = 3;
        else if (score >= 5) level = 2;
        else level = 1;
      } else if (!isFuture) {
        currentStreak = 0;
      }
      week.push({ dateKey: key, isFuture, level, ...cell, km: Number(cell.km.toFixed(1)) });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  return { weeks, activeDays, longestStreak, currentStreak };
}

// ─── Gear / Shoe Mileage Tracker ─────────────────────────────────────────────
export function computeGearMileage(activities, athlete, customLimits = {}) {
  const counts = {};
  const recentKm = {};
  const lastUsed = {};

  (activities || []).forEach((a) => {
    if (!a?.gearId) return;
    counts[a.gearId] = (counts[a.gearId] || 0) + 1;
    recentKm[a.gearId] = (recentKm[a.gearId] || 0) + (a.distanceKm || 0);
    if (!lastUsed[a.gearId] || a.date > lastUsed[a.gearId]) lastUsed[a.gearId] = a.date;
  });

  const normalizeGear = (g, kind) => {
    const defaultLimit = kind === 'shoe' ? 650 : 5000;
    const distanceKm = g.distance != null ? Number((g.distance / 1000).toFixed(1)) : Number((recentKm[g.id] || 0).toFixed(1));
    const limitKm = Number(customLimits[g.id]) || defaultLimit;
    return {
      id: g.id,
      kind,
      name: g.name || (kind === 'shoe' ? 'Running Shoe' : 'Bike'),
      brand: g.brand_name || '',
      model: g.model_name || '',
      primary: Boolean(g.primary),
      retired: Boolean(g.retired),
      distanceKm,
      limitKm,
      pct: Math.min(100, Math.round((distanceKm / limitKm) * 100)),
      remainingKm: Math.max(0, Math.round(limitKm - distanceKm)),
      recentActivityCount: counts[g.id] || 0,
      lastUsed: lastUsed[g.id] || null,
    };
  };

  const shoes = (athlete?.shoes || []).map((s) => normalizeGear(s, 'shoe'));
  const bikes = (athlete?.bikes || []).map((b) => normalizeGear(b, 'bike'));

  // Surface unknown gear IDs seen in activities if /athlete hasn't returned them yet
  const knownIds = new Set([...shoes, ...bikes].map((g) => g.id));
  const extra = Object.keys(recentKm)
    .filter((id) => !knownIds.has(id))
    .map((id) => normalizeGear({ id, name: `Gear (${id})`, distance: recentKm[id] * 1000 }, 'shoe'));

  return [...shoes, ...bikes, ...extra].sort((a, b) => Number(b.primary) - Number(a.primary) || b.distanceKm - a.distanceKm);
}

// ─── Real Personal Records ───────────────────────────────────────────────────
export function computePersonalRecords(activities) {
  const runs = (activities || []).filter(
    (a) => isRunSport(a) && a.distanceKm >= 1 && a.paceSecPerKm >= 150 && a.paceSecPerKm <= 720
  );
  if (runs.length === 0) return null;

  const longestRun = runs.reduce((best, cur) => (cur.distanceKm > best.distanceKm ? cur : best));
  const runs3k = runs.filter((a) => a.distanceKm >= 3);
  const fastestRun = runs3k.length > 0
    ? runs3k.reduce((best, cur) => (cur.paceSecPerKm < best.paceSecPerKm ? cur : best))
    : null;
  const maxElevRun = runs.reduce((best, cur) => ((cur.elevation || 0) > (best.elevation || 0) ? cur : best));
  const highestLoad = (activities || []).reduce(
    (best, cur) => (estimateActivityLoad(cur) > estimateActivityLoad(best) ? cur : best),
    runs[0]
  );

  // Biggest calendar week (Monday–Sunday)
  const weeklyTotals = {};
  runs.forEach((a) => {
    if (!a.startDateLocal) return;
    const d = new Date(a.startDateLocal);
    const day = d.getDay();
    d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
    const key = toDateKey(d);
    weeklyTotals[key] = (weeklyTotals[key] || 0) + a.distanceKm;
  });
  let biggestWeek = null;
  Object.entries(weeklyTotals).forEach(([weekStart, km]) => {
    if (!biggestWeek || km > biggestWeek.km) biggestWeek = { weekStart, km: Number(km.toFixed(1)) };
  });

  return { longestRun, fastestRun, maxElevRun, highestLoad, biggestWeek };
}

// ─── Second-by-second Stream Downsampling + True Time-in-Zone ────────────────
export function processActivityStreams(streams, stravaZones = null, maxPoints = 140) {
  if (!streams || typeof streams !== 'object') return { points: [], hrZones: null };

  const time = streams.time?.data || [];
  const dist = streams.distance?.data || [];
  const vel = streams.velocity_smooth?.data || [];
  const hr = streams.heartrate?.data || [];
  const cad = streams.cadence?.data || [];
  const alt = streams.altitude?.data || [];

  const len = Math.max(time.length, dist.length, hr.length, vel.length, alt.length);
  if (len === 0) return { points: [], hrZones: null };

  // True second-by-second HR zone breakdown (uses full resolution before downsampling)
  let hrZones = null;
  if (hr.length > 0) {
    const { zones, isCustom } = resolveHrZones(stravaZones);
    const secCounts = zones.map(() => 0);
    let totalSec = 0;
    for (let i = 0; i < hr.length; i++) {
      const bpm = hr[i];
      if (!bpm || bpm <= 0) continue;
      const dt = i > 0 && time[i] != null && time[i - 1] != null ? Math.max(1, Math.min(10, time[i] - time[i - 1])) : 1;
      let idx = zones.findIndex((z) => bpm >= z.min && bpm < z.max);
      if (idx === -1) idx = zones.length - 1;
      secCounts[idx] += dt;
      totalSec += dt;
    }
    if (totalSec > 0) {
      hrZones = {
        isCustom,
        zones: zones.map((z, i) => ({
          ...z,
          seconds: secCounts[i],
          pct: Math.round((secCounts[i] / totalSec) * 100),
        })),
      };
    }
  }

  // Downsample cleanly for responsive Recharts rendering
  const step = Math.max(1, Math.ceil(len / maxPoints));
  const points = [];
  for (let i = 0; i < len; i += step) {
    const v = vel[i];
    const paceMin = v && v > 0.8 ? Number(((1000 / v) / 60).toFixed(2)) : null;
    points.push({
      min: time[i] != null ? Number((time[i] / 60).toFixed(1)) : Number((i / 60).toFixed(1)),
      km: dist[i] != null ? Number((dist[i] / 1000).toFixed(2)) : null,
      hr: hr[i] || null,
      paceMin: paceMin && paceMin <= 14 ? paceMin : null,
      cadence: cad[i] ? cad[i] * 2 : null,
      elev: alt[i] != null ? Math.round(alt[i]) : null,
    });
  }

  return { points, hrZones };
}
