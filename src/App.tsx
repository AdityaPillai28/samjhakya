import { Navigate, Route, Routes } from 'react-router-dom';
import NurseDashboard from './pages/NurseDashboard';
import PatientPage from './pages/PatientPage';
import SessionPage from './pages/SessionPage';
import CallPage from './pages/CallPage';
import { MicDeniedPage, NotFoundPage, UnsupportedPage } from './pages/InfoPages';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/nurse" replace />} />
      <Route path="/nurse" element={<NurseDashboard />} />
      <Route path="/patient/:id" element={<PatientPage />} />
      <Route path="/session/:id" element={<SessionPage />} />
      <Route path="/call/:id" element={<CallPage />} />
      <Route path="/mic-denied" element={<MicDeniedPage />} />
      <Route path="/unsupported" element={<UnsupportedPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
