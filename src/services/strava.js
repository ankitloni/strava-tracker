const CLIENT_ID = process.env.REACT_APP_STRAVA_CLIENT_ID;
const CLIENT_SECRET = process.env.REACT_APP_STRAVA_CLIENT_SECRET;
const REFRESH_TOKEN = process.env.REACT_APP_STRAVA_REFRESH_TOKEN;

/**
 * Strava API Service
 * Handles OAuth token refreshing and activity fetching.
 */
export const StravaService = {
  accessToken: null,
  expiresAt: null,

  /**
   * Refreshes the access token using the refresh token.
   */
  async refreshAccessToken() {
    console.log('Refreshing Strava access token...');
    try {
      const response = await fetch('https://www.strava.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET,
          refresh_token: REFRESH_TOKEN,
          grant_type: 'refresh_token',
        }),
      });

      const data = await response.json();
      if (data.access_token) {
        this.accessToken = data.access_token;
        this.expiresAt = data.expires_at;
        return data.access_token;
      }
      throw new Error('Failed to refresh Strava token');
    } catch (error) {
      console.error('Strava Auth Error:', error);
      throw error;
    }
  },

  /**
   * Returns a valid access token.
   */
  async getValidToken() {
    const now = Math.floor(Date.now() / 1000);
    if (!this.accessToken || (this.expiresAt && now >= this.expiresAt - 60)) {
      return await this.refreshAccessToken();
    }
    return this.accessToken;
  },

  /**
   * Fetches recent activities from Strava.
   */
  async fetchActivities(perPage = 30) {
    try {
      const token = await this.getValidToken();
      const response = await fetch(`https://www.strava.com/api/v3/athlete/activities?per_page=${perPage}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) throw new Error('Strava API request failed');

      const activities = await response.json();
      const filtered = activities.filter(a => a.distance > 0);
      return this.transformActivities(filtered);
    } catch (error) {
      console.error('Strava Fetch Error:', error);
      throw error;
    }
  },

  /**
   * Transforms Strava activities into the dashboard's internal format.
   */
  transformActivities(stravaActivities) {
    return stravaActivities.map(a => {
      const duration = this.formatDuration(a.moving_time);
      const pace = this.calculatePace(a.moving_time, a.distance);
      const date = a.start_date_local.split('T')[0];

      // Determine activity type for the dashboard mapping
      let type = 'Easy';
      if (a.type === 'Run') {
        if (a.distance > 15000) type = 'Long';
        else if (a.average_heartrate > 155) type = 'Tempo';
      } else if (a.type === 'Workout' || a.name.toLowerCase().includes('hyrox')) {
        type = 'HYROX';
      }

      return {
        id: a.id,
        name: a.name,
        date: date,
        distance: parseFloat((a.distance / 1000).toFixed(1)), // meters to km
        duration: duration,
        pace: pace,
        avgHR: Math.round(a.average_heartrate || 0),
        maxHR: Math.round(a.max_heartrate || 0),
        elevation: Math.round(a.total_elevation_gain || 0),
        type: type,
        calories: Math.round(a.calories || (a.kilojoules ? a.kilojoules * 1.1 : 0)), // estimate if missing
        hrZones: this.estimateHRZones(a.average_heartrate), // API doesn't provide splits for free tier easily
      };
    });
  },

  formatDuration(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${m}:${String(s).padStart(2, '0')}`;
  },

  calculatePace(seconds, meters) {
    if (!meters) return '0:00/km';
    const km = meters / 1000;
    const paceTotalSec = seconds / km;
    const m = Math.floor(paceTotalSec / 60);
    const s = Math.round(paceTotalSec % 60);
    return `${m}:${String(s).padStart(2, '0')}/km`;
  },

  /**
   * Estimates HR zones based on average heart rate if detailed stream data isn't available.
   * This is a fallback to maintain the dashboard UI.
   */
  estimateHRZones(avgHR) {
    if (!avgHR) return [100, 0, 0, 0, 0];
    // Very basic distribution based on avgHR relative to typical zones
    if (avgHR < 135) return [20, 70, 10, 0, 0];
    if (avgHR < 145) return [10, 60, 25, 5, 0];
    if (avgHR < 155) return [5, 20, 50, 20, 5];
    if (avgHR < 165) return [2, 10, 30, 45, 13];
    return [0, 5, 15, 40, 40];
  }
};
