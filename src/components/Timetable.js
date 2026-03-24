import React, { useState, useEffect } from 'react';
import T from '../styles/theme';
import { Card, SectionLabel, Tag } from './UI';

const defaultPlan = [
  {
    id: "monday", label: "MON",
    sessions: [
      {
        id: "mon-gym",
        type: "Gym", title: "Evening Upper Body (Heavy)", completed: false,
        exercises: [
          { id: "e1", name: "Bench Press", target: "4×5" },
          { id: "e2", name: "Pull-Ups / Lat Pulldown", target: "4×6" },
          { id: "e3", name: "Overhead Press", target: "3×5" },
          { id: "e4", name: "Barbell / DB Row", target: "3×6" },
          { id: "e5", name: "Hanging Leg Raises", target: "3×10" }
        ]
      }
    ]
  },
  {
    id: "tuesday", label: "TUE",
    sessions: [
      {
        id: "tue-gym",
        type: "Gym", title: "PM Lower Body Stability", completed: false,
        exercises: [
          { id: "e1", name: "Bulgarian Split Squat", target: "3×6/leg" },
          { id: "e2", name: "Romanian Deadlift (moderate)", target: "3×6" },
          { id: "e3", name: "Step-Ups", target: "2×8/leg" },
          { id: "e4", name: "Slow Calf Raises", target: "3×12" },
          { id: "e5", name: "Glute Med / Band Work", target: "2×15" }
        ]
      }
    ]
  },
  {
    id: "wednesday", label: "WED",
    sessions: [] // Run+Work HYROX is removed as requested by "only track my gym". User can add it manually if they want.
  },
  {
    id: "thursday", label: "THU",
    sessions: [
      {
        id: "thu-gym",
        type: "Gym", title: "PM Upper Body Volume (Lean Look)", completed: false,
        exercises: [
          { id: "e1", name: "Incline DB Press", target: "3×8–10" },
          { id: "e2", name: "Seated Row", target: "3×8–10" },
          { id: "e3", name: "Lateral Raises", target: "3×12–15" },
          { id: "e4", name: "Face Pulls", target: "3×15" },
          { id: "e5", name: "Biceps + Triceps Superset", target: "2–3 rounds" }
        ]
      }
    ]
  },
  {
    id: "friday", label: "FRI",
    sessions: []
  },
  {
    id: "saturday", label: "SAT",
    sessions: [
      {
        id: "sat-gym",
        type: "Gym", title: "Optional HYROX Strength", desc: "Carries & Engine Work", completed: false,
        exercises: [
          { id: "e1", name: "Farmer Carries", target: "4×40–60 m" },
          { id: "e2", name: "Sled Push Substitute / Leg Press", target: "4×20–30 sec" },
          { id: "e3", name: "Wall Balls", target: "3×15–20" },
          { id: "e4", name: "Core Finisher", target: "5–8 min" }
        ]
      }
    ]
  },
  {
    id: "sunday", label: "SUN",
    sessions: []
  }
];

export default function Timetable() {
  const [plan, setPlan] = useState(() => {
    try {
      const saved = localStorage.getItem('hyrox_gym_plan_2026');
      if (saved) return JSON.parse(saved);
    } catch(e) { console.error(e); }
    return defaultPlan;
  });

  useEffect(() => {
    localStorage.setItem('hyrox_gym_plan_2026', JSON.stringify(plan));
  }, [plan]);

  const [activeDay, setActiveDay] = useState(0);

  const updateSession = (dayIdx, sessionIdx, updates) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions[sessionIdx] = {
      ...newPlan[dayIdx].sessions[sessionIdx],
      ...updates
    };
    setPlan(newPlan);
  };

  const handleExerciseChange = (dayIdx, sessionIdx, exIdx, field, value) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions[sessionIdx].exercises[exIdx][field] = value;
    setPlan(newPlan);
  };

  const addExercise = (dayIdx, sessionIdx) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions[sessionIdx].exercises.push({
      id: `ex-${Date.now()}`,
      name: 'New Exercise',
      target: '3x10'
    });
    setPlan(newPlan);
  };

  const deleteExercise = (dayIdx, sessionIdx, exIdx) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions[sessionIdx].exercises.splice(exIdx, 1);
    setPlan(newPlan);
  };

  const addSession = (dayIdx) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions.push({
      id: `session-${Date.now()}`,
      type: "Gym", 
      title: "Ad-hoc Gym Session", 
      completed: false,
      exercises: [
        { id: `ex-${Date.now()}`, name: "New Exercise", target: "3x10" }
      ]
    });
    setPlan(newPlan);
  };

  const deleteSession = (dayIdx, sessionIdx) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions.splice(sessionIdx, 1);
    setPlan(newPlan);
  };

  const handleSessionChange = (dayIdx, sessionIdx, field, value) => {
    const newPlan = [...plan];
    newPlan[dayIdx].sessions[sessionIdx][field] = value;
    setPlan(newPlan);
  };

  const currentDayData = plan[activeDay];

  return (
    <div className="fade-up">
      {/* Header Block */}
      <div style={{ background: T.black, padding: '40px', border: T.thick, marginBottom: 40 }}>
        <h1 style={{ color: T.white, fontSize: 64, margin: '0 0 16px 0', lineHeight: 0.9 }}>GYM_TRACKER</h1>
        <div className="label-mono" style={{ color: T.yellow }}>WEEKLY STATIC ROUTINE // GYM ISOLATION</div>
      </div>

      {/* Day Navigator */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 16, marginBottom: 60 }}>
        {plan.map((d, idx) => (
          <button
            key={d.id}
            onClick={() => setActiveDay(idx)}
            style={{
              background: activeDay === idx ? T.black : T.white,
              color: activeDay === idx ? T.yellow : T.black,
              border: T.medium,
              padding: '16px 8px',
              fontFamily: T.mono,
              fontWeight: 900,
              fontSize: 16,
              cursor: 'pointer',
              boxShadow: activeDay === idx ? `inset 0 0 0 2px ${T.yellow}` : T.shadowSm,
              transform: activeDay === idx ? 'scale(1.05)' : 'none',
              transition: 'all 0.1s'
            }}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Sessions View */}
      <SectionLabel color={T.red}>{currentDayData.label} // SCHEDULE</SectionLabel>
      
      {currentDayData.sessions.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 32, marginBottom: 80 }}>
          {currentDayData.sessions.map((session, sIdx) => {
            const isDone = session.completed;

            return (
              <Card key={session.id} style={{ padding: 0, opacity: isDone ? 0.6 : 1, transition: 'opacity 0.2s' }}>
                <div style={{ display: 'flex', alignItems: 'stretch' }}>
                  <div 
                    onClick={() => updateSession(activeDay, sIdx, { completed: !isDone })}
                    style={{ width: 80, background: isDone ? T.blue : T.red, borderRight: T.medium, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.2s' }}
                  >
                    <div style={{ width: 32, height: 32, border: `4px solid ${T.white}`, background: isDone ? T.white : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {isDone && <span style={{ color: T.blue, fontWeight: 900, fontSize: 24 }}>✓</span>}
                    </div>
                  </div>

                  <div style={{ flex: 1, padding: '32px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
                      <div style={{ flex: 1 }}>
                        <input 
                          value={session.title}
                          onChange={(e) => handleSessionChange(activeDay, sIdx, 'title', e.target.value)}
                          style={{ fontSize: 32, fontWeight: 900, margin: '0 0 8px 0', textDecoration: isDone ? 'line-through' : 'none', color: T.black, border: 'none', background: 'transparent', outline: 'none', width: '100%', fontFamily: T.mono }}
                        />
                        {session.desc && <div style={{ fontSize: 16, color: T.mutedForeground, fontWeight: 700, fontFamily: T.body }}>{session.desc}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                        <Tag label={session.type} bg={T.black} color={T.white} />
                        <button onClick={() => deleteSession(activeDay, sIdx)} style={{ background: T.red, color: T.white, border: 'none', width: 32, height: 32, fontWeight: 900, cursor: 'pointer' }}>✕</button>
                      </div>
                    </div>

                    {/* Editable Gym Section */}
                    {session.exercises && (
                       <div style={{ border: T.medium, background: T.bg, padding: '24px' }}>
                         <div style={{ display: 'flex', justifyItems: 'center', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottom: T.thin, paddingBottom: 16 }}>
                           <div className="label-mono" style={{ color: T.black }}>TARGET_REP_SCHEME</div>
                           <button 
                             onClick={() => addExercise(activeDay, sIdx)}
                             style={{ background: T.black, color: T.white, border: 'none', padding: '4px 12px', fontFamily: T.mono, fontWeight: 900, cursor: 'pointer' }}
                           >+ ADD EXERCISE</button>
                         </div>

                         <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                           {session.exercises.map((ex, exIdx) => (
                             <div key={ex.id} style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                               <input 
                                 value={ex.name}
                                 onChange={(e) => handleExerciseChange(activeDay, sIdx, exIdx, 'name', e.target.value)}
                                 style={{ flex: 1, padding: '12px 16px', border: T.thin, fontFamily: T.body, fontSize: 16, fontWeight: 700, background: T.white, outline: 'none' }}
                               />
                               <input 
                                 value={ex.target}
                                 onChange={(e) => handleExerciseChange(activeDay, sIdx, exIdx, 'target', e.target.value)}
                                 style={{ width: 120, padding: '12px 16px', border: T.thin, fontFamily: T.mono, fontSize: 14, fontWeight: 900, background: T.white, outline: 'none', textAlign: 'center', color: T.blue }}
                               />
                               <button
                                 onClick={() => deleteExercise(activeDay, sIdx, exIdx)}
                                 style={{ width: 44, height: 44, background: T.red, color: T.white, border: T.thin, fontWeight: 900, cursor: 'pointer' }}
                               >✕</button>
                             </div>
                           ))}
                         </div>
                       </div>
                    )}

                  </div>
                </div>
              </Card>
            );
          })}
          <button 
            onClick={() => addSession(activeDay)}
            style={{ background: T.white, border: `4px dashed ${T.black}`, padding: '32px', color: T.black, fontSize: 24, fontWeight: 900, fontFamily: T.mono, cursor: 'pointer', transition: 'all 0.2s' }}
            onMouseEnter={e => { e.currentTarget.style.background = T.black; e.currentTarget.style.color = T.white; }}
            onMouseLeave={e => { e.currentTarget.style.background = T.white; e.currentTarget.style.color = T.black; }}
          >+ ADD ADDITIONAL SESSION</button>
        </div>
      ) : (
        <div style={{ margin: '40px 0 80px 0', textAlign: 'center', padding: '120px 0', border: `4px dashed ${T.mutedForeground}` }}>
           <div style={{ fontSize: 48, fontWeight: 900, color: T.mutedForeground, marginBottom: 24 }}>NO GYM PROGRAMMED</div>
           <button 
             onClick={() => addSession(activeDay)}
             style={{ background: T.black, color: T.white, padding: '16px 32px', fontSize: 20, fontWeight: 900, fontFamily: T.mono, border: 'none', cursor: 'pointer', outline: 'none' }}
           >+ LOG AD-HOC GYM SESSION</button>
        </div>
      )}
    </div>
  );
}
