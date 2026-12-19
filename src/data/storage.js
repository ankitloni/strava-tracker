// Strava Standard Tier policy limits cached data to 7 days
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const KEYS = {
  CALORIE_LOG: 'hyrox_calorie_log',
  TIMETABLE: 'hyrox_timetable',
  TIMETABLE_ARCHIVE: 'hyrox_timetable_archive',
  GYM_PLAN: 'hyrox_gym_plan_2026',
  GYM_LOGS: 'runnalyze_gym_logs_by_date',
  GYM_HISTORY: 'hyrox_gym_history_2026',
  GOALS: 'hyrox_volume_goals',
  HYROX_SPLITS: 'hyrox_station_splits',
  SHOE_LIMITS: 'runnalyze_shoe_limits',
  COACH_CHAT: 'runnalyze_coach_chat',
  STRAVA_CACHE: 'hyrox_strava_cache',
  STRAVA_DETAIL_CACHE: 'hyrox_strava_detail_cache',
  USER_PROFILE: 'user_profile',
};

// Safe get — returns null if missing or JSON corrupt
export function load(key) {
  try {
    const val = localStorage.getItem(key);
    return val ? JSON.parse(val) : null;
  } catch {
    return null;
  }
}

// Safe set — try/catch in case storage quota exceeded
export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('localStorage save failed:', key, e);
  }
}

// Save with enforced expiry (capped at maxTtlMs, defaults to 7 days)
export function saveWithTTL(key, value, ttlMs = SEVEN_DAYS_MS) {
  const safeTtl = Math.min(Math.max(1, ttlMs), SEVEN_DAYS_MS);
  const now = Date.now();
  save(key, {
    savedAt: now,
    expiresAt: now + safeTtl,
    data: value,
  });
}

// Load TTL-wrapped item; auto-deletes if expired or older than 7 days
export function loadWithTTL(key, maxAgeMs = SEVEN_DAYS_MS) {
  const entry = load(key);
  if (!entry || typeof entry !== 'object' || !entry.savedAt) {
    return null;
  }
  const now = Date.now();
  const ageMs = now - entry.savedAt;
  const hardLimit = Math.min(maxAgeMs, SEVEN_DAYS_MS);
  if (ageMs >= hardLimit || (entry.expiresAt && now >= entry.expiresAt)) {
    clear(key);
    return null;
  }
  return entry;
}

export function clear(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

// Remove all Strava cached keys (including legacy keys)
export function clearStravaCaches() {
  clear(KEYS.STRAVA_CACHE);
  clear(KEYS.STRAVA_DETAIL_CACHE);
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('strava_activities_')) {
        toRemove.push(k);
      }
    }
    toRemove.forEach(clear);
  } catch {
    // ignore
  }
}

// Returns total KB used by all app keys
export function storageUsedKB() {
  return Object.values(KEYS)
    .reduce((total, key) => {
      const item = localStorage.getItem(key);
      return total + (item ? new Blob([item]).size / 1024 : 0);
    }, 0)
    .toFixed(1);
}
