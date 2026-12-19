import React, { useEffect, useState } from 'react';
import T from '../styles/theme';
import { IconActivity } from './Icons';

export default function PasscodeGate({ children }) {
  const [state, setState] = useState('checking'); // 'checking' | 'open' | 'locked'
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status', { headers: { Accept: 'application/json' } })
      .then((res) => res.json())
      .then((data) => {
        if (!data?.required || data?.authenticated) setState('open');
        else setState('locked');
      })
      .catch(() => {
        // Never block local dev if auth endpoint is unreachable
        setState('open');
      });
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.muted, fontSize: 13 }}>
        Loading RUNNALYZE...
      </div>
    );
  }

  if (state === 'open') return children;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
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
          style={{ padding: '12px 14px', fontSize: 14 }}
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
