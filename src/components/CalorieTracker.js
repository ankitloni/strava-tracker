import React, { useState, useEffect } from 'react';
import T from '../styles/theme';
import { SectionLabel, Card, Tag } from './UI';
import FOOD_DB, { DEFAULT_PROFILE, calculateMetrics, MEALS } from '../data/foods';
import { analyzeMeal } from '../data/geminiAPI';
import { load, save, KEYS } from '../data/storage';

function MacroCard({ label, current, target, color }) {
  const pct = Math.round((current / target) * 100);
  return (
    <div style={{ 
      background: T.white, 
      border: T.medium, 
      padding: '24px', 
      boxShadow: T.shadowMd,
      position: 'relative' 
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.1em' }}>{label}</div>
        <div style={{ fontSize: 20, fontWeight: 900, color }}>{pct}%</div>
      </div>
      <div style={{ height: 12, background: T.white, border: T.thin, position: 'relative' }}>
        <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: color }} />
      </div>
      <div className="label-mono" style={{ marginTop: 8, fontSize: 8 }}>{current} / {target} GRAMS</div>
    </div>
  );
}

export default function CalorieTracker() {
  const [log, setLog] = useState(() => load(KEYS.CALORIE_LOG) ?? []);
  const [profile] = useState(() => load('user_profile') ?? DEFAULT_PROFILE);
  const [aiInput, setAiInput] = useState('');
  const [loading, setLoading] = useState(false);

  const metrics = calculateMetrics(profile);
  const PROTEIN_TARGET = metrics.protein;
  const CARB_TARGET = Math.round((metrics.target * 0.45) / 4);
  const FAT_TARGET = Math.round((metrics.target * 0.25) / 9);

  useEffect(() => { save(KEYS.CALORIE_LOG, log); }, [log]);

  const totals = log.reduce((a, f) => ({
    cal: a.cal + (f.cal || 0),
    p: a.p + (f.p || 0),
    c: a.c + (f.c || 0),
    f: a.f + (f.f || 0)
  }), { cal: 0, p: 0, c: 0, f: 0 });

  const handleLogMeal = async () => {
    if (!aiInput.trim()) return;
    setLoading(true);
    try {
      const results = await analyzeMeal(aiInput);
      const newEntries = results.map(item => ({
        ...item,
        id: Math.random().toString(36).substr(2, 9),
        food: item.name,
        cal: item.calories,
        p: item.protein,
        c: item.carbs,
        f: item.fat,
        meal: 'Lunch', // Default
        time: new Date().toTimeString().slice(0, 5),
        date: new Date().toDateString()
      }));
      setLog(l => [...l, ...newEntries]);
      setAiInput('');
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const clearToday = () => {
    const today = new Date().toDateString();
    setLog(l => l.filter(f => f.date !== today));
  };

  return (
    <div className="fade-up">
      {/* Massive Header */}
      <div style={{ 
        background: T.black, 
        padding: '80px', 
        marginBottom: 60, 
        border: T.thick, 
        borderColor: T.yellow, 
        position: 'relative' 
      }}>
        <div style={{ position: 'absolute', top: 40, left: 40, width: 80, height: 80, border: T.medium, borderColor: T.red, borderRadius: '50%' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', position: 'relative', zIndex: 1 }}>
          <h1 style={{ fontSize: 120, margin: 0, color: T.white }}>NUTRITION</h1>
          <div style={{ textAlign: 'right' }}>
            <div className="label-mono" style={{ color: T.blue, marginBottom: 12 }}>BUDGET // DAILY</div>
            <div style={{ fontSize: 48, color: T.white }}>{metrics.target}</div>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 32, marginBottom: 60 }}>
        <MacroCard label="PROTEIN" current={totals.p} target={PROTEIN_TARGET} color={T.red} />
        <MacroCard label="CARBS" current={totals.c} target={CARB_TARGET} color={T.blue} />
        <MacroCard label="FATS" current={totals.f} target={FAT_TARGET} color={T.yellow} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 32 }}>
        <div style={{ background: T.white, border: T.medium, padding: '60px', boxShadow: T.shadowLg }}>
          <SectionLabel color={T.blue}>AI_NUTRITION_INTERFACE</SectionLabel>
          <div style={{ position: 'relative' }}>
            <textarea
              value={aiInput}
              onChange={e => setAiInput(e.target.value)}
              placeholder="ANALYZE_MEAL (e.g., 'Chicken salad with avocado')..."
              rows={4}
              style={{
                width: '100%',
                background: T.bg,
                border: T.medium,
                padding: '30px',
                color: T.black,
                fontSize: 24,
                fontWeight: 700,
                outline: 'none',
                resize: 'none',
                marginBottom: 32
              }}
            />
            <button
              onClick={handleLogMeal}
              disabled={loading}
              style={{
                width: '100%',
                padding: '24px',
                background: T.black,
                color: T.white,
                border: 'none',
                fontSize: 16,
                fontWeight: 900,
                cursor: loading ? 'not-allowed' : 'pointer',
                letterSpacing: '0.2em'
              }}
            >
              {loading ? 'PROCESSING_NEURAL_LOG...' : 'EXECUTE_LOG_ENTRY'}
            </button>
          </div>
          
          <div style={{ marginTop: 80 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
              <SectionLabel color={T.black}>HISTORICAL_TELEMETRY</SectionLabel>
              <button onClick={clearToday} style={{ background: 'none', border: 'none', color: T.mutedForeground, fontSize: 10, cursor: 'pointer', fontFamily: T.mono, fontWeight: 900 }}>[PURGE_TODAY]</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {log.filter(entry => entry.date === new Date().toDateString()).map((entry, i) => (
                <div key={i} style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  padding: '32px',
                  background: T.white,
                  border: T.thin,
                  boxShadow: T.shadowSm
                }}>
                  <div>
                    <div style={{ color: T.black, fontSize: 20, fontWeight: 900 }}>{entry.food.toUpperCase()}</div>
                    <div className="label-mono" style={{ color: T.blue, marginTop: 8 }}>{entry.time} // {entry.cal} KCAL</div>
                  </div>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <Tag label={`${entry.p}P`} color={T.white} bg={T.red} />
                    <Tag label={`${entry.c}C`} color={T.white} bg={T.blue} />
                    <Tag label={`${entry.f}F`} color={T.black} bg={T.yellow} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
          <div style={{ background: T.black, border: T.thick, borderColor: T.red, padding: '60px', color: T.white, textAlign: 'center', boxShadow: T.shadowLg }}>
            <div className="label-mono" style={{ color: T.yellow, marginBottom: 12 }}>NET_DIFFERENTIAL</div>
            <div style={{ fontSize: 84, fontWeight: 900 }}>{totals.cal - metrics.target}</div>
            <div className="label-mono" style={{ color: T.white, opacity: 0.6 }}>KCAL (NEGATIVE IS DEFICIT)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
