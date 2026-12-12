import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { AppShell } from './components/layout/AppShell';
import { TooltipProvider } from './components/ui/tooltip';
import { Skeleton } from './components/ui/misc';
import { useApplyTheme, useIsDark } from './hooks/useTheme';

const Overview = lazy(() => import('./pages/Overview'));
const Patients = lazy(() => import('./pages/Patients'));
const PatientProfile = lazy(() => import('./pages/PatientProfile'));
const Appointments = lazy(() => import('./pages/Appointments'));
const Doctors = lazy(() => import('./pages/Doctors'));
const Departments = lazy(() => import('./pages/Departments'));
const Monitoring = lazy(() => import('./pages/Monitoring'));
const Icu = lazy(() => import('./pages/Icu'));
const Emergency = lazy(() => import('./pages/Emergency'));
const Laboratory = lazy(() => import('./pages/Laboratory'));
const Pharmacy = lazy(() => import('./pages/Pharmacy'));
const Records = lazy(() => import('./pages/Records'));
const AiInsights = lazy(() => import('./pages/AiInsights'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Reports = lazy(() => import('./pages/Reports'));
const Discharge = lazy(() => import('./pages/Discharge'));
const Beds = lazy(() => import('./pages/Beds'));
const Staff = lazy(() => import('./pages/Staff'));
const Billing = lazy(() => import('./pages/Billing'));
const Settings = lazy(() => import('./pages/Settings'));
const Help = lazy(() => import('./pages/Help'));
const SignedOut = lazy(() => import('./pages/SignedOut'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageFallback() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[132px] rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-[360px] rounded-xl" />
    </div>
  );
}

export function App() {
  useApplyTheme();
  const dark = useIsDark();
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <Routes>
          <Route path="/signed-out" element={<Suspense fallback={null}><SignedOut /></Suspense>} />
          <Route element={<AppShell />}>
            {(
              [
                ['/', Overview],
                ['/patients', Patients],
                ['/patients/:id', PatientProfile],
                ['/appointments', Appointments],
                ['/doctors', Doctors],
                ['/departments', Departments],
                ['/monitoring', Monitoring],
                ['/icu', Icu],
                ['/emergency', Emergency],
                ['/laboratory', Laboratory],
                ['/pharmacy', Pharmacy],
                ['/records', Records],
                ['/ai', AiInsights],
                ['/analytics', Analytics],
                ['/reports', Reports],
                ['/discharge', Discharge],
                ['/beds', Beds],
                ['/staff', Staff],
                ['/billing', Billing],
                ['/settings', Settings],
                ['/help', Help],
                ['*', NotFound],
              ] as const
            ).map(([path, Page]) => (
              <Route
                key={path}
                path={path}
                element={
                  <Suspense fallback={<PageFallback />}>
                    <Page />
                  </Suspense>
                }
              />
            ))}
          </Route>
        </Routes>
        <Toaster
          position="bottom-right"
          theme={dark ? 'dark' : 'light'}
          closeButton
          toastOptions={{
            classNames: {
              toast: '!rounded-lg !border-0 !bg-surface !text-ink !shadow-pop !font-sans',
              description: '!text-ink-2',
              actionButton: '!bg-brand !text-white',
            },
          }}
        />
      </TooltipProvider>
    </MotionConfig>
  );
}
