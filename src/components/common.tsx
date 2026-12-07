import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { PatientStatus, Verdict } from '../shared/types';
import { useStore } from '../api';

export function Footer({ dark = false }: { dark?: boolean }) {
  return (
    <footer className={`py-6 px-4 text-center text-[11px] tracking-wide ${dark ? 'text-paper/40' : 'text-ink-400'}`}>
      Sample data for demonstration, not medical advice.
    </footer>
  );
}

/** Clinical mark: a white cross on a hospital-blue tile, then the product name. */
export function Wordmark({ dark = false, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const text = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';
  const tile = size === 'lg' ? 'h-10 w-10' : size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${dark ? 'text-paper' : 'text-ink'}`} aria-label="SamjhaKya">
      <span className={`${tile} rounded-lg bg-med-600 grid place-items-center shrink-0 shadow-sm`} aria-hidden>
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="white">
          <path d="M9 2.5h6v6.5h6.5v6H15v6.5H9V15H2.5V9H9z" />
        </svg>
      </span>
      <span className={`${text} font-bold tracking-tight leading-none`} aria-hidden>
        Samjha<span className={dark ? 'text-med-300' : 'text-med-600'}>Kya</span>
      </span>
    </span>
  );
}

const STATUS: Record<PatientStatus, { label: string; dot: string; cls: string }> = {
  alert: { label: 'Alert', dot: 'bg-ember-600', cls: 'bg-ember-50 text-ember-700 border-ember-600/30' },
  in_progress: { label: 'In progress', dot: 'bg-med-600', cls: 'bg-med-50 text-med-700 border-med-200' },
  not_started: { label: 'Not started', dot: 'bg-ink-300', cls: 'bg-paper-100 text-ink-500 border-paper-300' },
  all_clear: { label: 'All clear', dot: 'bg-sage', cls: 'bg-sage-50 text-sage border-sage/30' },
};

export function StatusPill({ status, big = false }: { status: PatientStatus; big?: boolean }) {
  const s = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-semibold ${s.cls} ${big ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'}`}
      aria-label={`Status: ${s.label}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.label}
    </span>
  );
}

export const STATUS_ORDER: Record<PatientStatus, number> = { alert: 0, in_progress: 1, not_started: 2, all_clear: 3 };

const VERDICT: Record<Verdict | 'none', { label: string; cls: string }> = {
  understood: { label: 'Understood', cls: 'bg-sage-50 text-sage border-sage/30' },
  partly: { label: 'Partly', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  wrong: { label: 'Wrong', cls: 'bg-ember-50 text-ember-700 border-ember/30' },
  none: { label: 'Not asked', cls: 'bg-paper-100 text-ink-400 border-paper-300' },
};

export function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  const v = VERDICT[verdict ?? 'none'];
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${v.cls}`}>{v.label}</span>;
}

export function AiBadge() {
  const { aiGrader, speechProvider } = useStore();
  if (aiGrader === 'unknown') return null;
  const speechLabel = speechProvider === 'sarvam' ? 'Sarvam AI' : speechProvider === 'bhashini' ? 'Bhashini' : 'Web Speech';
  const graderLabel = aiGrader === 'on' ? 'AI + rule grader' : 'Rule grader';
  return (
    <span
      className="hidden sm:inline-flex items-center gap-2 text-xs text-ink-500"
      title={aiGrader === 'on' ? 'AI grader active (stricter of rule + AI)' : 'AI grader: key not set — using deterministic rule grader'}
    >
      <span>{graderLabel}</span>
      <span className="h-3 w-px bg-paper-300" aria-hidden />
      <span>{speechLabel}</span>
    </span>
  );
}

export function NurseShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const { connected } = useStore();
  return (
    <div className="min-h-full flex flex-col relative overflow-x-hidden">
      <header className="sticky top-0 z-20 liquid-bar !border-x-0 !border-t-0">
        <div className="max-w-7xl w-full mx-auto px-5 h-14 flex items-center gap-4">
          <Link to="/nurse" className="flex items-center gap-4 mr-auto">
            <Wordmark />
            <span className="hidden md:flex flex-col leading-tight border-l border-paper-300 pl-4">
              <span className="text-xs font-semibold text-ink-700">Cardiology · Ward 4B</span>
              <span className="text-[11px] text-ink-400">Discharge teach-back</span>
            </span>
          </Link>
          <span
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500"
            title={connected ? 'Live updates connected' : 'Connecting to live updates…'}
          >
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-sage' : 'bg-ink-300'}`} />
            {connected ? 'Live' : 'Syncing'}
          </span>
          <AiBadge />
          {right}
        </div>
      </header>
      <main className="flex-1 w-full max-w-7xl mx-auto px-5 py-6 sm:py-8">{children}</main>
      <Footer />
    </div>
  );
}

export function Spinner({ label = 'Loading…', dark = false }: { label?: string; dark?: boolean }) {
  return (
    <div className={`flex items-center justify-center gap-3 py-16 ${dark ? 'text-paper/70' : 'text-ink-500'}`} role="status">
      <span className={`h-4 w-4 rounded-full border animate-spin ${dark ? 'border-white/20 border-t-white' : 'border-med-100 border-t-med-600'}`} aria-hidden />
      <span className="text-sm">{label}</span>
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
