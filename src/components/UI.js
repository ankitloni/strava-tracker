import React, { useState, useEffect } from 'react';
import T from '../styles/theme';
import { fetchActivityDetail } from '../data/stravaAPI';

export function Tag({ label, color = T.black, bg = T.yellow }) {
  return (
    <span style={{
      background: bg,
      color: color,
      padding: '4px 8px',
      fontSize: 10,
      fontWeight: 900,
      border: `2px solid ${T.black}`,
      boxShadow: '2px 2px 0px 0px rgba(15,23,42,1)',
      fontFamily: T.mono,
      textTransform: 'uppercase'
    }}>
      {label}
    </span>
  );
}

export function MacroPill({ value, total, color = T.blue, label = '' }) {
  const pct = Math.min(100, (value / total) * 100);
  return (
    <div style={{ marginBottom: 16 }}>
      {label && <div className="label-mono" style={{ marginBottom: 8 }}>{label}</div>}
      <div style={{ height: 24, background: T.white, border: T.medium, position: 'relative' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRight: T.medium }} />
        <div style={{ position: 'absolute', top: 0, left: 8, fontSize: 10, fontWeight: 900, color: pct > 10 ? T.white : T.black, lineHeight: '18px' }}>
          {Math.round(pct)}%
        </div>
      </div>
    </div>
  );
}

export function StatCard({ label, value, delta, progress, accent = T.blue }) {
  return (
    <div style={{
      background: T.white,
      border: T.thick,
      padding: '32px',
      boxShadow: T.shadowMd,
      position: 'relative',
      transition: 'transform 0.2s',
      cursor: 'default'
    }}
    onMouseEnter={e => e.currentTarget.style.transform = 'translate(-4px, -4px)'}
    onMouseLeave={e => e.currentTarget.style.transform = 'translate(0, 0)'}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24 }}>
        <div className="label-mono" style={{ color: T.mutedForeground }}>{label}</div>
        {delta && (
          <div style={{ fontSize: 12, fontWeight: 900, color: delta.trend === 'up' ? T.black : T.red }}>
            {delta.trend === 'up' ? '▲' : '▼'} {delta.value}%
          </div>
        )}
      </div>
      
      <div style={{ fontSize: 48, fontWeight: 900, marginBottom: 24, color: T.black, lineHeight: 0.9 }}>
        {value}
      </div>

      {progress !== undefined && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, height: 8, background: T.bg, border: T.thin }}>
            <div style={{ width: `${progress}%`, height: '100%', background: accent }} />
          </div>
          <div className="label-mono" style={{ fontSize: 10 }}>{progress} / 100</div>
        </div>
      )}
    </div>
  );
}

export function Card({ children, style, accent = T.black, ...props }) {
  return (
    <div style={{
      background: T.white,
      border: T.medium,
      boxShadow: T.shadowMd,
      ...style
    }} {...props}>
      {children}
    </div>
  );
}

export function SectionLabel({ children, color = T.black }) {
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 16,
      marginBottom: 32
    }}>
      <div style={{ width: 16, height: 16, background: color, border: T.thin }} />
      <h2 style={{ fontSize: 24, fontWeight: 900, margin: 0, textTransform: 'uppercase', letterSpacing: '-0.02em', color: T.black }}>{children}</h2>
    </div>
  );
}

export function CustomTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    return (
      <div style={{ background: T.white, border: T.medium, padding: '12px 16px', boxShadow: T.shadowMd }}>
        <p className="label-mono" style={{ margin: '0 0 8px 0', borderBottom: T.thin, paddingBottom: 8 }}>{label}</p>
        {payload.map((entry, index) => (
          <p key={index} style={{ color: entry.color, fontWeight: 900, margin: 0, fontSize: 14 }}>
            {entry.name.toUpperCase()}: {entry.value}
          </p>
        ))}
      </div>
    );
  }
  return null;
}

export function ActivityModal({ activity, onClose }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activity?.id) return;
    let isMounted = true;
    async function fetchDeep() {
      try {
        setLoading(true);
        const data = await fetchActivityDetail(activity.id);
        if (isMounted) setDetails(data);
      } catch (err) {
        if (isMounted) setDetails({ error: 'UPLINK_FAILURE: UNABLE TO PULL RAW TELEMETRY' });
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    fetchDeep();
    return () => { isMounted = false; };
  }, [activity?.id]);

  if (!activity) return null;

  const renderMetric = (label, value, unit) => (
    <div style={{ padding: '16px', background: T.white, border: T.medium, boxShadow: T.shadowSm }}>
      <div className="label-mono" style={{ color: T.mutedForeground, margin: '0 0 8px 0', fontSize: 11 }}>{label}</div>
      <div style={{ color: T.black, fontWeight: 900, fontSize: 24, lineHeight: 1 }}>
        {value} {unit && <span style={{ fontSize: 12, color: T.mutedForeground }}>{unit}</span>}
      </div>
    </div>
  );

  const formatPace = (m_per_s) => {
    if (!m_per_s) return '0:00';
    const s_per_km = 1000 / m_per_s;
    return `${Math.floor(s_per_km / 60)}:${String(Math.round(s_per_km % 60)).padStart(2, '0')}`;
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.8)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 800, maxHeight: '90vh', background: T.white, border: T.thick, boxShadow: T.shadowLg, position: 'relative', display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: T.black, padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: T.white, flexShrink: 0 }}>
          <div className="label-mono" style={{ color: T.yellow }}>ACTIVITY_LOG // {(activity.type || 'UNKNOWN').toUpperCase()}</div>
          <button onClick={onClose} style={{ background: T.red, border: T.thin, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.white, cursor: 'pointer', fontWeight: 900, boxShadow: T.shadowSm }}>✕</button>
        </div>
        <div style={{ padding: '40px', overflowY: 'auto', flex: 1 }}>
          <h2 style={{ fontSize: 48, fontWeight: 900, marginBottom: 16, letterSpacing: '-0.02em', lineHeight: 1 }}>{(activity.name || '').toUpperCase()}</h2>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0, border: T.medium, marginBottom: 40 }}>
            <div style={{ padding: '24px', borderRight: T.medium, background: T.bg }}>
              <div className="label-mono" style={{ color: T.mutedForeground, marginBottom: 8 }}>DISTANCE</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: T.blue }}>
                {activity.distance ? (activity.distance > 1000 ? (activity.distance/1000).toFixed(2) : Number(activity.distance).toFixed(2)) : '0.00'} <span style={{ fontSize: 14 }}>KM</span>
              </div>
            </div>
            <div style={{ padding: '24px', borderRight: T.medium, background: T.bg }}>
              <div className="label-mono" style={{ color: T.mutedForeground, marginBottom: 8 }}>TIME</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: T.red }}>
                {activity.duration || (typeof activity.moving_time === 'number' ? `${Math.floor(activity.moving_time/60)}:${String(activity.moving_time%60).padStart(2, '0')}` : '0s')}
              </div>
            </div>
            <div style={{ padding: '24px', background: T.bg }}>
              <div className="label-mono" style={{ color: T.mutedForeground, marginBottom: 8 }}>PACE</div>
              <div style={{ fontSize: 32, fontWeight: 900, color: T.yellow }}>
                {activity.pace || (activity.average_speed && typeof activity.average_speed === 'number' ? `${Math.floor((1000/activity.average_speed)/60)}:${String(Math.round((1000/activity.average_speed)%60)).padStart(2, '0')}/KM` : '0:00/KM')}
              </div>
            </div>
          </div>

          <SectionLabel color={T.blue}>DEEP_TELEMETRY</SectionLabel>
          {loading ? (
             <div style={{ fontFamily: T.mono, margin: '40px 0', padding: 40, textAlign: 'center', border: `4px dashed ${T.border}`, fontWeight: 900, color: T.mutedForeground, fontSize: 20 }}>SYNCING_WITH_STRAVA...</div>
          ) : details && !details.error ? (
             <>
               <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 40 }}>
                 {renderMetric('ELEV_GAIN', details.total_elevation_gain ? Math.round(details.total_elevation_gain) : 0, 'M')}
                 {renderMetric('MAX_HR', details.max_heartrate || '-', 'BPM')}
                 {renderMetric('AVG_HR', details.average_heartrate ? Math.round(details.average_heartrate) : '-', 'BPM')}
                 {renderMetric('CALORIES', details.calories || 0, 'KCAL')}
                 {renderMetric('SUFFER_SCORE', details.suffer_score || 0, 'PTS')}
                 {renderMetric('CADENCE', details.average_cadence ? Math.round(details.average_cadence * 2) : '-', 'SPM')}
                 {renderMetric('MAX_SPEED', details.max_speed ? (details.max_speed * 3.6).toFixed(1) : '0.0', 'KM/H')}
                 {renderMetric('PR_TROPHIES', details.pr_count || 0, '🏆')}
               </div>

               {details.description && (
                 <div style={{ padding: '24px', background: T.bg, border: T.medium, boxShadow: T.shadowSm, marginBottom: 40 }}>
                   <div className="label-mono" style={{ color: T.mutedForeground, margin: '0 0 12px 0', fontSize: 12 }}>DESCRIPTION</div>
                   <div style={{ color: T.black, fontSize: 16, fontFamily: T.body, fontWeight: 700, lineHeight: 1.5 }}>"{details.description}"</div>
                 </div>
               )}

               {details.splits_metric && details.splits_metric.length > 0 && (
                 <>
                   <SectionLabel color={T.red}>SPLIT_BREAKDOWN</SectionLabel>
                   <div style={{ border: T.medium, background: T.bg, borderBottom: 'none' }}>
                     <div style={{ display: 'grid', gridTemplateColumns: '80px 1fr 1fr 1fr', padding: '16px 24px', background: T.black, color: T.white, fontWeight: 900, fontSize: 12, fontFamily: T.mono, letterSpacing: '0.1em' }}>
                       <div>SPLIT</div>
                       <div>PACE</div>
                       <div>ELEV</div>
                       <div>HEART RATE</div>
                     </div>
                     {details.splits_metric.map((split, i) => (
                       <div key={i} style={{ display: 'grid', gridTemplateColumns: '80px 1fr 1fr 1fr', padding: '16px 24px', background: i % 2 === 0 ? T.white : T.bg, borderBottom: T.medium, fontWeight: 700, fontSize: 16, fontFamily: T.mono, color: T.black, alignItems: 'center' }}>
                         <div style={{ color: T.mutedForeground, fontWeight: 900 }}>{split.split}</div>
                         <div style={{ color: T.black, fontWeight: 900 }}>{formatPace(split.average_speed)}/KM</div>
                         <div style={{ color: split.elevation_difference > 0 ? T.red : (split.elevation_difference < 0 ? T.blue : T.mutedForeground) }}>
                           {split.elevation_difference > 0 ? '▲ ' : (split.elevation_difference < 0 ? '▼ ' : '')}{Math.abs(Math.round(split.elevation_difference))} M
                         </div>
                         <div>{split.average_heartrate ? Math.round(split.average_heartrate) : '-'} BPM</div>
                       </div>
                     ))}
                   </div>
                 </>
               )}
             </>
          ) : (
            <div style={{ fontFamily: T.mono, padding: 40, textAlign: 'center', border: `4px dashed ${T.red}`, fontWeight: 900, color: T.red, fontSize: 20 }}>UPLINK_FAILURE: UNABLE TO STRUCTURE TELEMETRY</div>
          )}
        </div>
      </div>
    </div>
  );
}
