import React, { useEffect, useMemo, useRef, useState } from 'react';
import T from '../styles/theme';
import { Card, SectionLabel, Tag } from './UI';
import { askSportsCoach, resetCoachMemory } from '../data/geminiAPI';
import { buildWeeklyKm, fetchAppState, isRunSport, saveAppState } from '../data/stravaAPI';
import { computeDailyRecommendedDistance, computeTrainingLoadSeries } from '../data/analytics';
import { useStrava } from '../context/StravaContext';
import { KEYS, load, save } from '../data/storage';
import { DEFAULT_PROFILE, calculateMetrics } from '../data/foods';
import { IconCheck, IconFlame, IconSparkle, IconTrash } from './Icons';

function toDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getEntryDateKey(entry) {
  if (entry?.dateKey) return entry.dateKey;
  if (entry?.date) {
    const parsed = new Date(entry.date);
    if (!Number.isNaN(parsed.getTime())) return toDateKey(parsed);
  }
  return toDateKey(new Date());
}

const QUICK_PROMPTS = [
  'I want to run 10 km today — is it advisable?',
  'I plan to run 30 km in the next 5 days. How should I pace my runs, carbs, and electrolytes?',
  'What should I eat for breakfast today based on my workout schedule and remaining macros?',
  'Review my logged gym sessions and tell me how to recover well for my next run.',
];

const WELCOME_MSG = {
  id: 'welcome',
  role: 'assistant',
  text: "Hey! I'm your RUNNALYZE Coach. Ask me anything about **running, workouts, gym training, or sports nutrition & electrolytes** — I already see your profile, macro targets, today's meals, and your gym log.\n\n• Example: *\"I want to run 10 km today — is it advisable?\"*\n• Example: *\"Plan 30 km across the next 5 days with food and hydration.\"*\n• Example: *\"Should I eat poha or eggs for breakfast today?\"*",
  ts: Date.now(),
};

// Lightweight safe formatter for **bold**, *italic*, and bullet lines (no extra deps)
function renderFormattedText(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} style={{ height: 6 }} />;
    const isBullet = /^[-*•]\s+/.test(trimmed);
    const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : trimmed;
    const isHeading = /^#{1,3}\s+/.test(content);
    const cleanContent = isHeading ? content.replace(/^#{1,3}\s+/, '') : content;

    const parts = cleanContent.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((seg, j) => {
      if (seg.startsWith('**') && seg.endsWith('**')) {
        return <strong key={j} style={{ color: T.text, fontWeight: 700 }}>{seg.slice(2, -2)}</strong>;
      }
      if (seg.startsWith('*') && seg.endsWith('*')) {
        return <em key={j} style={{ color: T.textSecondary }}>{seg.slice(1, -1)}</em>;
      }
      return <React.Fragment key={j}>{seg}</React.Fragment>;
    });

    if (isHeading) {
      return (
        <div key={i} style={{ fontWeight: 700, color: T.text, marginTop: 6, marginBottom: 2, fontSize: 13.5 }}>
          {parts}
        </div>
      );
    }

    if (isBullet) {
      return (
        <div key={i} style={{ display: 'flex', gap: 8, paddingLeft: 4 }}>
          <span style={{ color: T.brand, fontWeight: 700 }}>•</span>
          <span>{parts}</span>
        </div>
      );
    }

    return <div key={i}>{parts}</div>;
  });
}

export default function CoachTab() {
  const { activities } = useStrava();
  const [messages, setMessages] = useState(() => {
    const saved = load(KEYS.COACH_CHAT);
    return Array.isArray(saved) && saved.length > 0 ? saved : [WELCOME_MSG];
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [modelName, setModelName] = useState(null);
  const [lastInteractionId, setLastInteractionId] = useState(() => load('runnalyze_coach_interaction_id') || null);
  const [critiqueMode, setCritiqueMode] = useState('auto'); // 'auto' | 'on' | 'off'
  const [enableSearch, setEnableSearch] = useState(false); // Fast by default; flip ON for web citations
  const [includeTrainingSummary, setIncludeTrainingSummary] = useState(() => {
    return load('runnalyze_coach_share_training') === true;
  });
  const [openCritiqueIds, setOpenCritiqueIds] = useState({});
  const [openDraftIds, setOpenDraftIds] = useState({});

  useEffect(() => {
    save('runnalyze_coach_share_training', includeTrainingSummary);
  }, [includeTrainingSummary]);

  useEffect(() => {
    if (lastInteractionId) save('runnalyze_coach_interaction_id', lastInteractionId);
  }, [lastInteractionId]);

  // User's optional morning check-in note (manual, non-Strava)
  const [checkIn, setCheckIn] = useState(() => {
    return load('runnalyze_checkin') || { sleepHrs: '', energy: '7', soreness: 'Low', note: '' };
  });

  const scrollRef = useRef(null);
  const syncedRef = useRef(false);

  useEffect(() => { save(KEYS.COACH_CHAT, messages); }, [messages]);
  useEffect(() => { save('runnalyze_checkin', checkIn); }, [checkIn]);

  // Hydrate & mirror chat to disk (.data/app-state.json) so PC & phone share conversations
  useEffect(() => {
    let active = true;
    fetchAppState()
      .then((state) => {
        if (!active) return;
        if (Array.isArray(state?.coachChat) && state.coachChat.length > 0) {
          setMessages(state.coachChat);
          save(KEYS.COACH_CHAT, state.coachChat);
        }
        if (state?.coachCheckIn && typeof state.coachCheckIn === 'object') {
          setCheckIn(state.coachCheckIn);
          save('runnalyze_checkin', state.coachCheckIn);
        }
      })
      .catch(() => {})
      .finally(() => { syncedRef.current = true; });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!syncedRef.current) return;
    const t = setTimeout(() => {
      saveAppState({ coachChat: messages.slice(-40), coachCheckIn: checkIn }).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [messages, checkIn]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Build local, policy-safe Athlete Context from NON-Strava user data only
  // (Complies with Strava's policy restricting sending raw Strava API data into third-party LLMs)
  const athleteContext = useMemo(() => {
    const todayKey = toDateKey(new Date());
    const profile = load(KEYS.USER_PROFILE) || DEFAULT_PROFILE;
    const targets = calculateMetrics(profile);
    const calorieLog = load(KEYS.CALORIE_LOG) || [];
    const todayMeals = calorieLog.filter((e) => getEntryDateKey(e) === todayKey);

    const eaten = todayMeals.reduce(
      (acc, f) => ({
        calories: Math.round(acc.calories + (Number(f.cal) || 0)),
        protein: Math.round((acc.protein + (Number(f.p) || 0)) * 10) / 10,
        carbs: Math.round((acc.carbs + (Number(f.c) || 0)) * 10) / 10,
        fat: Math.round((acc.fat + (Number(f.f) || 0)) * 10) / 10,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );

    const gymTemplate = load(KEYS.GYM_PLAN) || [];
    const gymLogs = load(KEYS.GYM_LOGS) || {};
    const recentGymDates = Object.keys(gymLogs).sort().reverse().slice(0, 7);
    const recentGymLogs = recentGymDates.map((dk) => ({
      date: dk,
      sessions: (gymLogs[dk]?.sessions || []).map((s) => ({
        title: s.title,
        completed: Boolean(s.completed),
        note: s.note || '',
        exercises: (s.exercises || [])
          .filter((e) => e.done || e.weight || e.actual)
          .map((e) => `${e.name}: ${e.weight ? `${e.weight}kg` : 'bw'} ${e.actual || e.target}${e.done ? ' ✓' : ''}`),
      })),
    }));

    const goals = load(KEYS.GOALS) || { monthlyKm: 180, yearlyKm: 1800 };
    const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const todayLabel = dayNames[new Date().getDay()];

    let trainingSummary = null;
    if (includeTrainingSummary && Array.isArray(activities) && activities.length > 0) {
      const loadStats = computeTrainingLoadSeries(activities, 28).current;
      const allowance = computeDailyRecommendedDistance(activities);
      const tomorrowDate = new Date();
      tomorrowDate.setDate(tomorrowDate.getDate() + 1);
      const tomorrowAllowance = computeDailyRecommendedDistance(activities, tomorrowDate);

      // Day-by-day last 7 days (runs + load) so Coach checks exact latest week!
      const last7Days = [];
      for (let i = 6; i >= 0; i--) {
        const dt = new Date();
        dt.setDate(dt.getDate() - i);
        const key = toDateKey(dt);
        const dayActs = activities.filter((a) => a.date === key);
        const runKm = Number(
          dayActs
            .filter((a) => isRunSport(a))
            .reduce((s, a) => s + (a.distanceKm || 0), 0)
            .toFixed(1)
        );
        last7Days.push({
          date: key,
          day: dayNames[dt.getDay()],
          runKm,
          sessions: dayActs.map((a) => `${a.name} (${a.type}, ${a.distanceKm}km, ${a.duration}, ${a.pace}${a.avgHR ? `, ${a.avgHR}bpm` : ''})`),
        });
      }

      // Longest run in the last 30 days
      const cutoff30 = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const runsLast30 = activities.filter((a) => {
        if (!isRunSport(a) || !a.startDateLocal) return false;
        const ts = new Date(a.startDateLocal).getTime();
        return !Number.isNaN(ts) && ts >= cutoff30;
      });
      const longestRun30 = runsLast30.length > 0
        ? runsLast30.reduce((best, cur) => (cur.distanceKm > best.distanceKm ? cur : best))
        : null;

      const recentRuns = activities
        .filter((a) => isRunSport(a) || a.type === 'HYROX')
        .slice(0, 12)
        .map((a) => ({
          date: a.date,
          name: a.name,
          type: a.type,
          distanceKm: a.distanceKm,
          duration: a.duration,
          pace: a.pace,
          avgHR: a.avgHR || null,
          elevationM: a.elevation || 0,
        }));
      const weeklyVolumeLast8Weeks = buildWeeklyKm(activities).slice(-8).map((w) => ({
        weekStart: w.rawDate,
        km: w.km,
      }));
      trainingSummary = {
        todayAllowance: {
          recommendedKm: allowance.recommendedKm,
          minKm: allowance.minKm,
          maxSafeKm: allowance.maxSafeKm,
          ranTodayKm: allowance.ranTodayKm,
          ranYesterdayKm: allowance.ranYesterdayKm,
          intensityLabel: allowance.intensity.label,
          reason: allowance.summary,
        },
        tomorrowAllowance: {
          recommendedKm: tomorrowAllowance.recommendedKm,
          maxSafeKm: tomorrowAllowance.maxSafeKm,
          intensityLabel: tomorrowAllowance.intensity.label,
          reason: tomorrowAllowance.summary,
        },
        loadMetrics: {
          fitnessCTL: loadStats.ctl,
          fatigueATL: loadStats.atl,
          formTSB: loadStats.tsb,
          acwr: loadStats.acwr,
          acwrZone: loadStats.acwrStatus.label,
          last7DaysKm: loadStats.acuteKm,
          chronicWeeklyAvgKm: loadStats.chronicWeeklyKm,
        },
        longestRunLast30Days: longestRun30
          ? { date: longestRun30.date, name: longestRun30.name, distanceKm: longestRun30.distanceKm, duration: longestRun30.duration, pace: longestRun30.pace }
          : null,
        last7Days,
        weeklyVolumeLast8Weeks,
        recentRuns,
      };
    }

    return {
      today: todayKey,
      dayOfWeek: todayLabel,
      athleteProfile: {
        gender: profile.gender,
        age: profile.age,
        weightKg: profile.weight,
        heightCm: profile.height,
        activityFactor: profile.activity,
        dailyDeficitGoal: profile.deficit,
      },
      nutritionTargets: {
        calories: targets.target,
        maintenance: targets.maintenance,
        proteinG: targets.protein,
        carbsG: Math.round((targets.target * 0.45) / 4),
        fatG: Math.round((targets.target * 0.25) / 9),
      },
      todayNutritionEaten: eaten,
      todayRemaining: {
        calories: Math.round(targets.target - eaten.calories),
        proteinG: Math.round((targets.protein - eaten.protein) * 10) / 10,
      },
      todayMeals: todayMeals.map((m) => `${m.meal || 'Meal'}: ${m.food} (${Math.round(m.cal || 0)} kcal)`),
      weeklyGymSplit: gymTemplate.map((d) => ({
        day: d.label,
        planned: (d.sessions || []).map((s) => s.title),
      })),
      recentGymLogs,
      distanceGoals: goals,
      trainingSummary: trainingSummary || 'Not attached (user kept Strava summary toggle OFF)',
      morningCheckIn: {
        sleepHours: checkIn.sleepHrs || 'not specified',
        energyOutOf10: checkIn.energy || 'not specified',
        soreness: checkIn.soreness || 'not specified',
        userNote: checkIn.note || '',
      },
    };
  }, [checkIn, includeTrainingSummary, activities]);

  const sendMessage = async (textOverride) => {
    const text = (textOverride !== undefined ? textOverride : input).trim();
    if (!text || sending) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      ts: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);
    setError(null);

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, text: m.text }));
      const { reply, draftReply, critique, sources, timings, model, interactionId } = await askSportsCoach(
        apiMessages,
        athleteContext,
        lastInteractionId,
        critiqueMode,
        enableSearch
      );
      if (model) setModelName(model);
      if (interactionId) setLastInteractionId(interactionId);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: reply,
          draftReply: draftReply || null,
          critique: critique || null,
          sources: sources || [],
          timings: timings || null,
          ts: Date.now(),
        },
      ]);
    } catch (err) {
      setError(err.message || 'Could not reach Gemini coach.');
    } finally {
      setSending(false);
    }
  };

  const clearChat = () => {
    if (window.confirm('Clear your coach conversation history and reset saved memory?')) {
      setMessages([WELCOME_MSG]);
      setLastInteractionId(null);
      save('runnalyze_coach_interaction_id', null);
      resetCoachMemory();
      setError(null);
    }
  };

  return (
    <div className="fade-up" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="label-caps" style={{ color: T.brand, marginBottom: 6 }}>
            AI Sports & Nutrition Agent
          </div>
          <h1 style={{ fontFamily: T.display, fontSize: 32, fontWeight: 800, letterSpacing: '-0.03em', color: T.text }}>
            Me · Coach
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={() => setCritiqueMode((m) => (m === 'auto' ? 'on' : m === 'on' ? 'off' : 'auto'))}
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 11px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              border: `1px solid ${critiqueMode === 'off' ? T.border : critiqueMode === 'on' ? `${T.green}55` : `${T.blue}55`}`,
              background: critiqueMode === 'off' ? T.surfaceElevated : critiqueMode === 'on' ? T.greenSoft : T.blueSoft,
              color: critiqueMode === 'off' ? T.textSecondary : critiqueMode === 'on' ? T.green : T.blue,
            }}
            title="AUTO: runs Critic only on nutrition, hydration, injury/pain, or web-search questions (fast 1-call for data-backed runs). Click to cycle AUTO / ON / OFF."
          >
            <IconCheck size={12} /> Critic {critiqueMode.toUpperCase()}
          </button>
          <button
            onClick={() => setEnableSearch((v) => !v)}
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 11px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              border: `1px solid ${enableSearch ? `${T.blue}55` : T.border}`,
              background: enableSearch ? T.blueSoft : T.surfaceElevated,
              color: enableSearch ? T.blue : T.textSecondary,
            }}
            title="Enable live Google Search citations (adds a few seconds)"
          >
            Web Search {enableSearch ? 'ON' : 'OFF'}
          </button>
          <button
            onClick={() => setIncludeTrainingSummary((v) => !v)}
            className="mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 11px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              border: `1px solid ${includeTrainingSummary ? `${T.green}55` : `${T.amber}66`}`,
              background: includeTrainingSummary ? T.greenSoft : T.amberSoft,
              color: includeTrainingSummary ? T.green : T.amber,
            }}
            title="Opt-in: attach last 7 days, CTL/ATL/TSB/ACWR, longest run & today/tomorrow allowance (Strava API policy note in right panel)"
          >
            <IconFlame size={12} /> Training Data {includeTrainingSummary ? 'ON' : 'OFF'}
          </button>
          <Tag label="Sports · Gym · Nutrition Only" color={T.blue} bg={T.blueSoft} />
          {modelName && <Tag label={modelName} color={T.amber} bg={T.amberSoft} />}
          <button onClick={clearChat} className="btn-secondary" style={{ padding: '7px 11px', fontSize: 12 }}>
            <IconTrash size={13} /> Clear Chat
          </button>
        </div>
      </div>

      {/* Main Split: Chat + Context Sidebar */}
      <div className="dashboard-main-grid" style={{ alignItems: 'start' }}>
        {/* Chat Card */}
        <Card style={{ padding: 0, display: 'flex', flexDirection: 'column', height: 'calc(100vh - 250px)', minHeight: 500, overflow: 'hidden' }}>
          {/* Messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isUser ? 'flex-end' : 'flex-start',
                  }}
                >
                  <div
                    style={{
                      maxWidth: '88%',
                      padding: '12px 15px',
                      borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                      background: isUser ? T.brand : T.surfaceElevated,
                      border: isUser ? 'none' : `1px solid ${T.border}`,
                      color: isUser ? '#fff' : T.textSecondary,
                      fontSize: 13.5,
                      lineHeight: 1.55,
                    }}
                  >
                    {isUser ? m.text : renderFormattedText(m.text)}
                  </div>

                  {/* Independent Critique Agent Verification Badge & Expandable Report */}
                  {!isUser && m.critique && (
                    <div style={{ maxWidth: '88%', marginTop: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          className="mono"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 10,
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: 999,
                            color: m.critique.verdict === 'approved' ? T.green : m.critique.verdict === 'revised' ? T.amber : m.critique.verdict === 'fast_path' ? T.blue : T.muted,
                            background: m.critique.verdict === 'approved' ? T.greenSoft : m.critique.verdict === 'revised' ? T.amberSoft : m.critique.verdict === 'fast_path' ? T.blueSoft : T.surfaceElevated,
                            border: `1px solid ${m.critique.verdict === 'approved' ? `${T.green}44` : m.critique.verdict === 'revised' ? `${T.amber}44` : m.critique.verdict === 'fast_path' ? `${T.blue}44` : T.border}`,
                          }}
                        >
                          <IconCheck size={10} />
                          {m.critique.verdict === 'approved'
                            ? `Critic Approved${m.critique.score ? ` · ${m.critique.score}/10` : ''}`
                            : m.critique.verdict === 'revised'
                              ? `Critic Revised${m.critique.score ? ` (draft ${m.critique.score}/10)` : ''}`
                              : m.critique.verdict === 'fast_path'
                                ? 'Direct · Data-Grounded'
                                : 'Draft (Critic skipped)'}
                        </span>

                        {(m.critique.critiqueNote || m.critique.issues?.length > 0 || m.draftReply) && (
                          <button
                            onClick={() => setOpenCritiqueIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                            className="mono"
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: T.muted,
                              fontSize: 10,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                            }}
                          >
                            {openCritiqueIds[m.id] ? 'Hide critique' : 'View critique'}
                          </button>
                        )}
                      </div>

                      {openCritiqueIds[m.id] && (
                        <div
                          className="fade-up"
                          style={{
                            marginTop: 6,
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: '#0d1218',
                            border: `1px solid ${T.border}`,
                            fontSize: 11.5,
                            color: T.textSecondary,
                            lineHeight: 1.5,
                          }}
                        >
                          {m.critique.critiqueNote && (
                            <div style={{ color: T.text, marginBottom: 6 }}>
                              <strong>Review:</strong> {m.critique.critiqueNote}
                            </div>
                          )}
                          {m.critique.issues?.length > 0 && (
                            <div style={{ marginBottom: 6 }}>
                              <span className="label-caps" style={{ fontSize: 9, color: T.amber }}>Tightened / Fixed</span>
                              {m.critique.issues.map((iss, idx) => (
                                <div key={idx} style={{ paddingLeft: 8, marginTop: 2 }}>• {iss}</div>
                              ))}
                            </div>
                          )}
                          {m.critique.strengths?.length > 0 && (
                            <div style={{ marginBottom: m.draftReply ? 8 : 0 }}>
                              <span className="label-caps" style={{ fontSize: 9, color: T.green }}>Verified Strengths</span>
                              {m.critique.strengths.map((str, idx) => (
                                <div key={idx} style={{ paddingLeft: 8, marginTop: 2 }}>• {str}</div>
                              ))}
                            </div>
                          )}
                          {m.draftReply && (
                            <div>
                              <button
                                onClick={() => setOpenDraftIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                                className="btn-secondary"
                                style={{ padding: '4px 8px', fontSize: 10 }}
                              >
                                {openDraftIds[m.id] ? 'Hide original Coach draft' : 'Compare original Coach draft'}
                              </button>
                              {openDraftIds[m.id] && (
                                <div style={{ marginTop: 6, padding: 10, borderRadius: 8, background: T.surfaceElevated, border: `1px solid ${T.border}`, fontSize: 11.5, color: T.muted }}>
                                  {renderFormattedText(m.draftReply)}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Web Search Grounding Sources */}
                  {!isUser && Array.isArray(m.sources) && m.sources.length > 0 && (
                    <div style={{ maxWidth: '88%', marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <span className="label-caps" style={{ fontSize: 9, color: T.muted }}>Sources:</span>
                      {m.sources.map((s) => (
                        <a
                          key={s.url}
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="mono"
                          style={{
                            fontSize: 10,
                            color: T.blue,
                            background: T.blueSoft,
                            border: `1px solid ${T.blue}33`,
                            borderRadius: 999,
                            padding: '2px 8px',
                            textDecoration: 'none',
                            maxWidth: 190,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {s.title}
                        </a>
                      ))}
                    </div>
                  )}

                  <span className="mono" style={{ fontSize: 9, color: T.muted, marginTop: 4, padding: '0 4px' }}>
                    {isUser ? 'You' : 'Coach'} · {new Date(m.ts || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    {!isUser && m.timings?.totalMs ? ` · ${(m.timings.totalMs / 1000).toFixed(1)}s` : ''}
                  </span>
                </div>
              );
            })}

            {sending && (
              <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                <div
                  style={{
                    padding: '12px 16px',
                    borderRadius: '14px 14px 14px 4px',
                    background: T.surfaceElevated,
                    border: `1px solid ${T.border}`,
                    color: T.textSecondary,
                    fontSize: 13,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <IconSparkle size={14} color={T.brand} className="spin" />
                  {critiqueMode === 'on' ? 'Coach drafting + Critic verifying...' : critiqueMode === 'auto' ? 'Analyzing your question...' : 'Thinking...'}
                </div>
              </div>
            )}
            <div ref={scrollRef} />
          </div>

          {/* Quick Prompts */}
          {!includeTrainingSummary && (
            <div
              style={{
                padding: '8px 16px',
                borderTop: `1px solid ${T.amber}33`,
                background: 'rgba(245, 158, 11, 0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                fontSize: 11.5,
                color: T.amber,
              }}
            >
              <span>
                <strong>Training Data is OFF</strong> — Coach cannot see your last 7 days, CTL/ATL/TSB, ACWR, or recent runs yet.
              </span>
              <button
                onClick={() => setIncludeTrainingSummary(true)}
                className="mono"
                style={{
                  background: T.amber,
                  color: '#090c10',
                  border: 'none',
                  borderRadius: 7,
                  padding: '4px 10px',
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Turn ON for Coaching
              </button>
            </div>
          )}

          <div style={{ padding: '10px 16px 0', borderTop: `1px solid ${T.border}`, display: 'flex', flexWrap: 'wrap', gap: 6, background: '#0d1218' }}>
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => sendMessage(q)}
                disabled={sending}
                style={{
                  background: T.surfaceElevated,
                  border: `1px solid ${T.border}`,
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: 11,
                  color: T.textSecondary,
                  cursor: sending ? 'not-allowed' : 'pointer',
                  textAlign: 'left',
                }}
              >
                {q.length > 48 ? `${q.slice(0, 48)}…` : q}
              </button>
            ))}
          </div>

          {/* Error Banner */}
          {error && (
            <div style={{ margin: '10px 16px 0', padding: '9px 12px', borderRadius: 9, background: T.redSoft, border: `1px solid ${T.red}44`, color: T.red, fontSize: 12 }}>
              {error}
            </div>
          )}

          {/* Input Bar */}
          <div style={{ padding: 14, display: 'flex', gap: 10, alignItems: 'flex-end', background: '#0d1218' }}>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Ask about a run, pacing, workout, gym lift, breakfast, carbs, or electrolytes... (Enter to send)"
              rows={2}
              className="input-dark"
              style={{ flex: 1, resize: 'none', lineHeight: 1.45, fontSize: 13.5 }}
            />
            <button
              onClick={() => sendMessage()}
              disabled={sending || !input.trim()}
              className="btn-primary"
              style={{ padding: '12px 18px', height: 46 }}
            >
              <IconSparkle size={15} /> Send
            </button>
          </div>
        </Card>

        {/* Right Panel: Morning Check-In + Shared Context + Policy Note */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <SectionLabel color={T.amber} subtitle="Optional daily input shared with your coach">
              Morning Check-In
            </SectionLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="kpi-grid-3" style={{ gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-caps" style={{ fontSize: 9 }}>Sleep (h)</span>
                  <input
                    type="number"
                    step="0.5"
                    placeholder="7.5"
                    value={checkIn.sleepHrs}
                    onChange={(e) => setCheckIn((c) => ({ ...c, sleepHrs: e.target.value }))}
                    className="input-dark mono"
                    style={{ padding: '7px 8px', fontSize: 12 }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-caps" style={{ fontSize: 9 }}>Energy</span>
                  <select
                    value={checkIn.energy}
                    onChange={(e) => setCheckIn((c) => ({ ...c, energy: e.target.value }))}
                    className="input-dark mono"
                    style={{ padding: '7px 6px', fontSize: 12 }}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={String(n)}>{n}/10</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="label-caps" style={{ fontSize: 9 }}>Soreness</span>
                  <select
                    value={checkIn.soreness}
                    onChange={(e) => setCheckIn((c) => ({ ...c, soreness: e.target.value }))}
                    className="input-dark"
                    style={{ padding: '7px 6px', fontSize: 12 }}
                  >
                    <option value="None">None</option>
                    <option value="Low">Low</option>
                    <option value="Moderate">Moderate</option>
                    <option value="High">High</option>
                  </select>
                </label>
              </div>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="label-caps" style={{ fontSize: 9 }}>Recent Run / Race Note (optional)</span>
                <textarea
                  rows={2}
                  value={checkIn.note}
                  onChange={(e) => setCheckIn((c) => ({ ...c, note: e.target.value }))}
                  placeholder="e.g. Ran 14km yesterday, tight calves, aiming for 30km in 5 days..."
                  className="input-dark"
                  style={{ fontSize: 12, resize: 'vertical' }}
                />
              </label>
            </div>
          </Card>

          <Card>
            <SectionLabel color={T.green} subtitle="Live local data sent as context on every message">
              Context Shared
            </SectionLabel>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: T.textSecondary }}>
              {[
                { label: 'Athlete profile & macro targets', detail: `${athleteContext.nutritionTargets.calories} kcal · ${athleteContext.nutritionTargets.proteinG}g P` },
                { label: "Today's logged meals", detail: `${athleteContext.todayNutritionEaten.calories} kcal (${athleteContext.todayMeals.length} items)` },
                { label: 'Weekly gym split & last 7 logs', detail: `${athleteContext.recentGymLogs.length} logged days` },
                { label: 'Distance goals & check-in', detail: `${athleteContext.distanceGoals.monthlyKm} km/mo` },
              ].map((item) => (
                <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, background: T.surfaceElevated, border: `1px solid ${T.border}` }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: T.text }}>
                    <IconCheck size={13} color={T.green} /> {item.label}
                  </span>
                  <span className="mono" style={{ fontSize: 10, color: T.muted, whiteSpace: 'nowrap' }}>{item.detail}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card style={{ background: 'rgba(56, 189, 248, 0.06)', borderColor: `${T.blue}33` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <IconFlame size={14} color={T.blue} />
                <span className="label-caps" style={{ fontSize: 10, color: T.blue }}>Strava Training Summary</span>
              </div>
              <button
                onClick={() => setIncludeTrainingSummary((v) => !v)}
                className="mono"
                style={{
                  padding: '3px 9px',
                  borderRadius: 999,
                  fontSize: 10,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: `1px solid ${includeTrainingSummary ? T.green : T.borderStrong}`,
                  background: includeTrainingSummary ? T.greenSoft : T.surfaceElevated,
                  color: includeTrainingSummary ? T.green : T.textSecondary,
                }}
              >
                {includeTrainingSummary ? 'ON' : 'OFF'}
              </button>
            </div>
            <div style={{ fontSize: 11.5, color: T.textSecondary, lineHeight: 1.55 }}>
              {includeTrainingSummary
                ? `Sharing compact summary (${Math.min(12, activities.length)} recent runs, 8-wk km, CTL/ATL/TSB/ACWR & today's allowance — no GPS routes).`
                : "Off by default to follow Strava's API policy restricting sending API data to third-party LLMs. Toggle ON only for your own private local coaching, paste stats in Check-In, or connect Strava's official MCP (mcp.strava.com/mcp) in Gemini/Claude."}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
