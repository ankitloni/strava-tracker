import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import T from '../styles/theme';
import { Card, CustomTooltip, SectionLabel, StatCard } from './UI';
import { useStrava } from '../context/StravaContext';
import {
  estimateBestEfforts,
  fetchAppState,
  formatDuration,
  formatPaceFromSecPerKm,
  getRollingWeeklyKm,
  predictRiegelTime,
  saveAppState,
} from '../data/stravaAPI';
import { KEYS, load, save } from '../data/storage';
import { IconFlame, IconTarget } from './Icons';

const RACE_TARGETS = [
  { id: '5k', label: '5K', km: 5, color: T.green, idealWeeklyKm: 25 },
  { id: '10k', label: '10K', km: 10, color: T.blue, idealWeeklyKm: 40 },
  { id: 'hm', label: 'Half Marathon', km: 21.0975, color: T.amber, idealWeeklyKm: 55 },
  { id: 'fm', label: 'Marathon', km: 42.195, color: T.red, idealWeeklyKm: 75 },
];

const DEFAULT_HYROX_STATIONS = [
  { id: 'ski', name: '1. SkiErg (1000m)', sec: 260 },
  { id: 'push', name: '2. Sled Push (50m)', sec: 150 },
  { id: 'pull', name: '3. Sled Pull (50m)', sec: 210 },
  { id: 'burpee', name: '4. Burpee Broad Jump (80m)', sec: 280 },
  { id: 'row', name: '5. Row (1000m)', sec: 265 },
  { id: 'carry', name: '6. Farmers Carry (200m)', sec: 125 },
  { id: 'lunge', name: '7. Sandbag Lunges (100m)', sec: 255 },
  { id: 'wallball', name: '8. Wall Balls (100 reps)', sec: 290 },
  { id: 'roxzone', name: 'Roxzone (Total transitions)', sec: 300 },
];

function parseMinSec(str, fallbackSec) {
  const parts = String(str || '').trim().split(':');
  if (parts.length === 2) {
    const m = parseInt(parts[0], 10);
    const s = parseInt(parts[1], 10);
    if (Number.isFinite(m) && Number.isFinite(s) && m >= 0 && s >= 0 && s < 60) {
      return m * 60 + s;
    }
  }
  const num = parseInt(str, 10);
  return Number.isFinite(num) && num > 0 ? num : fallbackSec;
}

export default function RacePredictor() {
  const { activities } = useStrava();
  const [windowDays, setWindowDays] = useState(180);
  const [useManual, setUseManual] = useState(false);
  const [manual5kStr, setManual5kStr] = useState('24:00');
  const [fatiguePct, setFatiguePct] = useState(10); // % slower than 10K pace for compromised 8×1km runs
  const [stations, setStations] = useState(() => load(KEYS.HYROX_SPLITS) || DEFAULT_HYROX_STATIONS);

  useEffect(() => {
    save(KEYS.HYROX_SPLITS, stations);
  }, [stations]);

  const syncedSplitsRef = useRef(false);
  useEffect(() => {
    let active = true;
    fetchAppState()
      .then((state) => {
        if (active && Array.isArray(state?.hyroxSplits) && state.hyroxSplits.length > 0) {
          setStations(state.hyroxSplits);
          save(KEYS.HYROX_SPLITS, state.hyroxSplits);
        }
      })
      .catch(() => {})
      .finally(() => { syncedSplitsRef.current = true; });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!syncedSplitsRef.current) return;
    const t = setTimeout(() => {
      saveAppState({ hyroxSplits: stations }).catch(() => {});
    }, 450);
    return () => clearTimeout(t);
  }, [stations]);

  const { bestProjected5k, buckets } = useMemo(
    () => estimateBestEfforts(activities, windowDays || null),
    [activities, windowDays]
  );

  const rollingWeeklyKm = useMemo(() => getRollingWeeklyKm(activities, 4), [activities]);

  const baseline5kSec = useMemo(() => {
    if (useManual || !bestProjected5k) {
      return parseMinSec(manual5kStr, 24 * 60);
    }
    return bestProjected5k.projected5kSec;
  }, [useManual, bestProjected5k, manual5kStr]);

  const predictions = useMemo(() => {
    return RACE_TARGETS.map((r) => {
      // Mild mileage-readiness fatigue adjustment for longer races
      const readinessRatio = Math.min(1, rollingWeeklyKm / r.idealWeeklyKm);
      const riegelExp = r.km >= 21 ? 1.06 + (1 - readinessRatio) * 0.04 : 1.06;
      const totalSec = predictRiegelTime(5, baseline5kSec, r.km, riegelExp);
      const paceSec = totalSec / r.km;
      const confidence = r.km <= 10 ? (bestProjected5k ? 'High' : 'Manual') : readinessRatio >= 0.75 ? 'High' : readinessRatio >= 0.45 ? 'Medium' : 'Base-limited';
      return {
        ...r,
        totalSec,
        totalMin: Number((totalSec / 60).toFixed(1)),
        timeStr: formatDuration(totalSec),
        paceStr: formatPaceFromSecPerKm(paceSec),
        confidence,
      };
    });
  }, [baseline5kSec, rollingWeeklyKm, bestProjected5k]);

  const trainingPaces = useMemo(() => {
    const p5k = baseline5kSec / 5;
    return [
      { zone: 'Recovery', pace: `${formatPaceFromSecPerKm(p5k * 1.32)} – ${formatPaceFromSecPerKm(p5k * 1.42)}`, color: T.blue, purpose: 'Shakeout & easy days' },
      { zone: 'Easy / Aerobic (Z2)', pace: `${formatPaceFromSecPerKm(p5k * 1.2)} – ${formatPaceFromSecPerKm(p5k * 1.3)}`, color: T.green, purpose: 'Base mileage & Sunday long run' },
      { zone: 'Marathon Pace', pace: formatPaceFromSecPerKm(p5k * 1.11), color: T.purple, purpose: 'Sustained aerobic endurance' },
      { zone: 'Threshold / Tempo', pace: formatPaceFromSecPerKm(p5k * 1.045), color: T.amber, purpose: 'Comfortably hard 20–40 min' },
      { zone: 'VO2 Max Intervals', pace: formatPaceFromSecPerKm(p5k * 0.96), color: T.red, purpose: '400m–1km track repeats' },
    ];
  }, [baseline5kSec]);

  // HYROX Simulation
  const tenKPrediction = predictions.find((p) => p.id === '10k');
  const compromised1kSec = tenKPrediction ? (tenKPrediction.totalSec / 10) * (1 + fatiguePct / 100) : 320;
  const totalRunSec = compromised1kSec * 8;
  const totalStationSec = stations.reduce((sum, st) => sum + (Number(st.sec) || 0), 0);
  const totalHyroxSec = totalRunSec + totalStationSec;

  const hyroxChartData = [
    { name: '8×1km Run', min: Number((totalRunSec / 60).toFixed(1)) },
    ...stations.map((s) => ({
      name: s.id === 'roxzone' ? 'Roxzone' : s.name.replace(/^\d+\.\s*/, '').split('(')[0].trim(),
      min: Number(((s.sec || 0) / 60).toFixed(1)),
    })),
  ];

  const updateStation = (id, rawVal) => {
    const secs = Math.max(0, parseInt(rawVal, 10) || 0);
    setStations((prev) => prev.map((s) => (s.id === id ? { ...s, sec: secs } : s)));
  };

  return (
    <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="label-caps" style={{ color: T.amber, marginBottom: 6 }}>
            Real Strava-Driven Models
          </div>
          <h1 style={{ fontFamily: T.display, fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: T.text }}>
            Race & HYROX Projections
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="input-dark"
            style={{ fontSize: 12 }}
          >
            <option value={90}>Last 90 days</option>
            <option value={180}>Last 180 days</option>
            <option value={365}>Last 12 months</option>
            <option value={0}>All time</option>
          </select>

          <button
            onClick={() => setUseManual((m) => !m)}
            className="btn-secondary"
            style={{ fontSize: 12, borderColor: useManual ? T.amber : T.borderStrong, color: useManual ? T.amber : T.text }}
          >
            {useManual ? 'Using Manual 5K' : 'Override 5K'}
          </button>
        </div>
      </div>

      {/* Baseline Banner */}
      <Card style={{ padding: '16px 20px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: T.amberSoft, color: T.amber, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <IconTarget size={18} />
          </span>
          <div>
            <div className="label-caps" style={{ fontSize: 10, color: T.muted }}>
              {useManual || !bestProjected5k ? 'Manual Baseline (5K)' : 'Detected Best Qualifying Run'}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: T.text, marginTop: 2 }}>
              {useManual || !bestProjected5k ? (
                <span>Testing goal 5K of <strong className="mono">{formatDuration(baseline5kSec)}</strong> ({formatPaceFromSecPerKm(baseline5kSec / 5)})</span>
              ) : (
                <span>
                  {bestProjected5k.activity.name} —{' '}
                  <strong className="mono">{bestProjected5k.activity.distanceKm.toFixed(2)} km in {bestProjected5k.activity.duration}</strong>{' '}
                  <span style={{ color: T.muted }}>({bestProjected5k.activity.date})</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          {(useManual || !bestProjected5k) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="label-caps" style={{ fontSize: 10 }}>5K MM:SS</span>
              <input
                value={manual5kStr}
                onChange={(e) => setManual5kStr(e.target.value)}
                className="input-dark mono"
                style={{ width: 84, padding: '6px 10px', textAlign: 'center' }}
              />
            </div>
          )}
          <div style={{ textAlign: 'right' }}>
            <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>4-Wk Run Volume</div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 700, color: T.text }}>{rollingWeeklyKm} km/wk</div>
          </div>
        </div>
      </Card>

      {/* Race Prediction Cards */}
      <div className="kpi-grid">
        {predictions.map((p) => (
          <StatCard
            key={p.id}
            label={p.label}
            value={p.timeStr}
            sub={`${p.paceStr} · ${p.confidence}`}
            accent={p.color}
            icon={IconFlame}
          />
        ))}
      </div>

      {/* Curve + Training Paces */}
      <div className="dashboard-main-grid">
        <Card>
          <SectionLabel color={T.amber} subtitle="Riegel-formula finish time curve adjusted by 4-week mileage">
            Distance vs. Predicted Time
          </SectionLabel>
          <div style={{ height: 240, width: '100%' }}>
            <ResponsiveContainer>
              <AreaChart data={predictions} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="projGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={T.amber} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={T.amber} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }} axisLine={{ stroke: T.border }} tickLine={false} />
                <YAxis tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }} axisLine={false} tickLine={false} unit="m" width={48} />
                <Tooltip content={<CustomTooltip valueFormatter={(_, __, entry) => `${entry?.payload?.timeStr} (${entry?.payload?.paceStr})`} />} />
                <Area type="monotone" dataKey="totalMin" name="Predicted" stroke={T.amber} strokeWidth={2.5} fill="url(#projGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionLabel color={T.green} subtitle="Derived from your baseline 5K pace">
            Training Pace Zones
          </SectionLabel>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {trainingPaces.map((tp) => (
              <div
                key={tp.zone}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: T.surfaceElevated,
                  border: `1px solid ${T.border}`,
                  borderLeft: `3px solid ${tp.color}`,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{tp.zone}</div>
                  <div style={{ fontSize: 11, color: T.muted }}>{tp.purpose}</div>
                </div>
                <div className="mono" style={{ fontSize: 12, fontWeight: 700, color: tp.color, textAlign: 'right' }}>
                  {tp.pace}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Best Efforts Buckets */}
      {buckets.some((b) => b.activity) && (
        <Card>
          <SectionLabel color={T.blue} subtitle="Fastest recent Strava effort per distance range">
            Detected Qualifying Runs
          </SectionLabel>
          <div className="kpi-grid">
            {buckets.map((b) => (
              <div key={b.id} style={{ padding: 14, borderRadius: 10, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
                <div className="label-caps" style={{ fontSize: 10, color: T.muted }}>{b.label}</div>
                {b.activity ? (
                  <>
                    <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: T.text, marginTop: 6 }}>
                      {b.activity.pace}
                    </div>
                    <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 2 }}>
                      {b.activity.distanceKm.toFixed(2)} km · {b.activity.duration}
                    </div>
                    <div className="mono" style={{ fontSize: 10, color: T.muted, marginTop: 2 }}>
                      {b.activity.date}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: T.muted, marginTop: 8 }}>No run in window</div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Interactive HYROX Race Simulator */}
      <Card>
        <SectionLabel
          color={T.brand}
          subtitle="8×1km compromised runs + editable station & Roxzone splits (saved locally)"
          action={
            <div style={{ textAlign: 'right' }}>
              <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>Estimated HYROX Finish</div>
              <div className="mono" style={{ fontSize: 28, fontWeight: 800, color: T.brand, lineHeight: 1.05 }}>
                {formatDuration(totalHyroxSec)}
              </div>
            </div>
          }
        >
          HYROX Race Simulator
        </SectionLabel>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center', marginBottom: 18, padding: '12px 14px', borderRadius: 10, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
          <div style={{ flex: '1 1 240px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
              <span style={{ color: T.textSecondary }}>Compromised Run Fatigue vs 10K Pace</span>
              <span className="mono" style={{ fontWeight: 700, color: T.brand }}>+{fatiguePct}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="30"
              value={fatiguePct}
              onChange={(e) => setFatiguePct(Number(e.target.value))}
              style={{ width: '100%', accentColor: T.brand }}
            />
          </div>
          <div className="mono" style={{ fontSize: 12, color: T.textSecondary }}>
            Run 8×1km: <strong style={{ color: T.text }}>{formatDuration(totalRunSec)}</strong> ({formatPaceFromSecPerKm(compromised1kSec)})
          </div>
          <div className="mono" style={{ fontSize: 12, color: T.textSecondary }}>
            Stations + Rox: <strong style={{ color: T.text }}>{formatDuration(totalStationSec)}</strong>
          </div>
        </div>

        <div className="two-col-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {stations.map((s) => (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 12px',
                  borderRadius: 9,
                  background: T.surfaceElevated,
                  border: `1px solid ${T.border}`,
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 500, color: T.text }}>{s.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min="0"
                    step="5"
                    value={s.sec}
                    onChange={(e) => updateStation(s.id, e.target.value)}
                    className="input-dark mono"
                    style={{ width: 72, padding: '5px 8px', textAlign: 'right', fontSize: 12 }}
                  />
                  <span className="mono" style={{ fontSize: 11, color: T.muted, width: 42 }}>
                    {formatDuration(s.sec)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div style={{ height: 320, width: '100%' }}>
            <ResponsiveContainer>
              <BarChart data={hyroxChartData} layout="vertical" margin={{ top: 4, right: 16, left: 20, bottom: 4 }}>
                <CartesianGrid stroke={T.border} strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }} axisLine={{ stroke: T.border }} tickLine={false} unit="m" />
                <YAxis type="category" dataKey="name" tick={{ fill: T.textSecondary, fontSize: 11 }} axisLine={false} tickLine={false} width={96} />
                <Tooltip content={<CustomTooltip valueFormatter={(v) => `${v} min`} />} />
                <Bar dataKey="min" name="Duration" fill={T.brand} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Card>
    </div>
  );
}
