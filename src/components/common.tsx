import { Link, useLocation } from 'react-router-dom';
import { AlertIcon, CheckIcon, ChevronDownIcon, GridIcon, MicSmallIcon, PhoneIcon, PulseIcon, UserIcon } from './Icons';
import type { ReactNode } from 'react';
import type { DbState, PatientStatus, Verdict } from '../shared/types';
import { api, useNurseSignedIn, useStore } from '../api';
import { PinPad } from './PinPad';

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

function SideLink({ to, icon, label, active, badge, external }: { to: string; icon: ReactNode; label: string; active: boolean; badge?: ReactNode; external?: boolean }) {
  const cls = `group flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-medium transition-colors ${
    active ? 'bg-med-50 text-med-800' : 'text-ink-500 hover:bg-paper-200 hover:text-ink'
  }`;
  const body = (
    <>
      <span className={`shrink-0 ${active ? 'text-med-700' : 'text-ink-400 group-hover:text-ink'}`}>{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {badge}
      {external && (
        <span aria-hidden className="text-ink-400">
          ↗
        </span>
      )}
    </>
  );
  return external ? (
    <a href={to} className={cls}>
      {body}
    </a>
  ) : (
    <Link to={to} className={cls} aria-current={active ? 'page' : undefined}>
      {body}
    </Link>
  );
}

/** Aether Health, the hospital dashboard: same server at /hospital/, its own dev server in development. */
export const HOSPITAL_URL = import.meta.env.DEV ? 'http://localhost:5180/' : '/hospital/';

const TOOLS: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/story', label: 'The story (stage)', icon: <PulseIcon width={16} height={16} /> },
  { to: '/session/ramesh', label: 'Bedside voice check', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/call/ramesh', label: 'Day-3 call', icon: <PhoneIcon width={16} height={16} /> },
  { to: '/home/ramesh', label: 'Family’s phone', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/circle/ramesh', label: 'Family page', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/line/ramesh', label: 'Family voice line (old)', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/field', label: 'Field study', icon: <CheckIcon width={16} height={16} /> },
  { to: '/jury', label: 'Jury mode', icon: <GridIcon width={16} height={16} /> },
];

function Sidebar() {
  const { state, connected, aiGrader, speechProvider } = useStore();
  const { pathname } = useLocation();
  const urgent = urgentCount(state);
  const speechLabel = speechProvider === 'sarvam' ? 'Sarvam AI' : speechProvider === 'bhashini' ? 'Bhashini' : 'Web Speech';
  const inTools = TOOLS.some((t) => pathname === t.to);

  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 z-30 w-[248px] flex-col bg-white border-r border-paper-300">
      <div className="px-5 pt-5 pb-4">
        <Link to="/nurse" className="block">
          <Wordmark />
        </Link>
        <p className="mt-2 text-xs text-ink-500">Cardiology · Ward 4B</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-3" aria-label="Main">
        <div className="space-y-0.5">
          <SideLink
            to="/nurse"
            icon={<AlertIcon width={16} height={16} />}
            label="Desk"
            active={pathname === '/nurse'}
            badge={
              urgent > 0 ? (
                <span className="grid place-items-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-ember-600 text-white text-[11px] font-bold tabular-nums" aria-label={`${urgent} need you now`}>
                  {urgent}
                </span>
              ) : undefined
            }
          />
          <SideLink to="/patients" icon={<UserIcon width={16} height={16} />} label="Patients" active={pathname === '/patients' || pathname.startsWith('/patient/') || pathname.startsWith('/plan/')} />
          <SideLink to="/rulebook" icon={<CheckIcon width={16} height={16} />} label="Rulebook" active={pathname === '/rulebook'} />
          <SideLink to="/outcomes" icon={<PulseIcon width={16} height={16} />} label="Outcomes" active={pathname === '/outcomes'} />
          <SideLink to={HOSPITAL_URL} icon={<GridIcon width={16} height={16} />} label="Hospital system" active={false} external />
        </div>

        <details className="mt-5 group/tools" open={inTools || undefined}>
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-500 hover:text-ink [&::-webkit-details-marker]:hidden">
            <ChevronDownIcon width={14} height={14} className="-rotate-90 transition-transform group-open/tools:rotate-0" />
            Tools
          </summary>
          <div className="mt-1 space-y-0.5">
            {TOOLS.map((t) => (
              <SideLink key={t.to} to={t.to} icon={t.icon} label={t.label} active={pathname === t.to} />
            ))}
          </div>
        </details>
      </nav>

      <div className="border-t border-paper-300 px-5 py-3.5 text-xs text-ink-500 space-y-1">
        <p className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${connected ? 'bg-sage' : 'bg-ink-300'}`} aria-hidden />
          {connected ? 'Live' : 'Connecting…'}
          <span className="text-ink-300" aria-hidden>
            ·
          </span>
          {aiGrader === 'on' ? 'AI + rule grader' : 'Rule grader'}
        </p>
        <p>{speechLabel} speech</p>
        <button className="pt-1 text-ink-500 hover:text-ink underline-offset-2 hover:underline" onClick={() => api.signOut()}>
          Sign out
        </button>
      </div>
    </aside>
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
    <div className="min-h-full grid place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <Wordmark size="lg" />
          <p className="mt-3 text-sm text-ink-500">Cardiology · Ward 4B · nurse sign-in</p>
        </div>
        <div className="liquid-modal rounded-[24px] p-5 text-slate-900">
          <PinPad hint="Enter the ward PIN to open the worklist." onSuccess={() => {}} />
        </div>
        <Footer />
      </div>
    </div>
  );
}

function MobileNav() {
  const { pathname } = useLocation();
  const items = [
    { to: '/nurse', label: 'Desk' },
    { to: '/patients', label: 'Patients' },
    { to: '/rulebook', label: 'Rulebook' },
    { to: '/outcomes', label: 'Outcomes' },
  ];
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-2 text-sm">
      {items.map((i) => {
        const active = pathname === i.to || (i.to === '/patients' && pathname.startsWith('/patient/'));
        return (
          <Link key={i.to} to={i.to} aria-current={active ? 'page' : undefined} className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${active ? 'bg-med-50 text-med-800' : 'text-ink-500'}`}>
            {i.label}
          </Link>
        );
      })}
      <a href={HOSPITAL_URL} className="rounded-md px-3 py-1.5 font-medium whitespace-nowrap text-ink-500">
        Hospital system ↗
      </a>
    </nav>
  );
}

export function NurseShell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const { connected } = useStore();
  const signedIn = useNurseSignedIn();
  if (!signedIn) return <NurseSignIn />;
  return (
    <div className="min-h-full relative overflow-x-hidden">
      <Sidebar />
      <div className="lg:pl-[248px] min-h-full flex flex-col">
        {/* Mobile / tablet header (the sidebar takes over on large screens) */}
        <header className="lg:hidden sticky top-0 z-20 bg-white/90 backdrop-blur-xl border-b border-paper-300">
          <div className="px-4 h-14 flex items-center gap-3">
            <Link to="/nurse" className="mr-auto">
              <Wordmark size="sm" />
            </Link>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500">
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-sage' : 'bg-ink-300'}`} />
              {connected ? 'Live' : 'Syncing'}
            </span>
            {right}
          </div>
          <MobileNav />
        </header>
        {right && <div className="hidden lg:flex justify-end max-w-[1440px] w-full mx-auto px-8 pt-4 -mb-4">{right}</div>}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">{children}</main>
        <Footer />
      </div>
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
