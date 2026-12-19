import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import T from '../styles/theme';
import { Card, CustomTooltip, ProgressBar, SectionLabel, Tag } from './UI';
import { KEYS, load, save } from '../data/storage';
import {
  IconArchive,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconDumbbell,
  IconPlus,
  IconTrash,
} from './Icons';

const API_PREFIX = process.env.REACT_APP_API_BASE_URL || '/api';

const DEFAULT_TEMPLATE = [
  {
    id: 'monday',
    label: 'MON',
    sessions: [
      {
        id: 'mon-gym',
        type: 'Gym',
        title: 'Upper Body — Heavy Strength',
        desc: 'Primary heavy compound pulling & pressing.',
        exercises: [
          { id: 'mon-e1', name: 'Bench Press', target: '4×5' },
          { id: 'mon-e2', name: 'Pull-Ups / Lat Pulldown', target: '4×6' },
          { id: 'mon-e3', name: 'Overhead Press', target: '3×5' },
          { id: 'mon-e4', name: 'Barbell / DB Row', target: '3×6' },
          { id: 'mon-e5', name: 'Hanging Leg Raises', target: '3×10' },
        ],
      },
    ],
  },
  {
    id: 'tuesday',
    label: 'TUE',
    sessions: [
      {
        id: 'tue-gym',
        type: 'Gym',
        title: 'Lower Body — Run-Safe Stability',
        desc: 'Unilateral strength, posterior chain & ankle resilience.',
        exercises: [
          { id: 'tue-e1', name: 'Bulgarian Split Squat', target: '3×6/leg' },
          { id: 'tue-e2', name: 'Romanian Deadlift (moderate)', target: '3×6' },
          { id: 'tue-e3', name: 'Step-Ups', target: '2×8/leg' },
          { id: 'tue-e4', name: 'Slow Calf Raises', target: '3×12' },
          { id: 'tue-e5', name: 'Glute Med / Band Work', target: '2×15' },
        ],
      },
    ],
  },
  { id: 'wednesday', label: 'WED', sessions: [] },
  {
    id: 'thursday',
    label: 'THU',
    sessions: [
      {
        id: 'thu-gym',
        type: 'Gym',
        title: 'Upper Body — Volume & Aesthetics',
        desc: 'Hypertrophy & shoulder/arm balance.',
        exercises: [
          { id: 'thu-e1', name: 'Incline DB Press', target: '3×8–10' },
          { id: 'thu-e2', name: 'Seated Row', target: '3×8–10' },
          { id: 'thu-e3', name: 'Lateral Raises', target: '3×12–15' },
          { id: 'thu-e4', name: 'Face Pulls', target: '3×15' },
          { id: 'thu-e5', name: 'Biceps + Triceps Superset', target: '2–3 rounds' },
        ],
      },
    ],
  },
  { id: 'friday', label: 'FRI', sessions: [] },
  {
    id: 'saturday',
    label: 'SAT',
    sessions: [
      {
        id: 'sat-gym',
        type: 'HYROX',
        title: 'Optional HYROX Strength',
        desc: 'Carries, pushing power & engine work.',
        exercises: [
          { id: 'sat-e1', name: 'Farmer Carries', target: '4×40–60 m' },
          { id: 'sat-e2', name: 'Sled Push / Heavy Leg Press', target: '4×20–30 s' },
          { id: 'sat-e3', name: 'Wall Balls', target: '3×15–20' },
          { id: 'sat-e4', name: 'Core Finisher', target: '5–8 min' },
        ],
      },
    ],
  },
  { id: 'sunday', label: 'SUN', sessions: [] },
];

// ─── Date helpers (Monday-start weeks, local YYYY-MM-DD keys) ────────────────
function toDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getMondayOf(dateKey) {
  const d = parseDateKey(dateKey);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function addDays(dateKey, offset) {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + offset);
  return toDateKey(d);
}

function getDayIndexMon0(dateKey) {
  const jsDay = parseDateKey(dateKey).getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

function formatShortDate(dateKey) {
  return parseDateKey(dateKey).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function instantiateDayFromTemplate(templateDay, dateKey) {
  return (templateDay?.sessions || []).map((s) => ({
    id: `${s.id || 's'}-${dateKey}`,
    templateId: s.id,
    type: s.type || 'Gym',
    title: s.title || 'Gym Session',
    desc: s.desc || '',
    completed: false,
    note: s.note || '',
    exercises: (s.exercises || []).map((ex, i) => ({
      id: `${ex.id || `ex-${i}`}-${dateKey}`,
      name: ex.name,
      target: ex.target || '3×10',
      weight: '',
      actual: '',
      done: false,
    })),
  }));
}

function normalizeTemplate(saved) {
  if (!Array.isArray(saved) || saved.length !== 7) return DEFAULT_TEMPLATE;
  return saved.map((d) => ({
    ...d,
    sessions: (d.sessions || []).map((s) => ({
      id: s.id || `s-${Math.random().toString(36).slice(2, 7)}`,
      type: s.type || 'Gym',
      title: s.title || 'Gym Session',
      desc: s.desc || '',
      exercises: (s.exercises || []).map((ex) => ({
        id: ex.id || `ex-${Math.random().toString(36).slice(2, 7)}`,
        name: ex.name || 'Exercise',
        target: ex.target || '3×10',
      })),
    })),
  }));
}

function RestTimer() {
  const [preset, setPreset] = useState(90);
  const [remaining, setRemaining] = useState(90);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    if (remaining <= 0) {
      setRunning(false);
      return;
    }
    const id = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          setRunning(false);
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, remaining]);

  const selectPreset = (sec) => {
    setPreset(sec);
    setRemaining(sec);
    setRunning(false);
  };

  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, '0');
  const pct = preset > 0 ? ((preset - remaining) / preset) * 100 : 0;

  return (
    <Card style={{ padding: '14px 18px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: 34, height: 34, borderRadius: 10, background: T.purpleSoft, color: T.purple, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <IconClock size={17} />
        </span>
        <div>
          <div className="label-caps" style={{ fontSize: 9, color: T.muted }}>Rest Timer</div>
          <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: remaining === 0 ? T.green : T.text, lineHeight: 1.1 }}>
            {remaining === 0 ? 'GO!' : `${mm}:${ss}`}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {[60, 90, 120, 180].map((sec) => (
          <button
            key={sec}
            onClick={() => selectPreset(sec)}
            className="mono"
            style={{
              padding: '5px 9px',
              borderRadius: 7,
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              border: `1px solid ${preset === sec ? T.purple : T.border}`,
              background: preset === sec ? T.purpleSoft : T.surfaceElevated,
              color: preset === sec ? T.purple : T.textSecondary,
            }}
          >
            {sec}s
          </button>
        ))}
        <button
          onClick={() => {
            if (remaining === 0) setRemaining(preset);
            setRunning((r) => !r);
          }}
          className="btn-primary"
          style={{ padding: '6px 12px', fontSize: 12, background: running ? T.amber : T.purple, borderColor: running ? T.amber : T.purple }}
        >
          {running ? 'Pause' : remaining === 0 ? 'Restart' : 'Start'}
        </button>
        <button
          onClick={() => { setRunning(false); setRemaining(preset); }}
          className="btn-secondary"
          style={{ padding: '6px 10px', fontSize: 12 }}
        >
          Reset
        </button>
      </div>
      <div style={{ width: '100%' }}>
        <ProgressBar value={pct} max={100} color={remaining === 0 ? T.green : T.purple} height={4} />
      </div>
    </Card>
  );
}

export default function Timetable() {
  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [showHistory, setShowHistory] = useState(false);
  const [saveState, setSaveState] = useState('local'); // 'local' | 'saving' | 'synced' | 'error'
  const [bannerMsg, setBannerMsg] = useState(null);

  const [template, setTemplate] = useState(() => normalizeTemplate(load(KEYS.GYM_PLAN)));
  const [logsByDate, setLogsByDate] = useState(() => {
    const savedLogs = load(KEYS.GYM_LOGS);
    return savedLogs && typeof savedLogs === 'object' ? savedLogs : {};
  });

  const hydratedRef = useRef(false);
  const saveTimerRef = useRef(null);

  // Load persisted disk data from local server (.data/workouts.json) once on mount
  useEffect(() => {
    let active = true;
    async function hydrateFromServer() {
      try {
        const res = await fetch(`${API_PREFIX}/workouts`, { headers: { Accept: 'application/json' } });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;

        const hasServerLogs = data?.logsByDate && Object.keys(data.logsByDate).length > 0;
        const localLogs = load(KEYS.GYM_LOGS) || {};
        const mergedLogs = hasServerLogs ? { ...localLogs, ...data.logsByDate } : localLogs;

        if (Array.isArray(data?.template) && data.template.length === 7) {
          const norm = normalizeTemplate(data.template);
          setTemplate(norm);
          save(KEYS.GYM_PLAN, norm);
        }
        if (Object.keys(mergedLogs).length > 0) {
          setLogsByDate(mergedLogs);
          save(KEYS.GYM_LOGS, mergedLogs);
        }
        setSaveState(data?.source === 'supabase' ? 'supabase' : 'synced');
      } catch {
        // Server proxy offline or old server process still running — keep localStorage working
        if (active) setSaveState('local');
      } finally {
        hydratedRef.current = true;
      }
    }
    hydrateFromServer();
    return () => { active = false; };
  }, []);

  // Mirror immediately to localStorage + debounced sync to disk (.data/workouts.json)
  useEffect(() => {
    save(KEYS.GYM_PLAN, template);
    save(KEYS.GYM_LOGS, logsByDate);

    if (!hydratedRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    setSaveState('saving');
    saveTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API_PREFIX}/workouts`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ template, logsByDate }),
        });
        if (res.ok) {
          const saved = await res.json().catch(() => ({}));
          setSaveState(saved.source === 'supabase' ? 'supabase' : 'synced');
        } else {
          setSaveState('local');
        }
      } catch {
        setSaveState('local');
      }
    }, 350);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [template, logsByDate]);

  // Build the 7 dates of the currently viewed week (Monday–Sunday)
  const weekDates = useMemo(() => {
    const mon = getMondayOf(selectedDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      const key = toDateKey(d);
      return {
        key,
        dayIdx: i,
        label: template[i]?.label || ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'][i],
        dayNum: d.getDate(),
      };
    });
  }, [selectedDate, template]);

  const activeDayIdx = getDayIndexMon0(selectedDate);
  const currentLogEntry = logsByDate[selectedDate];
  const isLoggedForDate = Boolean(currentLogEntry);

  // If this date has a saved log, show it; otherwise preview the weekly template (unchecked!)
  const displayedSessions = useMemo(() => {
    if (currentLogEntry && Array.isArray(currentLogEntry.sessions)) {
      return currentLogEntry.sessions;
    }
    return instantiateDayFromTemplate(template[activeDayIdx], selectedDate);
  }, [currentLogEntry, template, activeDayIdx, selectedDate]);

  // Look up the most recent logged weight/actual for each exercise BEFORE selectedDate
  const lastLoggedByExercise = useMemo(() => {
    const map = {};
    const priorDates = Object.keys(logsByDate)
      .filter((d) => d < selectedDate)
      .sort()
      .reverse();

    for (const dateKey of priorDates) {
      const sessions = logsByDate[dateKey]?.sessions || [];
      for (const s of sessions) {
        for (const ex of s.exercises || []) {
          const nameKey = (ex.name || '').trim().toLowerCase();
          if (!nameKey || map[nameKey]) continue;
          if (ex.weight || ex.actual) {
            map[nameKey] = { dateKey, weight: ex.weight, actual: ex.actual };
          }
        }
      }
    }
    return map;
  }, [logsByDate, selectedDate]);

  // Mutating a date ALWAYS forks/snapshots ONLY that calendar date's log — never overwrites other dates!
  const mutateDateSessions = (updater) => {
    setLogsByDate((prev) => {
      const baseSessions =
        prev[selectedDate]?.sessions ||
        instantiateDayFromTemplate(template[activeDayIdx], selectedDate);
      const nextSessions = updater(baseSessions);
      return {
        ...prev,
        [selectedDate]: {
          dateKey: selectedDate,
          updatedAt: new Date().toISOString(),
          sessions: nextSessions,
        },
      };
    });
  };

  const toggleSessionComplete = (sIdx) => {
    mutateDateSessions((sessions) =>
      sessions.map((s, i) =>
        i !== sIdx
          ? s
          : {
              ...s,
              completed: !s.completed,
              completedAt: !s.completed ? new Date().toISOString() : null,
            }
      )
    );
  };

  const updateSessionField = (sIdx, field, value) => {
    mutateDateSessions((sessions) =>
      sessions.map((s, i) => (i !== sIdx ? s : { ...s, [field]: value }))
    );
  };

  const updateExerciseField = (sIdx, exIdx, field, value) => {
    mutateDateSessions((sessions) =>
      sessions.map((s, i) =>
        i !== sIdx
          ? s
          : {
              ...s,
              exercises: s.exercises.map((ex, eI) => (eI !== exIdx ? ex : { ...ex, [field]: value })),
            }
      )
    );
  };

  const addExercise = (sIdx) => {
    mutateDateSessions((sessions) =>
      sessions.map((s, i) =>
        i !== sIdx
          ? s
          : {
              ...s,
              exercises: [
                ...s.exercises,
                {
                  id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  name: 'New Exercise',
                  target: '3×10',
                  weight: '',
                  actual: '',
                  done: false,
                },
              ],
            }
      )
    );
  };

  const deleteExercise = (sIdx, exIdx) => {
    mutateDateSessions((sessions) =>
      sessions.map((s, i) =>
        i !== sIdx
          ? s
          : { ...s, exercises: s.exercises.filter((_, eI) => eI !== exIdx) }
      )
    );
  };

  const addSession = () => {
    mutateDateSessions((sessions) => [
      ...sessions,
      {
        id: `session-${Date.now()}`,
        type: 'Gym',
        title: 'Custom Gym Session',
        desc: '',
        completed: false,
        note: '',
        exercises: [
          { id: `ex-${Date.now()}`, name: 'New Exercise', target: '3×10', weight: '', actual: '', done: false },
        ],
      },
    ]);
  };

  const deleteSession = (sIdx) => {
    mutateDateSessions((sessions) => sessions.filter((_, i) => i !== sIdx));
  };

  // Push the current day's structure (titles, exercises, targets) to future weeks' template
  const saveDayToTemplate = () => {
    const templateSessions = displayedSessions.map((s, sIdx) => ({
      id: s.templateId || `${template[activeDayIdx].id}-s${sIdx}-${Date.now()}`,
      type: s.type || 'Gym',
      title: s.title || 'Gym Session',
      desc: s.desc || '',
      exercises: (s.exercises || []).map((ex, eIdx) => ({
        id: `${template[activeDayIdx].id}-e${eIdx}-${Date.now()}`,
        name: ex.name,
        target: ex.target,
      })),
    }));
    setTemplate((prev) =>
      prev.map((d, idx) => (idx === activeDayIdx ? { ...d, sessions: templateSessions } : d))
    );
    setBannerMsg(`Updated recurring ${template[activeDayIdx].label} routine for future weeks. Past logs are unchanged.`);
    setTimeout(() => setBannerMsg(null), 3500);
  };

  // Weekly completion summary across the 7 displayed dates
  const weekSummary = useMemo(() => {
    let totalSessions = 0;
    let doneSessions = 0;
    let totalExercises = 0;
    let doneExercises = 0;
    weekDates.forEach((wd) => {
      const sessions = logsByDate[wd.key]?.sessions || template[wd.dayIdx]?.sessions || [];
      sessions.forEach((s) => {
        totalSessions += 1;
        if (s.completed) doneSessions += 1;
        (s.exercises || []).forEach((ex) => {
          totalExercises += 1;
          if (ex.done) doneExercises += 1;
        });
      });
    });
    return {
      totalSessions,
      doneSessions,
      totalExercises,
      doneExercises,
      pct: totalSessions > 0 ? Math.round((doneSessions / totalSessions) * 100) : 0,
    };
  }, [weekDates, logsByDate, template]);

  // All logged dates sorted newest first for History drawer
  const historyList = useMemo(() => {
    return Object.entries(logsByDate)
      .filter(([, entry]) =>
        (entry?.sessions || []).some(
          (s) => s.completed || s.note || (s.exercises || []).some((ex) => ex.done || ex.weight || ex.actual)
        )
      )
      .sort(([a], [b]) => b.localeCompare(a));
  }, [logsByDate]);

  // Progressive overload lift history across calendar dates
  const liftNames = useMemo(() => {
    const names = new Set();
    Object.values(logsByDate).forEach((entry) => {
      (entry?.sessions || []).forEach((s) => {
        (s.exercises || []).forEach((ex) => {
          const w = parseFloat(ex.weight);
          if (ex.name && Number.isFinite(w) && w > 0) names.add(ex.name.trim());
        });
      });
    });
    return Array.from(names).sort();
  }, [logsByDate]);

  const [selectedLift, setSelectedLift] = useState('');
  const activeLift = liftNames.includes(selectedLift) ? selectedLift : liftNames[0] || '';

  const liftChartData = useMemo(() => {
    if (!activeLift) return [];
    const pts = [];
    Object.keys(logsByDate)
      .sort()
      .forEach((dateKey) => {
        const sessions = logsByDate[dateKey]?.sessions || [];
        let maxW = 0;
        let note = '';
        sessions.forEach((s) => {
          (s.exercises || []).forEach((ex) => {
            if ((ex.name || '').trim().toLowerCase() === activeLift.toLowerCase()) {
              const w = parseFloat(ex.weight);
              if (Number.isFinite(w) && w > maxW) {
                maxW = w;
                note = ex.actual || ex.target || '';
              }
            }
          });
        });
        if (maxW > 0) {
          pts.push({ date: formatShortDate(dateKey), weight: maxW, note });
        }
      });
    return pts;
  }, [logsByDate, activeLift]);

  const statusMeta =
    saveState === 'supabase'
      ? { color: T.green, text: 'Synced to Supabase' }
      : saveState === 'synced'
        ? { color: T.green, text: 'Saved to disk' }
        : saveState === 'saving'
          ? { color: T.amber, text: 'Saving...' }
          : { color: T.textSecondary, text: 'Saved locally' };

  return (
    <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="label-caps" style={{ color: T.purple, marginBottom: 6 }}>
            Date-Stamped Gym Logger
          </div>
          <h1 style={{ fontFamily: T.display, fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: T.text }}>
            Workout Plan
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 10px',
              borderRadius: 999,
              fontSize: 11,
              background: T.surface,
              border: `1px solid ${T.border}`,
              color: statusMeta.color,
            }}
            title="Workouts save by exact calendar date in both localStorage and .data/workouts.json"
          >
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: statusMeta.color }} />
            {statusMeta.text}
          </span>
          <button onClick={() => setShowHistory((h) => !h)} className="btn-secondary" style={{ fontSize: 12 }}>
            <IconArchive size={14} /> History ({historyList.length})
          </button>
          <button onClick={saveDayToTemplate} className="btn-secondary" style={{ fontSize: 12 }} title="Copy today's exercise list & targets into your recurring weekly routine">
            Save as Default {weekDates[activeDayIdx]?.label}
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div
          className="fade-up"
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: T.greenSoft,
            border: `1px solid ${T.green}44`,
            color: T.green,
            fontSize: 12,
            fontWeight: 500,
          }}
        >
          {bannerMsg}
        </div>
      )}

      {/* Weekly Progress + Rest Timer */}
      <div className="two-col-grid">
        <Card style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>
              Week of {formatShortDate(weekDates[0].key)} – {formatShortDate(weekDates[6].key)}
            </span>
            <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: weekSummary.pct === 100 && weekSummary.totalSessions > 0 ? T.green : T.purple }}>
              {weekSummary.doneSessions}/{weekSummary.totalSessions} done ({weekSummary.pct}%)
            </span>
          </div>
          <ProgressBar value={weekSummary.doneSessions} max={weekSummary.totalSessions} color={weekSummary.pct === 100 ? T.green : T.purple} height={8} />
          <div className="mono" style={{ fontSize: 11, color: T.muted }}>
            {weekSummary.doneExercises} / {weekSummary.totalExercises} exercises logged · every date saves permanently
          </div>
        </Card>
        <RestTimer />
      </div>

      {/* History Drawer */}
      {showHistory && (
        <Card className="fade-up">
          <SectionLabel color={T.purple} subtitle="Click any logged date to view or edit exact weights, reps & notes">
            Logged Workout History
          </SectionLabel>
          {historyList.length === 0 ? (
            <div style={{ fontSize: 13, color: T.muted }}>
              No workouts logged yet. Check off an exercise or enter a weight — it will save automatically by date.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
              {historyList.map(([dateKey, entry]) => {
                const sessions = entry.sessions || [];
                const exWithLogs = sessions.flatMap((s) => s.exercises || []).filter((e) => e.done || e.weight || e.actual);
                const allDone = sessions.length > 0 && sessions.every((s) => s.completed);
                return (
                  <button
                    key={dateKey}
                    onClick={() => { setSelectedDate(dateKey); setShowHistory(false); }}
                    className="row-interactive"
                    style={{
                      textAlign: 'left',
                      padding: 12,
                      borderRadius: 10,
                      background: T.surfaceElevated,
                      border: `1px solid ${dateKey === selectedDate ? T.purple : T.border}`,
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: T.text }}>
                        {formatShortDate(dateKey)} ({dateKey})
                      </span>
                      <Tag label={allDone ? 'Done' : 'Logged'} color={allDone ? T.green : T.amber} bg={allDone ? T.greenSoft : T.amberSoft} />
                    </div>
                    <div style={{ fontSize: 12, color: T.textSecondary, marginBottom: 4 }}>
                      {sessions.map((s) => s.title).join(' · ') || 'Custom Workout'}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: T.muted }}>
                      {exWithLogs.slice(0, 3).map((e) => `${e.name}${e.weight ? ` ${e.weight}kg` : ''}`).join(' · ')}
                      {exWithLogs.length > 3 ? ` +${exWithLogs.length - 3} more` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Week Switcher + Date Strip */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button onClick={() => setSelectedDate(addDays(selectedDate, -7))} className="btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }}>
            <IconChevronLeft size={14} /> Prev Week
          </button>
          <button onClick={() => setSelectedDate(addDays(selectedDate, 7))} className="btn-secondary" style={{ padding: '6px 10px', fontSize: 12 }}>
            Next Week <IconChevronRight size={14} />
          </button>
          {selectedDate !== todayKey && (
            <button onClick={() => setSelectedDate(todayKey)} className="btn-secondary" style={{ padding: '6px 10px', fontSize: 12, color: T.purple, borderColor: `${T.purple}55` }}>
              Jump to Today
            </button>
          )}
        </div>
        <span className="mono" style={{ fontSize: 12, color: T.textSecondary }}>
          Viewing <strong style={{ color: T.text }}>{formatShortDate(selectedDate)}</strong>
          {selectedDate === todayKey ? ' (Today)' : ''}
          {isLoggedForDate ? ' · Saved log' : ' · Template preview'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 8 }}>
        {weekDates.map((wd) => {
          const isActive = wd.key === selectedDate;
          const isToday = wd.key === todayKey;
          const dayLog = logsByDate[wd.key];
          const sessions = dayLog?.sessions || template[wd.dayIdx]?.sessions || [];
          const hasSessions = sessions.length > 0;
          const allDone = Boolean(dayLog) && hasSessions && sessions.every((s) => s.completed);
          const hasProgress =
            Boolean(dayLog) &&
            sessions.some((s) => s.completed || (s.exercises || []).some((e) => e.done || e.weight || e.actual));

          const dotColor = allDone
            ? T.green
            : hasProgress
              ? T.amber
              : hasSessions
                ? T.purple
                : 'transparent';

          return (
            <button
              key={wd.key}
              onClick={() => setSelectedDate(wd.key)}
              style={{
                padding: '10px 4px',
                borderRadius: 12,
                border: `1px solid ${isActive ? T.purple : isToday ? `${T.brand}66` : T.border}`,
                background: isActive ? T.purpleSoft : T.surface,
                color: isActive ? T.text : hasSessions ? T.textSecondary : T.muted,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                transition: 'all 0.14s ease',
              }}
            >
              <span className="mono" style={{ fontSize: 10, fontWeight: 600 }}>{wd.label}</span>
              <span className="tabular" style={{ fontFamily: T.display, fontSize: 17, fontWeight: 800, color: isActive ? T.text : isToday ? T.brand : undefined }}>
                {wd.dayNum}
              </span>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: dotColor,
                  border: dotColor === 'transparent' ? `1px solid ${T.borderStrong}` : 'none',
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Sessions for selectedDate */}
      {displayedSessions.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {displayedSessions.map((session, sIdx) => (
            <Card
              key={session.id}
              style={{
                borderColor: session.completed ? `${T.green}55` : T.border,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
                  <button
                    onClick={() => toggleSessionComplete(sIdx)}
                    aria-label="Toggle session complete"
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      border: `2px solid ${session.completed ? T.green : T.borderStrong}`,
                      background: session.completed ? T.green : T.surfaceElevated,
                      color: '#062016',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {session.completed && <IconCheck size={16} strokeWidth={3} />}
                  </button>
                  <div style={{ flex: 1 }}>
                    <input
                      value={session.title}
                      onChange={(e) => updateSessionField(sIdx, 'title', e.target.value)}
                      style={{
                        width: '100%',
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        fontFamily: T.display,
                        fontSize: 19,
                        fontWeight: 700,
                        color: T.text,
                        textDecoration: session.completed ? 'line-through' : 'none',
                      }}
                    />
                    {session.desc && (
                      <div style={{ fontSize: 12, color: T.muted, marginTop: 2 }}>{session.desc}</div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Tag label={session.type} />
                  <button
                    onClick={() => deleteSession(sIdx)}
                    className="btn-danger"
                    style={{ padding: '6px 9px' }}
                    title="Delete session for this date"
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>

              <div className="table-scroll">
                <div style={{ minWidth: 580, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    className="label-caps"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '32px 1.6fr 110px 95px 115px 36px',
                      gap: 10,
                      padding: '0 6px 4px',
                      fontSize: 10,
                      color: T.muted,
                    }}
                  >
                    <span />
                    <span>Exercise</span>
                    <span>Target</span>
                    <span>Weight (kg)</span>
                    <span>Actual</span>
                    <span />
                  </div>

                  {session.exercises.map((ex, exIdx) => {
                    const last = lastLoggedByExercise[(ex.name || '').trim().toLowerCase()];
                    return (
                      <div
                        key={ex.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '32px 1.6fr 110px 95px 115px 36px',
                          gap: 10,
                          alignItems: 'center',
                          padding: '8px 6px',
                          borderRadius: 10,
                          background: ex.done ? 'rgba(16, 185, 129, 0.08)' : T.surfaceElevated,
                          border: `1px solid ${ex.done ? `${T.green}35` : T.border}`,
                        }}
                      >
                        <button
                          onClick={() => updateExerciseField(sIdx, exIdx, 'done', !ex.done)}
                          aria-label="Mark exercise done"
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 6,
                            border: `1.5px solid ${ex.done ? T.green : T.borderStrong}`,
                            background: ex.done ? T.green : 'transparent',
                            color: '#062016',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            margin: '0 auto',
                          }}
                        >
                          {ex.done && <IconCheck size={13} strokeWidth={3} />}
                        </button>

                        <div>
                          <input
                            value={ex.name}
                            onChange={(e) => updateExerciseField(sIdx, exIdx, 'name', e.target.value)}
                            className="input-dark"
                            style={{ width: '100%', padding: '7px 10px', fontSize: 13, fontWeight: 500, textDecoration: ex.done ? 'line-through' : 'none' }}
                          />
                          {last && (
                            <div className="mono" style={{ fontSize: 10, color: T.muted, marginTop: 3, paddingLeft: 4 }}>
                              Last ({formatShortDate(last.dateKey)}): {last.weight ? `${last.weight} kg` : '—'}
                              {last.actual ? ` · ${last.actual}` : ''}
                            </div>
                          )}
                        </div>

                        <input
                          value={ex.target}
                          onChange={(e) => updateExerciseField(sIdx, exIdx, 'target', e.target.value)}
                          className="input-dark mono"
                          style={{ padding: '7px 8px', fontSize: 12, textAlign: 'center', color: T.purple }}
                        />
                        <input
                          value={ex.weight}
                          onChange={(e) => updateExerciseField(sIdx, exIdx, 'weight', e.target.value)}
                          placeholder={last?.weight || '—'}
                          className="input-dark mono"
                          style={{ padding: '7px 8px', fontSize: 12, textAlign: 'center' }}
                        />
                        <input
                          value={ex.actual}
                          onChange={(e) => updateExerciseField(sIdx, exIdx, 'actual', e.target.value)}
                          placeholder={last?.actual || 'e.g. 4×6'}
                          className="input-dark mono"
                          style={{ padding: '7px 8px', fontSize: 12, textAlign: 'center' }}
                        />
                        <button
                          onClick={() => deleteExercise(sIdx, exIdx)}
                          style={{ background: 'transparent', border: 'none', color: T.muted, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                          title="Remove exercise"
                        >
                          <IconTrash size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
                <button onClick={() => addExercise(sIdx)} className="btn-secondary" style={{ padding: '7px 12px', fontSize: 12 }}>
                  <IconPlus size={14} /> Add Exercise
                </button>
                <input
                  value={session.note || ''}
                  onChange={(e) => updateSessionField(sIdx, 'note', e.target.value)}
                  placeholder="Session notes (RPE, fatigue, tweaks)..."
                  className="input-dark"
                  style={{ flex: '1 1 260px', maxWidth: 420, padding: '7px 12px', fontSize: 12 }}
                />
              </div>
            </Card>
          ))}

          <button
            onClick={addSession}
            className="btn-secondary"
            style={{ padding: 14, borderStyle: 'dashed', fontSize: 13 }}
          >
            <IconPlus size={15} /> Add Another Session on {formatShortDate(selectedDate)}
          </button>
        </div>
      ) : (
        <Card style={{ padding: '56px 24px', textAlign: 'center' }}>
          <IconDumbbell size={26} color={T.muted} style={{ marginBottom: 12 }} />
          <div style={{ fontFamily: T.display, fontSize: 18, fontWeight: 700, color: T.text, marginBottom: 6 }}>
            Rest / Run Day — No Gym Scheduled
          </div>
          <div style={{ fontSize: 13, color: T.textSecondary, marginBottom: 18 }}>
            Log an ad-hoc strength session on {formatShortDate(selectedDate)} — it saves independently for this date.
          </div>
          <button onClick={addSession} className="btn-primary" style={{ background: T.purple, borderColor: T.purple }}>
            <IconPlus size={15} /> Add Gym Session
          </button>
        </Card>
      )}

      {/* Progressive Overload Chart */}
      {liftNames.length > 0 && (
        <Card>
          <SectionLabel
            color={T.green}
            subtitle="Logged weight progression across dates"
            action={
              <select
                value={activeLift}
                onChange={(e) => setSelectedLift(e.target.value)}
                className="input-dark"
                style={{ fontSize: 12, padding: '6px 10px' }}
              >
                {liftNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            }
          >
            Progressive Overload
          </SectionLabel>
          <div style={{ height: 220, width: '100%' }}>
            <ResponsiveContainer>
              <LineChart data={liftChartData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke={T.border} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }} axisLine={{ stroke: T.border }} tickLine={false} />
                <YAxis domain={['dataMin - 5', 'dataMax + 5']} tick={{ fill: T.muted, fontSize: 11, fontFamily: T.mono }} axisLine={false} tickLine={false} unit=" kg" width={54} />
                <Tooltip content={<CustomTooltip valueFormatter={(v, _, entry) => `${v} kg${entry?.payload?.note ? ` (${entry.payload.note})` : ''}`} />} />
                <Line type="monotone" dataKey="weight" name={activeLift} stroke={T.green} strokeWidth={2.5} dot={{ r: 4, fill: T.green }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}
