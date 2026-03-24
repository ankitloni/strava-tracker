import React, { useState } from 'react';
import Dashboard from './components/Dashboard';
import Timetable from './components/Timetable';
import CalorieTracker from './components/CalorieTracker';
import RacePredictor from './components/RacePredictor';
import Activities from './components/Activities';
import T from './styles/theme';
import { ActivityModal } from './components/UI';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'STATISTICS', icon: '📊', color: T.blue },
  { id: 'activities', label: 'ACTIVITIES', icon: '🏃', color: T.black },
  { id: 'timetable', label: 'WORKOUT', icon: '⚡', color: T.red },
  { id: 'predictor', label: 'PROJECTION', icon: '🎯', color: T.yellow },
  { id: 'nutrition', label: 'NUTRITION', icon: '🥩', color: T.black }
];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedActivity, setSelectedActivity] = useState(null);

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard': return <Dashboard onSelectActivity={setSelectedActivity} />;
      case 'activities': return <Activities onSelectActivity={setSelectedActivity} />;
      case 'timetable': return <Timetable />;
      case 'predictor': return <RacePredictor />;
      case 'nutrition': return <CalorieTracker />;
      default: return <Dashboard />;
    }
  };

  return (
    <div className="bauhaus-grid" style={{ display: 'flex', minHeight: '100vh' }}>
      {/* Neo-Brutalist Sidebar */}
      <aside style={{
        width: 320,
        background: T.white,
        borderRight: T.thick,
        display: 'flex',
        flexDirection: 'column',
        position: 'sticky',
        top: 0,
        height: '100vh',
        zIndex: 100
      }}>
        <div style={{ padding: '40px', borderBottom: T.thick, background: T.black, color: T.white }}>
          <div className="label-mono" style={{ color: T.yellow, marginBottom: 12 }}>HYROX.io</div>
          <h1 style={{ fontSize: 48, fontWeight: 900, lineHeight: 0.9, letterSpacing: '-0.04em' }}>ATHLETE</h1>
          <div className="label-mono" style={{ marginTop: 12, borderTop: T.thin, borderColor: T.white, paddingTop: 12, fontSize: 10 }}>ELITE_DIVISION</div>
        </div>

        <nav style={{ flex: 1, padding: '40px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {NAV_ITEMS.map((item, i) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: isActive ? item.color : T.white,
                  color: isActive ? T.white : T.black,
                  border: T.medium,
                  padding: '20px 24px',
                  cursor: 'pointer',
                  fontWeight: 900,
                  fontSize: 14,
                  textAlign: 'left',
                  boxShadow: isActive ? 'none' : T.shadowSm,
                  transform: isActive ? 'translate(4px, 4px)' : 'none',
                  transition: 'all 0.1s'
                }}
              >
                <div style={{ width: 24, height: 24, border: `2px solid ${isActive ? T.white : item.color}`, background: isActive ? T.white : 'transparent', marginRight: 16 }} />
                <span className="label-mono">0{i+1}. {item.label}</span>
              </button>
            );
          })}
        </nav>

        <div style={{ padding: '32px', borderTop: T.thick, background: T.bg }}>
           <div className="label-mono" style={{ fontSize: 10, color: T.mutedForeground }}>SYSTEM_STATUS</div>
           <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
             <div style={{ width: 12, height: 12, background: T.red, borderRadius: '50%' }} />
             <div style={{ fontWeight: 900 }}>ALL_SYSTEMS_GO</div>
           </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main style={{ flex: 1, padding: '80px', overflowY: 'auto', maxWidth: 1400, margin: '0 auto' }}>
        {renderContent()}
      </main>

      <ActivityModal activity={selectedActivity} onClose={() => setSelectedActivity(null)} />
    </div>
  );
}
