export const KEYS = {
    CALORIE_LOG: 'hyrox_calorie_log',
    TIMETABLE: 'hyrox_timetable',
    TIMETABLE_ARCHIVE: 'hyrox_timetable_archive',
    STRAVA_CACHE: 'hyrox_strava_cache',
};

// Safe get — returns null if missing or JSON corrupt
export function load(key) {
    try {
        const val = localStorage.getItem(key);
        return val ? JSON.parse(val) : null;
    } catch { return null; }
}

// Safe set — try/catch in case storage quota exceeded
export function save(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        console.warn('localStorage save failed:', key, e);
    }
}

export function clear(key) {
    localStorage.removeItem(key);
}

// Returns total KB used by all app keys
export function storageUsedKB() {
    return Object.values(KEYS).reduce((total, key) => {
        const item = localStorage.getItem(key);
        return total + (item ? new Blob([item]).size / 1024 : 0);
    }, 0).toFixed(1);
}
