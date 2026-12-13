import { Suspense, lazy, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import NurseDashboard, { DeskPage, PatientsPage } from './pages/NurseDashboard';
import StoryPage from './pages/StoryPage';
import PatientPage from './pages/PatientPage';
import PlanPage from './pages/PlanPage';
import RulebookPage from './pages/RulebookPage';
import SessionPage from './pages/SessionPage';
import FamilyLinePage from './pages/FamilyLinePage';
import OutcomesPage from './pages/OutcomesPage';
import CallPage from './pages/CallPage';
import AgentCallPage from './pages/AgentCallPage';
import FieldStudyPage from './pages/FieldStudyPage';
import { JuryBoardPage, JuryJoinPage } from './pages/JuryPages';
import CardPage from './pages/CardPage';
import CirclePage from './pages/CirclePage';
import HomePage from './pages/HomePage';
import { ErrorBoundary, PageCrash } from './components/ErrorBoundary';
import { MicDeniedPage, NotFoundPage, UnsupportedPage } from './pages/InfoPages';

// The landing page brings its own animation libraries and stylesheet: loaded only when "/" is opened.
const LandingPage = lazy(() => import('./pages/LandingPage'));

export default function App() {
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  return (
    <div key={location.pathname} className="min-h-full animate-page">
      <ErrorBoundary resetKey={location.pathname} fallback={(error) => <PageCrash error={error} />}>
        <Routes location={location}>
          <Route
            path="/"
            element={
              <Suspense fallback={null}>
                <LandingPage />
              </Suspense>
            }
          />
          <Route path="/nurse" element={<NurseDashboard />} />
          <Route path="/desk" element={<DeskPage />} />
          <Route path="/patients" element={<PatientsPage />} />
          <Route path="/story" element={<StoryPage />} />
          <Route path="/patient/:id" element={<PatientPage />} />
          <Route path="/plan/:id" element={<PlanPage />} />
          <Route path="/rulebook" element={<RulebookPage />} />
          <Route path="/session/:id" element={<SessionPage />} />
          <Route path="/call/:id" element={<CallPage />} />
          <Route path="/agent/:id" element={<AgentCallPage />} />
          <Route path="/line/:id" element={<FamilyLinePage />} />
          <Route path="/outcomes" element={<OutcomesPage />} />
          <Route path="/field" element={<FieldStudyPage />} />
          <Route path="/jury" element={<JuryBoardPage />} />
          <Route path="/j" element={<JuryJoinPage />} />
          <Route path="/home/:id" element={<HomePage />} />
          <Route path="/card/:token" element={<CardPage />} />
          <Route path="/circle/:id" element={<CirclePage />} />
          <Route path="/mic-denied" element={<MicDeniedPage />} />
          <Route path="/unsupported" element={<UnsupportedPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </ErrorBoundary>
    </div>
  );
}
