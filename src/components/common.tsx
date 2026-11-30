import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { PatientStatus, Verdict } from '../shared/types';
import { useStore } from '../api';

export function Footer({ dark = false }: { dark?: boolean }) {
  return (
    <footer className={`py-3 px-4 text-center text-xs ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
      Sample data for demonstration, not medical advice.
    </footer>
  );
}

const STATUS: Record<PatientStatus, { label: string; icon: string; cls: string }> = {
  alert: { label: 'ALERT', icon: '⚠', cls: 'bg-red-600 text-white border-red-700' },
  in_progress: { label: 'In progress', icon: '◐', cls: 'bg-blue-50 text-blue-800 border-blue-300' },
  not_started: { label: 'Not started', icon: '○', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  all_clear: { label: 'All clear', icon: '✓', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
};

export function StatusPill({ status, big = false }: { status: PatientStatus; big?: boolean }) {
  const s = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-bold ${s.cls} ${big ? 'px-4 py-1.5 text-base' : 'px-3 py-1 text-sm'}`}
      aria-label={`Status: ${s.label}`}
    >
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}

export const STATUS_ORDER: Record<PatientStatus, number> = { alert: 0, in_progress: 1, not_started: 2, all_clear: 3 };

const VERDICT: Record<Verdict | 'none', { label: string; icon: string; cls: string }> = {
  understood: { label: 'Understood', icon: '✓', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  partly: { label: 'Partly', icon: '◑', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  wrong: { label: 'Wrong', icon: '✗', cls: 'bg-red-50 text-red-800 border-red-300' },
  none: { label: 'Not asked', icon: '–', cls: 'bg-slate-50 text-slate-600 border-slate-300' },
};

export function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  const v = VERDICT[verdict ?? 'none'];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${v.cls}`}>
      <span aria-hidden>{v.icon}</span>
      {v.label}
    </span>
  );
}

export function AiBadge() {
  const { aiGrader, speechProvider } = useStore();
  if (aiGrader === 'unknown') return null;
  const speechLabel =
    speechProvider === 'sarvam'
      ? 'Speech: Sarvam AI'
      : speechProvider === 'bhashini'
        ? 'Speech: Bhashini'
        : 'Speech: Web Speech';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
          speechProvider === 'sarvam' || speechProvider === 'bhashini'
            ? 'bg-sky-50 border-sky-300 text-sky-900'
            : 'bg-slate-100 border-slate-300 text-slate-700'
        }`}
        title="Set SARVAM_API_KEY or BHASHINI_* in .env for server Indian-language STT/TTS"
      >
        🎙 {speechLabel}
      </span>
      {aiGrader === 'on' ? (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 px-3 py-1 text-xs font-semibold">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden /> AI grader on (+ rule grader)
        </span>
      ) : (
        <span
          className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 px-3 py-1 text-xs font-semibold"
          title="Set LLM_API_KEY in .env to enable the AI grader"
        >
          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden /> AI grader: key not set — using rule grader
        </span>
      )}
    </div>
  );
}

export function NurseShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const { connected } = useStore();
  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
          <Link to="/nurse" className="flex items-center gap-2 mr-auto">
            <span className="grid place-items-center h-9 w-9 rounded-xl bg-brand-500 text-white text-lg font-black" aria-hidden>
              स
            </span>
            <span>
              <span className="block font-extrabold text-lg leading-5">SamjhaKya</span>
              <span className="block text-xs text-slate-500">Discharge teach-back · Nurse view</span>
            </span>
          </Link>
          <span
            className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-slate-300'}`}
            title={connected ? 'Live updates connected' : 'Connecting to live updates…'}
            aria-label={connected ? 'Live' : 'Offline'}
          />
          <AiBadge />
          {right}
        </div>
      </header>
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-5">{children}</main>
      <Footer />
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500" role="status">
      <span className="h-5 w-5 rounded-full border-2 border-slate-300 border-t-brand-500 animate-spin" aria-hidden />
      {label}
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
