import React, { useState, useEffect } from 'react';
import T from '../styles/theme';
import { Card, SectionLabel, CustomTooltip } from './UI';
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip } from 'recharts';
import { fetchActivities } from '../data/stravaAPI';

const DISTANCES = [
  { id: '5k', dist: '5K', km: 5, color: T.red },
  { id: '10k', dist: '10K', km: 10, color: T.blue },
  { id: 'hm', dist: 'Half Marathon', km: 21.1, color: T.yellow },
];

function fmtTime(totalSec) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.round(totalSec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function fmtPacePerKm(secPerKm) {
  return `${Math.floor(secPerKm / 60)}:${String(Math.round(secPerKm % 60)).padStart(2, '0')} /KM`;
}

export default function RacePredictor() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    baseline5k: 310,
    avgWeeklyKm: 42
  });

  useEffect(() => {
    setTimeout(() => setLoading(false), 1000);
  }, []);

  const data = [
    { dist: '5KM', time: 25 },
    { dist: '10KM', time: 52 },
    { dist: '21KM', time: 115 },
    { dist: '42KM', time: 240 },
  ];

  if (loading) return <div style={{ padding: 40, color: T.blue, fontFamily: T.mono, fontWeight: 900 }}>SYNCHRONIZING_PROJECTION_DATA...</div>;

  return (
    <div className="fade-up">
      {/* Massive Header */}
      <div style={{ 
        background: T.black, 
        padding: '80px', 
        marginBottom: 60, 
        border: T.thick, 
        borderColor: T.red, 
        position: 'relative',
        boxShadow: T.shadowLg
      }}>
        <div style={{ position: 'absolute', top: 40, left: 40, width: 80, height: 80, border: T.medium, borderColor: T.blue, borderRadius: '50%' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', position: 'relative', zIndex: 1 }}>
          <h1 style={{ fontSize: 120, margin: 0, color: T.white, lineHeight: 0.8 }}>PROJECTION</h1>
          <div style={{ textAlign: 'right' }}>
            <div className="label-mono" style={{ color: T.yellow, marginBottom: 12 }}>CONFIDENCE // 92%</div>
            <div style={{ fontSize: 48, color: T.white }}>RACE_DATA</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 32, marginBottom: 60 }}>
        {[
          { label: 'EST_FINISH', value: '1:12:45', color: T.blue },
          { label: 'EST_PACE', value: '4:15/KM', color: T.red },
          { label: 'BEST_LAP', value: '8:42', color: T.yellow },
          { label: 'TARGET_DIF', value: '-2:15', color: T.black },
        ].map((stat, i) => (
          <div key={i} style={{ 
            background: T.white, 
            border: T.thick, 
            padding: '40px', 
            boxShadow: T.shadowLg,
            textAlign: 'center'
          }}>
            <div className="label-mono" style={{ marginBottom: 12 }}>{stat.label}</div>
            <div style={{ fontSize: 40, fontWeight: 900, color: stat.color === T.white ? T.black : stat.color, fontFamily: "'Outfit', sans-serif" }}>{stat.value}</div>
          </div>
        ))}
      </div>

      <div style={{ background: T.white, border: T.medium, padding: '60px', marginBottom: 60, boxShadow: T.shadowLg }}>
        <SectionLabel color={T.blue}>PROGRESSION_CURVE</SectionLabel>
        <div style={{ height: 400, width: '100%' }}>
          <ResponsiveContainer>
            <AreaChart data={data}>
              <XAxis dataKey="dist" axisLine={{ stroke: T.black, strokeWidth: 4 }} tick={{ fill: T.black, fontWeight: 900 }} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="time" stroke={T.red} fill={T.red} fillOpacity={0.1} strokeWidth={4} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32 }}>
        <div style={{ background: T.white, border: T.medium, padding: '60px', boxShadow: T.shadowLg }}>
          <SectionLabel color={T.red}>STABILIZED_OUTLOOK</SectionLabel>
          <div style={{ fontSize: 18, fontWeight: 500, lineHeight: 1.6 }}>
            Current training trajectory indicates a high probability of meeting the sub-1:15:00 target. Running efficiency has improved by 4.2% over the last four cycles.
          </div>
        </div>
        <div style={{ background: T.black, border: T.thick, borderColor: T.blue, padding: '60px', color: T.white, boxShadow: T.shadowLg }}>
          <SectionLabel color={T.yellow}>PHASE_ADVISORY</SectionLabel>
          <div style={{ fontSize: 18, fontWeight: 500, lineHeight: 1.6, color: T.white }}>
            Maintain current steady-state volume while increasing anaerobic peak output sessions in the final pre-competition phase.
          </div>
        </div>
      </div>
    </div>
  );
}
