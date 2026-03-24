import React, { useState, useEffect, useMemo } from 'react';
import T from '../styles/theme';
import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip } from 'recharts';
import { Card, SectionLabel, StatCard, CustomTooltip } from './UI';
import { load, save, KEYS } from '../data/storage';
import { fetchActivities } from '../data/stravaAPI';

const HR_ZONES = [
  { id: 'Z1', label: 'WARM_UP', color: T.blue },
  { id: 'Z2', label: 'BASE_ENDURANCE', color: T.yellow },
  { id: 'Z3', label: 'AEROBIC', color: T.red },
  { id: 'Z4', label: 'THRESHOLD', color: T.black },
];

function MonthlyProgressBar({ current, target }) {
//... MonthlyProgressBar remains unchanged

  const pct = Math.min(100, Math.round((current / target) * 100)) || 0;
  return (
    <div style={{ background: T.white, border: T.thick, padding: '40px', display: 'flex', flexDirection: 'column', justifyContent: 'center', boxShadow: T.shadowLg }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 }}>
        <div>
          <div className="label-mono" style={{ color: T.mutedForeground }}>MONTHLY_VOLUME</div>
          <div style={{ fontSize: 48, fontWeight: 900, color: T.black, marginTop: 8 }}>{current} km <span style={{ fontSize: 20, color: T.mutedForeground }}>/ {target} km</span></div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 64, fontWeight: 900, color: T.blue, lineHeight: 0.8 }}>{pct}%</div>
          <div className="label-mono" style={{ color: T.mutedForeground, marginTop: 8 }}>COMPLETION</div>
        </div>
      </div>
      <div style={{ height: 24, background: T.bg, border: T.medium, position: 'relative' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: T.red, borderRight: T.medium }} />
      </div>
    </div>
  );
}

function RecentActivityStream({ onSelect }) {
  const [activities] = useState(() => {
    try {
      const cached = load(KEYS.STRAVA_CACHE);
      return Array.isArray(cached) ? cached.slice(0, 5) : [];
    } catch {
      return [];
    }
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {activities.length > 0 ? activities.map((a, i) => (
        <div 
          key={i} 
          onClick={() => onSelect && onSelect(a)}
          style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center',
            padding: '20px',
            background: T.bg,
            border: T.medium,
            cursor: 'pointer',
            boxShadow: '4px 4px 0px 0px rgba(15,23,42,1)',
            transition: 'transform 0.1s'
          }}
          onMouseDown={e => e.currentTarget.style.transform = 'translate(2px, 2px)'}
          onMouseUp={e => e.currentTarget.style.transform = 'translate(0, 0)'}
        >
          <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
            <div style={{ width: 40, height: 40, background: i % 2 === 0 ? T.red : T.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.white, fontWeight: 900, border: T.thin }}>
              {a?.type === 'Run' ? '🏃' : '🏋️'}
            </div>
            <div>
              <div style={{ color: T.black, fontWeight: 900, fontSize: 16 }}>{(a?.name || 'LOG_ENTRY').toUpperCase()}</div>
              <div className="label-mono" style={{ color: T.mutedForeground, fontSize: 10, marginTop: 4 }}>{a?.start_date_local ? new Date(a.start_date_local).toLocaleDateString() : 'UNKNOWN_DATE'}</div>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ color: T.black, fontWeight: 900, fontSize: 24 }}>{a?.distance != null ? (typeof a.distance === 'number' ? (a.distance > 1000 ? (a.distance/1000).toFixed(2) : a.distance.toFixed(2)) : parseFloat(a.distance || 0).toFixed(2)) : '0.00'} KM</div>
          </div>
        </div>
      )) : (
        <div style={{ color: T.mutedForeground, padding: '20px', border: `4px dashed ${T.mutedForeground}`, textAlign: 'center', fontWeight: 900 }}>NO_RECENT_TELEMETRY</div>
      )}
    </div>
  );
}

export default function Dashboard({ onSelectActivity }) {
  const [activities, setActivities] = useState(() => {
    try {
      const cached = load(KEYS.STRAVA_CACHE);
      return Array.isArray(cached) ? cached : [];
    } catch {
      return [];
    }
  });

  // Fetch live on load
  useEffect(() => {
    async function fetchLive() {
      try {
        const raw = await fetchActivities(3);
        setActivities(raw);
        save(KEYS.STRAVA_CACHE, raw);
      } catch (e) {
        console.error("Dashboard live fetch failed:", e);
      }
    }
    fetchLive();
  }, []);

  const availableYears = useMemo(() => {
    if (!activities || activities.length === 0) return [new Date().getFullYear().toString()];
    const years = new Set(activities.map(a => new Date(a.start_date_local).getFullYear().toString()));
    return Array.from(years).sort().reverse();
  }, [activities]);

  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear().toString());
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth().toString());

  const filteredActivities = useMemo(() => {
    if (!activities) return [];
    return activities.filter(a => {
      if (!a.start_date_local) return false;
      const d = new Date(a.start_date_local);
      if (d.getFullYear().toString() !== selectedYear) return false;
      if (selectedMonth !== 'ALL' && d.getMonth().toString() !== selectedMonth) return false;
      return true;
    });
  }, [activities, selectedYear, selectedMonth]);

  const customStats = useMemo(() => {
    let yearDist = 0;
    let monthDist = 0;
    let runMonthDist = 0;
    let runMonthTime = 0;

    const currentYear = new Date().getFullYear().toString();

    if (activities && activities.length > 0) {
       activities.forEach(a => {
         if (!a.start_date_local) return;
         const d = new Date(a.start_date_local);
         const distKm = (a.distance || 0) / 1000;
         const isRun = a.type === 'Run' || a.type === 'VirtualRun' || a.type === 'TrailRun';

         // "KM THIS YEAR" strict rule: Always the current calendar year regardless of year filter
         if (d.getFullYear().toString() === currentYear) {
            yearDist += distKm;
         }

         // The remaining filters and KPIs strictly obey selectedYear and selectedMonth
         if (d.getFullYear().toString() === selectedYear) {
            const targetMonth = selectedMonth === 'ALL' ? new Date().getMonth().toString() : selectedMonth;
            if (d.getMonth().toString() === targetMonth) {
               monthDist += distKm;
               
               if (isRun) {
                 runMonthDist += distKm;
                 const mt = typeof a.moving_time === 'number' ? a.moving_time : (parseInt(a.moving_time) || 0);
                 runMonthTime += mt;
               }
            }
         }
       });
    }

    let weeklyAvg = 0;
    let avgPaceStr = '0:00/km';

    if (monthDist > 0) {
       weeklyAvg = monthDist / 4.345;
    }

    if (runMonthDist > 0) {
       const secPerKm = runMonthTime / runMonthDist;
       avgPaceStr = `${Math.floor(secPerKm / 60)}:${String(Math.round(secPerKm % 60)).padStart(2, '0')}/km`;
    }

    return {
       yearTotal: yearDist.toFixed(1),
       monthTotal: monthDist.toFixed(1),
       weeklyAvg: weeklyAvg.toFixed(1),
       avgPace: avgPaceStr
    };
  }, [activities, selectedYear, selectedMonth]);

  const loadDistributionData = useMemo(() => {
    const targetMonth = selectedMonth === 'ALL' ? new Date().getMonth().toString() : selectedMonth;
    const weeks = [
      { name: '1-7 (WK 1)', km: 0 },
      { name: '8-14 (WK 2)', km: 0 },
      { name: '15-21 (WK 3)', km: 0 },
      { name: '22-28 (WK 4)', km: 0 },
      { name: '29+ (WK 5)', km: 0 },
    ];
    if (activities) {
      activities.forEach(a => {
        if (!a.start_date_local) return;
        const d = new Date(a.start_date_local);
        if (d.getFullYear().toString() === selectedYear && d.getMonth().toString() === targetMonth) {
          let weekIdx = Math.floor((d.getDate() - 1) / 7);
          if (weekIdx > 4) weekIdx = 4;
          weeks[weekIdx].km += parseFloat(((a.distance || 0) / 1000).toFixed(2));
        }
      });
    }
    return weeks.map(w => ({ ...w, km: parseFloat(w.km.toFixed(1)) }));
  }, [activities, selectedMonth, selectedYear]);

  return (
    <div className="fade-up">
      {/* Massive Header */}
      <div style={{ 
        background: T.black, 
        padding: '80px', 
        marginBottom: 60, 
        border: T.thick, 
        borderColor: T.blue, 
        position: 'relative' 
      }}>
        <div style={{ position: 'absolute', top: 40, left: 40, display: 'flex', gap: 16, zIndex: 10 }}>
          <select 
            value={selectedYear} 
            onChange={e => setSelectedYear(e.target.value)}
            style={{
              background: T.white,
              color: T.black,
              border: T.thick,
              padding: '12px 24px',
              fontWeight: 900,
              cursor: 'pointer',
              fontFamily: T.mono,
              boxShadow: T.shadowSm,
              outline: 'none',
              fontSize: 16
            }}
          >
            {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
          </select>

          <select 
            value={selectedMonth} 
            onChange={e => setSelectedMonth(e.target.value)}
            style={{
              background: T.red,
              color: T.white,
              border: T.thick,
              borderColor: T.white,
              padding: '12px 24px',
              fontWeight: 900,
              cursor: 'pointer',
              fontFamily: T.mono,
              boxShadow: T.shadowSm,
              outline: 'none',
              fontSize: 16
            }}
          >
            {['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].map((m, i) => (
              <option key={i} value={i.toString()}>{m}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', position: 'relative', zIndex: 1, marginTop: 80 }}>
          <h1 style={{ fontSize: 120, margin: 0, color: T.white, lineHeight: 0.8 }}>STATISTICS</h1>
          <div style={{ textAlign: 'right' }}>
            <div className="label-mono" style={{ color: T.yellow, marginBottom: 12 }}>FILTERED_SESSIONS // {selectedYear}</div>
            <div style={{ fontSize: 48, color: T.white }}>{filteredActivities.length}</div>
          </div>
         </div>
      </div>

      {/* Primary Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 32, marginBottom: 80 }}>
        <StatCard label="KM THIS YEAR" value={customStats.yearTotal} accent={T.blue} />
        <StatCard label="KM THIS MONTH" value={customStats.monthTotal} accent={T.red} />
        <StatCard label="WEEKLY AVERAGE" value={customStats.weeklyAvg} accent={T.yellow} />
        <StatCard label="AVG PACE" value={customStats.avgPace} accent={T.black} />
      </div>

      {/* Main Charts Row */}
      <div style={{ marginBottom: 80 }}>
        <Card style={{ padding: '40px' }}>
          <SectionLabel color={T.blue}>{selectedMonth === 'ALL' ? 'YEARLY_LOAD_DISTRIBUTION' : 'WEEKLY_LOAD_DISTRIBUTION'}</SectionLabel>
          <div style={{ height: 400, width: '100%' }}>
            <ResponsiveContainer>
              <BarChart data={loadDistributionData}>
                <XAxis dataKey="name" axisLine={{ stroke: T.black, strokeWidth: 4 }} tick={{ fill: T.black, fontWeight: 900 }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="km" fill={T.black} stroke={T.black} strokeWidth={4} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Secondary Row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 32 }}>
        <Card style={{ padding: '40px' }}>
          <SectionLabel color={T.red}>INTENSITY_ZONES</SectionLabel>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 32, justifyContent: 'center' }}>
            {HR_ZONES.map(zone => (
              <div key={zone.id} style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                <div style={{ width: 24, height: 24, background: zone.color, border: T.thin, flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                    <span className="label-mono" style={{ color: T.black }}>{zone.label}</span>
                    <span style={{ color: T.black, fontWeight: 900 }}>25%</span>
                  </div>
                  <div style={{ height: 12, background: T.bg, border: T.thin }}>
                    <div style={{ width: '25%', height: '100%', background: zone.color, borderRight: T.thin }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card style={{ padding: '40px' }}>
          <SectionLabel color={T.yellow}>ACTIVITY_STREAM</SectionLabel>
          <RecentActivityStream onSelect={onSelectActivity} />
        </Card>
      </div>
    </div>
  );
}
