// ─── Environment Variables (with fallback for dev) ──────────────────────────
const CLIENT_ID = process.env.REACT_APP_STRAVA_CLIENT_ID || '208373';
const CLIENT_SECRET = process.env.REACT_APP_STRAVA_CLIENT_SECRET || 'a03876951b3d45a29e7783b4e497ce200059243c';
const REFRESH_TOKEN = process.env.REACT_APP_STRAVA_REFRESH_TOKEN || '46968ebd2a7c3f8123a04cbc5a5d8e2773483edd';
// ─────────────────────────────────────────────────────────────────────────────

let cachedToken = null;
let tokenExpires = 0;

// Gets a valid access token, refreshing it if expired
export async function getAccessToken() {
  if (cachedToken && Date.now() / 1000 < tokenExpires - 60) {
    return cachedToken;
  }

  console.log('Refreshing Strava Token with:', { CLIENT_ID, REFRESH_TOKEN: REFRESH_TOKEN?.slice(0, 4) + '...' });

  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    console.error('Strava Token Refresh Failed:', data);
    throw new Error(data.message || 'Token refresh failed');
  }

  cachedToken = data.access_token;
  tokenExpires = data.expires_at;
  return cachedToken;
}

// Fetch the last `pages * 30` activities
export async function fetchActivities(pages = 2) {
  const cacheKey = `strava_activities_${pages}`;
  const cached = localStorage.getItem(cacheKey);
  const cacheTime = localStorage.getItem(`${cacheKey}_time`);

  // Cache valid for 5 minutes
  if (cached && cacheTime && Date.now() - parseInt(cacheTime) < 5 * 60 * 1000) {
    console.log(`Using cached activities for ${pages} pages`);
    return JSON.parse(cached);
  }

  console.log(`Fetching ${pages} pages from Strava...`);
  const token = await getAccessToken();
  const all = [];

  for (let page = 1; page <= pages; page++) {
    const res = await fetch(
      `https://www.strava.com/api/v3/athlete/activities?per_page=200&page=${page}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const data = await res.json();

    if (!res.ok) {
      console.error(`Strava API Error (Page ${page}):`, data);
      // If we already have some data, return it instead of crashing
      if (all.length > 0) break;
      throw new Error(data.message || 'Failed to fetch activities');
    }

    if (Array.isArray(data)) {
      all.push(...data);
    } else {
      console.error('Unexpected Strava response format:', data);
      break;
    }
  }

  const result = all.filter(a => a.distance > 0);
  localStorage.setItem(cacheKey, JSON.stringify(result));
  localStorage.setItem(`${cacheKey}_time`, Date.now().toString());

  return result;
}

// Fetch full detail for a single activity (includes splits, HR zones)
export async function fetchActivityDetail(id) {
  const token = await getAccessToken();
  const res = await fetch(
    `https://www.strava.com/api/v3/activities/${id}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return res.json();
}

// Fetch athlete profile (weight, HR zones if set)
export async function fetchAthlete() {
  const token = await getAccessToken();
  const res = await fetch(
    'https://www.strava.com/api/v3/athlete',
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return res.json();
}

// ─── TRANSFORM raw Strava activity → dashboard format ────────────────────────
export function transformActivity(a) {
  const distKm = (a.distance / 1000).toFixed(1);
  const totalSec = a.moving_time;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const duration = h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;

  const secPerKm = a.distance > 0 ? (totalSec / (a.distance / 1000)) : 0;
  const paceMin = Math.floor(secPerKm / 60);
  const paceSec = Math.round(secPerKm % 60);
  const pace = `${paceMin}:${String(paceSec).padStart(2, '0')}/km`;

  // Map Strava type to our tag types
  const typeMap = {
    Run: 'Easy',
    VirtualRun: 'Easy',
    TrailRun: 'Long',
    Workout: 'HYROX',
    WeightTraining: 'Gym',
  };

  return {
    id: a.id,
    name: a.name,
    date: a.start_date_local.slice(0, 10),
    distance: parseFloat(distKm),
    duration,
    pace,
    avgHR: a.average_heartrate || 0,
    maxHR: a.max_heartrate || 0,
    elevation: Math.round(a.total_elevation_gain || 0),
    type: typeMap[a.type] || 'Easy',
    calories: Math.round((a.kilojoules || 0) * 0.239),
    // HR zones need the detailed endpoint — default to empty until clicked
    hrZones: [0, 0, 0, 0, 0],
  };
}

// ─── CALCULATE weekly km grouped by week start ────────────────────────────────
export function buildWeeklyKm(activities) {
  const weeks = {};
  activities.forEach(a => {
    // We expect the filtering (date range, type) to be done by the caller 
    // or we filter here for 'Run' types as default
    if (a.type !== 'Run' && a.type !== 'VirtualRun' && a.type !== 'TrailRun') return;
    const d = new Date(a.start_date_local);
    const day = d.getDay(); // 0=Sun
    const diff = (day === 0 ? -6 : 1) - day; // back to Monday
    const mon = new Date(d);
    mon.setDate(d.getDate() + diff);
    const key = mon.toISOString().slice(0, 10);
    weeks[key] = (weeks[key] || 0) + a.distance / 1000;
  });

  return Object.entries(weeks)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, km]) => ({
      week: new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      km: Math.round(km * 10) / 10,
      rawDate: date
    }));
}

// ─── CALCULATE pace trend (easy vs tempo) ────────────────────────────────────
export function buildPaceTrend(activities) {
  // Returns seconds-per-km averaged per week, separated by effort
  const weeks = {};

  activities.forEach(a => {
    if (!a.average_speed || a.distance < 3000) return;
    const secPerKm = 1000 / a.average_speed;
    const d = new Date(a.start_date_local);
    const day = d.getDay();
    const diff = (day === 0 ? -6 : 1) - day;
    const mon = new Date(d);
    mon.setDate(d.getDate() + diff);
    const key = mon.toISOString().slice(0, 10);
    const label = mon.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

    if (!weeks[key]) weeks[key] = { label, easySec: [], tempoSec: [] };

    const hr = a.average_heartrate || 0;
    if (hr < 155 || hr === 0) weeks[key].easySec.push(secPerKm);
    else weeks[key].tempoSec.push(secPerKm);
  });

  const avg = arr => arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 100) / 100 : null;

  return Object.entries(weeks)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, v]) => ({
      w: v.label,
      easy: avg(v.easySec) ? Math.round(avg(v.easySec) / 60 * 100) / 100 : null,
      tempo: avg(v.tempoSec) ? Math.round(avg(v.tempoSec) / 60 * 100) / 100 : null,
      rawDate: key
    }));
}
