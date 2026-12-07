// /nurse — today's discharges, ALERT first, live via SSE with chime + toast on new alerts.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useStore } from '../api';
import {
  AlertIcon,
  ArrowUpRightIcon,
  DownloadIcon,
  GlobeIcon,
  PlusIcon,
  ResetIcon,
  SearchIcon,
  UploadIcon,
  UserIcon,
} from '../components/Icons';
import { OrbSlot } from '../components/OrbSlot';
import { AddPatientModal, EhrImportModal } from '../components/PatientPlanModals';
import { NurseShell, STATUS_ORDER, Spinner, StatusPill, playChime } from '../components/common';
import { patientLangLabel } from '../shared/seed';
import { computeValidationStats, exportValidationCsv } from '../shared/validation';
import type { Alert, DbState, Patient, PatientStatus } from '../shared/types';

interface Toast {
  id: string;
  text: string;
  patientId: string;
}

function criticalProgress(state: DbState, p: Patient) {
  const discharge = state.instructions.filter((i) => i.patient_id === p.id && i.stage === 'discharge');
  const crit = discharge.filter((i) => i.critical);
  const target = crit.length > 0 ? crit : discharge;
  const ok = target.filter((ins) => {
    const latest = state.attempts
      .filter((a) => a.instruction_id === ins.id && a.session_kind === 'discharge')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .pop();
    return latest?.verdict === 'understood';
  }).length;
  return { ok, total: target.length };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export default function NurseDashboard() {
  const { state } = useStore();
  const navigate = useNavigate();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pinnedAlert, setPinned] = useState<string | null>(null);
  const [filter, setFilter] = useState<PatientStatus | 'all'>('all');
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showEhr, setShowEhr] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!state) return;
    const open = state.alerts.filter((a) => !a.resolved);
    if (seen.current === null) {
      seen.current = new Set(state.alerts.map((a) => a.id));
      return;
    }
    const fresh: Alert[] = open.filter((a) => !seen.current!.has(a.id));
    state.alerts.forEach((a) => seen.current!.add(a.id));
    if (fresh.length) {
      playChime();
      const newToasts = fresh.map((a) => {
        const p = state.patients.find((x) => x.id === a.patient_id);
        return { id: a.id, patientId: a.patient_id, text: `${p?.name ?? 'Patient'}: ${a.reason}` };
      });
      setToasts((t) => [...newToasts, ...t].slice(0, 4));
      setPinned(fresh[fresh.length - 1].patient_id);
      newToasts.forEach((t) => setTimeout(() => setToasts((all) => all.filter((x) => x.id !== t.id)), 9000));
    }
  }, [state]);

  const sortedPatients = useMemo(() => {
    if (!state) return [];
    return [...state.patients].sort((a, b) => {
      if (a.id === pinnedAlert && a.status === 'alert') return -1;
      if (b.id === pinnedAlert && b.status === 'alert') return 1;
      return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name);
    });
  }, [state, pinnedAlert]);

  const patients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedPatients.filter((p) => {
      if (filter !== 'all' && p.status !== filter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.caregiver.toLowerCase().includes(q) ||
        p.condition.toLowerCase().includes(q) ||
        patientLangLabel(p.language).toLowerCase().includes(q) ||
        (p.ehr_mrn ?? '').toLowerCase().includes(q)
      );
    });
  }, [sortedPatients, filter, query]);

  const counts = useMemo(() => {
    const all = state?.patients ?? [];
    return {
      all: all.length,
      alert: all.filter((p) => p.status === 'alert').length,
      in_progress: all.filter((p) => p.status === 'in_progress').length,
      not_started: all.filter((p) => p.status === 'not_started').length,
      all_clear: all.filter((p) => p.status === 'all_clear').length,
    };
  }, [state]);

  const kpis = useMemo(() => {
    if (!state) return { critOk: 0, critTotal: 0, pct: 0, openAlerts: 0, validation: computeValidationStats([], []) };
    let critOk = 0;
    let critTotal = 0;
    for (const p of state.patients) {
      const pr = criticalProgress(state, p);
      critOk += pr.ok;
      critTotal += pr.total;
    }
    const pct = critTotal > 0 ? Math.round((critOk / critTotal) * 100) : 0;
    const openAlerts = state.alerts.filter((a) => !a.resolved).length;
    const validation = computeValidationStats(state.attempts, state.instructions);
    return { critOk, critTotal, pct, openAlerts, validation };
  }, [state]);

  const reset = async () => {
    if (!confirm('Reset all demo data? Attempts and alerts will be cleared and the sample patients re-seeded.')) return;
    seen.current = null;
    await api.reset();
  };

  const downloadWardCsv = () => {
    if (!state) return;
    const csv = exportValidationCsv(state);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'samjhakya-ward-validation.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <NurseShell
      right={
        <button className="btn-ghost !min-h-[34px] !px-3 text-xs" onClick={reset}>
          <ResetIcon width={13} height={13} />
          <span>Reset</span>
        </button>
      }
    >
      <div className="fixed top-24 right-4 z-30 space-y-2 w-[min(92vw,380px)]" aria-live="assertive">
        {toasts.map((t) => (
          <Link
            key={t.id}
            to={`/patient/${t.patientId}`}
            className="block rounded-2xl bg-ink text-paper shadow-lift px-4 py-3 animate-slidein border-l-4 border-ember"
          >
            <span className="inline-flex items-center gap-1.5 font-medium text-[11px] uppercase tracking-[0.16em] text-[#F2B8A6]">
              <AlertIcon width={14} height={14} /> New Alert
            </span>
            <span className="block text-sm mt-0.5">{t.text}</span>
          </Link>
        ))}
      </div>

      {/* Hero: editorial headline + live orb launcher */}
      <section className="grid gap-5 lg:grid-cols-12 mb-10">
        <div className="lg:col-span-8 flex flex-col justify-center gap-9 py-2 animate-rise">
          <div>
            <p className="eyebrow">
              {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · Today’s discharges
            </p>
            <h1 className="font-display text-[44px] sm:text-[64px] leading-[0.98] font-light tracking-tight text-ink mt-4">
              Did the family <span className="italic text-ember">understand</span>?
            </h1>
            <p className="text-[15px] text-ink-500 mt-5 max-w-xl leading-relaxed">
              Families explain the medicine plan back in their own words — Hindi, Kannada or English. Every answer is checked against the
              doctor’s plan, and you are alerted when a critical instruction still isn’t understood.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400">
                <SearchIcon width={15} height={15} />
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search patient, caregiver, MRN…"
                aria-label="Search patients"
                className="glass-input w-full !rounded-full pl-10 pr-4 py-2.5 text-sm"
              />
            </div>
            <button className="btn-secondary" onClick={() => setShowEhr(true)}>
              <UploadIcon width={14} height={14} />
              <span>Import EHR</span>
            </button>
            <button className="btn-primary" onClick={() => setShowAdd(true)}>
              <PlusIcon width={14} height={14} />
              <span>Add patient</span>
            </button>
          </div>
        </div>

        <Link
          to="/session/ramesh"
          className="night lg:col-span-4 relative overflow-hidden rounded-[24px] p-6 flex flex-col justify-between min-h-[300px] sm:min-h-[340px] group transition-all duration-500 hover:-translate-y-1 hover:shadow-lift animate-rise"
          style={{ animationDelay: '120ms' }}
        >
          <OrbSlot state="idle" tone="dark" className="absolute left-1/2 -translate-x-1/2 -top-3 w-[200px] h-[200px] sm:w-[290px] sm:h-[290px] sm:-top-2 transition-transform duration-700 group-hover:scale-105" />
          <div className="relative flex items-center justify-between">
            <span className="night-chip">Bedside voice check</span>
            <span className="grid place-items-center h-9 w-9 rounded-full border border-white/20 text-paper group-hover:bg-paper group-hover:text-night transition">
              <ArrowUpRightIcon width={15} height={15} />
            </span>
          </div>
          <div className="relative">
            <p className="font-display text-[30px] font-light leading-tight text-paper">Start a session</p>
            <p className="text-xs text-paper/55 mt-2 leading-relaxed max-w-[260px]">
              Ramesh Kumar’s Hindi teach-back — or run scripted demo A / B / C from the Nurse menu.
            </p>
          </div>
        </Link>
      </section>

      {/* Ward numbers: one quiet row */}
      {state && (
        <section className="card !rounded-[24px] grid grid-cols-2 md:grid-cols-4 mb-10 divide-x divide-paper-300 overflow-hidden">
          <Stat label="Patients today" value={pad2(counts.all)} note={`${counts.all_clear} clear · ${counts.in_progress} in progress · ${counts.not_started} waiting`} />
          <Stat label="Critical understood" value={`${kpis.pct}%`} note={`${kpis.critOk} of ${kpis.critTotal} critical instructions`}>
            <div className="mt-3 h-[3px] rounded-full bg-paper-300 overflow-hidden">
              <div className="h-full bg-ink rounded-full transition-all duration-700" style={{ width: `${kpis.pct}%` }} />
            </div>
          </Stat>
          <Stat label="Open alerts" value={pad2(kpis.openAlerts)} tone={kpis.openAlerts > 0 ? 'alert' : 'plain'} note={kpis.openAlerts > 0 ? 'Needs a nurse now' : 'Nothing waiting'} />
          <Stat
            label="Answers reviewed"
            value={`${kpis.validation.reviewedCount}/${kpis.validation.totalAttempts}`}
            note={
              kpis.validation.disagreementsUnreviewed > 0
                ? `⚠ ${kpis.validation.disagreementsUnreviewed} grader disagreement${kpis.validation.disagreementsUnreviewed === 1 ? '' : 's'} to review`
                : 'Nurse concordance'
            }
            noteTone={kpis.validation.disagreementsUnreviewed > 0 ? 'warn' : 'plain'}
          >
            {kpis.validation.totalAttempts > 0 && (
              <button type="button" onClick={downloadWardCsv} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink transition">
                <DownloadIcon width={12} height={12} />
                <span className="underline underline-offset-4 decoration-paper-300 hover:decoration-ink">Audit CSV</span>
              </button>
            )}
          </Stat>
        </section>
      )}

      {/* Filter */}
      {state && (
        <div className="flex flex-wrap items-center gap-2 mb-6" role="group" aria-label="Filter by status">
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'alert', label: 'Alerts', count: counts.alert },
              { id: 'in_progress', label: 'In progress', count: counts.in_progress },
              { id: 'not_started', label: 'Not started', count: counts.not_started },
              { id: 'all_clear', label: 'All clear', count: counts.all_clear },
            ] as const
          ).map((item) => (
            <button key={item.id} type="button" onClick={() => setFilter(item.id)} className={filter === item.id ? 'pill-nav-active' : 'pill-nav-idle'}>
              <span>{item.label}</span>
              <span
                className={`tabular-nums text-[11px] ${
                  item.id === 'alert' && item.count > 0 ? 'text-ember font-semibold' : filter === item.id ? 'text-paper/60' : 'text-ink-400'
                } ${item.id === 'alert' && item.count > 0 && filter === item.id ? '!text-[#F2B8A6]' : ''}`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {!state && <Spinner label="Loading discharges…" />}

      {state && patients.length === 0 && (
        <div className="card p-10 text-center">
          <p className="font-display text-xl font-bold text-slate-900">
            {state.patients.length === 0 ? 'No discharges today' : 'No matching patients'}
          </p>
          <p className="text-slate-500 text-sm mt-1">
            {state.patients.length === 0
              ? 'Add a patient or import an EHR discharge summary to begin.'
              : 'Try clearing the status filter or search query.'}
          </p>
          {state.patients.length === 0 ? (
            <button className="btn-primary mt-5" onClick={() => api.reset()}>
              Load sample patients
            </button>
          ) : (
            <button
              className="btn-secondary mt-5"
              onClick={() => {
                setFilter('all');
                setQuery('');
              }}
            >
              Show all patients
            </button>
          )}
        </div>
      )}

      {/* Bento Patient Grid */}
      <ul key={filter} className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {state &&
          patients.map((p, idx) => {
            const prog = criticalProgress(state, p);
            const pct = prog.total > 0 ? Math.round((prog.ok / prog.total) * 100) : 0;
            const openAlerts = state.alerts.filter((a) => a.patient_id === p.id && !a.resolved);
            const isAlert = p.status === 'alert';
            return (
              <li key={p.id} className="animate-card" style={{ animationDelay: `${Math.min(idx * 40, 260)}ms` }}>
                <Link
                  to={`/patient/${p.id}`}
                  className={`card group flex flex-col justify-between h-full p-6 hover:-translate-y-0.5 ${
                    isAlert ? '!border-ember/60 !bg-ember-50/60' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <StatusPill status={p.status} />
                      <span
                        className="grid place-items-center h-8 w-8 rounded-full border border-paper-300 text-ink-400 group-hover:bg-ink group-hover:border-ink group-hover:text-paper transition shrink-0"
                        aria-hidden
                      >
                        <ArrowUpRightIcon width={14} height={14} />
                      </span>
                    </div>

                    <div className="mt-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-[22px] font-normal leading-tight text-ink">
                          {p.name} <span className="tabular-nums text-ink-400 text-base">{p.age}</span>
                        </p>
                        {p.plan_source && p.plan_source !== 'template' && (
                          <span className="rounded-full border border-paper-300 text-ink-400 text-[10px] font-medium px-2 py-0.5 uppercase tracking-[0.14em]">
                            {p.plan_source}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 mt-0.5 line-clamp-2">{p.condition}</p>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-paper-300 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <UserIcon width={13} height={13} className="text-slate-400" />
                        <span>
                          <b className="text-slate-900 font-semibold">{p.caregiver}</b> ({p.caregiver_relation})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-ink-500">
                        <GlobeIcon width={12} height={12} className="text-slate-400" />
                        {patientLangLabel(p.language)}
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-slate-500">Critical understood</span>
                        <span className="font-semibold tabular-nums text-slate-900">
                          {prog.ok}/{prog.total}
                        </span>
                      </div>
                      <div className="h-[3px] rounded-full bg-paper-300 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            isAlert ? 'bg-ember' : prog.ok === prog.total && prog.total > 0 ? 'bg-sage' : 'bg-ink'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {p.active_session && (
                      <p className="inline-flex items-center gap-2 text-xs font-medium text-ink">
                        <span className="h-1.5 w-1.5 rounded-full bg-ember animate-breathe" />
                        {p.active_session === 'day3' ? 'Day-3 call in progress' : 'Family check in progress'}
                      </p>
                    )}

                    {openAlerts.map((a) => (
                      <p key={a.id} className="rounded-xl bg-white/70 border border-ember/30 text-ember-700 text-xs px-3 py-2 leading-relaxed">
                        <b>{a.kind === 'red_flag' ? 'Red flag' : 'Not understood'}:</b> {a.reason}
                      </p>
                    ))}
                  </div>
                </Link>
              </li>
            );
          })}
      </ul>

      {showAdd && (
        <AddPatientModal
          onClose={() => setShowAdd(false)}
          onCreated={(p) => {
            setShowAdd(false);
            navigate(`/patient/${p.id}`);
          }}
        />
      )}
      {showEhr && (
        <EhrImportModal
          onClose={() => setShowEhr(false)}
          onImported={(p) => {
            setShowEhr(false);
            navigate(`/patient/${p.id}`);
          }}
        />
      )}
    </NurseShell>
  );
}

function Stat({
  label,
  value,
  note,
  tone = 'plain',
  noteTone = 'plain',
  children,
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'plain' | 'alert';
  noteTone?: 'plain' | 'warn';
  children?: ReactNode;
}) {
  return (
    <div className="p-6">
      <p className="eyebrow">{label}</p>
      <p className={`font-display text-[44px] leading-none font-light tabular-nums mt-4 ${tone === 'alert' ? 'text-ember' : 'text-ink'}`}>{value}</p>
      <p className={`text-xs mt-2 ${noteTone === 'warn' ? 'text-amber-700 font-medium' : 'text-ink-500'}`}>{note}</p>
      {children}
    </div>
  );
}
