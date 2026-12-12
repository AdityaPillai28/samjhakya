import { Link, useLocation } from 'react-router-dom';
import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDownIcon } from './Icons';
import type { DbState, PatientStatus, Verdict } from '../shared/types';
import { api, useNurseSignedIn, useStore } from '../api';
import { PinPad } from './PinPad';

export function Footer({ dark = false }: { dark?: boolean }) {
  return (
    <footer className={`py-6 px-4 text-center text-[14px] ${dark ? 'text-paper/60' : 'text-ink-500'}`}>
      Sample data for demonstration, not medical advice.
    </footer>
  );
}

/** The mark: the family's speech tile (marigold, one square corner) with a tick. Said, and understood. */
export function Wordmark({ dark = false, onMarigold = false, size = 'md' }: { dark?: boolean; onMarigold?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const text = size === 'lg' ? 'text-[30px]' : size === 'sm' ? 'text-[19px]' : 'text-[23px]';
  const tile = size === 'lg' ? 'h-10 w-10' : size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${dark ? 'text-white' : 'text-ink'}`} aria-label="SamjhaKya">
      <svg viewBox="0 0 64 64" className={`${tile} shrink-0`} aria-hidden>
        <path d="M18 0h28a18 18 0 0 1 18 18v28a18 18 0 0 1-18 18H4a4 4 0 0 1-4-4V18A18 18 0 0 1 18 0z" fill={onMarigold ? '#121A3A' : '#FFB31A'} />
        <path d="M17 33l11 11 20-23" fill="none" stroke={onMarigold ? '#FFB31A' : '#121A3A'} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={`${text} font-display leading-none translate-y-[0.06em]`} aria-hidden>
        SamjhaKya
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
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border font-semibold ${s.cls} ${big ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs'}`}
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
      title={aiGrader === 'on' ? 'AI grader active (stricter of rule + AI)' : 'AI grader: key not set, using deterministic rule grader'}
    >
      <span>{graderLabel}</span>
      <span className="h-3 w-px bg-paper-300" aria-hidden />
      <span>{speechLabel}</span>
    </span>
  );
}

/** Aether Health, the hospital dashboard: same server at /hospital/, its own dev server in development. */
export const HOSPITAL_URL = import.meta.env.DEV ? 'http://localhost:5180/' : '/hospital/';

const TOOLS: { to: string; label: string }[] = [
  { to: '/story', label: 'The story' },
  { to: '/home/ramesh', label: 'Family’s phone' },
  { to: '/circle/ramesh', label: 'Family page' },
  { to: '/session/ramesh', label: 'Bedside voice check' },
  { to: '/call/ramesh', label: 'Day-3 call' },
  { to: '/field', label: 'Field study' },
  { to: '/jury', label: 'Jury mode' },
];

const NAV = [
  { to: '/nurse', label: 'Desk', on: (p: string) => p === '/nurse' },
  { to: '/patients', label: 'Patients', on: (p: string) => p === '/patients' || p.startsWith('/patient/') },
  { to: '/outcomes', label: 'Outcomes', on: (p: string) => p === '/outcomes' },
];

/** One bar, one line. The work gets the rest of the screen. */
function TopBar({ right }: { right?: ReactNode }) {
  const { state, connected, aiGrader } = useStore();
  const { pathname } = useLocation();
  const urgent = urgentCount(state);
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);
  const link = (on: boolean) =>
    `inline-flex items-center gap-2 h-10 px-3.5 rounded-xl text-[16px] font-semibold whitespace-nowrap transition-colors ${on ? 'bg-ink text-white' : 'text-ink-700 hover:bg-paper-200'}`;
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-paper-300">
      <div className="flex flex-wrap items-center gap-x-2 px-4 md:h-16 md:flex-nowrap lg:px-8">
        <Link to="/" className="mr-2 flex h-14 items-center lg:mr-6 shrink-0">
          <Wordmark size="sm" />
        </Link>
        <nav aria-label="Main" className="order-last -mx-1 flex w-full items-center gap-1 pb-2 md:order-none md:mx-0 md:w-auto md:pb-0">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} className={link(n.on(pathname))} aria-current={n.on(pathname) ? 'page' : undefined}>
              {n.label}
              {n.to === '/nurse' && urgent > 0 && (
                <span className="grid place-items-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-ember-600 text-white text-[13px] tabular-nums" aria-label={`${urgent} need you now`}>
                  {urgent}
                </span>
              )}
            </Link>
          ))}
          <a href={HOSPITAL_URL} className={`${link(false)} hidden md:inline-flex`}>
            Hospital system
          </a>
        </nav>
        <div className="ml-auto flex items-center gap-1 shrink-0">
          <span className="hidden xl:inline text-[14px] text-ink-500 mr-2">
            {connected ? 'Live' : 'Reconnecting'}, {aiGrader === 'on' ? 'AI and rules grading' : 'rules grading'}
          </span>
          {right && <span className="hidden sm:inline-flex">{right}</span>}
          <details ref={menu} className="relative">
            <summary className={`${link(false)} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
              More <ChevronDownIcon width={14} height={14} />
            </summary>
            <div className="absolute right-0 mt-2 w-60 rounded-xl border border-paper-300 bg-white p-1.5 shadow-lift">
              {TOOLS.map((t) => (
                <Link key={t.to} to={t.to} className={`block rounded-lg px-3 py-2 text-[16px] font-medium ${pathname === t.to ? 'bg-med-50 text-med-700' : 'text-ink-700 hover:bg-paper-100'}`}>
                  {t.label}
                </Link>
              ))}
              <button className="mt-1 w-full rounded-lg border-t border-paper-300 px-3 py-2 text-left text-[16px] font-medium text-ink-500 hover:bg-paper-100" onClick={() => api.signOut()}>
                Sign out
              </button>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

/** Families who need someone now: urgent or overdue open cases (or, before the case engine, open urgent alerts). */
function urgentCount(state: DbState | null): number {
  if (!state) return 0;
  const cases = (state as DbState & { cases?: { status: string; urgency: string; due_at: string }[] }).cases;
  if (Array.isArray(cases)) {
    const now = Date.now();
    return cases.filter((c) => (c.status === 'open' || c.status === 'taken' || c.status === 'reopened') && (c.urgency === 'now' || new Date(c.due_at).getTime() <= now)).length;
  }
  return state.alerts.filter((a) => !a.resolved && a.kind === 'red_flag').length;
}

/** Full-page nurse sign-in, shown by NurseShell until this tab holds a valid nurse token. */
function NurseSignIn() {
  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-2">
      <div className="bg-med-600 text-white flex flex-col justify-between gap-10 p-6 sm:p-12">
        <Link to="/"><Wordmark dark /></Link>
        <p className="font-display text-[40px] leading-[1.05] sm:text-[64px] max-w-[11ch]">What did the family say?</p>
        <p className="text-[17px] text-white/75 max-w-[38ch]">Cardiology, Ward 4B. Sample data for demonstration, not medical advice.</p>
      </div>
      <div className="grid place-items-center p-6">
        <div className="w-full max-w-sm">
          <PinPad hint="Enter the ward PIN to open the desk." onSuccess={() => {}} />
        </div>
      </div>
    </div>
  );
}

export function NurseShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const signedIn = useNurseSignedIn();
  if (!signedIn) return <NurseSignIn />;
  return (
    <div className="min-h-full flex flex-col">
      <TopBar right={right} />
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 lg:px-8 py-6 lg:py-8">{children}</main>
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
