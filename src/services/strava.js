// Re-export the unified proxy-backed Strava module so no legacy direct-OAuth code remains.
export {
  fetchStravaStatus,
  getStravaAuthUrl,
  startStravaAuth,
  disconnectStrava,
  fetchActivities,
  fetchActivityDetail,
  fetchAthlete,
  fetchAthleteZones,
  normalizeActivity,
  transformActivity,
  buildWeeklyKm,
  buildPaceTrend,
} from '../data/stravaAPI';
