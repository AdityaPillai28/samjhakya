import { Link, useLocation } from 'react-router-dom';
import { AlertIcon, CheckIcon, GridIcon, MicSmallIcon, PhoneIcon, PulseIcon, UserIcon } from './Icons';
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

const STATUS_DOT: Record<PatientStatus, string> = {
  alert: 'bg-ember-600',
  in_progress: 'bg-med-500',
  not_started: 'bg-ink-300',
  all_clear: 'bg-sage',
};

function SideLink({ to, icon, label, active, badge, external }: { to: string; icon: ReactNode; label: string; active: boolean; badge?: ReactNode; external?: boolean }) {
  const cls = `group flex items-center gap-3 rounded-2xl px-2 py-1.5 text-[14px] font-medium transition-colors ${
    active ? 'bg-med-50 text-med-800' : 'text-ink-500 hover:bg-paper-100 hover:text-ink'
  }`;
  const body = (
    <>
      <span
        className={`grid place-items-center h-9 w-9 rounded-full shrink-0 transition-colors ${
          active ? 'bg-med-600 text-white shadow-sm' : 'bg-paper-100 text-ink-500 group-hover:bg-white group-hover:text-ink'
        }`}
      >
        {icon}
      </span>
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

function CountBadge({ n, label }: { n: number; label?: string }) {
  return n > 0 ? (
    <span className="grid place-items-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-ember-600 text-white text-[11px] font-bold tabular-nums" aria-label={label}>
      {n}
    </span>
  ) : null;
}

/** Aether Health, the hospital dashboard: same server at /hospital/, its own dev server in development. */
export const HOSPITAL_URL = import.meta.env.DEV ? 'http://localhost:5180/' : '/hospital/';

const TOOLS: { to: string; label: string; icon: ReactNode }[] = [
  { to: '/session/ramesh', label: 'Bedside voice check', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/call/ramesh', label: 'Day-3 call demo', icon: <PhoneIcon width={16} height={16} /> },
  { to: '/line/ramesh', label: 'Family voice line', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/home/ramesh', label: 'Family’s phone', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/circle/ramesh', label: 'Family page', icon: <MicSmallIcon width={16} height={16} /> },
  { to: '/story', label: 'The story (stage)', icon: <PulseIcon width={16} height={16} /> },
  { to: '/field', label: 'Field study', icon: <CheckIcon width={16} height={16} /> },
  { to: '/jury', label: 'Jury mode', icon: <GridIcon width={16} height={16} /> },
];

function Sidebar() {
  const { state, connected, aiGrader, speechProvider } = useStore();
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const openAlerts = state?.alerts.filter((a) => !a.resolved).length ?? 0;
  const urgent = urgentCount(state);
  const patients = state ? state.patients.filter((p) => p.cohort !== 'jury').sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name)) : [];
  const onWorklist = pathname === '/nurse';
  const speechLabel = speechProvider === 'sarvam' ? 'Sarvam AI' : speechProvider === 'bhashini' ? 'Bhashini' : 'Web Speech';

  return (
    <aside className="hidden lg:flex fixed inset-y-4 left-4 z-30 w-[264px] flex-col rounded-[28px] bg-white/90 backdrop-blur-xl border border-white shadow-[0_20px_50px_-30px_rgba(14,27,46,0.35)]">
      <div className="px-5 pt-5 pb-4">
        <Link to="/nurse" className="block">
          <Wordmark />
        </Link>
        <p className="mt-2.5 text-xs text-ink-400">Cardiology · Ward 4B</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-3 space-y-5" aria-label="Main">
        <div>
          <p className="side-label">Ward</p>
          <div className="space-y-0.5">
            <SideLink to="/nurse" icon={<GridIcon width={16} height={16} />} label="Worklist" active={onWorklist && params.get('status') !== 'alert'} />
            <SideLink to="/nurse?status=alert" icon={<AlertIcon width={16} height={16} />} label="Alerts" active={onWorklist && params.get('status') === 'alert'} badge={<CountBadge n={openAlerts} />} />
            <SideLink to="/desk" icon={<PhoneIcon width={16} height={16} />} label="Desk" active={pathname === '/desk'} badge={<CountBadge n={urgent} label={`${urgent} need you now`} />} />
            <SideLink to="/patients" icon={<UserIcon width={16} height={16} />} label="Patients" active={pathname === '/patients'} />
            <SideLink to="/rulebook" icon={<CheckIcon width={16} height={16} />} label="Rulebook" active={pathname === '/rulebook'} />
            <SideLink to="/outcomes" icon={<PulseIcon width={16} height={16} />} label="Outcomes" active={pathname === '/outcomes'} />
            <SideLink to={HOSPITAL_URL} icon={<GridIcon width={16} height={16} />} label="Hospital dashboard" active={false} external />
          </div>
        </div>

        <div>
          <p className="side-label">Tools</p>
          <div className="space-y-0.5">
            {TOOLS.map((t) => (
              <SideLink key={t.to} to={t.to} icon={t.icon} label={t.label} active={pathname === t.to} />
            ))}
          </div>
        </div>

        <div>
          <p className="side-label">Patients</p>
          <div className="space-y-0.5">
            {patients.map((p) => {
              const active = pathname === `/patient/${p.id}` || pathname === `/plan/${p.id}`;
              return (
                <Link
                  key={p.id}
                  to={`/patient/${p.id}`}
                  className={`flex items-center gap-3 rounded-2xl px-2 py-1.5 text-[13px] transition-colors ${
                    active ? 'bg-med-50 text-med-800 font-semibold' : 'text-ink-500 hover:bg-paper-100 hover:text-ink'
                  }`}
                >
                  <span className={`grid place-items-center h-8 w-8 rounded-full text-[11px] font-bold shrink-0 ${active ? 'bg-med-600 text-white' : 'bg-paper-100 text-ink-500'}`}>
                    {p.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')}
                  </span>
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className={`h-2 w-2 rounded-full shrink-0 ${STATUS_DOT[p.status]}`} title={p.status.replace('_', ' ')} />
                </Link>
              );
            })}
          </div>
        </div>

        <div>
          <p className="side-label">System</p>
          <div className="space-y-2 px-2 text-[13px] text-ink-500">
            <p className="flex items-center gap-3">
              <span className="grid place-items-center h-8 w-8 rounded-full bg-paper-100 shrink-0">
                <PulseIcon width={15} height={15} />
              </span>
              <span className="flex-1">{aiGrader === 'on' ? 'AI + rule grader' : 'Rule grader'}</span>
            </p>
            <p className="flex items-center gap-3">
              <span className="grid place-items-center h-8 w-8 rounded-full bg-paper-100 shrink-0">
                <MicSmallIcon width={15} height={15} />
              </span>
              <span className="flex-1">{speechLabel}</span>
            </p>
          </div>
        </div>
      </nav>

      <div className="p-3">
        <div className="flex items-center gap-2.5 rounded-full bg-ink text-white px-4 py-2.5 text-xs font-medium">
          <span className="relative flex h-2.5 w-2.5">
            {connected && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 animate-ping" />}
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-ink-300'}`} />
          </span>
          {connected ? 'Live · ward synced' : 'Connecting…'}
        </div>
        <button className="mt-2 w-full text-center text-[11px] text-ink-400 hover:text-ink" onClick={() => api.signOut()}>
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
          <PinPad autoEnter hint="Enter the ward PIN to open the worklist." onSuccess={() => {}} />
        </div>
        <Footer />
      </div>
    </div>
  );
}

function MobileNav() {
  const { pathname } = useLocation();
  const items = [
    { to: '/nurse', label: 'Worklist' },
    { to: '/desk', label: 'Desk' },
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
      <div className="lg:pl-[284px] min-h-full flex flex-col">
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
        {right && <div className="hidden lg:flex justify-end max-w-[1280px] w-full mx-auto px-8 pt-5 -mb-3">{right}</div>}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">{children}</main>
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
