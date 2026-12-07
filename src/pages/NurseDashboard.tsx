// /nurse — today's discharges, ALERT first, live via SSE with chime + toast on new alerts.
import { useEffect, useMemo, useRef, useState } from 'react';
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
        <button className="btn-secondary !min-h-[34px] !px-3 text-xs" onClick={reset}>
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
            className="block rounded-2xl bg-rose-600 text-white shadow-2xl px-4 py-3 animate-slidein border border-rose-700"
          >
            <span className="inline-flex items-center gap-1.5 font-bold text-xs uppercase tracking-wider">
              <AlertIcon width={14} height={14} /> New Alert
            </span>
            <span className="block text-sm mt-0.5">{t.text}</span>
          </Link>
        ))}
      </div>

      {/* Whitish Frosted Bento Hero */}
      <div className="grid gap-4 lg:grid-cols-12 mb-6">
        <div className="lg:col-span-8 card p-6 sm:p-7 flex flex-col justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Cardiology Ward · Overview</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 mt-1">
              Discharge Teach-Back.
            </h1>
            <p className="text-sm text-slate-600 mt-2 max-w-xl">
              Voice-first medication verification across Hindi, Kannada, and English with automated nurse escalation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px]">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                <SearchIcon width={15} height={15} />
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search patient, caregiver, MRN…"
                aria-label="Search patients"
                className="w-full rounded-full bg-slate-100/90 border border-slate-200/80 pl-9 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>
            <button className="btn-secondary !min-h-[40px] text-sm" onClick={() => setShowEhr(true)}>
              <UploadIcon width={14} height={14} />
              <span>Import EHR</span>
            </button>
            <button className="btn-primary !min-h-[40px] text-sm" onClick={() => setShowAdd(true)}>
              <PlusIcon width={14} height={14} />
              <span>Add patient</span>
            </button>
          </div>
        </div>

        <Link
          to="/session/ramesh"
          className="lg:col-span-4 relative overflow-hidden rounded-[22px] p-6 text-white border border-white/40 backdrop-blur-md shadow-[0_20px_50px_-15px_rgba(2,12,35,0.5)] flex flex-col justify-between min-h-[190px] group transition-all duration-300 hover:-translate-y-1"
          style={{
            backgroundImage:
              "linear-gradient(165deg, rgba(6, 18, 38, 0.35) 0%, rgba(5, 14, 30, 0.78) 100%), url('/bg/bio-cell.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-3 py-1 text-xs font-medium text-white">
              Bedside Voice Check
            </span>
            <span className="grid place-items-center h-9 w-9 rounded-full bg-white/15 backdrop-blur-md border border-white/30 text-white group-hover:bg-white group-hover:text-slate-950 transition">
              <ArrowUpRightIcon width={15} height={15} />
            </span>
          </div>
          <div className="mt-6">
            <p className="font-display text-2xl font-bold tracking-tight">Launch Session</p>
            <p className="text-xs text-slate-200/90 mt-1">
              Start Ramesh Kumar’s Hindi teach-back or run scripted Demo A / B / C.
            </p>
          </div>
        </Link>
      </div>

      {/* Filter Pills */}
      {state && (
        <div className="flex flex-wrap items-center gap-2 mb-6" role="group" aria-label="Filter by status">
          {(
            [
              { id: 'all', label: 'All Discharges', count: counts.all },
              { id: 'alert', label: 'Alerts', count: counts.alert },
              { id: 'in_progress', label: 'In Progress', count: counts.in_progress },
              { id: 'not_started', label: 'Not Started', count: counts.not_started },
              { id: 'all_clear', label: 'All Clear', count: counts.all_clear },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={filter === item.id ? 'pill-nav-active' : 'pill-nav-idle'}
            >
              <span>{item.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  item.id === 'alert' && item.count > 0
                    ? 'bg-rose-600 text-white'
                    : filter === item.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 text-slate-700'
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 3-Column Frosted KPIs */}
      {state && (
        <div className="grid gap-4 md:grid-cols-3 mb-7">
          <div className="card p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Patients Today</p>
            <div className="mt-3 flex items-end justify-between gap-4">
              <div>
                <p className="font-display text-4xl font-semibold tabular-nums text-slate-900">{pad2(counts.all)}</p>
                <p className="text-xs text-slate-500 mt-1">Active ward census</p>
              </div>
              <div className="text-xs space-y-1.5 min-w-[136px]">
                <div className="flex justify-between text-slate-600">
                  <span>All clear</span>
                  <b className="tabular-nums text-slate-900">{pad2(counts.all_clear)}</b>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>In progress</span>
                  <b className="tabular-nums text-slate-900">{pad2(counts.in_progress)}</b>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Not started</span>
                  <b className="tabular-nums text-slate-500">{pad2(counts.not_started)}</b>
                </div>
              </div>
            </div>
          </div>

          <div className="card p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Critical Comprehension</p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="font-display text-4xl font-semibold tabular-nums text-slate-900">{kpis.pct}%</p>
                <p className="text-xs text-slate-500 mt-1">
                  {kpis.critOk}/{kpis.critTotal} critical verified
                </p>
              </div>
              <svg className="w-24 h-12" viewBox="0 0 100 48" aria-hidden>
                <defs>
                  <linearGradient id="kpiWave" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0F2942" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#0F2942" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path d="M0 40 C 18 38, 25 22, 42 26 C 58 30, 70 10, 100 8 L 100 48 L 0 48 Z" fill="url(#kpiWave)" />
                <path d="M0 40 C 18 38, 25 22, 42 26 C 58 30, 70 10, 100 8" fill="none" stroke="#0F2942" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <div className="text-right">
                <p className="font-display text-2xl font-semibold tabular-nums text-slate-900">{pad2(kpis.validation.totalAttempts)}</p>
                <p className="text-xs text-slate-500">Logged answers</p>
              </div>
            </div>
          </div>

          <div className="card p-5 flex flex-col justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Alerts &amp; Validation</p>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className={`font-display text-4xl font-semibold tabular-nums ${kpis.openAlerts > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                  {pad2(kpis.openAlerts)}
                </p>
                <p className="text-xs text-slate-500 mt-1">Open nurse alerts</p>
              </div>
              <div className="text-right space-y-2">
                <p className="text-xs text-slate-600">
                  Reviewed:{' '}
                  <b className="tabular-nums text-slate-900">
                    {kpis.validation.reviewedCount}/{kpis.validation.totalAttempts}
                  </b>
                </p>
                {kpis.validation.disagreementsUnreviewed > 0 && (
                  <p className="text-xs font-semibold text-amber-700" title="Rule and AI graders disagreed on these attempts">
                    ⚠ {kpis.validation.disagreementsUnreviewed} grader disagreement{kpis.validation.disagreementsUnreviewed === 1 ? '' : 's'} to review
                  </p>
                )}
                {kpis.validation.totalAttempts > 0 && (
                  <button
                    type="button"
                    onClick={downloadWardCsv}
                    className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 px-3 py-1 text-xs font-semibold transition"
                  >
                    <DownloadIcon width={12} height={12} />
                    <span>Audit CSV</span>
                  </button>
                )}
              </div>
            </div>
          </div>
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
      <ul key={filter} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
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
                  className={`card group flex flex-col justify-between h-full p-5 hover:-translate-y-1 hover:bg-white/95 hover:shadow-2xl transition-all duration-250 ${
                    isAlert ? '!border-rose-500 border-2' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <StatusPill status={p.status} />
                      <span
                        className="grid place-items-center h-8 w-8 rounded-full bg-slate-100 text-slate-600 group-hover:bg-slate-900 group-hover:text-white transition shrink-0"
                        aria-hidden
                      >
                        <ArrowUpRightIcon width={14} height={14} />
                      </span>
                    </div>

                    <div className="mt-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-xl font-bold tracking-tight text-slate-900">
                          {p.name}, <span className="tabular-nums font-medium text-slate-500">{p.age}</span>
                        </p>
                        {p.plan_source && p.plan_source !== 'template' && (
                          <span className="rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-semibold px-2 py-0.5 uppercase tracking-wide">
                            {p.plan_source}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 mt-0.5 line-clamp-2">{p.condition}</p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-slate-200/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <UserIcon width={13} height={13} className="text-slate-400" />
                        <span>
                          <b className="text-slate-900 font-semibold">{p.caregiver}</b> ({p.caregiver_relation})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100/90 border border-slate-200/70 px-2.5 py-0.5 font-medium text-slate-700">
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
                      <div className="h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isAlert ? 'bg-rose-600' : 'bg-slate-900'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    {p.active_session && (
                      <p className="text-xs font-semibold text-slate-800">
                        ● {p.active_session === 'day3' ? 'Day-3 call in progress' : 'Family check in progress'}
                      </p>
                    )}

                    {openAlerts.map((a) => (
                      <p key={a.id} className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3 py-2">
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
