import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  disconnectStrava,
  fetchActivities,
  fetchActivityDetail,
  fetchActivityStreams,
  fetchAthlete,
  fetchAthleteZones,
  fetchStravaStatus,
  startStravaAuth,
} from '../data/stravaAPI';
import { KEYS, SEVEN_DAYS_MS, loadWithTTL } from '../data/storage';

const API_PREFIX = process.env.REACT_APP_API_BASE_URL || '/api';

const StravaContext = createContext(null);

export function StravaProvider({ children }) {
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [activities, setActivities] = useState(() => {
    const cached = loadWithTTL(KEYS.STRAVA_CACHE, SEVEN_DAYS_MS);
    return Array.isArray(cached?.data?.activities) ? cached.data.activities : [];
  });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    const cached = loadWithTTL(KEYS.STRAVA_CACHE, SEVEN_DAYS_MS);
    return cached?.data?.fetchedAt || null;
  });
  const [rateLimit, setRateLimit] = useState(null);
  const [proxyOffline, setProxyOffline] = useState(false);
  const [athleteZones, setAthleteZones] = useState(null);
  const [athleteProfile, setAthleteProfile] = useState(null);
  const [sseConnected, setSseConnected] = useState(false);

  const loadActivities = useCallback(async ({ refresh = false } = {}) => {
    if (refresh) setSyncing(true);
    else setLoading(true);
    setError(null);

    try {
      const result = await fetchActivities({ pages: 3, perPage: 200, refresh });
      setActivities(result.activities);
      setLastSyncedAt(result.fetchedAt);
      setRateLimit(result.rateLimit || null);
      setProxyOffline(false);
      if (refresh) {
        setNotice({ type: 'success', text: `Synced ${result.activities.length} activities from Strava.` });
      }
      return result.activities;
    } catch (err) {
      if (err.code === 'STRAVA_NOT_CONNECTED' || err.code === 'STRAVA_REAUTH_REQUIRED') {
        setStatus((prev) => (prev ? { ...prev, connected: false, athlete: null } : prev));
        setActivities([]);
        setLastSyncedAt(null);
      } else {
        setError(err.message || 'Unable to sync Strava activities.');
      }
      return [];
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const s = await fetchStravaStatus();
      setStatus(s);
      setProxyOffline(false);
      setRateLimit(s.cache?.rateLimit || null);
      return s;
    } catch (err) {
      setProxyOffline(true);
      setStatus(null);
      setError('Local API proxy is not reachable. Start the app with "npm start" (runs server on port 4000).');
      return null;
    } finally {
      setStatusLoading(false);
    }
  }, []);

  // Initial bootstrap + handle OAuth callback query string (?strava=connected|error)
  useEffect(() => {
    let active = true;

    async function init() {
      const params = new URLSearchParams(window.location.search);
      const stravaFlag = params.get('strava');
      const reason = params.get('reason');

      if (stravaFlag) {
        if (stravaFlag === 'connected') {
          setNotice({ type: 'success', text: 'Strava account connected via OAuth 2.0.' });
        } else if (stravaFlag === 'error') {
          setError(`Strava connection failed${reason ? `: ${reason}` : '.'}`);
        }
        // Clean callback params from URL bar
        params.delete('strava');
        params.delete('reason');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }

      const s = await refreshStatus();
      if (!active || !s?.connected) return;
      if (s.athlete) setAthleteProfile(s.athlete);
      await loadActivities({ refresh: stravaFlag === 'connected' });
      // Enrich athlete gear (shoes/bikes) + HR zones in parallel
      fetchAthlete()
        .then((ath) => {
          if (active && ath) setAthleteProfile(ath);
        })
        .catch(() => {});
      fetchAthleteZones()
        .then((zones) => {
          if (active && zones) setAthleteZones(zones);
        })
        .catch(() => {});
    }

    init();
    return () => {
      active = false;
    };
  }, [refreshStatus, loadActivities]);

  // Real-time Server-Sent Events subscription for instant Strava webhook pushes
  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`${API_PREFIX}/events`);

    es.addEventListener('connected', () => setSseConnected(true));
    es.addEventListener('strava:activity_event', (e) => {
      try {
        const data = JSON.parse(e.data || '{}');
        if (data.simulated) {
          setNotice({ type: 'success', text: 'Webhook live push verified! Connected clients receive instant updates.' });
          return;
        }
        setNotice({
          type: 'success',
          text: `Live Strava webhook (${data.aspectType || 'update'}) — syncing new data...`,
        });
        loadActivities({ refresh: true });
      } catch {
        // ignore malformed event
      }
    });
    es.addEventListener('strava:connected', () => {
      refreshStatus();
      loadActivities({ refresh: true });
    });
    es.addEventListener('strava:disconnected', () => {
      setActivities([]);
      setAthleteProfile(null);
      setAthleteZones(null);
      refreshStatus();
    });
    es.onerror = () => setSseConnected(false);

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [loadActivities, refreshStatus]);

  const connect = useCallback(async (force = false) => {
    setError(null);
    setNotice(null);
    try {
      await startStravaAuth(force);
    } catch (err) {
      setError(err.message || 'Could not start Strava OAuth flow.');
    }
  }, []);

  const disconnect = useCallback(async () => {
    setError(null);
    setNotice(null);
    setSyncing(true);
    try {
      const res = await disconnectStrava();
      setActivities([]);
      setLastSyncedAt(null);
      setRateLimit(null);
      setAthleteZones(null);
      await refreshStatus();
      if (res.warning) {
        setNotice({ type: 'warning', text: res.warning });
      } else {
        setNotice({ type: 'info', text: 'Strava disconnected and token revoked via /oauth/revoke.' });
      }
    } catch (err) {
      setError(err.message || 'Failed to disconnect Strava.');
    } finally {
      setSyncing(false);
    }
  }, [refreshStatus]);

  const getDetail = useCallback(async (id, refresh = false) => {
    return fetchActivityDetail(id, refresh);
  }, []);

  const getStreams = useCallback(async (id, refresh = false) => {
    return fetchActivityStreams(id, refresh);
  }, []);

  const clearBanner = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  return (
    <StravaContext.Provider
      value={{
        status,
        statusLoading,
        proxyOffline,
        sseConnected,
        activities,
        loading,
        syncing,
        error,
        notice,
        lastSyncedAt,
        rateLimit,
        athleteZones,
        athleteProfile,
        connect,
        disconnect,
        refresh: (force = true) => loadActivities({ refresh: force }),
        refreshStatus,
        fetchDetail: getDetail,
        fetchStreams: getStreams,
        clearBanner,
      }}
    >
      {children}
    </StravaContext.Provider>
  );
}

export function useStrava() {
  const ctx = useContext(StravaContext);
  if (!ctx) {
    throw new Error('useStrava must be used inside a StravaProvider');
  }
  return ctx;
}
