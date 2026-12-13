import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import NurseDashboard from './pages/NurseDashboard';
import PatientPage from './pages/PatientPage';
import SessionPage from './pages/SessionPage';
import FamilyLinePage from './pages/FamilyLinePage';
import OutcomesPage from './pages/OutcomesPage';
import CallPage from './pages/CallPage';
import AgentCallPage from './pages/AgentCallPage';
import FieldStudyPage from './pages/FieldStudyPage';
import { JuryBoardPage, JuryJoinPage } from './pages/JuryPages';
import { ErrorBoundary, PageCrash } from './components/ErrorBoundary';
import { MicDeniedPage, NotFoundPage, UnsupportedPage } from './pages/InfoPages';

export default function App() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  return (
    <div key={location.pathname} className="min-h-full animate-page">
      <ErrorBoundary resetKey={location.pathname} fallback={(error) => <PageCrash error={error} />}>
        <Routes location={location}>
          <Route path="/" element={<Navigate to="/nurse" replace />} />
          <Route path="/nurse" element={<NurseDashboard />} />
          <Route path="/patient/:id" element={<PatientPage />} />
          <Route path="/session/:id" element={<SessionPage />} />
          <Route path="/call/:id" element={<CallPage />} />
          <Route path="/agent/:id" element={<AgentCallPage />} />
          <Route path="/line/:id" element={<FamilyLinePage />} />
          <Route path="/outcomes" element={<OutcomesPage />} />
          <Route path="/field" element={<FieldStudyPage />} />
          <Route path="/jury" element={<JuryBoardPage />} />
          <Route path="/j" element={<JuryJoinPage />} />
          <Route path="/mic-denied" element={<MicDeniedPage />} />
          <Route path="/unsupported" element={<UnsupportedPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </ErrorBoundary>
    </div>
  );
}
