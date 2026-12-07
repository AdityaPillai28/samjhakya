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

/** Typographic wordmark: a small ember orb, "Samjha" in serif, "क्या" in Devanagari. */
export function Wordmark({ dark = false, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const text = size === 'lg' ? 'text-[28px]' : size === 'sm' ? 'text-lg' : 'text-[22px]';
  const dot = size === 'lg' ? 'h-4 w-4' : 'h-3 w-3';
  return (
    <span className={`inline-flex items-center gap-2 select-none ${dark ? 'text-paper' : 'text-ink'}`} aria-label="SamjhaKya">
      <span
        className={`${dot} rounded-full shrink-0`}
        style={{ background: 'radial-gradient(circle at 35% 30%, #F2B8A6, #C8553D 55%, #2A130D)' }}
        aria-hidden
      />
      <span className={`font-display ${text} leading-none`} aria-hidden>
        Samjha<span className="text-ember italic" style={{ fontFamily: '"Noto Serif Devanagari", serif' }}>क्या</span>
      </span>
    </span>
  );
}

const STATUS: Record<PatientStatus, { label: string; dot: string; cls: string }> = {
  alert: { label: 'Alert', dot: 'bg-white animate-breathe', cls: 'bg-ember-600 text-white border-ember-600' },
  in_progress: { label: 'In progress', dot: 'bg-ink animate-breathe', cls: 'bg-white text-ink border-ink-300' },
  not_started: { label: 'Not started', dot: 'bg-ink-300', cls: 'bg-transparent text-ink-500 border-paper-300' },
  all_clear: { label: 'All clear', dot: 'bg-sage', cls: 'bg-sage-50 text-sage border-sage/30' },
};

export function StatusPill({ status, big = false }: { status: PatientStatus; big?: boolean }) {
  const s = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium tracking-tight ${s.cls} ${big ? 'px-4 py-1.5 text-sm' : 'px-2.5 py-0.5 text-xs'}`}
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
  partly: { label: 'Partly', cls: 'bg-paper-200 text-ink-700 border-paper-300' },
  wrong: { label: 'Wrong', cls: 'bg-ember-50 text-ember-700 border-ember/30' },
  none: { label: 'Not asked', cls: 'bg-transparent text-ink-400 border-paper-300' },
};

export function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  const v = VERDICT[verdict ?? 'none'];
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${v.cls}`}>{v.label}</span>;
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
        <div className="max-w-6xl w-full mx-auto px-5 h-16 flex items-center gap-4">
          <Link to="/nurse" className="flex items-center gap-4 mr-auto">
            <Wordmark />
            <span className="hidden md:inline eyebrow border-l border-paper-300 pl-4">Cardiology ward</span>
          </Link>
          <span
            className="inline-flex items-center gap-1.5 text-xs text-ink-500"
            title={connected ? 'Live updates connected' : 'Connecting to live updates…'}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-sage animate-breathe' : 'bg-ink-300'}`} />
            {connected ? 'Live' : 'Syncing'}
          </span>
          <AiBadge />
          {right}
        </div>
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 py-8 sm:py-10">{children}</main>
      <Footer />
    </div>
  );
}

export function Spinner({ label = 'Loading…', dark = false }: { label?: string; dark?: boolean }) {
  return (
    <div className={`flex items-center justify-center gap-3 py-16 ${dark ? 'text-paper/70' : 'text-ink-500'}`} role="status">
      <span className={`h-4 w-4 rounded-full border animate-spin ${dark ? 'border-white/20 border-t-white' : 'border-ink/15 border-t-ink'}`} aria-hidden />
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
