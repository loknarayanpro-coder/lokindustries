import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { AuthPage } from './pages/AuthPage';
import { VoiceOrb } from './components/ui/VoiceOrb';
import { ClickRipple } from './components/ui/ClickRipple';

// Route-level code splitting so initial mobile load stays fast
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ChatPage = lazy(() =>
  import('./pages/ChatPage').then((m) => ({ default: m.ChatPage })),
);
const LeadsPage = lazy(() =>
  import('./pages/LeadsPage').then((m) => ({ default: m.LeadsPage })),
);
const OutreachPage = lazy(() =>
  import('./pages/OutreachPage').then((m) => ({ default: m.OutreachPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const VoicePage = lazy(() =>
  import('./pages/VoicePage').then((m) => ({ default: m.VoicePage })),
);
const ModuleRoadmapPage = lazy(() =>
  import('./pages/ModuleRoadmapPage').then((m) => ({ default: m.ModuleRoadmapPage })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center bg-[#030302]">
      <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#f5c518]">
        Loading module…
      </span>
    </div>
  );
}

function AppRoutes() {
  const { loading, authenticated, error, refreshAuth } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[#030302]">
        <VoiceOrb state="idle" size="md" />
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#f5c518]">
          Initializing…
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#030302] p-6">
        <div className="hud-panel hud-chamfer w-full max-w-md space-y-4 p-6">
          <h1 className="font-display text-xl font-bold uppercase tracking-wider text-[#f5c518]">
            Backend Unreachable
          </h1>
          <p className="text-sm text-[#a8a391]">{error}</p>
          <p className="font-mono text-xs text-[#787364]">Check API server status and environment configuration</p>
          <button type="button" onClick={refreshAuth} className="gold-btn h-9 px-4 text-xs">
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return <AuthPage />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/chat/:id" element={<ChatPage />} />
          <Route path="/leads" element={<LeadsPage />} />
          <Route path="/outreach" element={<OutreachPage />} />
          <Route path="/memory" element={<ModuleRoadmapPage moduleKey="memory" />} />
          <Route path="/voice" element={<VoicePage />} />
          <Route path="/tasks" element={<ModuleRoadmapPage moduleKey="tasks" />} />
          <Route path="/projects" element={<ModuleRoadmapPage moduleKey="projects" />} />
          <Route path="/documents" element={<ModuleRoadmapPage moduleKey="documents" />} />
          <Route path="/automation" element={<ModuleRoadmapPage moduleKey="automation" />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ClickRipple />
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </MotionConfig>
  );
}
