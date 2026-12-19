import React, { useMemo, useState } from 'react';
import T from '../styles/theme';
import { Card, EmptyState, FilterPills, Tag, getTypeStyle } from './UI';
import { useStrava } from '../context/StravaContext';
import { IconActivity, IconDownload, IconSearch } from './Icons';

const TYPE_FILTERS = [
  { value: 'ALL', label: 'All', color: T.brand },
  { value: 'Easy', label: 'Easy', color: T.green },
  { value: 'Tempo', label: 'Tempo', color: T.amber },
  { value: 'Long', label: 'Long', color: T.blue },
  { value: 'HYROX', label: 'HYROX', color: T.brand },
  { value: 'Gym', label: 'Gym', color: T.purple },
];

const SORT_OPTIONS = [
  { value: 'date_desc', label: 'Newest first' },
  { value: 'date_asc', label: 'Oldest first' },
  { value: 'dist_desc', label: 'Longest distance' },
  { value: 'pace_asc', label: 'Fastest pace' },
  { value: 'elev_desc', label: 'Most elevation' },
  { value: 'hr_desc', label: 'Highest avg HR' },
];

const PAGE_SIZE = 25;

function exportActivitiesCsv(list) {
  const headers = ['Date', 'Name', 'Type', 'Sport', 'Distance (km)', 'Duration', 'Pace', 'Avg HR', 'Max HR', 'Elevation (m)', 'Calories'];
  const rows = list.map((a) => [
    a.date,
    `"${(a.name || '').replace(/"/g, '""')}"`,
    a.type,
    a.sportType,
    a.distanceKm.toFixed(2),
    a.duration,
    a.pace,
    a.avgHR || '',
    a.maxHR || '',
    a.elevation || 0,
    a.calories || 0,
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `strava-activities-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export default function Activities({ onSelectActivity }) {
  const { activities, loading, error, status, connect } = useStrava();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('date_desc');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Dynamically include extra sport tags present in user's Strava data (e.g. Hike, Ride, Walk)
  const dynamicTypeFilters = useMemo(() => {
    const known = new Set(TYPE_FILTERS.map((f) => f.value));
    const extras = [];
    (activities || []).forEach((a) => {
      if (a.type && !known.has(a.type)) {
        known.add(a.type);
        extras.push({ value: a.type, label: a.type, color: T.textSecondary });
      }
    });
    return [...TYPE_FILTERS, ...extras];
  }, [activities]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (activities || []).filter((a) => {
      if (typeFilter !== 'ALL' && a.type !== typeFilter) return false;
      if (q && !`${a.name} ${a.sportType} ${a.date}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      switch (sortBy) {
        case 'date_asc':
          return (a.startDateLocal || '').localeCompare(b.startDateLocal || '');
        case 'dist_desc':
          return b.distanceKm - a.distanceKm;
        case 'pace_asc': {
          const ap = a.paceSecPerKm > 0 ? a.paceSecPerKm : 99999;
          const bp = b.paceSecPerKm > 0 ? b.paceSecPerKm : 99999;
          return ap - bp;
        }
        case 'elev_desc':
          return (b.elevation || 0) - (a.elevation || 0);
        case 'hr_desc':
          return (b.avgHR || 0) - (a.avgHR || 0);
        case 'date_desc':
        default:
          return (b.startDateLocal || '').localeCompare(a.startDateLocal || '');
      }
    });
    return sorted;
  }, [activities, query, typeFilter, sortBy]);

  const totalKm = useMemo(() => filtered.reduce((s, a) => s + a.distanceKm, 0), [filtered]);
  const totalHrs = useMemo(() => filtered.reduce((s, a) => s + (a.durationSec || 0), 0) / 3600, [filtered]);
  const visible = filtered.slice(0, visibleCount);

  if (loading && activities.length === 0) {
    return (
      <Card style={{ padding: 56, textAlign: 'center', color: T.textSecondary, fontSize: 13 }}>
        Syncing activity history from Strava...
      </Card>
    );
  }

  if (!status?.connected && activities.length === 0) {
    return (
      <EmptyState
        icon={IconActivity}
        title="No Strava account connected"
        description="Connect your subscribed Strava account to search, filter, sort, and inspect splits for all your activities."
        action={
          <button onClick={() => connect(false)} disabled={!status?.configured} className="btn-primary">
            Connect with Strava
          </button>
        }
      />
    );
  }

  if (error && activities.length === 0) {
    return (
      <EmptyState
        icon={IconActivity}
        title="Could not load activities"
        description={error}
      />
    );
  }

  return (
    <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="label-caps" style={{ color: T.blue, marginBottom: 6 }}>
            Activity Log
          </div>
          <h1 style={{ fontFamily: T.display, fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: T.text }}>
            Activities
          </h1>
        </div>
        <button
          onClick={() => exportActivitiesCsv(filtered)}
          disabled={filtered.length === 0}
          className="btn-secondary"
        >
          <IconDownload size={14} /> Export CSV
        </button>
      </div>

      {/* Controls */}
      <Card style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <IconSearch
              size={15}
              color={T.muted}
              style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setVisibleCount(PAGE_SIZE); }}
              placeholder="Search activity name, sport, or date..."
              className="input-dark"
              style={{ width: '100%', paddingLeft: 36 }}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="input-dark"
            style={{ minWidth: 170 }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <FilterPills
            options={dynamicTypeFilters}
            value={typeFilter}
            onChange={(val) => { setTypeFilter(val); setVisibleCount(PAGE_SIZE); }}
          />
          <div className="mono" style={{ fontSize: 12, color: T.textSecondary }}>
            <strong style={{ color: T.text }}>{filtered.length}</strong> sessions ·{' '}
            <strong style={{ color: T.text }}>{totalKm.toFixed(1)} km</strong> ·{' '}
            <strong style={{ color: T.text }}>{totalHrs.toFixed(1)} h</strong>
          </div>
        </div>
      </Card>

      {/* Data Table */}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-scroll">
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 740 }}>
            <thead>
              <tr style={{ background: '#0d1218', borderBottom: `1px solid ${T.border}` }}>
                {['Activity', 'Date', 'Distance', 'Time', 'Pace', 'Avg HR', 'Elev', 'Type'].map((h) => (
                  <th
                    key={h}
                    className="label-caps"
                    style={{
                      textAlign: h === 'Activity' || h === 'Date' || h === 'Type' ? 'left' : 'right',
                      padding: '12px 16px',
                      fontSize: 10,
                      color: T.muted,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.length > 0 ? (
                visible.map((a, idx) => {
                  const st = getTypeStyle(a.type);
                  const paceSec = a.paceSecPerKm || 0;
                  // 3:30/km (210s) => 100%, 8:30/km (510s) => 12%
                  const pacePct = paceSec >= 150 && paceSec <= 900
                    ? Math.max(12, Math.min(100, ((510 - paceSec) / (510 - 210)) * 100))
                    : 0;

                  return (
                    <tr
                      key={a.id}
                      className="row-interactive"
                      onClick={() => onSelectActivity && onSelectActivity(a)}
                      style={{
                        borderBottom: idx === visible.length - 1 ? 'none' : `1px solid ${T.border}`,
                        cursor: 'pointer',
                      }}
                    >
                      <td style={{ padding: '13px 16px', borderLeft: `3px solid ${st.color}` }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>
                          {a.name}
                        </div>
                        <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>
                          {a.sportType}
                        </div>
                      </td>
                      <td className="mono" style={{ padding: '13px 16px', fontSize: 12, color: T.textSecondary, whiteSpace: 'nowrap' }}>
                        {a.date}
                      </td>
                      <td className="mono" style={{ padding: '13px 16px', fontSize: 13, fontWeight: 700, color: T.text, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {a.distanceKm.toFixed(2)} <span style={{ fontSize: 10, color: T.muted, fontWeight: 500 }}>km</span>
                      </td>
                      <td className="mono" style={{ padding: '13px 16px', fontSize: 12, color: T.textSecondary, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {a.duration}
                      </td>
                      <td style={{ padding: '13px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div
                          className="mono"
                          style={{
                            fontSize: 12.5,
                            fontWeight: 600,
                            color: paceSec === 0 ? T.muted : paceSec < 315 ? T.amber : paceSec < 390 ? T.green : T.blue,
                          }}
                        >
                          {a.pace}
                        </div>
                        {pacePct > 0 && (
                          <div style={{ width: 68, height: 3, background: T.surfaceElevated, borderRadius: 99, marginLeft: 'auto', marginTop: 4, overflow: 'hidden' }}>
                            <div style={{ width: `${pacePct}%`, height: '100%', background: st.color }} />
                          </div>
                        )}
                      </td>
                      <td className="mono" style={{ padding: '13px 16px', fontSize: 12, color: T.textSecondary, textAlign: 'right' }}>
                        {a.avgHR > 0 ? `${a.avgHR}` : '—'}
                      </td>
                      <td className="mono" style={{ padding: '13px 16px', fontSize: 12, color: T.textSecondary, textAlign: 'right' }}>
                        {a.elevation ? `${a.elevation}m` : '—'}
                      </td>
                      <td style={{ padding: '13px 16px' }}>
                        <Tag label={a.type} />
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} style={{ padding: 40, textAlign: 'center', color: T.muted, fontSize: 13 }}>
                    No activities match your search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > visibleCount && (
          <div style={{ padding: 14, borderTop: `1px solid ${T.border}`, textAlign: 'center', background: '#0d1218' }}>
            <button
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="btn-secondary"
              style={{ fontSize: 12 }}
            >
              Show more ({filtered.length - visibleCount} remaining)
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
