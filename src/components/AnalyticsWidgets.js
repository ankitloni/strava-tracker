import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import T from '../styles/theme';
import { Card, CustomTooltip, ProgressBar, SectionLabel, Tag } from './UI';
import {
  buildConsistencyHeatmap,
  computeGearMileage,
  computePersonalRecords,
  computeTrainingLoadSeries,
  estimateActivityLoad,
} from '../data/analytics';
import { useStrava } from '../context/StravaContext';
import { KEYS, load, save } from '../data/storage';
import {
  fetchAppState,
  fetchWebhookSubscriptions,
  registerWebhookSubscription,
  saveAppState,
  triggerTestWebhook,
} from '../data/stravaAPI';
import { IconCheck, IconFlame, IconSync } from './Icons';

// ─── 1. Training Load, Fitness / Fatigue / Form & ACWR ──────────────────────
export function TrainingLoadPanel({ activities }) {
  const [rangeDays, setRangeDays] = useState(90);
  const { series, current } = useMemo(
    () => computeTrainingLoadSeries(activities, rangeDays),
    [activities, rangeDays]
  );

  return (
    <Card>
      <SectionLabel
        color={T.blue}
        subtitle="42d Fitness (CTL) · 7d Fatigue (ATL) · Form (TSB) · Acute:Chronic Ratio (ACWR)"
        action={
          <div style={{ display: 'flex', gap: 6 }}>
            {[30, 60, 90].map((d) => (
              <button
                key={d}
                onClick={() => setRangeDays(d)}
                className="mono"
                style={{
                  padding: '4px 9px',
                  borderRadius: 7,
                  fontSize: 11,
                  cursor: 'pointer',
                  border: `1px solid ${rangeDays === d ? T.blue : T.border}`,
                  background: rangeDays === d ? T.blueSoft : T.surfaceElevated,
                  color: rangeDays === d ? T.blue : T.textSecondary,
                }}
              >
                {d}d
              </button>
            ))}
          </div>
        }
      >
        Training Load & ACWR Readiness
      </SectionLabel>

      {/* Top Metrics Strip */}
      <div className="kpi-grid" style={{ marginBottom: 18 }}>
        <div style={{ padding: 14, borderRadius: 12, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
          <div className="label-caps" style={{ fontSize: 10, color: T.blue }}>Fitness (CTL)</div>
          <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: T.text, marginTop: 4 }}>{current.ctl}</div>
          <div className="mono" style={{ fontSize: 10, color: T.muted }}>Chronic 42-day avg</div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
          <div className="label-caps" style={{ fontSize: 10, color: T.amber }}>Fatigue (ATL)</div>
          <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: T.text, marginTop: 4 }}>{current.atl}</div>
          <div className="mono" style={{ fontSize: 10, color: T.muted }}>Acute 7-day avg</div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
          <div className="label-caps" style={{ fontSize: 10, color: current.tsb >= 0 ? T.green : T.red }}>Form (TSB)</div>
          <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: current.tsb >= 0 ? T.green : T.red, marginTop: 4 }}>
            {current.tsb > 0 ? `+${current.tsb}` : current.tsb}
          </div>
          <div className="mono" style={{ fontSize: 10, color: T.muted }}>
            {current.tsb >= 5 ? 'Fresh / Race-ready' : current.tsb >= -10 ? 'Optimal build' : 'Accumulated fatigue'}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: `${current.acwrStatus.color}14`, border: `1px solid ${current.acwrStatus.color}44` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="label-caps" style={{ fontSize: 10, color: current.acwrStatus.color }}>ACWR</span>
            <Tag label={current.acwrStatus.label} color={current.acwrStatus.color} bg={`${current.acwrStatus.color}22`} />
          </div>
          <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: T.text, marginTop: 4 }}>
            {current.acwr > 0 ? current.acwr.toFixed(2) : '—'}
          </div>
          <div className="mono" style={{ fontSize: 10, color: T.textSecondary }}>
            7d: {current.acuteKm}km · 28d avg: {current.chronicWeeklyKm}km/wk
          </div>
        </div>
      </div>

      <div style={{ fontSize: 12, color: T.textSecondary, marginBottom: 14 }}>
        {current.acwrStatus.desc}
      </div>

      <div style={{ height: 240, width: '100%' }}>
        <ResponsiveContainer>
          <ComposedChart data={series} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }}
              axisLine={{ stroke: T.border }}
              tickLine={false}
              interval={Math.max(4, Math.floor(series.length / 8))}
            />
            <YAxis
              tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }}
              axisLine={false}
              tickLine={false}
              width={44}
            />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="load" name="Daily Load" fill="rgba(148, 163, 184, 0.2)" radius={[3, 3, 0, 0]} />
            <Line type="monotone" dataKey="ctl" name="Fitness (CTL)" stroke={T.blue} strokeWidth={2.3} dot={false} />
            <Line type="monotone" dataKey="atl" name="Fatigue (ATL)" stroke={T.amber} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="tsb" name="Form (TSB)" stroke={T.green} strokeWidth={1.6} strokeDasharray="4 4" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ─── 2. Yearly Consistency Heatmap (Strava + Gym Logs) ───────────────────────
const HEAT_COLORS = ['#161c26', '#164e3f', '#107e5d', '#10b981', '#fc4c02'];

export function ConsistencyHeatmap({ activities }) {
  const gymLogsKey = JSON.stringify(load(KEYS.GYM_LOGS) || {});
  const { weeks, activeDays, longestStreak, currentStreak } = useMemo(
    () => buildConsistencyHeatmap(activities, JSON.parse(gymLogsKey)),
    [activities, gymLogsKey]
  );

  return (
    <Card>
      <SectionLabel
        color={T.green}
        subtitle="Last 52 weeks combining Strava activities and completed Gym workouts"
        action={
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="mono">
            <span style={{ fontSize: 11, color: T.textSecondary }}><strong style={{ color: T.text }}>{activeDays}</strong> active days</span>
            <span style={{ fontSize: 11, color: T.textSecondary }}><strong style={{ color: T.green }}>{currentStreak}d</strong> streak</span>
            <span style={{ fontSize: 11, color: T.textSecondary }}><strong style={{ color: T.brand }}>{longestStreak}d</strong> best</span>
          </div>
        }
      >
        Consistency Heatmap
      </SectionLabel>

      <div className="table-scroll" style={{ paddingBottom: 6, display: 'block' }}>
        <div style={{ display: 'inline-flex', gap: 3, minWidth: 'fit-content' }}>
          {weeks.map((week, wIdx) => (
            <div key={wIdx} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {week.map((cell) => (
                <div
                  key={cell.dateKey}
                  title={
                    cell.isFuture
                      ? cell.dateKey
                      : `${cell.dateKey}: ${cell.km} km (${cell.stravaCount} Strava, ${cell.gymCount} gym)`
                  }
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 2.5,
                    background: cell.isFuture ? 'transparent' : HEAT_COLORS[cell.level],
                    border: cell.isFuture ? 'none' : `1px solid rgba(255,255,255,0.03)`,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: 10, fontSize: 10, color: T.muted }} className="mono">
        <span>Less</span>
        {HEAT_COLORS.map((c, i) => (
          <span key={i} style={{ width: 10, height: 10, borderRadius: 2, background: c }} />
        ))}
        <span>More</span>
      </div>
    </Card>
  );
}

// ─── 3. Gear & Shoe Mileage Tracker ──────────────────────────────────────────
export function GearMileagePanel({ activities, athleteProfile }) {
  const [limits, setLimits] = useState(() => load(KEYS.SHOE_LIMITS) || {});
  const [editingId, setEditingId] = useState(null);
  const [limitInput, setLimitInput] = useState('');

  useEffect(() => {
    let active = true;
    fetchAppState()
      .then((state) => {
        if (active && state?.shoeLimits && typeof state.shoeLimits === 'object') {
          setLimits(state.shoeLimits);
          save(KEYS.SHOE_LIMITS, state.shoeLimits);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const gearList = useMemo(
    () => computeGearMileage(activities, athleteProfile, limits),
    [activities, athleteProfile, limits]
  );

  const saveLimit = (id) => {
    const val = parseInt(limitInput, 10);
    if (Number.isFinite(val) && val > 0) {
      const next = { ...limits, [id]: val };
      setLimits(next);
      save(KEYS.SHOE_LIMITS, next);
      saveAppState({ shoeLimits: next }).catch(() => {});
    }
    setEditingId(null);
  };

  return (
    <Card>
      <SectionLabel
        color={T.purple}
        subtitle="Lifetime distance pulled from Strava Gear (editable retirement thresholds)"
      >
        Gear & Shoe Mileage
      </SectionLabel>

      {gearList.length === 0 ? (
        <div style={{ padding: '24px 12px', textAlign: 'center', color: T.muted, fontSize: 13 }}>
          No shoes or bikes found yet. Add gear in Strava (Settings → My Gear) and click Sync.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {gearList.map((g) => {
            const barColor = g.pct >= 90 ? T.red : g.pct >= 70 ? T.amber : T.green;
            return (
              <div
                key={g.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: T.surfaceElevated,
                  border: `1px solid ${T.border}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{g.name}</span>
                    {g.primary && <Tag label="Primary" color={T.brand} bg={T.brandSoft} />}
                    {g.retired && <Tag label="Retired" color={T.muted} bg="rgba(100,116,139,0.16)" />}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {editingId === g.id ? (
                      <>
                        <input
                          type="number"
                          value={limitInput}
                          onChange={(e) => setLimitInput(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveLimit(g.id); }}
                          className="input-dark mono"
                          style={{ width: 72, padding: '3px 6px', fontSize: 11 }}
                          autoFocus
                        />
                        <button onClick={() => saveLimit(g.id)} className="btn-primary" style={{ padding: '3px 8px', fontSize: 10 }}>
                          Save
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => { setLimitInput(String(g.limitKm)); setEditingId(g.id); }}
                        className="mono"
                        style={{ background: 'transparent', border: 'none', color: T.muted, fontSize: 11, cursor: 'pointer' }}
                        title="Edit retirement km limit"
                      >
                        {g.distanceKm} / {g.limitKm} km
                      </button>
                    )}
                  </div>
                </div>
                <ProgressBar value={g.distanceKm} max={g.limitKm} color={barColor} height={6} />
                <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: T.muted, marginTop: 6 }}>
                  <span>{g.pct}% worn · {g.remainingKm} km left</span>
                  <span>{g.recentActivityCount} synced runs{g.lastUsed ? ` · last ${g.lastUsed}` : ''}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ─── 4. Personal Records Panel ───────────────────────────────────────────────
export function PersonalRecordsPanel({ activities, onSelectActivity }) {
  const prs = useMemo(() => computePersonalRecords(activities), [activities]);
  if (!prs) return null;

  const cards = [
    { label: 'Longest Run', value: `${prs.longestRun.distanceKm.toFixed(2)} km`, sub: `${prs.longestRun.name} (${prs.longestRun.date})`, color: T.blue, activity: prs.longestRun },
    prs.fastestRun && { label: 'Fastest Pace (3K+)', value: prs.fastestRun.pace, sub: `${prs.fastestRun.distanceKm.toFixed(2)} km (${prs.fastestRun.date})`, color: T.green, activity: prs.fastestRun },
    { label: 'Biggest Climb', value: `${prs.maxElevRun.elevation} m`, sub: `${prs.maxElevRun.name} (${prs.maxElevRun.date})`, color: T.amber, activity: prs.maxElevRun },
    prs.biggestWeek && { label: 'Biggest Week', value: `${prs.biggestWeek.km} km`, sub: `Week of ${prs.biggestWeek.weekStart}`, color: T.brand, activity: null },
    { label: 'Peak Load Session', value: `${estimateActivityLoad(prs.highestLoad)} pts`, sub: `${prs.highestLoad.name} (${prs.highestLoad.date})`, color: T.red, activity: prs.highestLoad },
  ].filter(Boolean);

  return (
    <Card>
      <SectionLabel color={T.amber} subtitle="Auto-detected across your synced Strava history">
        Personal Records & Highlights
      </SectionLabel>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 10 }}>
        {cards.map((c) => (
          <div
            key={c.label}
            onClick={() => c.activity && onSelectActivity && onSelectActivity(c.activity)}
            className={c.activity ? 'row-interactive' : undefined}
            style={{
              padding: 13,
              borderRadius: 11,
              background: T.surfaceElevated,
              border: `1px solid ${T.border}`,
              borderTop: `2px solid ${c.color}`,
              cursor: c.activity ? 'pointer' : 'default',
            }}
          >
            <div className="label-caps" style={{ fontSize: 9, color: c.color }}>{c.label}</div>
            <div className="tabular" style={{ fontFamily: T.display, fontSize: 21, fontWeight: 800, color: T.text, marginTop: 4 }}>
              {c.value}
            </div>
            <div style={{ fontSize: 11, color: T.muted, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {c.sub}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ─── 5. Webhooks, Phone LAN Access & Desktop EXE Panel ───────────────────────
export function ConnectivityPanel() {
  const { status, sseConnected } = useStrava();
  const [subs, setSubs] = useState(null);
  const [callbackUrl, setCallbackUrl] = useState(status?.webhook?.callbackUrl || '');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadSubs = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const data = await fetchWebhookSubscriptions();
      setSubs(data);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await registerWebhookSubscription(callbackUrl);
      setMsg({ type: 'success', text: 'Webhook subscription registered with Strava!' });
      await loadSubs();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const handleTestPush = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await triggerTestWebhook();
      setMsg({ type: 'success', text: `Test push sent to ${res.clientsNotified} open client(s).` });
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const lanUrls = status?.lanUrls || [];

  return (
    <div className="two-col-grid">
      <Card>
        <SectionLabel
          color={sseConnected ? T.green : T.amber}
          subtitle="Instant activity push from Strava → server webhook → live SSE update"
          action={<Tag label={sseConnected ? 'SSE Live' : 'Reconnecting'} color={sseConnected ? T.green : T.amber} bg={sseConnected ? T.greenSoft : T.amberSoft} />}
        >
          Strava Webhooks & Push
        </SectionLabel>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, color: T.textSecondary, lineHeight: 1.55 }}>
            Your server exposes <code className="mono" style={{ color: T.text }}>/api/strava/webhook</code> (handshake + activity events). To receive live Strava pushes on your PC, run a free HTTPS tunnel (e.g. <code className="mono">cloudflared tunnel --url http://localhost:4000</code>) and paste <code className="mono">https://&lt;tunnel&gt;/api/strava/webhook</code> below.
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              value={callbackUrl}
              onChange={(e) => setCallbackUrl(e.target.value)}
              placeholder="https://your-tunnel.trycloudflare.com/api/strava/webhook"
              className="input-dark mono"
              style={{ flex: '1 1 220px', fontSize: 11 }}
            />
            <button onClick={handleRegister} disabled={busy || !callbackUrl} className="btn-primary" style={{ fontSize: 12 }}>
              Register
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={loadSubs} disabled={busy} className="btn-secondary" style={{ fontSize: 12 }}>
              <IconSync size={13} className={busy ? 'spin' : ''} /> Check Subscriptions
            </button>
            <button onClick={handleTestPush} disabled={busy} className="btn-secondary" style={{ fontSize: 12 }}>
              <IconFlame size={13} /> Test Instant Push
            </button>
          </div>

          {msg && (
            <div style={{ fontSize: 12, color: msg.type === 'error' ? T.red : T.green, padding: '8px 10px', borderRadius: 8, background: msg.type === 'error' ? T.redSoft : T.greenSoft }}>
              {msg.text}
            </div>
          )}

          {subs && (
            <div className="mono" style={{ fontSize: 11, color: T.textSecondary, padding: 10, borderRadius: 8, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
              Active Strava subscriptions: <strong style={{ color: T.text }}>{subs.subscriptions?.length || 0}</strong>
              {subs.subscriptions?.map((s) => (
                <div key={s.id} style={{ marginTop: 4, color: T.green }}>
                  #{s.id} → {s.callback_url}
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card>
        <SectionLabel
          color={T.brand}
          subtitle="Open RUNNALYZE on your phone or build the Windows desktop .exe"
        >
          Phone Access & Desktop EXE
        </SectionLabel>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ padding: 12, borderRadius: 10, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
            <div className="label-caps" style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>
              Same Wi-Fi Phone URL (after npm run build)
            </div>
            {lanUrls.length > 0 ? (
              lanUrls.map((u) => (
                <div key={u} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                  <code className="mono" style={{ fontSize: 13, color: T.blue, fontWeight: 600 }}>{u}</code>
                  <button
                    onClick={() => navigator.clipboard?.writeText(u)}
                    className="btn-secondary"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                  >
                    <IconCheck size={12} /> Copy
                  </button>
                </div>
              ))
            ) : (
              <div className="mono" style={{ fontSize: 12, color: T.muted }}>Start server to detect LAN IP</div>
            )}
            <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>
              Open that URL on your phone → browser menu → <strong>Add to Home Screen</strong> (installable PWA!).
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 10, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
            <div className="label-caps" style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>
              Build Windows Desktop .exe
            </div>
            <pre className="mono" style={{ fontSize: 11, color: T.textSecondary, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
{`npm install --save-dev electron electron-builder
npm run build:exe`}
            </pre>
            <div style={{ fontSize: 11, color: T.muted, marginTop: 6 }}>
              Or double-click <code className="mono" style={{ color: T.text }}>RUNNALYZE.bat</code> to launch immediately.
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
