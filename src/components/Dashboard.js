import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import T from '../styles/theme';
import {
  Card,
  CustomTooltip,
  EmptyState,
  FilterPills,
  ProgressBar,
  SectionLabel,
  StatCard,
  Tag,
} from './UI';
import { useStrava } from '../context/StravaContext';
import {
  buildPaceTrend,
  computeHrZoneDistribution,
  fetchAppState,
  formatPaceFromSecPerKm,
  isRunSport,
  saveAppState,
} from '../data/stravaAPI';
import { computeDailyRecommendedDistance } from '../data/analytics';
import { KEYS, load, save } from '../data/storage';
import {
  IconActivity,
  IconClock,
  IconFlame,
  IconHeart,
  IconMountain,
  IconTarget,
} from './Icons';
import {
  ConnectivityPanel,
  ConsistencyHeatmap,
  GearMileagePanel,
  PersonalRecordsPanel,
  TrainingLoadPanel,
} from './AnalyticsWidgets';

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const SPORT_FILTERS = [
  { value: 'ALL', label: 'All Sports', color: T.brand },
  { value: 'RUN', label: 'Runs', color: T.green },
  { value: 'HYROX', label: 'HYROX / Workout', color: T.amber },
  { value: 'OTHER', label: 'Other', color: T.blue },
];

function formatHoursMinutes(totalSec) {
  const sec = Math.max(0, Math.round(totalSec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function matchesSportFilter(activity, sportFilter) {
  if (sportFilter === 'ALL') return true;
  if (sportFilter === 'RUN') return isRunSport(activity);
  if (sportFilter === 'HYROX') return activity.type === 'HYROX' || activity.sportType === 'Workout';
  return !isRunSport(activity) && activity.type !== 'HYROX' && activity.sportType !== 'Workout';
}

function pctDelta(current, previous) {
  if (!previous || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  return { value: pct, positive: pct >= 0 };
}

export default function Dashboard({ onSelectActivity, onNavigate }) {
  const { activities, loading, status, athleteZones, athleteProfile, connect } = useStrava();

  const availableYears = useMemo(() => {
    const curYear = new Date().getFullYear().toString();
    if (!activities || activities.length === 0) return [curYear];
    const years = new Set(
      activities
        .filter((a) => a.startDateLocal)
        .map((a) => new Date(a.startDateLocal).getFullYear().toString())
    );
    years.add(curYear);
    return Array.from(years).sort().reverse();
  }, [activities]);

  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear().toString());
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [sportFilter, setSportFilter] = useState('RUN');
  const [goals, setGoals] = useState(() => load(KEYS.GOALS) || { monthlyKm: 180, yearlyKm: 1800 });
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('');

  // Hydrate volume goals from Supabase/server state
  useEffect(() => {
    let active = true;
    fetchAppState()
      .then((state) => {
        if (active && state?.goals && typeof state.goals === 'object') {
          setGoals(state.goals);
          save(KEYS.GOALS, state.goals);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const filteredActivities = useMemo(() => {
    return (activities || []).filter((a) => {
      if (!a.startDateLocal || !matchesSportFilter(a, sportFilter)) return false;
      const d = new Date(a.startDateLocal);
      if (d.getFullYear().toString() !== selectedYear) return false;
      if (selectedMonth !== 'ALL' && d.getMonth().toString() !== selectedMonth) return false;
      return true;
    });
  }, [activities, selectedYear, selectedMonth, sportFilter]);

  const previousPeriodActivities = useMemo(() => {
    return (activities || []).filter((a) => {
      if (!a.startDateLocal || !matchesSportFilter(a, sportFilter)) return false;
      const d = new Date(a.startDateLocal);
      if (selectedMonth === 'ALL') {
        return d.getFullYear() === Number(selectedYear) - 1;
      }
      const m = Number(selectedMonth);
      const prevYear = m === 0 ? Number(selectedYear) - 1 : Number(selectedYear);
      const prevMonth = m === 0 ? 11 : m - 1;
      return d.getFullYear() === prevYear && d.getMonth() === prevMonth;
    });
  }, [activities, selectedYear, selectedMonth, sportFilter]);

  const stats = useMemo(() => {
    const sumDist = (list) => list.reduce((s, a) => s + a.distanceKm, 0);
    const sumTime = (list) => list.reduce((s, a) => s + (a.durationSec || 0), 0);
    const sumElev = (list) => list.reduce((s, a) => s + (a.elevation || 0), 0);

    const totalKm = sumDist(filteredActivities);
    const totalSec = sumTime(filteredActivities);
    const totalElev = sumElev(filteredActivities);
    const prevKm = sumDist(previousPeriodActivities);
    const prevSec = sumTime(previousPeriodActivities);

    // Compute clean run pace excluding outliers/walks (<2:30/km or >12:00/km)
    const validRuns = filteredActivities.filter(
      (a) => isRunSport(a) && a.distanceKm >= 0.5 && a.paceSecPerKm >= 150 && a.paceSecPerKm <= 720
    );
    const runDist = validRuns.reduce((s, a) => s + a.distanceKm, 0);
    const runSec = validRuns.reduce((s, a) => s + (a.durationSec || 0), 0);
    const avgPaceSec = runDist > 0 ? runSec / runDist : 0;
    const fastestPaceSec = validRuns.length > 0 ? Math.min(...validRuns.map((a) => a.paceSecPerKm)) : 0;

    const hrList = filteredActivities.filter((a) => a.avgHR > 0);
    const avgHR = hrList.length > 0
      ? Math.round(hrList.reduce((s, a) => s + a.avgHR, 0) / hrList.length)
      : 0;

    const divisor = selectedMonth === 'ALL'
      ? (selectedYear === new Date().getFullYear().toString()
          ? Math.max(1, (new Date() - new Date(Number(selectedYear), 0, 1)) / (7 * 24 * 60 * 60 * 1000))
          : 52)
      : 4.345;

    return {
      totalKm,
      totalSec,
      totalElev,
      count: filteredActivities.length,
      weeklyAvgKm: totalKm > 0 ? totalKm / divisor : 0,
      avgSessionMin: filteredActivities.length > 0 ? Math.round(totalSec / 60 / filteredActivities.length) : 0,
      avgPace: avgPaceSec > 0 ? formatPaceFromSecPerKm(avgPaceSec) : '—',
      fastestPace: fastestPaceSec > 0 ? formatPaceFromSecPerKm(fastestPaceSec) : null,
      avgHR,
      kmDelta: pctDelta(totalKm, prevKm),
      timeDelta: pctDelta(totalSec, prevSec),
      prevLabel: selectedMonth === 'ALL' ? 'vs prev yr' : 'vs prev mo',
    };
  }, [filteredActivities, previousPeriodActivities, selectedMonth, selectedYear]);

  const loadData = useMemo(() => {
    if (selectedMonth === 'ALL') {
      const months = MONTH_NAMES.map((name) => ({ name, km: 0, sessions: 0 }));
      filteredActivities.forEach((a) => {
        const m = new Date(a.startDateLocal).getMonth();
        months[m].km += a.distanceKm;
        months[m].sessions += 1;
      });
      return months.map((m) => ({ ...m, km: Number(m.km.toFixed(1)) }));
    }

    const weeks = [
      { name: 'Wk 1 (1–7)', km: 0, sessions: 0 },
      { name: 'Wk 2 (8–14)', km: 0, sessions: 0 },
      { name: 'Wk 3 (15–21)', km: 0, sessions: 0 },
      { name: 'Wk 4 (22–28)', km: 0, sessions: 0 },
      { name: 'Wk 5 (29+)', km: 0, sessions: 0 },
    ];
    filteredActivities.forEach((a) => {
      const idx = Math.min(4, Math.floor((new Date(a.startDateLocal).getDate() - 1) / 7));
      weeks[idx].km += a.distanceKm;
      weeks[idx].sessions += 1;
    });
    return weeks.map((w) => ({ ...w, km: Number(w.km.toFixed(1)) }));
  }, [filteredActivities, selectedMonth]);

  const hrDistribution = useMemo(
    () => computeHrZoneDistribution(filteredActivities, athleteZones),
    [filteredActivities, athleteZones]
  );

  const paceTrendData = useMemo(() => {
    const runs = (activities || []).filter((a) => isRunSport(a) && a.paceSecPerKm >= 150 && a.paceSecPerKm <= 720);
    return buildPaceTrend(runs).slice(-10);
  }, [activities]);

  // Morning daily recommended distance computed from prior load, fatigue (TSB) & ACWR
  const dailyAllowance = useMemo(
    () => computeDailyRecommendedDistance(activities),
    [activities]
  );

  const activeGoalKey = selectedMonth === 'ALL' ? 'yearlyKm' : 'monthlyKm';
  const activeGoalKm = goals[activeGoalKey] || (selectedMonth === 'ALL' ? 1800 : 180);
  const goalPct = activeGoalKm > 0 ? Math.min(100, Math.round((stats.totalKm / activeGoalKm) * 100)) : 0;

  const saveGoal = () => {
    const parsed = parseFloat(goalInput);
    if (Number.isFinite(parsed) && parsed > 0) {
      const next = { ...goals, [activeGoalKey]: Math.round(parsed) };
      setGoals(next);
      save(KEYS.GOALS, next);
      saveAppState({ goals: next }).catch(() => {});
    }
    setEditingGoal(false);
  };

  if (!status?.connected && activities.length === 0 && !loading) {
    return (
      <div className="fade-up">
        <EmptyState
          icon={IconActivity}
          title="Connect Strava to unlock your dashboard"
          description="Authorize your subscribed Strava account via OAuth 2.0 to view live mileage trends, real heart-rate zones, pace progression, and split breakdowns."
          action={
            <button
              onClick={() => connect(false)}
              disabled={!status?.configured}
              className="btn-primary"
            >
              Connect with Strava
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header + Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div className="label-caps" style={{ color: T.brand, marginBottom: 6 }}>
            Training Overview
          </div>
          <h1
            style={{
              fontFamily: T.display,
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: T.text,
              lineHeight: 1.1,
            }}
          >
            {selectedMonth === 'ALL' ? `${selectedYear} Season` : `${MONTH_NAMES[Number(selectedMonth)]} ${selectedYear}`}
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="input-dark mono"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            style={{ padding: '8px 12px', fontSize: 12, fontWeight: 600 }}
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>

          <select
            className="input-dark mono"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            style={{ padding: '8px 12px', fontSize: 12, fontWeight: 600 }}
          >
            <option value="ALL">All Months</option>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i.toString()}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Sport Filter Strip */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <FilterPills options={SPORT_FILTERS} value={sportFilter} onChange={setSportFilter} />
        <span className="mono" style={{ fontSize: 12, color: T.muted }}>
          {stats.count} sessions · avg {stats.weeklyAvgKm.toFixed(1)} km/wk
        </span>
      </div>

      {/* Today's Morning Distance Allowance KPI (dynamic per day based on prior load & fatigue) */}
      <Card
        hover
        style={{
          padding: '20px 22px',
          background: `linear-gradient(135deg, ${dailyAllowance.intensity.color}14 0%, ${T.surface} 55%)`,
          borderColor: `${dailyAllowance.intensity.color}44`,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 2,
            background: `linear-gradient(90deg, ${dailyAllowance.intensity.color}, transparent)`,
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
              <span className="label-caps" style={{ color: dailyAllowance.intensity.color, fontSize: 10 }}>
                Today&apos;s Recommended Distance · {dailyAllowance.dayLabel}
              </span>
              <Tag
                label={dailyAllowance.completed ? 'Target Hit' : dailyAllowance.intensity.label}
                color={dailyAllowance.completed ? T.green : dailyAllowance.intensity.color}
                bg={dailyAllowance.completed ? T.greenSoft : `${dailyAllowance.intensity.color}22`}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <span
                className="tabular"
                style={{
                  fontFamily: T.display,
                  fontSize: 38,
                  fontWeight: 800,
                  letterSpacing: '-0.03em',
                  color: T.text,
                  lineHeight: 1.0,
                }}
              >
                {dailyAllowance.recommendedKm === 0 ? 'Rest' : `${dailyAllowance.recommendedKm}`}
              </span>
              {dailyAllowance.recommendedKm > 0 && (
                <span style={{ fontSize: 15, fontWeight: 600, color: T.textSecondary }}>km ideal</span>
              )}
              <span className="mono" style={{ fontSize: 12, color: T.muted }}>
                {dailyAllowance.recommendedKm > 0
                  ? `(ideal ${dailyAllowance.minKm}–${dailyAllowance.recommendedKm} km · max safe cap ${dailyAllowance.maxSafeKm} km)`
                  : `(max safe cap ${dailyAllowance.maxSafeKm} km)`}
              </span>
            </div>

            <div style={{ fontSize: 12.5, color: T.textSecondary, marginTop: 8 }}>
              {dailyAllowance.summary}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ textAlign: 'right' }}>
              <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>Done Today</div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: dailyAllowance.overAllowance ? T.amber : dailyAllowance.completed ? T.green : T.text }}>
                {dailyAllowance.ranTodayKm} km
              </div>
            </div>
            <div style={{ width: 1, height: 32, background: T.border }} />
            <div style={{ textAlign: 'right' }}>
              <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>Left Today</div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: dailyAllowance.remainingKm === 0 ? T.green : T.text }}>
                {dailyAllowance.remainingKm} km
              </div>
            </div>
            <div style={{ width: 1, height: 32, background: T.border }} />
            <div style={{ textAlign: 'right' }}>
              <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>Yesterday</div>
              <div className="mono" style={{ fontSize: 18, fontWeight: 700, color: T.textSecondary }}>
                {dailyAllowance.ranYesterdayKm} km
              </div>
            </div>
          </div>
        </div>

        {dailyAllowance.recommendedKm > 0 && (
          <div style={{ marginTop: 14 }}>
            <ProgressBar
              value={dailyAllowance.ranTodayKm}
              max={dailyAllowance.recommendedKm}
              color={dailyAllowance.overAllowance ? T.amber : dailyAllowance.completed ? T.green : dailyAllowance.intensity.color}
              height={6}
            />
          </div>
        )}
      </Card>

      {/* Primary KPI Grid */}
      <div className="kpi-grid">
        <StatCard
          label="Total Distance"
          value={stats.totalKm.toFixed(1)}
          unit="km"
          sub={`${stats.count} sessions · ${stats.prevLabel}`}
          delta={stats.kmDelta}
          accent={T.brand}
          icon={IconActivity}
        />
        <StatCard
          label="Moving Time"
          value={formatHoursMinutes(stats.totalSec)}
          sub={`Avg ${stats.avgSessionMin}m / session`}
          delta={stats.timeDelta}
          accent={T.blue}
          icon={IconClock}
        />
        <StatCard
          label="Avg Run Pace"
          value={stats.avgPace.replace('/km', '')}
          unit={stats.avgPace !== '—' ? '/km' : ''}
          sub={stats.fastestPace ? `Fastest ${stats.fastestPace}` : 'No qualifying runs'}
          accent={T.green}
          icon={IconFlame}
        />
        <StatCard
          label="Elevation & HR"
          value={stats.totalElev.toLocaleString()}
          unit="m"
          sub={stats.avgHR > 0 ? `Avg HR ${stats.avgHR} bpm` : 'No HR data'}
          accent={T.amber}
          icon={IconMountain}
        />
      </div>

      {/* Distance Goal Progress Bar */}
      <Card style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconTarget size={15} color={T.brand} />
            <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>
              {selectedMonth === 'ALL' ? 'Yearly' : 'Monthly'} Distance Goal
            </span>
            <span className="mono" style={{ fontSize: 12, color: T.textSecondary }}>
              {stats.totalKm.toFixed(1)} / {activeGoalKm} km
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {editingGoal ? (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="number"
                  min="1"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveGoal(); }}
                  className="input-dark mono"
                  style={{ width: 90, padding: '4px 8px', fontSize: 12 }}
                  autoFocus
                />
                <button onClick={saveGoal} className="btn-primary" style={{ padding: '4px 10px', fontSize: 11 }}>
                  Save
                </button>
              </div>
            ) : (
              <button
                onClick={() => { setGoalInput(String(activeGoalKm)); setEditingGoal(true); }}
                className="btn-secondary"
                style={{ padding: '4px 10px', fontSize: 11 }}
              >
                Edit Goal
              </button>
            )}
            <span className="mono" style={{ fontSize: 13, fontWeight: 700, color: goalPct >= 100 ? T.green : T.brand }}>
              {goalPct}%
            </span>
          </div>
        </div>
        <ProgressBar value={stats.totalKm} max={activeGoalKm} color={goalPct >= 100 ? T.green : T.brand} height={8} />
      </Card>

      {/* Main Charts Row */}
      <div className="dashboard-main-grid">
        <Card>
          <SectionLabel
            color={T.brand}
            subtitle={selectedMonth === 'ALL' ? 'Monthly distance across the selected year' : 'Weekly distance breakdown'}
          >
            Volume Load
          </SectionLabel>
          <div style={{ height: 270, width: '100%' }}>
            <ResponsiveContainer>
              <BarChart data={loadData} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }}
                  axisLine={{ stroke: T.border }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }}
                  axisLine={false}
                  tickLine={false}
                  unit=" km"
                  width={56}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  content={
                    <CustomTooltip
                      valueFormatter={(val, _, entry) =>
                        `${val} km (${entry?.payload?.sessions || 0} sessions)`
                      }
                    />
                  }
                />
                <Bar dataKey="km" name="Distance" fill={T.brand} radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <SectionLabel
            color={T.red}
            subtitle={
              hrDistribution.hrActivityCount > 0
                ? `${hrDistribution.hrActivityCount} sessions with HR · ${hrDistribution.isCustom ? 'Strava zones' : 'default zones'}`
                : 'No heart-rate data in current filter'
            }
          >
            Intensity Zones
          </SectionLabel>
          {hrDistribution.hrActivityCount > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {hrDistribution.distribution.map((z) => (
                <div key={z.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, fontSize: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: z.color,
                          background: `${z.color}1F`,
                          padding: '2px 6px',
                          borderRadius: 5,
                        }}
                      >
                        {z.id}
                      </span>
                      <span style={{ fontWeight: 600, color: T.text }}>{z.name}</span>
                      <span className="mono" style={{ fontSize: 10, color: T.muted }}>{z.bpmLabel}</span>
                    </div>
                    <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                      {z.pct}% <span style={{ color: T.muted, fontWeight: 400 }}>({z.minutes}m)</span>
                    </span>
                  </div>
                  <ProgressBar value={z.pct} max={100} color={z.color} height={7} />
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '44px 12px', textAlign: 'center', color: T.muted, fontSize: 13 }}>
              <IconHeart size={20} style={{ marginBottom: 8, opacity: 0.5 }} />
              <div>Record runs with a heart-rate monitor to populate real zone breakdowns.</div>
            </div>
          )}
        </Card>
      </div>

      {/* Secondary Row */}
      <div className="dashboard-sub-grid">
        <Card>
          <SectionLabel
            color={T.blue}
            subtitle="Last 10 running weeks · lower min/km = faster"
          >
            Pace Trend (Easy vs Tempo)
          </SectionLabel>
          {paceTrendData.length > 0 ? (
            <div style={{ height: 240, width: '100%' }}>
              <ResponsiveContainer>
                <LineChart data={paceTrendData} margin={{ top: 6, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="w"
                    tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }}
                    axisLine={{ stroke: T.border }}
                    tickLine={false}
                  />
                  <YAxis
                    reversed
                    domain={['auto', 'auto']}
                    tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`}
                    width={46}
                  />
                  <Tooltip
                    content={
                      <CustomTooltip
                        valueFormatter={(v) => v ? formatPaceFromSecPerKm(v * 60) : '—'}
                      />
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="easy"
                    name="Easy (<155 bpm)"
                    stroke={T.green}
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: T.green }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="tempo"
                    name="Tempo (155+ bpm)"
                    stroke={T.amber}
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: T.amber }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ padding: 48, textAlign: 'center', color: T.muted, fontSize: 13 }}>
              Not enough recent runs to plot pace trend yet.
            </div>
          )}
        </Card>

        <Card>
          <SectionLabel
            color={T.green}
            subtitle="Click any session for splits & HR telemetry"
            action={
              onNavigate && (
                <button
                  onClick={() => onNavigate('activities')}
                  className="btn-secondary"
                  style={{ padding: '5px 10px', fontSize: 11 }}
                >
                  View all
                </button>
              )
            }
          >
            Recent Sessions
          </SectionLabel>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filteredActivities.length > 0 ? (
              filteredActivities.slice(0, 6).map((a) => (
                <div
                  key={a.id}
                  className="row-interactive"
                  onClick={() => onSelectActivity && onSelectActivity(a)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    padding: '11px 14px',
                    borderRadius: 10,
                    background: T.surfaceElevated,
                    border: `1px solid ${T.border}`,
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: T.text,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {a.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: 11, color: T.muted }}>{a.date}</span>
                      <Tag label={a.type} />
                      {a.avgHR > 0 && (
                        <span className="mono" style={{ fontSize: 11, color: T.textSecondary }}>{a.avgHR} bpm</span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="mono" style={{ fontSize: 14, fontWeight: 700, color: T.text }}>
                      {a.distanceKm.toFixed(2)} km
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>
                      {a.pace}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ padding: 36, textAlign: 'center', color: T.muted, fontSize: 13 }}>
                No sessions match the selected filters.
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Pro Analytics Suite: Training Load/ACWR, Heatmap, PRs, Gear, Webhooks/LAN/EXE */}
      <TrainingLoadPanel activities={activities} />
      <ConsistencyHeatmap activities={activities} />
      <PersonalRecordsPanel activities={activities} onSelectActivity={onSelectActivity} />
      <GearMileagePanel activities={activities} athleteProfile={athleteProfile} />
      <ConnectivityPanel />
    </div>
  );
}
