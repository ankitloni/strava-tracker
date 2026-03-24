import React, { useState, useEffect } from 'react';
import T from '../styles/theme';
import { Card, SectionLabel, Tag } from './UI';
import { fetchActivities, transformActivity, fetchActivityDetail } from '../data/stravaAPI';

const TYPE_COLOR = { Easy: T.accentTertiary, HYROX: T.destructive, Long: T.accent, Tempo: '#facc15', Gym: T.accentSecondary };

export default function Activities({ onSelectActivity }) {
    const [activities, setActivities] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        async function load() {
            try {
                setLoading(true);
                const raw = await fetchActivities(3);
                const transformed = raw.map(transformActivity);
                setActivities(transformed);
            } catch (e) {
                setError('DATA_UPLINK_FAILURE: UNABLE TO RETRIEVE TELEMETRY.');
                console.error(e);
            } finally {
                setLoading(false);
            }
        }
        load();
    }, []);

    if (loading) return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, color: T.accent, fontFamily: "'Share Tech Mono', monospace", flexDirection: 'column', gap: 20 }}>
            <div style={{ fontSize: 40, animation: 'glitch 0.2s infinite' }}>⟳</div>
            SYNCING_TELEMETRY_STREAM...
        </div>
    );

    if (error) return (
        <div style={{ background: T.white, border: `1px solid ${T.destructive}`, padding: 40, textAlign: 'center', clipPath: T.chamfer }}>
            <div style={{ color: T.destructive, fontSize: 18, marginBottom: 10, fontWeight: 800 }}>⚠ UPLINK_ERROR</div>
            <div style={{ color: T.mutedForeground, fontSize: 13 }}>{error}</div>
        </div>
    );

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
                <SectionLabel color={T.accent}>SYSTEM_TELEMETRY_LOG</SectionLabel>
                <div style={{
                    background: T.bg,
                    border: `1px solid ${T.border}`,
                    padding: '6px 14px',
                    color: T.accent,
                    fontSize: 11,
                    fontFamily: "'Share Tech Mono', monospace",
                    letterSpacing: '0.1em'
                }}>
                    LOGGED_SESSIONS: {activities.length}
                </div>
            </div>

            <Card style={{ padding: 1 }}>
                <div style={{ background: T.bg, padding: '8px 0' }}>
                    {/* Column headers */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px 110px 140px 100px', padding: '16px 24px', borderBottom: `1px solid ${T.border}` }}>
                        {['MODULE', 'DIST', 'DURA', 'PACE', 'TYPE'].map(h => (
                            <div key={h} style={{ color: T.mutedForeground, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.2em', fontFamily: "'Share Tech Mono', monospace" }}>{h}</div>
                        ))}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {activities.map((a, idx) => {
                            const color = TYPE_COLOR[a.type] || T.muted;
                            const paceVal = a.pace ? parseInt(a.pace.replace(':', '')) : 600;
                            const pacePct = Math.max(20, Math.min(100, 100 - (paceVal - 300) / 4));

                            return (
                                <div
                                    key={a.id}
                                    className="row-hover cyber-glitch"
                                    onClick={() => {
                                        console.log("Activity clicked:", a.id);
                                        onSelectActivity(a);
                                    }}
                                    style={{
                                        display: 'grid',
                                        gridTemplateColumns: '1fr 100px 110px 140px 100px',
                                        alignItems: 'center',
                                        padding: '20px 24px',
                                        background: idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)',
                                        borderLeft: `3px solid ${color}`,
                                        borderBottom: idx === activities.length - 1 ? 'none' : `1px solid rgba(255,255,255,0.05)`,
                                        cursor: 'pointer',
                                        position: 'relative'
                                    }}
                                >
                                    <div>
                                        <div style={{ color: T.text, fontWeight: 700, fontSize: 14, fontFamily: "'Share Tech Mono', monospace" }}>{a.name.toUpperCase()}</div>
                                        <div style={{ color: T.mutedForeground, fontSize: 10, marginTop: 4 }}>TIMESTAMP: {a.date}</div>
                                    </div>
                                    <div style={{ color: T.text, fontSize: 14, fontFamily: "'Orbitron', sans-serif", fontWeight: 700 }}>
                                        {a.distance} <span style={{ fontSize: 10, color: T.mutedForeground }}>KM</span>
                                    </div>
                                    <div style={{ color: T.mutedForeground, fontSize: 14, fontFamily: "'Share Tech Mono', monospace" }}>{a.duration}</div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                        <div style={{
                                            color: (() => {
                                                const parts = (a.pace || "").split(':');
                                                const sec = parseInt(parts[0]) * 60 + parseInt(parts[1] || 0);
                                                if (sec > 390) return T.accent;
                                                if (sec >= 330) return '#facc15';
                                                return T.destructive;
                                            })(),
                                            fontSize: 14,
                                            fontFamily: "'Share Tech Mono', monospace",
                                            fontWeight: 700
                                        }}>{a.pace}</div>
                                        <div style={{ width: 80, height: 2, background: 'rgba(255,255,255,0.05)' }}>
                                            <div style={{ width: `${pacePct}%`, height: '100%', background: color, boxShadow: `0 0 5px ${color}` }} />
                                        </div>
                                    </div>
                                    <div>
                                        <Tag label={a.type.toUpperCase()} color={color} bg={`${color}15`} />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </Card>
        </div>
    );
}

