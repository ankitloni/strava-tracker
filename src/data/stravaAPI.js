import { KEYS, SEVEN_DAYS_MS, clearStravaCaches, loadWithTTL, saveWithTTL } from './storage';

// All Strava credentials, OAuth exchanges, and token refreshes stay on the server proxy.
// No client secrets or refresh tokens ever live in browser code.
const API_PREFIX = process.env.REACT_APP_API_BASE_URL || '/api';
const CLIENT_SOFT_TTL_MS = 5 * 60 * 1000;
const DETAIL_SOFT_TTL_MS = 60 * 60 * 1000;

async function parseApiResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (HTTP ${res.status})`);
    err.status = res.status;
    err.code = data.code || null;
    err.rateLimit = data.rateLimit || null;
    err.retryAfter = data.retryAfter || null;
    throw err;
  }
  return data;
}

// ─── Connection / OAuth endpoints ────────────────────────────────────────────
export async function fetchStravaStatus() {
  const res = await fetch(`${API_PREFIX}/strava/status`, {
    headers: { Accept: 'application/json' },
  });
  return parseApiResponse(res);
}

export async function getStravaAuthUrl(force = false) {
  const query = force ? '?force=1' : '';
  const res = await fetch(`${API_PREFIX}/strava/auth/url${query}`, {
    headers: { Accept: 'application/json' },
  });
  return parseApiResponse(res);
}

export async function startStravaAuth(force = false) {
  const { url } = await getStravaAuthUrl(force);
  window.location.assign(url);
}

export async function disconnectStrava() {
  const res = await fetch(`${API_PREFIX}/strava/disconnect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const result = await parseApiResponse(res);
  clearStravaCaches();
  return result;
}

// ─── Format helpers ──────────────────────────────────────────────────────────
export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

export function formatPaceFromSecPerKm(secPerKm) {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) return '—';
  const rounded = Math.round(secPerKm);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}/km`;
}

export function isRunSport(activity) {
  const sport = activity?.sportType || activity?.sport_type || activity?.type || '';
  return sport === 'Run' || sport === 'VirtualRun' || sport === 'TrailRun';
}

function classifyTagType(raw) {
  const sport = raw.sport_type || raw.type || '';
  const name = (raw.name || '').toLowerCase();
  const distM = Number(raw.distance) || 0;
  const avgHR = Number(raw.average_heartrate) || 0;

  if (name.includes('hyrox') || sport === 'Workout' || sport === 'Crossfit') return 'HYROX';
  if (sport === 'WeightTraining') return 'Gym';
  if (sport === 'TrailRun' || (isRunSport({ sport_type: sport }) && distM >= 15000)) return 'Long';
  if (isRunSport({ sport_type: sport }) && avgHR >= 155) return 'Tempo';
  if (isRunSport({ sport_type: sport })) return 'Easy';
  return sport || 'Other';
}

// ─── Single canonical activity shape (eliminates meters-vs-km guessing) ─────
export function normalizeActivity(a) {
  if (!a) return null;
  // Already normalized
  if (typeof a.distanceKm === 'number' && typeof a.distanceM === 'number' && a.id) {
    return a;
  }

  const distanceM = Number(a.distance) || 0;
  const distanceKm = Number((distanceM / 1000).toFixed(2));
  const durationSec = Number(a.moving_time) || 0;
  const paceSecPerKm = distanceM > 0 && durationSec > 0 ? durationSec / (distanceM / 1000) : 0;
  const sportType = a.sport_type || a.type || 'Other';
  const startDateLocal = a.start_date_local || '';
  const id = a.id_str || (a.id != null ? String(a.id) : '');

  return {
    id,
    name: a.name || 'Untitled Activity',
    date: startDateLocal ? startDateLocal.slice(0, 10) : '',
    startDateLocal,
    distanceM,
    distanceKm,
    durationSec,
    duration: formatDuration(durationSec),
    paceSecPerKm,
    pace: distanceM > 0 ? formatPaceFromSecPerKm(paceSecPerKm) : '—',
    avgHR: a.average_heartrate ? Math.round(a.average_heartrate) : 0,
    maxHR: a.max_heartrate ? Math.round(a.max_heartrate) : 0,
    elevation: Math.round(a.total_elevation_gain || 0),
    sportType,
    type: classifyTagType(a),
    calories: Math.round(a.calories || (a.kilojoules ? a.kilojoules * 0.239 : 0)),
    averageCadence: a.average_cadence ? Math.round(a.average_cadence * 2) : null,
    maxSpeedKmh: a.max_speed ? Number((a.max_speed * 3.6).toFixed(1)) : null,
    sufferScore: a.suffer_score ?? null,
    prCount: a.pr_count || 0,
    gearId: a.gear_id || null,
    summaryPolyline: a.map?.summary_polyline || a.summaryPolyline || null,
    hrZones: [0, 0, 0, 0, 0],
  };
}

export const transformActivity = normalizeActivity;

// ─── Data fetching (respects 7-day client cache cap) ─────────────────────────
export async function fetchActivities({ pages = 3, perPage = 200, refresh = false } = {}) {
  if (!refresh) {
    const cached = loadWithTTL(KEYS.STRAVA_CACHE, SEVEN_DAYS_MS);
    if (cached && Array.isArray(cached.data?.activities)) {
      const ageMs = Date.now() - cached.savedAt;
      if (ageMs < CLIENT_SOFT_TTL_MS) {
        return {
          ...cached.data,
          cached: true,
        };
      }
    }
  }

  const params = new URLSearchParams({
    pages: String(pages),
    per_page: String(perPage),
    ...(refresh ? { refresh: '1' } : {}),
  });

  const res = await fetch(`${API_PREFIX}/strava/activities?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await parseApiResponse(res);
  const activities = (payload.activities || []).map(normalizeActivity).filter(Boolean);

  const result = {
    activities,
    cached: Boolean(payload.cached),
    fetchedAt: payload.fetchedAt || Date.now(),
    expiresAt: payload.expiresAt || Date.now() + SEVEN_DAYS_MS,
    apiBaseUrl: payload.apiBaseUrl || null,
    rateLimit: payload.rateLimit || null,
  };

  saveWithTTL(KEYS.STRAVA_CACHE, result, SEVEN_DAYS_MS);
  return result;
}

export async function fetchActivityDetail(id, refresh = false) {
  const idStr = String(id || '').trim();
  if (!/^\d+$/.test(idStr)) {
    throw new Error('Invalid Strava activity ID');
  }

  const detailStore = loadWithTTL(KEYS.STRAVA_DETAIL_CACHE, SEVEN_DAYS_MS)?.data || {};
  const existing = detailStore[idStr];
  if (!refresh && existing?.fetchedAt && Date.now() - existing.fetchedAt < DETAIL_SOFT_TTL_MS) {
    return existing.activity;
  }

  const query = refresh ? '?refresh=1' : '';
  const res = await fetch(`${API_PREFIX}/strava/activities/${encodeURIComponent(idStr)}${query}`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await parseApiResponse(res);
  const detail = payload.activity;

  const now = Date.now();
  const nextStore = { ...detailStore };
  // Evict entries older than 7 days
  for (const [key, val] of Object.entries(nextStore)) {
    if (!val?.fetchedAt || now - val.fetchedAt >= SEVEN_DAYS_MS) {
      delete nextStore[key];
    }
  }
  nextStore[idStr] = { fetchedAt: now, activity: detail };
  saveWithTTL(KEYS.STRAVA_DETAIL_CACHE, nextStore, SEVEN_DAYS_MS);

  return detail;
}

export async function fetchAthlete() {
  const res = await fetch(`${API_PREFIX}/strava/athlete`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await parseApiResponse(res);
  return payload.athlete;
}

export async function fetchAthleteZones() {
  const res = await fetch(`${API_PREFIX}/strava/athlete/zones`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await parseApiResponse(res);
  return payload.zones;
}

export async function fetchActivityStreams(id, refresh = false) {
  const idStr = String(id || '').trim();
  if (!/^\d+$/.test(idStr)) {
    throw new Error('Invalid Strava activity ID');
  }
  const query = refresh ? '?refresh=1' : '';
  const res = await fetch(`${API_PREFIX}/strava/activities/${encodeURIComponent(idStr)}/streams${query}`, {
    headers: { Accept: 'application/json' },
  });
  const payload = await parseApiResponse(res);
  return payload.streams || {};
}

export async function fetchWebhookSubscriptions() {
  const res = await fetch(`${API_PREFIX}/strava/webhook/subscriptions`, {
    headers: { Accept: 'application/json' },
  });
  return parseApiResponse(res);
}

export async function registerWebhookSubscription(callbackUrl, verifyToken) {
  const res = await fetch(`${API_PREFIX}/strava/webhook/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callbackUrl, verifyToken }),
  });
  return parseApiResponse(res);
}

export async function triggerTestWebhook() {
  const res = await fetch(`${API_PREFIX}/strava/webhook/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return parseApiResponse(res);
}

export async function fetchAppState() {
  const res = await fetch(`${API_PREFIX}/state`, { headers: { Accept: 'application/json' } });
  return parseApiResponse(res);
}

export async function saveAppState(patch) {
  const res = await fetch(`${API_PREFIX}/state`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return parseApiResponse(res);
}

// ─── Analytics helpers (work on canonical normalized activities) ─────────────
export function buildWeeklyKm(activities) {
  const weeks = {};
  (activities || []).forEach((raw) => {
    const a = normalizeActivity(raw);
    if (!a || !a.startDateLocal || !isRunSport(a)) return;
    const d = new Date(a.startDateLocal);
    const day = d.getDay();
    const diff = (day === 0 ? -6 : 1) - day;
    const mon = new Date(d);
    mon.setDate(d.getDate() + diff);
    const key = mon.toISOString().slice(0, 10);
    weeks[key] = (weeks[key] || 0) + a.distanceKm;
  });

  return Object.entries(weeks)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, km]) => ({
      week: new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      km: Math.round(km * 10) / 10,
      rawDate: date,
    }));
}

export function buildPaceTrend(activities) {
  const weeks = {};
  (activities || []).forEach((raw) => {
    const a = normalizeActivity(raw);
    if (!a || !a.startDateLocal || !isRunSport(a) || a.distanceM < 3000 || !a.paceSecPerKm) return;
    const d = new Date(a.startDateLocal);
    const day = d.getDay();
    const diff = (day === 0 ? -6 : 1) - day;
    const mon = new Date(d);
    mon.setDate(d.getDate() + diff);
    const key = mon.toISOString().slice(0, 10);
    const label = mon.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

    if (!weeks[key]) weeks[key] = { label, easySec: [], tempoSec: [] };
    if (a.avgHR < 155 || a.avgHR === 0) weeks[key].easySec.push(a.paceSecPerKm);
    else weeks[key].tempoSec.push(a.paceSecPerKm);
  });

  const avg = (arr) =>
    arr.length ? arr.reduce((sum, v) => sum + v, 0) / arr.length : null;

  return Object.entries(weeks)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => {
      const easy = avg(v.easySec);
      const tempo = avg(v.tempoSec);
      return {
        w: v.label,
        easy: easy ? Math.round((easy / 60) * 100) / 100 : null,
        tempo: tempo ? Math.round((tempo / 60) * 100) / 100 : null,
        rawDate: key,
      };
    });
}

// ─── Real Heart Rate Zone Distribution (from Strava zones or fallback) ──────
const DEFAULT_HR_ZONES = [
  { id: 'Z1', name: 'Recovery', min: 0, max: 134, color: '#38bdf8' },
  { id: 'Z2', name: 'Aerobic', min: 134, max: 150, color: '#10b981' },
  { id: 'Z3', name: 'Tempo', min: 150, max: 162, color: '#f59e0b' },
  { id: 'Z4', name: 'Threshold', min: 162, max: 174, color: '#fc4c02' },
  { id: 'Z5', name: 'VO2 Max', min: 174, max: 999, color: '#f43f5e' },
];

export function resolveHrZones(stravaZones) {
  const buckets = stravaZones?.heart_rate?.zones;
  if (!Array.isArray(buckets) || buckets.length < 5) {
    return { zones: DEFAULT_HR_ZONES, isCustom: false };
  }
  const meta = [
    { id: 'Z1', name: 'Recovery', color: '#38bdf8' },
    { id: 'Z2', name: 'Aerobic', color: '#10b981' },
    { id: 'Z3', name: 'Tempo', color: '#f59e0b' },
    { id: 'Z4', name: 'Threshold', color: '#fc4c02' },
    { id: 'Z5', name: 'VO2 Max', color: '#f43f5e' },
  ];
  return {
    isCustom: true,
    zones: meta.map((m, i) => ({
      ...m,
      min: buckets[i]?.min ?? 0,
      max: buckets[i]?.max === -1 || !buckets[i]?.max ? 999 : buckets[i].max,
    })),
  };
}

export function computeHrZoneDistribution(activities, stravaZones = null) {
  const { zones, isCustom } = resolveHrZones(stravaZones);
  const secondsByZone = zones.map(() => 0);
  const countByZone = zones.map(() => 0);
  let totalSec = 0;
  let hrActivityCount = 0;

  (activities || []).forEach((raw) => {
    const a = normalizeActivity(raw);
    if (!a || !a.avgHR || a.avgHR <= 0 || !a.durationSec) return;
    hrActivityCount += 1;
    let idx = zones.findIndex((z) => a.avgHR >= z.min && a.avgHR < z.max);
    if (idx === -1) idx = zones.length - 1;
    secondsByZone[idx] += a.durationSec;
    countByZone[idx] += 1;
    totalSec += a.durationSec;
  });

  return {
    isCustom,
    hrActivityCount,
    totalMinutes: Math.round(totalSec / 60),
    distribution: zones.map((z, i) => ({
      ...z,
      bpmLabel:
        i === 0
          ? `< ${z.max}`
          : z.max >= 999
            ? `${z.min}+`
            : `${z.min}–${z.max}`,
      minutes: Math.round(secondsByZone[i] / 60),
      count: countByZone[i],
      pct: totalSec > 0 ? Math.round((secondsByZone[i] / totalSec) * 100) : 0,
    })),
  };
}

// ─── Real Riegel Race Prediction Helpers ─────────────────────────────────────
export function predictRiegelTime(knownDistKm, knownTimeSec, targetDistKm, exponent = 1.06) {
  if (!knownDistKm || !knownTimeSec || !targetDistKm) return 0;
  return knownTimeSec * Math.pow(targetDistKm / knownDistKm, exponent);
}

export function getRollingWeeklyKm(activities, weeks = 4) {
  const now = Date.now();
  const windowMs = weeks * 7 * 24 * 60 * 60 * 1000;
  const totalKm = (activities || []).reduce((sum, raw) => {
    const a = normalizeActivity(raw);
    if (!a || !isRunSport(a) || !a.startDateLocal) return sum;
    const t = new Date(a.startDateLocal).getTime();
    if (Number.isNaN(t) || now - t > windowMs || t > now) return sum;
    return sum + a.distanceKm;
  }, 0);
  return Number((totalKm / weeks).toFixed(1));
}

export function estimateBestEfforts(activities, daysBack = 180) {
  const now = Date.now();
  const cutoff = daysBack ? now - daysBack * 24 * 60 * 60 * 1000 : 0;

  const qualifyingRuns = (activities || [])
    .map(normalizeActivity)
    .filter((a) => {
      if (!a || !isRunSport(a) || a.distanceKm < 3 || a.durationSec <= 0) return false;
      // Exclude implausible GPS spikes or walking activities
      if (a.paceSecPerKm < 150 || a.paceSecPerKm > 720) return false;
      if (cutoff && a.startDateLocal) {
        const ts = new Date(a.startDateLocal).getTime();
        if (!Number.isNaN(ts) && ts < cutoff) return false;
      }
      return true;
    });

  if (qualifyingRuns.length === 0) return { bestProjected5k: null, buckets: [] };

  // Compute each run's Riegel-equivalent 5K time to pick the strongest recent effort
  let bestProjected5k = null;
  qualifyingRuns.forEach((a) => {
    const projected5kSec = predictRiegelTime(a.distanceKm, a.durationSec, 5, 1.06);
    if (!bestProjected5k || projected5kSec < bestProjected5k.projected5kSec) {
      bestProjected5k = {
        activity: a,
        projected5kSec,
        projected5kPaceSec: projected5kSec / 5,
      };
    }
  });

  const defs = [
    { id: '3k', label: '3K+ Best', minKm: 3, maxKm: 4.99 },
    { id: '5k', label: '5K Effort', minKm: 4.9, maxKm: 8 },
    { id: '10k', label: '10K Effort', minKm: 9.5, maxKm: 13 },
    { id: 'hm', label: 'Half Marathon', minKm: 20, maxKm: 25 },
  ];

  const buckets = defs.map((d) => {
    const matches = qualifyingRuns.filter((a) => a.distanceKm >= d.minKm && a.distanceKm <= d.maxKm);
    if (matches.length === 0) return { ...d, activity: null };
    const fastest = matches.reduce((best, cur) =>
      cur.paceSecPerKm < best.paceSecPerKm ? cur : best
    );
    return { ...d, activity: fastest };
  });

  return { bestProjected5k, buckets };
}

