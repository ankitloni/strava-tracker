import React, { useCallback, useEffect, useState } from 'react';
import T from '../styles/theme';
import { IconActivity } from './Icons';

export default function PasscodeGate({ children }) {
  const [state, setState] = useState('checking'); // 'checking' | 'open' | 'locked' | 'error'
  const [slowNotice, setSlowNotice] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const checkAuth = useCallback(() => {
    setState('checking');
    setSlowNotice(false);
    setError(null);

    let cancelled = false;
    const slowTimer = setTimeout(() => {
      if (!cancelled) setSlowNotice(true);
    }, 4000);
    const controller = new AbortController();
    let timedOut = false;
    const abortTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 45000);

    fetch('/api/auth/status', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!data?.required || data?.authenticated) setState('open');
        else setState('locked');
      })
      .catch((err) => {
        if (cancelled && !timedOut) return;
        setError(
          timedOut
            ? 'Server is still waking up or unreachable. Tap Retry in a few seconds.'
            : `Unable to reach server (${err?.message || 'network error'}).`
        );
        setState('error');
      })
      .finally(() => {
        clearTimeout(slowTimer);
        clearTimeout(abortTimer);
      });

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
      clearTimeout(abortTimer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    return checkAuth();
  }, [checkAuth]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ passcode }),
      });
      if (res.ok) {
        setState('open');
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Incorrect passcode.');
      }
    } catch {
      setError('Unable to reach server.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'checking') {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, textAlign: 'center', color: T.muted, fontSize: 13 }}>
        <div style={{ color: T.text, fontWeight: 600 }}>Loading RUNNALYZE...</div>
        {slowNotice && (
          <div style={{ maxWidth: 320, fontSize: 12, lineHeight: 1.5, color: T.textSecondary }}>
            Waking up the cloud server on Render — on the free plan this usually takes 30–50 seconds after idle time.
          </div>
        )}
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
        <div style={{ fontFamily: T.display, fontSize: 18, fontWeight: 700, color: T.text }}>
          Could not connect to RUNNALYZE
        </div>
        <div style={{ maxWidth: 340, fontSize: 13, color: T.textSecondary, lineHeight: 1.5 }}>
          {error}
        </div>
        <button onClick={checkAuth} className="btn-primary">
          Retry
        </button>
      </div>
    );
  }

  if (state === 'open') return children;

  return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <form
        onSubmit={handleSubmit}
        style={{
          width: 360,
          maxWidth: '100%',
          background: T.surface,
          border: `1px solid ${T.borderStrong}`,
          borderRadius: 18,
          padding: 28,
          boxShadow: T.shadowLg,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 38, height: 38, borderRadius: 11, background: `linear-gradient(135deg, ${T.brand}, #ff7847)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconActivity size={20} color="#fff" strokeWidth={2.5} />
          </div>
          <div>
            <div style={{ fontFamily: T.display, fontSize: 20, fontWeight: 800, color: T.text, letterSpacing: '-0.02em' }}>
              RUNN<span style={{ color: T.brand }}>ALYZE</span>
            </div>
            <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>Private Cloud Dashboard</div>
          </div>
        </div>

        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="Enter passcode"
          className="input-dark"
          style={{ padding: '12px 14px', fontSize: 16 }}
          autoFocus
        />

        {error && (
          <div style={{ fontSize: 12, color: T.red, padding: '8px 10px', borderRadius: 8, background: T.redSoft }}>
            {error}
          </div>
        )}

        <button type="submit" disabled={busy || !passcode.trim()} className="btn-primary" style={{ padding: '12px 16px' }}>
          {busy ? 'Unlocking...' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}
