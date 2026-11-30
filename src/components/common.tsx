import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { PatientStatus, Verdict } from '../shared/types';
import { useStore } from '../api';

export function Footer({ dark = false }: { dark?: boolean }) {
  return (
    <footer className={`py-4 px-4 text-center text-xs ${dark ? 'text-slate-300' : 'text-slate-200/80'}`}>
      Sample data for demonstration, not medical advice.
    </footer>
  );
}

const STATUS: Record<PatientStatus, { label: string; dot: string; cls: string }> = {
  alert: { label: 'ALERT', dot: 'bg-white', cls: 'bg-rose-600 text-white border-rose-700' },
  in_progress: { label: 'In progress', dot: 'bg-slate-700', cls: 'bg-slate-100 text-slate-800 border-slate-300/80' },
  not_started: { label: 'Not started', dot: 'bg-slate-400', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  all_clear: { label: 'All clear', dot: 'bg-white', cls: 'bg-slate-900 text-white border-slate-900' },
};

export function StatusPill({ status, big = false }: { status: PatientStatus; big?: boolean }) {
  const s = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-tight ${s.cls} ${big ? 'px-4 py-1.5 text-sm' : 'px-3 py-1 text-xs'}`}
      aria-label={`Status: ${s.label}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.label}
    </span>
  );
}

export const STATUS_ORDER: Record<PatientStatus, number> = { alert: 0, in_progress: 1, not_started: 2, all_clear: 3 };

const VERDICT: Record<Verdict | 'none', { label: string; cls: string }> = {
  understood: { label: 'Understood', cls: 'bg-slate-900 text-white border-slate-900' },
  partly: { label: 'Partly', cls: 'bg-slate-200 text-slate-800 border-slate-300' },
  wrong: { label: 'Wrong', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  none: { label: 'Not asked', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
};

export function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  const v = VERDICT[verdict ?? 'none'];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${v.cls}`}>
      {v.label}
    </span>
  );
}

export function AiBadge() {
  const { aiGrader, speechProvider } = useStore();
  if (aiGrader === 'unknown') return null;
  const speechLabel =
    speechProvider === 'sarvam' ? 'Sarvam AI' : speechProvider === 'bhashini' ? 'Bhashini' : 'Web Speech';
  const graderLabel = aiGrader === 'on' ? 'AI + Rule grader' : 'Rule grader';
  return (
    <span
      className="hidden sm:inline-flex items-center gap-2 rounded-full bg-slate-100/90 border border-slate-200/80 px-3 py-1 text-xs font-medium text-slate-600"
      title={
        aiGrader === 'on'
          ? 'AI grader active (stricter of rule + AI)'
          : 'AI grader: key not set — using deterministic rule grader'
      }
    >
      <span>{graderLabel}</span>
      <span className="text-slate-300" aria-hidden>
        |
      </span>
      <span>{speechLabel}</span>
    </span>
  );
}

export function NurseShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const { connected } = useStore();
  return (
    <div className="min-h-full flex flex-col relative overflow-x-hidden">
      <div className="max-w-6xl w-full mx-auto px-4 pt-4 sticky top-0 z-20">
        <header className="liquid-bar rounded-2xl sm:rounded-full px-4 sm:px-5 py-2 flex flex-wrap items-center gap-3">
          <Link to="/nurse" className="flex items-center gap-3 mr-auto">
            <img
              src="/logo.jpg"
              alt="SamjhaKya"
              className="h-10 sm:h-11 w-auto object-contain mix-blend-multiply select-none"
            />
            <span className="hidden md:inline text-xs font-medium text-slate-400 border-l border-slate-200 pl-3">
              Cardiology Ward
            </span>
          </Link>

          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 px-2"
            title={connected ? 'Live updates connected' : 'Connecting to live updates…'}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-slate-800' : 'bg-slate-300'}`} />
            {connected ? 'Live' : 'Syncing'}
          </span>
          <AiBadge />
          {right}
        </header>
      </div>
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-6">{children}</main>
      <Footer />
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-white" role="status">
      <span className="h-5 w-5 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden />
      <span className="font-medium text-sm">{label}</span>
    </div>
  );
}

/** Small two-tone chime via WebAudio (no audio assets needed). */
export function playChime() {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx: AudioContext = new Ctx();
    [880, 660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      const t = ctx.currentTime + i * 0.22;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.21);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch {
    /* audio blocked until the user interacts — toast still shows */
  }
}
