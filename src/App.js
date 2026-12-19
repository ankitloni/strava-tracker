import React, { useState } from 'react';
import Dashboard from './components/Dashboard';
import Timetable from './components/Timetable';
import CalorieTracker from './components/CalorieTracker';
import RacePredictor from './components/RacePredictor';
import Activities from './components/Activities';
import CoachTab from './components/CoachTab';
import PasscodeGate from './components/PasscodeGate';
import StravaStatusBar from './components/StravaStatusBar';
import { StravaProvider, useStrava } from './context/StravaContext';
import T from './styles/theme';
import { ActivityModal } from './components/UI';
import {
  IconActivity,
  IconDashboard,
  IconDumbbell,
  IconFlame,
  IconSparkle,
  IconTarget,
} from './components/Icons';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview', short: 'Stats', icon: IconDashboard, accent: T.brand },
  { id: 'activities', label: 'Activities', short: 'Log', icon: IconActivity, accent: T.blue },
  { id: 'timetable', label: 'Workout', short: 'Gym', icon: IconDumbbell, accent: T.purple },
  { id: 'predictor', label: 'Projections', short: 'Race', icon: IconTarget, accent: T.amber },
  { id: 'nutrition', label: 'Nutrition', short: 'Fuel', icon: IconFlame, accent: T.green },
  { id: 'me', label: 'Me', short: 'Me', icon: IconSparkle, accent: T.brand },
];

function SidebarFooter() {
  const { status, proxyOffline, activities } = useStrava();
  const isConnected = Boolean(status?.connected);
  const dotColor = proxyOffline || !isConnected ? T.red : T.green;
  const label = proxyOffline
    ? 'Proxy offline'
    : !status?.configured
      ? 'Setup needed'
      : isConnected
        ? `${activities.length} synced`
        : 'Not connected';

  return (
    <div style={{ padding: '16px 18px', borderTop: `1px solid ${T.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: dotColor,
              boxShadow: `0 0 8px ${dotColor}AA`,
            }}
          />
          <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{label}</span>
        </div>
        <span className="mono" style={{ fontSize: 10, color: T.muted }}>
          OAuth 2.0
        </span>
      </div>
      <div className="mono" style={{ fontSize: 10, color: T.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {status?.apiBaseUrl ? status.apiBaseUrl.replace('https://', '') : 'api/v3 proxy'}
      </div>
    </div>
  );
}

function BrandMark({ compact = false }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 11 }}>
      <div
        style={{
          width: compact ? 30 : 34,
          height: compact ? 30 : 34,
          borderRadius: 10,
          background: `linear-gradient(135deg, ${T.brand}, #ff7847)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(252, 76, 2, 0.35)',
          flexShrink: 0,
        }}
      >
        <IconActivity size={compact ? 16 : 18} color="#fff" strokeWidth={2.5} />
      </div>
      <div>
        <div
          style={{
            fontFamily: T.display,
            fontSize: compact ? 15 : 17,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            color: T.text,
            lineHeight: 1.05,
          }}
        >
          RUNN<span style={{ color: T.brand }}>ALYZE</span>
        </div>
        {!compact && (
          <div className="label-caps" style={{ fontSize: 9, color: T.muted, marginTop: 2 }}>
            Performance OS
          </div>
        )}
      </div>
    </div>
  );
}

function AppShell() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedActivity, setSelectedActivity] = useState(null);

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard': return <Dashboard onSelectActivity={setSelectedActivity} onNavigate={setActiveTab} />;
      case 'activities': return <Activities onSelectActivity={setSelectedActivity} />;
      case 'timetable': return <Timetable />;
      case 'predictor': return <RacePredictor />;
      case 'nutrition': return <CalorieTracker />;
      case 'me': return <CoachTab />;
      default: return <Dashboard onSelectActivity={setSelectedActivity} onNavigate={setActiveTab} />;
    }
  };

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="app-sidebar">
        <div style={{ padding: '22px 20px', borderBottom: `1px solid ${T.border}` }}>
          <BrandMark />
        </div>

        <nav style={{ flex: 1, padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto' }}>
          <div className="label-caps" style={{ fontSize: 10, padding: '6px 10px 8px', color: T.muted }}>
            Training
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 11,
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${isActive ? `${item.accent}40` : 'transparent'}`,
                  background: isActive ? `${item.accent}18` : 'transparent',
                  color: isActive ? T.text : T.textSecondary,
                  fontSize: 13.5,
                  fontWeight: isActive ? 600 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.14s ease',
                  position: 'relative',
                }}
              >
                {isActive && (
                  <span
                    style={{
                      position: 'absolute',
                      left: -1,
                      top: '22%',
                      bottom: '22%',
                      width: 3,
                      borderRadius: 4,
                      background: item.accent,
                    }}
                  />
                )}
                <Icon size={17} color={isActive ? item.accent : T.muted} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <SidebarFooter />
      </aside>

      {/* Mobile Top Bar */}
      <header className="mobile-topbar">
        <BrandMark compact />
        <span className="label-caps" style={{ fontSize: 10, color: T.textSecondary }}>
          {NAV_ITEMS.find((i) => i.id === activeTab)?.label}
        </span>
      </header>

      {/* Main Content */}
      <main className="app-main">
        <StravaStatusBar />
        {renderContent()}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="mobile-bottom-nav">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: '6px 2px',
                border: 'none',
                background: 'transparent',
                color: isActive ? item.accent : T.muted,
                fontSize: 10,
                fontWeight: isActive ? 600 : 500,
                cursor: 'pointer',
              }}
            >
              <Icon size={18} />
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>

      <ActivityModal activity={selectedActivity} onClose={() => setSelectedActivity(null)} />
    </div>
  );
}

export default function App() {
  return (
    <PasscodeGate>
      <StravaProvider>
        <AppShell />
      </StravaProvider>
    </PasscodeGate>
  );
}
