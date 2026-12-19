import React, { useState, useEffect, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  CartesianGrid,
} from 'recharts';
import T from '../styles/theme';
import { useStrava } from '../context/StravaContext';
import { formatPaceFromSecPerKm, normalizeActivity } from '../data/stravaAPI';
import { processActivityStreams } from '../data/analytics';
import RouteMap from './RouteMap';
import { IconClose, IconExternal, IconSync } from './Icons';

export function getTypeStyle(type) {
  switch (type) {
    case 'Easy':
      return { color: T.green, bg: T.greenSoft };
    case 'Tempo':
      return { color: T.amber, bg: T.amberSoft };
    case 'Long':
      return { color: T.blue, bg: T.blueSoft };
    case 'HYROX':
      return { color: T.brand, bg: T.brandSoft };
    case 'Gym':
      return { color: T.purple, bg: T.purpleSoft };
    default:
      return { color: T.textSecondary, bg: 'rgba(148, 163, 184, 0.12)' };
  }
}

export function Tag({ label, color, bg }) {
  const auto = getTypeStyle(label);
  const fg = color || auto.color;
  const fill = bg || auto.bg;
  return (
    <span
      className="mono"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: 999,
        fontSize: 10,
        fontWeight: 600,
        letterSpacing: '0.05em',
        textTransform: 'uppercase',
        color: fg,
        background: fill,
        border: `1px solid ${fg}33`,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

export function Card({ children, style, hover = false, ...props }) {
  return (
    <div
      className={hover ? 'card-hover' : undefined}
      style={{
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: T.radiusLg,
        padding: 'var(--space-card)',
        minWidth: 0,
        maxWidth: '100%',
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children, color = T.brand, subtitle, action }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
        marginBottom: 18,
        flexWrap: 'wrap',
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: color,
              boxShadow: `0 0 10px ${color}88`,
              flexShrink: 0,
            }}
          />
          <h2
            style={{
              fontFamily: T.display,
              fontSize: 15,
              fontWeight: 700,
              color: T.text,
              letterSpacing: '-0.01em',
            }}
          >
            {children}
          </h2>
        </div>
        {subtitle && (
          <div style={{ fontSize: 12, color: T.muted, marginTop: 4, paddingLeft: 18 }}>
            {subtitle}
          </div>
        )}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, unit, sub, delta, accent = T.blue, icon: Icon, progress }) {
  return (
    <Card hover style={{ padding: 20, position: 'relative', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: `linear-gradient(90deg, ${accent}, transparent)`,
          opacity: 0.75,
        }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <span className="label-caps" style={{ color: T.textSecondary, fontSize: 10 }}>
          {label}
        </span>
        {Icon && (
          <span
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: `${accent}1A`,
              color: accent,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon size={15} />
          </span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
        <span
          className="tabular"
          style={{
            fontFamily: T.display,
            fontSize: 'var(--kpi-size)',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            lineHeight: 1.05,
            color: T.text,
          }}
        >
          {value}
        </span>
        {unit && (
          <span style={{ fontSize: 13, fontWeight: 600, color: T.muted }}>
            {unit}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 10, minHeight: 18 }}>
        {sub && (
          <span style={{ fontSize: 12, color: T.muted }}>
            {sub}
          </span>
        )}
        {delta && delta.value !== null && delta.value !== undefined && (
          <span
            className="mono"
            style={{
              fontSize: 11,
              fontWeight: 600,
              padding: '2px 7px',
              borderRadius: 999,
              color: delta.positive ? T.green : T.red,
              background: delta.positive ? T.greenSoft : T.redSoft,
            }}
          >
            {delta.positive ? '↑' : '↓'} {Math.abs(delta.value)}%
          </span>
        )}
      </div>

      {typeof progress === 'number' && (
        <div style={{ marginTop: 12 }}>
          <div style={{ height: 5, borderRadius: 999, background: T.surfaceElevated, overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.max(0, Math.min(100, progress))}%`,
                height: '100%',
                borderRadius: 999,
                background: accent,
                transition: 'width 0.35s ease',
              }}
            />
          </div>
        </div>
      )}
    </Card>
  );
}

export function ProgressBar({ value, max, color = T.brand, height = 7 }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div style={{ height, borderRadius: 999, background: T.surfaceElevated, overflow: 'hidden', width: '100%' }}>
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: 999,
          background: color,
          transition: 'width 0.3s ease',
        }}
      />
    </div>
  );
}

export function FilterPills({ options, value, onChange }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            style={{
              padding: '6px 12px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: active ? 600 : 500,
              cursor: 'pointer',
              border: `1px solid ${active ? (opt.color || T.brand) : T.border}`,
              background: active ? `${opt.color || T.brand}22` : T.surfaceElevated,
              color: active ? (opt.color || T.text) : T.textSecondary,
              transition: 'all 0.14s ease',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <Card style={{ padding: '48px 28px', textAlign: 'center' }}>
      {Icon && (
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: T.surfaceElevated,
            border: `1px solid ${T.borderStrong}`,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: T.brand,
            marginBottom: 16,
          }}
        >
          <Icon size={22} />
        </div>
      )}
      <div style={{ fontFamily: T.display, fontSize: 18, fontWeight: 700, color: T.text, marginBottom: 8 }}>
        {title}
      </div>
      {description && (
        <div style={{ fontSize: 13, color: T.textSecondary, maxWidth: 440, margin: '0 auto 20px', lineHeight: 1.55 }}>
          {description}
        </div>
      )}
      {action}
    </Card>
  );
}

export function CustomTooltip({ active, payload, label, valueFormatter }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div
      style={{
        background: '#0d1218',
        border: `1px solid ${T.borderStrong}`,
        borderRadius: 10,
        padding: '10px 14px',
        boxShadow: T.shadow,
      }}
    >
      {label !== undefined && (
        <div className="label-caps" style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>
          {label}
        </div>
      )}
      {payload.map((entry, idx) => (
        <div
          key={idx}
          className="mono"
          style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.text, marginTop: idx > 0 ? 3 : 0 }}
        >
          <span style={{ width: 8, height: 8, borderRadius: 2, background: entry.color || T.brand }} />
          <span style={{ color: T.textSecondary }}>{entry.name}:</span>
          <span style={{ fontWeight: 600 }}>
            {valueFormatter ? valueFormatter(entry.value, entry.name, entry) : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ActivityModal({ activity, onClose }) {
  const { fetchDetail, fetchStreams, athleteZones } = useStrava();
  const [details, setDetails] = useState(null);
  const [rawStreams, setRawStreams] = useState(null);
  const [streamTab, setStreamTab] = useState('hr'); // 'hr' | 'pace' | 'elev' | 'cadence'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const normalized = activity ? normalizeActivity(activity) : null;

  const loadDetail = async (refresh = false) => {
    if (!normalized?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [data, st] = await Promise.all([
        fetchDetail(normalized.id, refresh),
        fetchStreams(normalized.id, refresh).catch(() => null),
      ]);
      setDetails(data);
      setRawStreams(st);
    } catch (err) {
      setError(err.message || 'Unable to load Strava splits and telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!normalized?.id) return;
    let active = true;
    setLoading(true);
    setError(null);
    setDetails(null);
    setRawStreams(null);
    Promise.all([
      fetchDetail(normalized.id, false),
      fetchStreams(normalized.id, false).catch(() => null),
    ])
      .then(([data, st]) => {
        if (active) {
          setDetails(data);
          setRawStreams(st);
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load Strava splits and telemetry.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [normalized?.id, fetchDetail, fetchStreams]);

  useEffect(() => {
    if (!activity) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activity, onClose]);

  const splitChartData = useMemo(() => {
    const splits = details?.splits_metric || [];
    if (splits.length === 0) return [];
    return splits
      .filter((s) => s.average_speed > 0 && s.distance > 100)
      .map((s) => {
        const secPerKm = 1000 / s.average_speed;
        return {
          split: `KM ${s.split}`,
          paceMin: Number((secPerKm / 60).toFixed(2)),
          paceSec: secPerKm,
          paceLabel: formatPaceFromSecPerKm(secPerKm),
          hr: s.average_heartrate ? Math.round(s.average_heartrate) : null,
          elev: Math.round(s.elevation_difference || 0),
        };
      });
  }, [details]);

  const fastestPaceSec = useMemo(() => {
    if (splitChartData.length === 0) return null;
    return Math.min(...splitChartData.map((s) => s.paceSec));
  }, [splitChartData]);

  const processedStreams = useMemo(
    () => processActivityStreams(rawStreams, athleteZones),
    [rawStreams, athleteZones]
  );

  const routePolyline =
    details?.map?.polyline || details?.map?.summary_polyline || normalized?.summaryPolyline || null;

  if (!normalized) return null;

  const formatSplitPace = (mPerS) => {
    if (!mPerS) return '—';
    return formatPaceFromSecPerKm(1000 / mPerS);
  };

  const renderMetric = (label, value, unit) => (
    <div
      style={{
        padding: '12px 14px',
        background: T.surfaceElevated,
        border: `1px solid ${T.border}`,
        borderRadius: 10,
      }}
    >
      <div className="label-caps" style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>
        {label}
      </div>
      <div className="tabular" style={{ fontSize: 19, fontWeight: 700, color: T.text }}>
        {value}
        {unit && <span style={{ fontSize: 11, color: T.muted, marginLeft: 4, fontWeight: 500 }}>{unit}</span>}
      </div>
    </div>
  );

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 8, 12, 0.78)',
        backdropFilter: 'blur(6px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="fade-up"
        style={{
          width: 820,
          maxWidth: '100%',
          maxHeight: '90dvh',
          background: T.surface,
          border: `1px solid ${T.borderStrong}`,
          borderRadius: 18,
          boxShadow: T.shadowLg,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: `1px solid ${T.border}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            background: '#0d1218',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Tag label={normalized.type} />
            <span className="mono" style={{ fontSize: 12, color: T.muted }}>
              {normalized.date} · {normalized.sportType}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <a
              href={`https://www.strava.com/activities/${normalized.id}`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
              style={{ padding: '6px 10px', fontSize: 12, textDecoration: 'none' }}
            >
              Strava <IconExternal size={13} />
            </a>
            <button
              onClick={() => loadDetail(true)}
              disabled={loading}
              className="btn-secondary"
              style={{ padding: '6px 10px', fontSize: 12 }}
              title="Refresh activity detail"
            >
              <IconSync size={13} className={loading ? 'spin' : ''} />
            </button>
            <button
              onClick={onClose}
              aria-label="Close modal"
              className="btn-secondary"
              style={{ padding: '6px 9px' }}
            >
              <IconClose size={15} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: 24, overflowY: 'auto', flex: 1 }}>
          <h2
            style={{
              fontFamily: T.display,
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: T.text,
              marginBottom: 18,
            }}
          >
            {normalized.name}
          </h2>

          {/* Hero Summary Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 12,
              marginBottom: 24,
            }}
          >
            <div style={{ padding: '16px 18px', borderRadius: 12, background: T.blueSoft, border: `1px solid ${T.blue}33` }}>
              <div className="label-caps" style={{ color: T.blue, fontSize: 10, marginBottom: 4 }}>Distance</div>
              <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: T.text }}>
                {normalized.distanceKm.toFixed(2)} <span style={{ fontSize: 13, color: T.textSecondary }}>km</span>
              </div>
            </div>
            <div style={{ padding: '16px 18px', borderRadius: 12, background: T.brandSoft, border: `1px solid ${T.brand}33` }}>
              <div className="label-caps" style={{ color: T.brand, fontSize: 10, marginBottom: 4 }}>Moving Time</div>
              <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: T.text }}>
                {normalized.duration}
              </div>
            </div>
            <div style={{ padding: '16px 18px', borderRadius: 12, background: T.greenSoft, border: `1px solid ${T.green}33` }}>
              <div className="label-caps" style={{ color: T.green, fontSize: 10, marginBottom: 4 }}>Avg Pace</div>
              <div className="tabular" style={{ fontFamily: T.display, fontSize: 26, fontWeight: 800, color: T.text }}>
                {normalized.pace}
              </div>
            </div>
          </div>

          {/* GPS Route Map (decoded offline from Strava polyline) */}
          {routePolyline && (
            <div style={{ marginBottom: 20 }}>
              <RouteMap polyline={routePolyline} height={210} />
            </div>
          )}

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: T.textSecondary, fontSize: 13 }}>
              <IconSync size={22} className="spin" style={{ marginBottom: 10, color: T.brand }} />
              <div>Loading deep splits & telemetry from Strava...</div>
            </div>
          ) : error ? (
            <div style={{ padding: 20, borderRadius: 12, background: T.redSoft, border: `1px solid ${T.red}44`, color: T.red, fontSize: 13 }}>
              {error}
            </div>
          ) : details ? (
            <>
              <div className="modal-metrics-grid" style={{ marginBottom: 22 }}>
                {renderMetric('Elev Gain', details.total_elevation_gain ? Math.round(details.total_elevation_gain) : 0, 'm')}
                {renderMetric('Avg HR', details.average_heartrate ? Math.round(details.average_heartrate) : '—', details.average_heartrate ? 'bpm' : '')}
                {renderMetric('Max HR', details.max_heartrate ? Math.round(details.max_heartrate) : '—', details.max_heartrate ? 'bpm' : '')}
                {renderMetric('Calories', details.calories ? Math.round(details.calories) : normalized.calories || 0, 'kcal')}
                {renderMetric('Cadence', details.average_cadence ? Math.round(details.average_cadence * 2) : '—', details.average_cadence ? 'spm' : '')}
                {renderMetric('Max Speed', details.max_speed ? (details.max_speed * 3.6).toFixed(1) : '—', details.max_speed ? 'km/h' : '')}
                {renderMetric('Relative Effort', details.suffer_score ?? '—', '')}
                {renderMetric('PRs', details.pr_count || 0, details.pr_count > 0 ? '🏆' : '')}
              </div>

              {details.description && (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 12,
                    background: T.surfaceElevated,
                    border: `1px solid ${T.border}`,
                    marginBottom: 22,
                    fontSize: 13,
                    color: T.textSecondary,
                    lineHeight: 1.55,
                  }}
                >
                  <div className="label-caps" style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>Notes</div>
                  {details.description}
                </div>
              )}

              {/* Second-by-second Telemetry Streams */}
              {processedStreams.points.length > 5 && (
                <div style={{ marginBottom: 22 }}>
                  <SectionLabel
                    color={T.brand}
                    subtitle="True Strava per-second telemetry stream"
                    action={
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {[
                          { id: 'hr', label: 'Heart Rate', color: T.red },
                          { id: 'pace', label: 'Pace', color: T.green },
                          { id: 'elev', label: 'Elevation', color: T.amber },
                          { id: 'cadence', label: 'Cadence', color: T.blue },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            onClick={() => setStreamTab(tab.id)}
                            className="mono"
                            style={{
                              padding: '4px 9px',
                              borderRadius: 7,
                              fontSize: 10,
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: `1px solid ${streamTab === tab.id ? tab.color : T.border}`,
                              background: streamTab === tab.id ? `${tab.color}22` : T.surfaceElevated,
                              color: streamTab === tab.id ? tab.color : T.textSecondary,
                            }}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    }
                  >
                    Telemetry Stream
                  </SectionLabel>

                  <div style={{ height: 195, width: '100%' }}>
                    <ResponsiveContainer>
                      {streamTab === 'hr' ? (
                        <AreaChart data={processedStreams.points} margin={{ top: 6, right: 6, left: -16, bottom: 0 }}>
                          <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="min" tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} tickFormatter={(v) => `${v}m`} axisLine={{ stroke: T.border }} tickLine={false} />
                          <YAxis domain={['dataMin - 5', 'dataMax + 5']} tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} axisLine={false} tickLine={false} width={44} />
                          <Tooltip content={<CustomTooltip valueFormatter={(v) => `${v} bpm`} />} />
                          <Area type="monotone" dataKey="hr" name="HR" stroke={T.red} fill={T.red} fillOpacity={0.18} strokeWidth={2} dot={false} connectNulls />
                        </AreaChart>
                      ) : streamTab === 'pace' ? (
                        <LineChart data={processedStreams.points} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                          <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="min" tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} tickFormatter={(v) => `${v}m`} axisLine={{ stroke: T.border }} tickLine={false} />
                          <YAxis reversed domain={['auto', 'auto']} tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} tickFormatter={(v) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`} axisLine={false} tickLine={false} width={46} />
                          <Tooltip content={<CustomTooltip valueFormatter={(v) => formatPaceFromSecPerKm(v * 60)} />} />
                          <Line type="monotone" dataKey="paceMin" name="Pace" stroke={T.green} strokeWidth={2} dot={false} connectNulls />
                        </LineChart>
                      ) : streamTab === 'elev' ? (
                        <AreaChart data={processedStreams.points} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
                          <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="min" tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} tickFormatter={(v) => `${v}m`} axisLine={{ stroke: T.border }} tickLine={false} />
                          <YAxis domain={['auto', 'auto']} tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} axisLine={false} tickLine={false} unit="m" width={48} />
                          <Tooltip content={<CustomTooltip valueFormatter={(v) => `${v} m`} />} />
                          <Area type="monotone" dataKey="elev" name="Elev" stroke={T.amber} fill={T.amber} fillOpacity={0.2} strokeWidth={2} dot={false} connectNulls />
                        </AreaChart>
                      ) : (
                        <LineChart data={processedStreams.points} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
                          <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="min" tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} tickFormatter={(v) => `${v}m`} axisLine={{ stroke: T.border }} tickLine={false} />
                          <YAxis domain={['auto', 'auto']} tick={{ fill: T.muted, fontSize: 10, fontFamily: T.mono }} axisLine={false} tickLine={false} width={46} />
                          <Tooltip content={<CustomTooltip valueFormatter={(v) => `${v} spm`} />} />
                          <Line type="monotone" dataKey="cadence" name="Cadence" stroke={T.blue} strokeWidth={2} dot={false} connectNulls />
                        </LineChart>
                      )}
                    </ResponsiveContainer>
                  </div>

                  {processedStreams.hrZones && (
                    <div style={{ marginTop: 14 }}>
                      <div className="label-caps" style={{ fontSize: 10, color: T.muted, marginBottom: 6 }}>
                        True Time-in-Zone (from HR stream)
                      </div>
                      <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', gap: 2 }}>
                        {processedStreams.hrZones.zones.map((z) =>
                          z.pct > 0 ? (
                            <div
                              key={z.id}
                              title={`${z.id} ${z.name}: ${z.pct}%`}
                              style={{ width: `${z.pct}%`, background: z.color }}
                            />
                          ) : null
                        )}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 6 }} className="mono">
                        {processedStreams.hrZones.zones.map((z) => (
                          <span key={z.id} style={{ fontSize: 10, color: T.textSecondary, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <span style={{ width: 7, height: 7, borderRadius: 2, background: z.color }} />
                            {z.id} {z.pct}%
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {splitChartData.length > 1 && (
                <div style={{ marginBottom: 22 }}>
                  <SectionLabel color={T.blue} subtitle="Lower bar = faster split (green highlights fastest km)">
                    Kilometer Split Paces
                  </SectionLabel>
                  <div style={{ height: 190, width: '100%' }}>
                    <ResponsiveContainer>
                      <BarChart data={splitChartData}>
                        <XAxis
                          dataKey="split"
                          tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }}
                          axisLine={{ stroke: T.border }}
                          tickLine={false}
                        />
                        <YAxis
                          domain={['dataMin - 0.3', 'dataMax + 0.3']}
                          tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`}
                          width={46}
                        />
                        <Tooltip
                          content={
                            <CustomTooltip
                              valueFormatter={(_, __, entry) => `${entry?.payload?.paceLabel || '—'}${entry?.payload?.hr ? ` · ${entry.payload.hr} bpm` : ''}`}
                            />
                          }
                        />
                        <Bar dataKey="paceMin" name="Pace" radius={[6, 6, 0, 0]}>
                          {splitChartData.map((entry, i) => (
                            <Cell
                              key={i}
                              fill={entry.paceSec === fastestPaceSec ? T.green : T.blue}
                              fillOpacity={0.85}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {details.splits_metric && details.splits_metric.length > 0 && (
                <div>
                  <SectionLabel color={T.brand}>Split Breakdown</SectionLabel>
                  <div className="table-scroll" style={{ border: `1px solid ${T.border}`, borderRadius: 12, overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ background: '#0d1218', borderBottom: `1px solid ${T.border}` }}>
                          {['Split', 'Distance', 'Pace', 'Elev', 'Avg HR'].map((h) => (
                            <th
                              key={h}
                              className="label-caps"
                              style={{ textAlign: 'left', padding: '10px 14px', fontSize: 10, color: T.muted }}
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {details.splits_metric.map((s, i) => {
                          const sPaceSec = s.average_speed ? 1000 / s.average_speed : null;
                          const isFastest = sPaceSec && fastestPaceSec && Math.abs(sPaceSec - fastestPaceSec) < 0.05;
                          return (
                            <tr
                              key={i}
                              style={{
                                borderBottom: i === details.splits_metric.length - 1 ? 'none' : `1px solid ${T.border}`,
                                background: isFastest ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                              }}
                            >
                              <td className="mono" style={{ padding: '10px 14px', color: T.muted, fontWeight: 600 }}>
                                {s.split}
                              </td>
                              <td className="mono" style={{ padding: '10px 14px', color: T.textSecondary }}>
                                {(s.distance / 1000).toFixed(2)} km
                              </td>
                              <td className="mono" style={{ padding: '10px 14px', color: isFastest ? T.green : T.text, fontWeight: 700 }}>
                                {formatSplitPace(s.average_speed)}
                              </td>
                              <td
                                className="mono"
                                style={{
                                  padding: '10px 14px',
                                  color: s.elevation_difference > 0 ? T.amber : s.elevation_difference < 0 ? T.blue : T.muted,
                                }}
                              >
                                {s.elevation_difference > 0 ? '+' : ''}
                                {Math.round(s.elevation_difference || 0)} m
                              </td>
                              <td className="mono" style={{ padding: '10px 14px', color: T.textSecondary }}>
                                {s.average_heartrate ? `${Math.round(s.average_heartrate)} bpm` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
