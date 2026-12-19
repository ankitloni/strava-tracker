import React from 'react';
import T from '../styles/theme';
import { useStrava } from '../context/StravaContext';
import { IconClose, IconLogOut, IconSync } from './Icons';

function formatSyncTime(ts) {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function StravaStatusBar() {
  const {
    status,
    statusLoading,
    proxyOffline,
    syncing,
    loading,
    error,
    notice,
    lastSyncedAt,
    rateLimit,
    connect,
    disconnect,
    refresh,
    clearBanner,
  } = useStrava();

  const athleteName = status?.athlete
    ? `${status.athlete.firstname} ${status.athlete.lastname}`.trim() || status.athlete.username
    : null;

  const isConnected = Boolean(status?.connected);
  const isConfigured = Boolean(status?.configured);

  let dotColor = T.amber;
  let badgeText = 'Checking...';

  if (!statusLoading) {
    if (proxyOffline) {
      dotColor = T.red;
      badgeText = 'Proxy offline';
    } else if (!isConfigured) {
      dotColor = T.amber;
      badgeText = 'Setup required';
    } else if (isConnected) {
      dotColor = T.green;
      badgeText = 'Connected';
    } else {
      dotColor = T.red;
      badgeText = 'Disconnected';
    }
  }

  return (
    <div style={{ marginBottom: 22 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          padding: '10px 16px',
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              background: `${dotColor}1A`,
              color: dotColor,
              border: `1px solid ${dotColor}38`,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: dotColor }} />
            {badgeText}
          </span>

          {isConnected && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: 13 }}>
              <span style={{ fontWeight: 600, color: T.text }}>
                {athleteName || 'Strava Athlete'}
              </span>
              {status?.athlete?.summit && (
                <span
                  className="mono"
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 999,
                    background: T.brandSoft,
                    color: T.brand,
                    border: `1px solid ${T.brand}44`,
                    letterSpacing: '0.06em',
                  }}
                >
                  PRO
                </span>
              )}
              <span className="mono" style={{ fontSize: 11, color: T.muted }}>
                Synced {formatSyncTime(lastSyncedAt)}
              </span>
              {rateLimit?.usage && rateLimit?.limit && (
                <span
                  className="mono"
                  style={{
                    fontSize: 10,
                    color: T.textSecondary,
                    background: T.surfaceElevated,
                    border: `1px solid ${T.border}`,
                    borderRadius: 6,
                    padding: '2px 7px',
                  }}
                  title="Strava API usage (15-min, daily)"
                >
                  API {rateLimit.usage} / {rateLimit.limit}
                </span>
              )}
            </div>
          )}

          {!statusLoading && !proxyOffline && !isConfigured && (
            <span style={{ fontSize: 12, color: T.textSecondary }}>
              Add <code className="mono" style={{ color: T.amber }}>{(status?.missingConfig || ['STRAVA_CLIENT_ID', 'STRAVA_CLIENT_SECRET']).join(', ')}</code> to <code className="mono">.env</code> and restart.
            </span>
          )}

          {!statusLoading && !proxyOffline && isConfigured && !isConnected && (
            <span style={{ fontSize: 12, color: T.textSecondary }}>
              Authorize your subscribed Strava account via OAuth 2.0 (7-day cache cap enforced).
            </span>
          )}

          {!statusLoading && proxyOffline && (
            <span style={{ fontSize: 12, color: T.red }}>
              Start the app with <code className="mono">npm start</code> so the proxy runs on port 4000.
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isConnected ? (
            <>
              <button
                onClick={() => refresh(true)}
                disabled={syncing || loading}
                className="btn-secondary"
                style={{ padding: '7px 12px', fontSize: 12 }}
              >
                <IconSync size={13} className={syncing || loading ? 'spin' : ''} />
                {syncing ? 'Syncing...' : 'Sync'}
              </button>
              <button
                onClick={() => disconnect()}
                disabled={syncing}
                className="btn-danger"
                style={{ padding: '7px 12px', fontSize: 12 }}
                title="Disconnect and revoke token via /oauth/revoke"
              >
                <IconLogOut size={13} />
                Disconnect
              </button>
            </>
          ) : (
            <button
              onClick={() => connect(false)}
              disabled={!isConfigured || proxyOffline || statusLoading}
              className="btn-primary"
              style={{ padding: '7px 14px', fontSize: 12 }}
            >
              Connect Strava
            </button>
          )}
        </div>
      </div>

      {(error || notice) && (
        <div
          className="fade-up"
          style={{
            marginTop: 10,
            padding: '10px 14px',
            borderRadius: 10,
            border: `1px solid ${error ? `${T.red}44` : notice?.type === 'warning' ? `${T.amber}44` : `${T.green}44`}`,
            background: error ? T.redSoft : notice?.type === 'warning' ? T.amberSoft : T.greenSoft,
            color: error ? T.red : notice?.type === 'warning' ? T.amber : T.green,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          <span>{error || notice?.text}</span>
          <button
            onClick={clearBanner}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex' }}
          >
            <IconClose size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
