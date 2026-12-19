import React, { useEffect, useMemo, useRef, useState } from 'react';
import T from '../styles/theme';
import { Card, ProgressBar, SectionLabel, Tag } from './UI';
import FOOD_DB, { DEFAULT_PROFILE, MEALS, calculateMetrics } from '../data/foods';
import { analyzeMeal } from '../data/geminiAPI';
import { fetchAppState, saveAppState } from '../data/stravaAPI';
import { KEYS, load, save } from '../data/storage';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconFlame,
  IconPlus,
  IconSearch,
  IconSliders,
  IconSparkle,
  IconTrash,
} from './Icons';

function toDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Normalize legacy entries stored with `new Date().toDateString()` so old logs stay visible
function getEntryDateKey(entry) {
  if (entry.dateKey) return entry.dateKey;
  if (entry.date) {
    const parsed = new Date(entry.date);
    if (!Number.isNaN(parsed.getTime())) return toDateKey(parsed);
  }
  return toDateKey(new Date());
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

const EXAMPLE_MEALS = [
  '2 boiled eggs, 2 slices brown bread and black coffee',
  '150g chicken breast, 1 cup cooked rice and dal',
  '1 scoop whey protein with 250ml milk and 1 banana',
  '2 idlis with sambar and coconut chutney',
];

function MacroBarCard({ label, current, target, color }) {
  const c = round1(current);
  const t = Math.max(1, Math.round(target));
  const pct = Math.round((c / t) * 100);
  const remaining = round1(t - c);
  return (
    <Card style={{ padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <span className="label-caps" style={{ fontSize: 10, color: T.textSecondary }}>{label}</span>
        <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: pct > 110 ? T.red : color }}>
          {pct}%
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginBottom: 10 }}>
        <span className="tabular" style={{ fontFamily: T.display, fontSize: 24, fontWeight: 800, color: T.text }}>
          {c}
        </span>
        <span className="mono" style={{ fontSize: 12, color: T.muted }}>/ {t} g</span>
      </div>
      <ProgressBar value={c} max={t} color={pct > 110 ? T.red : color} height={6} />
      <div style={{ fontSize: 11, color: T.muted, marginTop: 8 }}>
        {remaining >= 0 ? `${remaining}g remaining` : `${Math.abs(remaining)}g over target`}
      </div>
    </Card>
  );
}

function ProfileModal({ profile, onSave, onClose }) {
  const [draft, setDraft] = useState(profile);
  const preview = calculateMetrics(draft);

  const update = (k, val) => setDraft((p) => ({ ...p, [k]: val }));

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
          width: 480,
          maxWidth: '100%',
          background: T.surface,
          border: `1px solid ${T.borderStrong}`,
          borderRadius: 18,
          boxShadow: T.shadowLg,
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#0d1218' }}>
          <div style={{ fontFamily: T.display, fontSize: 16, fontWeight: 700, color: T.text }}>
            Athlete Profile & Calorie Targets
          </div>
          <button onClick={onClose} className="btn-secondary" style={{ padding: '5px 8px' }}>
            <IconClose size={14} />
          </button>
        </div>

        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="two-col-grid" style={{ gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="label-caps" style={{ fontSize: 10 }}>Gender</span>
              <select value={draft.gender} onChange={(e) => update('gender', e.target.value)} className="input-dark">
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="label-caps" style={{ fontSize: 10 }}>Age</span>
              <input type="number" value={draft.age} onChange={(e) => update('age', Number(e.target.value) || 0)} className="input-dark mono" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="label-caps" style={{ fontSize: 10 }}>Weight (kg)</span>
              <input type="number" value={draft.weight} onChange={(e) => update('weight', Number(e.target.value) || 0)} className="input-dark mono" />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="label-caps" style={{ fontSize: 10 }}>Height (cm)</span>
              <input type="number" value={draft.height} onChange={(e) => update('height', Number(e.target.value) || 0)} className="input-dark mono" />
            </label>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span className="label-caps" style={{ fontSize: 10 }}>Activity Level</span>
            <select value={draft.activity} onChange={(e) => update('activity', Number(e.target.value))} className="input-dark">
              <option value={1.2}>Sedentary (1.2×)</option>
              <option value={1.375}>Lightly Active — 1–3 days/wk (1.375×)</option>
              <option value={1.55}>Moderate — 3–5 days/wk (1.55×)</option>
              <option value={1.725}>Heavy — 6–7 days/wk (1.725×)</option>
              <option value={1.9}>Athlete — 2×/day training (1.9×)</option>
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span className="label-caps" style={{ fontSize: 10 }}>Daily Deficit (negative = surplus)</span>
            <input type="number" value={draft.deficit} onChange={(e) => update('deficit', Number(e.target.value) || 0)} className="input-dark mono" />
          </label>

          <div style={{ padding: 14, borderRadius: 12, background: T.surfaceElevated, border: `1px solid ${T.border}`, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, textAlign: 'center' }}>
            <div>
              <div className="label-caps" style={{ fontSize: 9 }}>BMR</div>
              <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: T.text }}>{Math.round(preview.bmr)}</div>
            </div>
            <div>
              <div className="label-caps" style={{ fontSize: 9 }}>Maintenance</div>
              <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: T.blue }}>{preview.maintenance}</div>
            </div>
            <div>
              <div className="label-caps" style={{ fontSize: 9 }}>Daily Target</div>
              <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: T.green }}>{preview.target}</div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button onClick={onClose} className="btn-secondary">Cancel</button>
            <button onClick={() => { onSave(draft); onClose(); }} className="btn-primary">Save Targets</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CalorieTracker() {
  const [log, setLog] = useState(() => load(KEYS.CALORIE_LOG) ?? []);
  const [profile, setProfile] = useState(() => load(KEYS.USER_PROFILE) ?? DEFAULT_PROFILE);
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [selectedMeal, setSelectedMeal] = useState('Lunch');
  const [mode, setMode] = useState('ai'); // 'ai' | 'db' | 'manual'
  const [showProfile, setShowProfile] = useState(false);

  // AI mode
  const [aiInput, setAiInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiError, setAiError] = useState(null);

  // Database mode
  const [foodQuery, setFoodQuery] = useState('');
  const [multiplier, setMultiplier] = useState(1);

  // Manual mode
  const [manual, setManual] = useState({ name: '', cal: '', p: '', c: '', f: '' });

  useEffect(() => { save(KEYS.CALORIE_LOG, log); }, [log]);
  useEffect(() => { save(KEYS.USER_PROFILE, profile); }, [profile]);

  // Hydrate & mirror Nutrition log + profile to server disk (.data/app-state.json) for PC/Phone sync
  const syncedRef = useRef(false);
  useEffect(() => {
    let active = true;
    fetchAppState()
      .then((state) => {
        if (!active) return;
        if (Array.isArray(state?.calorieLog)) {
          setLog(state.calorieLog);
          save(KEYS.CALORIE_LOG, state.calorieLog);
        }
        if (state?.userProfile && typeof state.userProfile === 'object') {
          setProfile(state.userProfile);
          save(KEYS.USER_PROFILE, state.userProfile);
        }
      })
      .catch(() => {})
      .finally(() => { syncedRef.current = true; });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!syncedRef.current) return;
    const t = setTimeout(() => {
      saveAppState({ calorieLog: log, userProfile: profile }).catch(() => {});
    }, 450);
    return () => clearTimeout(t);
  }, [log, profile]);

  const metrics = useMemo(() => calculateMetrics(profile), [profile]);
  const PROTEIN_TARGET = metrics.protein;
  const CARB_TARGET = Math.round((metrics.target * 0.45) / 4);
  const FAT_TARGET = Math.round((metrics.target * 0.25) / 9);

  // Strictly scope totals to the SELECTED DATE (fixes prior all-time aggregation bug)
  const dayEntries = useMemo(
    () => log.filter((entry) => getEntryDateKey(entry) === selectedDate),
    [log, selectedDate]
  );

  const totals = useMemo(
    () =>
      dayEntries.reduce(
        (acc, f) => ({
          cal: acc.cal + (Number(f.cal) || 0),
          p: acc.p + (Number(f.p) || 0),
          c: acc.c + (Number(f.c) || 0),
          f: acc.f + (Number(f.f) || 0),
        }),
        { cal: 0, p: 0, c: 0, f: 0 }
      ),
    [dayEntries]
  );

  const remainingCal = Math.round(metrics.target - totals.cal);
  const calPct = metrics.target > 0 ? Math.round((totals.cal / metrics.target) * 100) : 0;

  const shiftDate = (days) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    setSelectedDate(toDateKey(dt));
  };

  const todayKey = toDateKey(new Date());

  const appendEntries = (entries) => {
    const time = new Date().toTimeString().slice(0, 5);
    const stamped = entries.map((e) => ({
      ...e,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      meal: e.meal || selectedMeal,
      time: e.time || time,
      dateKey: selectedDate,
      date: new Date(`${selectedDate}T12:00:00`).toDateString(),
    }));
    setLog((prev) => [...prev, ...stamped]);
  };

  const handleAnalyzeAI = async () => {
    if (!aiInput.trim()) return;
    setLoading(true);
    setAiError(null);
    try {
      const results = await analyzeMeal(aiInput);
      const newEntries = results.map((item) => ({
        food: item.quantity ? `${item.name} (${item.quantity})` : item.name,
        cal: Math.round(Number(item.calories) || 0),
        p: round1(item.protein),
        c: round1(item.carbs),
        f: round1(item.fat),
        meal: selectedMeal,
      }));
      appendEntries(newEntries);
      setAiInput('');
    } catch (e) {
      setAiError(e.message || 'Could not analyze meal.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddFromDb = (item) => {
    appendEntries([
      {
        food: multiplier === 1 ? item.name : `${item.name} ×${multiplier}`,
        cal: Math.round(item.cal * multiplier),
        p: round1(item.p * multiplier),
        c: round1(item.c * multiplier),
        f: round1(item.f * multiplier),
        meal: selectedMeal,
      },
    ]);
  };

  const handleManualAdd = (e) => {
    e.preventDefault();
    if (!manual.name.trim()) return;
    appendEntries([
      {
        food: manual.name.trim(),
        cal: Math.round(Number(manual.cal) || 0),
        p: round1(manual.p),
        c: round1(manual.c),
        f: round1(manual.f),
        meal: selectedMeal,
      },
    ]);
    setManual({ name: '', cal: '', p: '', c: '', f: '' });
  };

  const deleteEntry = (id) => {
    setLog((prev) => prev.filter((item) => item.id !== id));
  };

  const clearSelectedDay = () => {
    if (dayEntries.length === 0) return;
    if (window.confirm(`Clear all ${dayEntries.length} logged items for ${selectedDate}?`)) {
      setLog((prev) => prev.filter((item) => getEntryDateKey(item) !== selectedDate));
    }
  };

  const filteredFoods = useMemo(() => {
    const q = foodQuery.trim().toLowerCase();
    return q ? FOOD_DB.filter((f) => f.name.toLowerCase().includes(q)) : FOOD_DB;
  }, [foodQuery]);

  const groupedByMeal = useMemo(() => {
    const groups = {};
    MEALS.forEach((m) => { groups[m] = []; });
    dayEntries.forEach((entry) => {
      const m = MEALS.includes(entry.meal) ? entry.meal : 'Snacks';
      groups[m].push(entry);
    });
    return groups;
  }, [dayEntries]);

  return (
    <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="label-caps" style={{ color: T.green, marginBottom: 6 }}>
            Daily Fuel & Macros
          </div>
          <h1 style={{ fontFamily: T.display, fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: T.text }}>
            Nutrition
          </h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', background: T.surface, border: `1px solid ${T.border}`, borderRadius: 10, padding: 3, gap: 2 }}>
            <button onClick={() => shiftDate(-1)} className="btn-secondary" style={{ border: 'none', padding: '5px 7px', background: 'transparent' }}>
              <IconChevronLeft size={15} />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || todayKey)}
              className="mono"
              style={{ background: 'transparent', border: 'none', color: T.text, fontSize: 12, padding: '4px 6px', outline: 'none' }}
            />
            <button onClick={() => shiftDate(1)} className="btn-secondary" style={{ border: 'none', padding: '5px 7px', background: 'transparent' }}>
              <IconChevronRight size={15} />
            </button>
          </div>
          {selectedDate !== todayKey && (
            <button onClick={() => setSelectedDate(todayKey)} className="btn-secondary" style={{ fontSize: 12, padding: '7px 11px' }}>
              Today
            </button>
          )}
          <button onClick={() => setShowProfile(true)} className="btn-secondary" style={{ fontSize: 12 }}>
            <IconSliders size={14} /> Targets
          </button>
        </div>
      </div>

      {/* Calorie Hero + Macro Grid */}
      <Card style={{ padding: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ width: 44, height: 44, borderRadius: 12, background: remainingCal >= 0 ? T.greenSoft : T.redSoft, color: remainingCal >= 0 ? T.green : T.red, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
              <IconFlame size={22} />
            </span>
            <div>
              <div className="label-caps" style={{ fontSize: 10, color: T.muted }}>
                {selectedDate === todayKey ? "Today's Calories" : `Calories · ${selectedDate}`}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span className="tabular" style={{ fontFamily: T.display, fontSize: 34, fontWeight: 800, color: T.text, lineHeight: 1.05 }}>
                  {Math.round(totals.cal)}
                </span>
                <span className="mono" style={{ fontSize: 13, color: T.muted }}>/ {metrics.target} kcal</span>
              </div>
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="label-caps" style={{ fontSize: 10, color: T.muted }}>
              {remainingCal >= 0 ? 'Remaining Budget' : 'Over Budget'}
            </div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: remainingCal >= 0 ? T.green : T.red }}>
              {remainingCal >= 0 ? `${remainingCal}` : `+${Math.abs(remainingCal)}`} kcal
            </div>
          </div>
        </div>
        <ProgressBar value={totals.cal} max={metrics.target} color={remainingCal >= 0 ? T.green : T.red} height={9} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 11, color: T.muted }} className="mono">
          <span>{calPct}% of daily target</span>
          <span>Maintenance {metrics.maintenance} kcal · Deficit {profile.deficit} kcal</span>
        </div>
      </Card>

      <div className="kpi-grid-3">
        <MacroBarCard label="Protein" current={totals.p} target={PROTEIN_TARGET} color={T.red} />
        <MacroBarCard label="Carbs" current={totals.c} target={CARB_TARGET} color={T.blue} />
        <MacroBarCard label="Fat" current={totals.f} target={FAT_TARGET} color={T.amber} />
      </div>

      {/* Main Split: Logger + Day Log */}
      <div className="nutrition-grid">
        {/* Logger */}
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 4, background: T.surfaceElevated, padding: 3, borderRadius: 10, border: `1px solid ${T.border}` }}>
              {[
                { id: 'ai', label: 'AI Parser' },
                { id: 'db', label: 'Food DB' },
                { id: 'manual', label: 'Manual' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setMode(t.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 7,
                    fontSize: 12,
                    fontWeight: 600,
                    border: 'none',
                    cursor: 'pointer',
                    background: mode === t.id ? T.brand : 'transparent',
                    color: mode === t.id ? '#fff' : T.textSecondary,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <select value={selectedMeal} onChange={(e) => setSelectedMeal(e.target.value)} className="input-dark" style={{ padding: '7px 10px', fontSize: 12 }}>
              {MEALS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          {mode === 'ai' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <textarea
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleAnalyzeAI();
                }}
                placeholder="Describe what you ate (e.g. '2 eggs, 1 dosa with sambar, black coffee')..."
                rows={4}
                className="input-dark"
                style={{ resize: 'vertical', lineHeight: 1.5, fontSize: 14 }}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {EXAMPLE_MEALS.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => setAiInput(ex)}
                    style={{
                      background: T.surfaceElevated,
                      border: `1px solid ${T.border}`,
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 11,
                      color: T.textSecondary,
                      cursor: 'pointer',
                    }}
                  >
                    + {ex.slice(0, 28)}...
                  </button>
                ))}
              </div>
              <button
                onClick={handleAnalyzeAI}
                disabled={loading || !aiInput.trim()}
                className="btn-primary"
                style={{ padding: '12px 16px' }}
              >
                <IconSparkle size={15} />
                {loading ? 'Analyzing with Gemini...' : `Log to ${selectedMeal}`}
              </button>
              {aiError && (
                <div style={{ padding: '10px 12px', borderRadius: 10, background: T.redSoft, border: `1px solid ${T.red}44`, color: T.red, fontSize: 12 }}>
                  {aiError}
                </div>
              )}
            </div>
          )}

          {mode === 'db' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <IconSearch size={14} color={T.muted} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    value={foodQuery}
                    onChange={(e) => setFoodQuery(e.target.value)}
                    placeholder="Search foods (chicken, eggs, idli, oats...)"
                    className="input-dark"
                    style={{ width: '100%', paddingLeft: 32 }}
                  />
                </div>
                <select
                  value={multiplier}
                  onChange={(e) => setMultiplier(Number(e.target.value))}
                  className="input-dark mono"
                  style={{ width: 76, fontSize: 12 }}
                >
                  {[0.5, 1, 1.5, 2, 3].map((m) => (
                    <option key={m} value={m}>{m}×</option>
                  ))}
                </select>
              </div>
              <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 4 }}>
                {filteredFoods.map((item) => (
                  <div
                    key={item.name}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '9px 12px',
                      borderRadius: 9,
                      background: T.surfaceElevated,
                      border: `1px solid ${T.border}`,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 500, color: T.text }}>{item.name}</div>
                      <div className="mono" style={{ fontSize: 11, color: T.muted }}>
                        {Math.round(item.cal * multiplier)} kcal · {round1(item.p * multiplier)}P · {round1(item.c * multiplier)}C · {round1(item.f * multiplier)}F
                      </div>
                    </div>
                    <button onClick={() => handleAddFromDb(item)} className="btn-secondary" style={{ padding: '5px 9px', fontSize: 11 }}>
                      <IconPlus size={13} /> Add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'manual' && (
            <form onSubmit={handleManualAdd} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                required
                value={manual.name}
                onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))}
                placeholder="Food / meal name"
                className="input-dark"
              />
              <div className="kpi-grid" style={{ gap: 8 }}>
                <input type="number" required value={manual.cal} onChange={(e) => setManual((m) => ({ ...m, cal: e.target.value }))} placeholder="kcal" className="input-dark mono" />
                <input type="number" step="0.1" value={manual.p} onChange={(e) => setManual((m) => ({ ...m, p: e.target.value }))} placeholder="Protein (g)" className="input-dark mono" />
                <input type="number" step="0.1" value={manual.c} onChange={(e) => setManual((m) => ({ ...m, c: e.target.value }))} placeholder="Carbs (g)" className="input-dark mono" />
                <input type="number" step="0.1" value={manual.f} onChange={(e) => setManual((m) => ({ ...m, f: e.target.value }))} placeholder="Fat (g)" className="input-dark mono" />
              </div>
              <button type="submit" className="btn-primary">
                <IconPlus size={14} /> Add to {selectedMeal}
              </button>
            </form>
          )}
        </Card>

        {/* Daily Log */}
        <Card>
          <SectionLabel
            color={T.green}
            subtitle={`${dayEntries.length} items logged on ${selectedDate}`}
            action={
              dayEntries.length > 0 && (
                <button onClick={clearSelectedDay} className="btn-danger" style={{ padding: '5px 10px', fontSize: 11 }}>
                  Clear Day
                </button>
              )
            }
          >
            Meal Log
          </SectionLabel>

          {dayEntries.length === 0 ? (
            <div style={{ padding: '44px 12px', textAlign: 'center', color: T.muted, fontSize: 13 }}>
              Nothing logged for {selectedDate} yet. Use AI Parser, Food DB, or Manual entry.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: 440, overflowY: 'auto', paddingRight: 4 }}>
              {MEALS.map((mealName) => {
                const items = groupedByMeal[mealName];
                if (!items || items.length === 0) return null;
                const mealCal = Math.round(items.reduce((s, i) => s + (Number(i.cal) || 0), 0));
                return (
                  <div key={mealName}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span className="label-caps" style={{ fontSize: 10, color: T.textSecondary }}>{mealName}</span>
                      <span className="mono" style={{ fontSize: 11, color: T.muted }}>{mealCal} kcal</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {items.map((entry) => (
                        <div
                          key={entry.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: T.surfaceElevated,
                            border: `1px solid ${T.border}`,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 500, color: T.text }}>{entry.food}</div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, alignItems: 'center' }}>
                              <span className="mono" style={{ fontSize: 11, color: T.textSecondary, fontWeight: 600 }}>
                                {Math.round(entry.cal || 0)} kcal
                              </span>
                              <Tag label={`${round1(entry.p)}P`} color={T.red} bg={T.redSoft} />
                              <Tag label={`${round1(entry.c)}C`} color={T.blue} bg={T.blueSoft} />
                              <Tag label={`${round1(entry.f)}F`} color={T.amber} bg={T.amberSoft} />
                            </div>
                          </div>
                          <button
                            onClick={() => deleteEntry(entry.id)}
                            style={{ background: 'transparent', border: 'none', color: T.muted, cursor: 'pointer', display: 'inline-flex', padding: 4 }}
                            title="Delete item"
                          >
                            <IconTrash size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {showProfile && (
        <ProfileModal
          profile={profile}
          onSave={setProfile}
          onClose={() => setShowProfile(false)}
        />
      )}
    </div>
  );
}
