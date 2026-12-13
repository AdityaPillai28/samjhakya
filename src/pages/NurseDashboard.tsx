// /nurse — today's discharges, ALERT first, live via SSE with chime + toast on new alerts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Donut, SegmentBar, Sparkline, bucketTimes } from '../components/Charts';
import { api, useStore } from '../api';
import {
  AlertIcon,
  ChevronRightIcon,
  DownloadIcon,
  GlobeIcon,
  PlusIcon,
  ResetIcon,
  SearchIcon,
  UploadIcon,
  CheckIcon,
} from '../components/Icons';
import { AddPatientModal, EhrImportModal } from '../components/PatientPlanModals';
import { Desk } from '../components/desk/Desk';
import { NurseShell, STATUS_ORDER, Spinner, StatusPill, playChime } from '../components/common';
import { LiveCallSlot } from '../components/LiveCall';
import { patientLangLabel } from '../shared/seed';
import { computeValidationStats, exportValidationCsv } from '../shared/validation';
import { ALERT_TITLE } from '../components/HomeCare';
import { callbackQueue, levelFor } from '../shared/escalation';
import { wardRisk, type RiskResult } from '../shared/risk';
import { RiskPill } from '../components/CareJourney';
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

export default function NurseDashboard() {
  const { state } = useStore();
  const navigate = useNavigate();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pinnedAlert, setPinned] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const rawFilter = params.get('status');
  const filter: PatientStatus | 'all' =
    rawFilter === 'alert' || rawFilter === 'in_progress' || rawFilter === 'not_started' || rawFilter === 'all_clear' ? rawFilter : 'all';
  const setFilter = (f: PatientStatus | 'all') => setParams(f === 'all' ? {} : { status: f }, { replace: true });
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

  // Live readmission risk for everyone on the ward: within a status, the riskiest family is called first.
  const risk = useMemo(() => (state ? wardRisk(state) : new Map<string, RiskResult>()), [state]);

  const sortedPatients = useMemo(() => {
    if (!state) return [];
    return state.patients.filter((p) => p.cohort !== 'jury').sort((a, b) => {
      if (a.id === pinnedAlert && a.status === 'alert') return -1;
      if (b.id === pinnedAlert && b.status === 'alert') return 1;
      return (
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        (risk.get(b.id)?.score ?? 0) - (risk.get(a.id)?.score ?? 0) ||
        a.name.localeCompare(b.name)
      );
    });
  }, [state, pinnedAlert, risk]);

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
    const all = (state?.patients ?? []).filter((p) => p.cohort !== 'jury');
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
    for (const p of state.patients.filter((x) => x.cohort !== 'jury')) {
      const pr = criticalProgress(state, p);
      critOk += pr.ok;
      critTotal += pr.total;
    }
    const pct = critTotal > 0 ? Math.round((critOk / critTotal) * 100) : 0;
    const openAlerts = state.alerts.filter((a) => !a.resolved).length;
    const validation = computeValidationStats(state.attempts, state.instructions);
    return { critOk, critTotal, pct, openAlerts, validation };
  }, [state]);

  const charts = useMemo(() => {
    if (!state) return null;
    const times = state.attempts.map((a) => a.created_at);
    const now = Date.now();
    const earliest = times.length ? Math.min(...times.map((t) => new Date(t).getTime())) : now;
    const from = Math.min(earliest, now - 60 * 60 * 1000);
    const attemptsSeries = bucketTimes(times, 16, from, now);
    const alertSeries = bucketTimes(state.alerts.map((a) => a.created_at), 16, from, now);
    const mix = { understood: 0, partly: 0, wrong: 0 };
    for (const a of state.attempts) mix[a.verdict] += 1;
    const activeAlerts = callbackQueue(state.alerts)
      .map((a) => ({ alert: a, patient: state.patients.find((p) => p.id === a.patient_id) }));
    return { attemptsSeries, alertSeries, mix, activeAlerts };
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
      <div className="fixed top-20 right-4 z-30 space-y-2 w-[min(92vw,380px)]" aria-live="assertive">
        {toasts.map((t) => (
          <Link
            key={t.id}
            to={`/patient/${t.patientId}`}
            className="block rounded-lg bg-white border border-ember-600/40 border-l-4 !border-l-ember-600 shadow-lg px-4 py-3 animate-slidein"
          >
            <span className="inline-flex items-center gap-1.5 font-bold text-[11px] uppercase tracking-[0.08em] text-ember-700">
              <AlertIcon width={14} height={14} /> New alert
            </span>
            <span className="block text-sm text-ink mt-0.5">{t.text}</span>
          </Link>
        ))}
      </div>

      {/* Page header */}
      <section className="flex flex-wrap items-end gap-4 mb-7">
        <div className="mr-auto">
          <p className="eyebrow">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <h1 className="text-[30px] sm:text-[38px] font-semibold tracking-tight text-ink mt-1.5 leading-tight">Discharge worklist</h1>
          <p className="text-sm text-ink-500 mt-1.5 max-w-2xl">
            Families explain the plan back in Hindi, Kannada or English. Critical instructions that are not understood raise an alert here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary" onClick={() => setShowEhr(true)}>
            <UploadIcon width={14} height={14} />
            <span>Import EHR</span>
          </button>
          <button className="btn-primary" onClick={() => setShowAdd(true)}>
            <PlusIcon width={14} height={14} />
            <span>Add patient</span>
          </button>
        </div>
      </section>

      <div className="-mt-3 mb-5">
        <LiveCallSlot />
      </div>

      {/* KPI tiles */}
      {state && charts && (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
          <div className="tile-mint">
            <p className="kpi-label text-emerald-800/70">Discharges today</p>
            <p className="text-[44px] font-semibold tracking-tight tabular-nums text-ink mt-2 leading-none">{counts.all}</p>
            <SegmentBar
              className="mt-5"
              slices={[
                { label: 'Alert', value: counts.alert, color: '#D92D20' },
                { label: 'In progress', value: counts.in_progress, color: '#1A6FE0' },
                { label: 'Not started', value: counts.not_started, color: '#A7B3C2' },
                { label: 'All clear', value: counts.all_clear, color: '#12A26B' },
              ]}
            />
            <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-500">
              <Legend color="#12A26B" label={`${counts.all_clear} clear`} />
              <Legend color="#1A6FE0" label={`${counts.in_progress} in progress`} />
              <Legend color="#A7B3C2" label={`${counts.not_started} waiting`} />
              {counts.alert > 0 && <Legend color="#D92D20" label={`${counts.alert} alert`} />}
            </p>
          </div>

          <div className="tile-sky">
            <p className="kpi-label text-med-800/70">Critical understood</p>
            <div className="flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-[44px] font-semibold tracking-tight tabular-nums text-ink mt-2 leading-none">
                {kpis.pct}
                <span className="text-2xl text-ink-400">%</span>
              </p>
              <p className="text-xs text-ink-500 mt-3">
                {kpis.critOk} of {kpis.critTotal} critical instructions
              </p>
            </div>
            <Donut
              size={80}
              thickness={10}
              slices={[
                { label: 'Understood', value: kpis.critOk, color: '#0B5CC9' },
                { label: 'Remaining', value: Math.max(kpis.critTotal - kpis.critOk, 0), color: '#D3E3FB' },
              ]}
            />
            </div>
          </div>

          <div className={kpis.openAlerts > 0 ? 'tile-rose' : 'tile-plain'}>
            <p className={`kpi-label ${kpis.openAlerts > 0 ? 'text-ember-700/80' : 'text-ink-400'}`}>Open alerts</p>
            <p className={`text-[44px] font-semibold tracking-tight tabular-nums mt-2 leading-none ${kpis.openAlerts > 0 ? 'text-ember-700' : 'text-ink'}`}>
              {kpis.openAlerts}
            </p>
            <Sparkline className="mt-3 -mx-1" values={charts.alertSeries} color="#E0482E" height={44} />
            <p className={`text-[11px] mt-1 ${kpis.openAlerts > 0 ? 'text-ember-700 font-semibold' : 'text-ink-400'}`}>
              {kpis.openAlerts > 0 ? 'Needs a nurse now' : 'Nothing waiting'}
            </p>
          </div>

          <div className="tile-lav">
            <div className="flex items-start justify-between gap-2">
              <p className="kpi-label text-violet-800/70">Answers graded</p>
              {kpis.validation.totalAttempts > 0 && (
                <button
                  type="button"
                  onClick={downloadWardCsv}
                  title="Download the ward audit CSV"
                  className="inline-flex items-center gap-1 rounded-full bg-white/80 border border-violet-200 px-2 py-0.5 text-[11px] font-semibold text-violet-800 hover:bg-white"
                >
                  <DownloadIcon width={11} height={11} /> CSV
                </button>
              )}
            </div>
            <p className="text-[44px] font-semibold tracking-tight tabular-nums text-ink mt-2 leading-none">{kpis.validation.totalAttempts}</p>
            <Sparkline className="mt-3 -mx-1" values={charts.attemptsSeries} color="#7C5CE6" height={44} />
            <p className={`text-[11px] mt-1 ${kpis.validation.disagreementsUnreviewed > 0 ? 'text-amber-700 font-semibold' : 'text-ink-500'}`}>
              {kpis.validation.disagreementsUnreviewed > 0
                ? `${kpis.validation.disagreementsUnreviewed} grader disagreement${kpis.validation.disagreementsUnreviewed === 1 ? '' : 's'} to review`
                : `${kpis.validation.reviewedCount} reviewed by a nurse`}
            </p>
          </div>
        </section>
      )}

      {/* Active alerts + answer quality */}
      {state && charts && (
        <section className="grid gap-4 lg:grid-cols-3 mb-5">
          <div className="card lg:col-span-2 overflow-hidden">
            <header className="flex items-center gap-3 px-5 sm:px-6 py-4 border-b border-paper-200">
              <div className="mr-auto">
                <h2 className="text-lg font-semibold text-ink">Call-back queue</h2>
                <p className="text-xs text-ink-400">Urgent home emergencies first, then families to call back today</p>
              </div>
              {charts.activeAlerts.length > 0 && (
                <span className="rounded-full bg-ember-50 text-ember-700 border border-ember-600/20 px-2.5 py-0.5 text-xs font-bold tabular-nums">
                  {charts.activeAlerts.length} open
                </span>
              )}
            </header>
            {charts.activeAlerts.length === 0 ? (
              <div className="px-6 py-8 flex items-center gap-4">
                <span className="grid place-items-center h-11 w-11 rounded-full bg-emerald-50 text-sage">
                  <CheckIcon width={18} height={18} />
                </span>
                <div>
                  <p className="font-semibold text-ink">No open alerts</p>
                  <p className="text-sm text-ink-400">Every critical instruction answered so far has been understood, or its alert resolved.</p>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-paper-200 max-h-[260px] overflow-y-auto">
                {charts.activeAlerts.map(({ alert: a, patient: p }) => (
                  <li key={a.id}>
                    <Link to={`/patient/${a.patient_id}`} className="group flex items-start gap-4 px-5 sm:px-6 py-4 hover:bg-paper-50 transition-colors">
                      <span className="mt-1.5 relative flex h-3 w-3 shrink-0">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-ember-600/30 animate-ping" />
                        <span className={`relative inline-flex h-3 w-3 rounded-full ring-4 ${(a.level ?? levelFor(a.kind)) === 'urgent' ? 'bg-ember-600 ring-ember-50' : 'bg-amber-500 ring-amber-50'}`} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-ink">
                          {(a.level ?? levelFor(a.kind)) === 'urgent' && <span className="tag bg-ember-600 text-white mr-2">URGENT</span>}
                          {ALERT_TITLE[a.kind]}
                          <span className="font-normal text-ink-400"> · {p?.name ?? 'Patient'}</span>
                          {a.acknowledged_at && <span className="font-normal text-emerald-700"> · nurse on it</span>}
                        </p>
                        <p className="text-sm text-ink-500 mt-0.5">{a.reason}</p>
                      </div>
                      <span className="text-xs text-ink-400 tabular-nums shrink-0 mt-1">
                        {new Date(a.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <ChevronRightIcon width={16} height={16} className="text-ink-300 group-hover:text-med-600 mt-1 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-ink">Answer quality</h2>
            <p className="text-xs text-ink-400 mt-0.5">Every graded answer on the ward today</p>
            <div className="mt-4 flex items-center gap-5">
              <Donut
                size={128}
                thickness={16}
                center={String(charts.mix.understood + charts.mix.partly + charts.mix.wrong)}
                sub="answers"
                slices={[
                  { label: 'Understood', value: charts.mix.understood, color: '#12A26B' },
                  { label: 'Partly', value: charts.mix.partly, color: '#F5A524' },
                  { label: 'Wrong', value: charts.mix.wrong, color: '#E0482E' },
                ]}
              />
              <ul className="space-y-2.5 text-sm flex-1">
                <MixRow color="#12A26B" label="Understood" value={charts.mix.understood} />
                <MixRow color="#F5A524" label="Partly" value={charts.mix.partly} />
                <MixRow color="#E0482E" label="Wrong" value={charts.mix.wrong} />
              </ul>
            </div>
          </div>
        </section>
      )}

      {!state && <Spinner label="Loading discharges…" />}

      {/* Worklist */}
      {state && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 sm:px-6 pt-4 border-b border-paper-300">
            <h2 className="text-lg font-semibold text-ink pb-3 w-full sm:w-auto">Patients</h2>
            <div className="flex flex-wrap gap-x-5 mr-auto" role="tablist" aria-label="Filter by status">
              {(
                [
                  { id: 'all', label: 'All', count: counts.all },
                  { id: 'alert', label: 'Alerts', count: counts.alert },
                  { id: 'in_progress', label: 'In progress', count: counts.in_progress },
                  { id: 'not_started', label: 'Not started', count: counts.not_started },
                  { id: 'all_clear', label: 'All clear', count: counts.all_clear },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.id}
                  onClick={() => setFilter(item.id)}
                  className={filter === item.id ? 'tab-active' : 'tab-idle'}
                >
                  <span>{item.label}</span>
                  <span
                    className={`tabular-nums rounded px-1.5 py-px text-[11px] font-bold ${
                      item.id === 'alert' && item.count > 0
                        ? 'bg-ember-600 text-white'
                        : filter === item.id
                          ? 'bg-med-100 text-med-700'
                          : 'bg-paper-200 text-ink-500'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72 pb-3">
              <span className="pointer-events-none absolute left-3 top-[19px] -translate-y-1/2 text-ink-400">
                <SearchIcon width={15} height={15} />
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search patient, caregiver, MRN…"
                aria-label="Search patients"
                className="glass-input w-full pl-9 pr-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_120px_24px] gap-4 px-5 py-2.5 bg-paper-50 border-b border-paper-300 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-400">
            <span>Patient</span>
            <span>Diagnosis</span>
            <span>Caregiver</span>
            <span>Critical understood</span>
            <span>Status</span>
            <span />
          </div>

          {patients.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-base font-semibold text-ink">{state.patients.length === 0 ? 'No discharges today' : 'No matching patients'}</p>
              <p className="text-ink-500 text-sm mt-1">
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

          <ul key={filter} className="divide-y divide-paper-300">
            {patients.map((p, idx) => {
              const prog = criticalProgress(state, p);
              const pct = prog.total > 0 ? Math.round((prog.ok / prog.total) * 100) : 0;
              const openAlerts = state.alerts.filter((a) => a.patient_id === p.id && !a.resolved);
              const isAlert = p.status === 'alert';
              return (
                <li key={p.id} className="animate-card" style={{ animationDelay: `${Math.min(idx * 30, 200)}ms` }}>
                  <Link
                    to={`/patient/${p.id}`}
                    className={`group block px-4 sm:px-5 py-4 transition-colors hover:bg-med-50/50 border-l-[3px] ${
                      isAlert ? 'border-l-ember-600 bg-ember-50/40' : 'border-l-transparent'
                    }`}
                  >
                    <div className="grid gap-3 md:gap-4 md:items-center md:grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_120px_24px]">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="grid place-items-center h-9 w-9 rounded-full bg-med-50 text-med-700 text-xs font-bold shrink-0" aria-hidden>
                          {initials(p.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate">
                            {p.name} <span className="font-normal text-ink-400 tabular-nums">· {p.age} y</span>
                          </p>
                          <p className="text-xs text-ink-400 truncate">
                            {p.ehr_mrn ? (/^mrn/i.test(p.ehr_mrn) ? p.ehr_mrn : `MRN ${p.ehr_mrn}`) : `Discharge ${p.discharge_date}`}
                            {p.plan_source && p.plan_source !== 'template' ? ` · ${p.plan_source.toUpperCase()}` : ''}
                          </p>
                        </div>
                        <span className="md:hidden ml-auto">
                          <StatusPill status={p.status} />
                        </span>
                      </div>
                      <p className="text-sm text-ink-700 line-clamp-2">{p.condition}</p>
                      <div className="text-sm min-w-0">
                        <p className="text-ink-700 truncate">
                          <span className="font-medium">{p.caregiver}</span> <span className="text-ink-400">({p.caregiver_relation})</span>
                        </p>
                        <p className="text-xs text-ink-400 inline-flex items-center gap-1">
                          <GlobeIcon width={11} height={11} /> {patientLangLabel(p.language)}
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-ink-400 md:hidden">Critical understood</span>
                          <span className="font-semibold tabular-nums text-ink-700 md:ml-0 ml-auto">
                            {prog.ok}/{prog.total}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-paper-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${
                              isAlert ? 'bg-ember-600' : prog.ok === prog.total && prog.total > 0 ? 'bg-sage' : 'bg-med-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <span className="hidden md:flex flex-col items-start gap-1">
                        <StatusPill status={p.status} />
                        {risk.get(p.id) && <RiskPill risk={risk.get(p.id)!} />}
                      </span>
                      <span className="hidden md:grid place-items-center text-ink-300 group-hover:text-med-600 transition" aria-hidden>
                        <ChevronRightIcon width={16} height={16} />
                      </span>
                    </div>

                    {(p.active_session || openAlerts.length > 0) && (
                      <div className="mt-3 md:pl-12 space-y-1.5">
                        {p.active_session && (
                          <p className="inline-flex items-center gap-2 text-xs font-semibold text-med-700">
                            <span className="h-2 w-2 rounded-full bg-med-600 animate-breathe" />
                            {p.active_session === 'day3' ? 'Day-3 call in progress' : 'Family check in progress'}
                          </p>
                        )}
                        {openAlerts.map((a) => (
                          <p key={a.id} className="flex items-start gap-1.5 text-xs text-ember-700">
                            <AlertIcon width={13} height={13} className="mt-px shrink-0" />
                            <span>
                              <b>{a.kind === 'red_flag' ? 'Red flag' : 'Not understood'}:</b> {a.reason}
                            </span>
                          </p>
                        ))}
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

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

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function MixRow({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: color }} />
      <span className="flex-1 text-ink-500">{label}</span>
      <span className="font-semibold text-ink tabular-nums">{value}</span>
    </li>
  );
}

/** /desk: what families said, who owns it, how long is left (components/desk). */
export function DeskPage() {
  return (
    <NurseShell right={<ResetButton />}>
      <Desk />
    </NurseShell>
  );
}

function ResetButton() {
  const reset = async () => {
    if (!confirm('Reset all demo data? Attempts, alerts and cases will be cleared and the sample patients re-seeded.')) return;
    await api.reset();
  };
  return (
    <button className="btn-ghost !min-h-[34px] !px-3 text-xs" onClick={reset}>
      <ResetIcon width={13} height={13} />
      <span>Reset</span>
    </button>
  );
}

export function PatientsPage() {
  const { state } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const rawFilter = params.get('status');
  const filter: PatientStatus | 'all' =
    rawFilter === 'alert' || rawFilter === 'in_progress' || rawFilter === 'not_started' || rawFilter === 'all_clear' ? rawFilter : 'all';
  const setFilter = (f: PatientStatus | 'all') => setParams(f === 'all' ? {} : { status: f }, { replace: true });
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showEhr, setShowEhr] = useState(false);

  const risk = useMemo(() => (state ? wardRisk(state) : new Map<string, RiskResult>()), [state]);
  const sortedPatients = useMemo(() => {
    if (!state) return [];
    return state.patients
      .filter((p) => p.cohort !== 'jury')
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (risk.get(b.id)?.score ?? 0) - (risk.get(a.id)?.score ?? 0) || a.name.localeCompare(b.name));
  }, [state, risk]);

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
    const all = (state?.patients ?? []).filter((p) => p.cohort !== 'jury');
    return {
      all: all.length,
      alert: all.filter((p) => p.status === 'alert').length,
      in_progress: all.filter((p) => p.status === 'in_progress').length,
      not_started: all.filter((p) => p.status === 'not_started').length,
      all_clear: all.filter((p) => p.status === 'all_clear').length,
    };
  }, [state]);

  return (
    <NurseShell right={<ResetButton />}>
      <section className="flex flex-wrap items-end gap-4 mb-6">
        <div className="mr-auto">
          <h1 className="font-display text-[30px] sm:text-[34px] text-ink leading-tight">Patients</h1>
          <p className="text-sm text-ink-500 mt-1.5 max-w-2xl">Everyone discharged from the ward, and whether their family can explain the plan back.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-secondary" onClick={() => setShowEhr(true)}>
            <UploadIcon width={14} height={14} />
            <span>Import EHR</span>
          </button>
          <button className="btn-primary" onClick={() => setShowAdd(true)}>
            <PlusIcon width={14} height={14} />
            <span>Add patient</span>
          </button>
        </div>
      </section>

      {!state && <Spinner label="Loading patients…" />}

      {/* Worklist */}
      {state && (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 sm:px-6 pt-4 border-b border-paper-300">
                        <div className="flex flex-wrap gap-x-5 mr-auto" role="tablist" aria-label="Filter by status">
              {(
                [
                  { id: 'all', label: 'All', count: counts.all },
                  { id: 'alert', label: 'Alerts', count: counts.alert },
                  { id: 'in_progress', label: 'In progress', count: counts.in_progress },
                  { id: 'not_started', label: 'Not started', count: counts.not_started },
                  { id: 'all_clear', label: 'All clear', count: counts.all_clear },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.id}
                  onClick={() => setFilter(item.id)}
                  className={filter === item.id ? 'tab-active' : 'tab-idle'}
                >
                  <span>{item.label}</span>
                  <span
                    className={`tabular-nums rounded px-1.5 py-px text-[11px] font-bold ${
                      item.id === 'alert' && item.count > 0
                        ? 'bg-ember-600 text-white'
                        : filter === item.id
                          ? 'bg-med-100 text-med-700'
                          : 'bg-paper-200 text-ink-500'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72 pb-3">
              <span className="pointer-events-none absolute left-3 top-[19px] -translate-y-1/2 text-ink-400">
                <SearchIcon width={15} height={15} />
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search patient, caregiver, MRN…"
                aria-label="Search patients"
                className="glass-input w-full pl-9 pr-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_120px_24px] gap-4 px-5 py-2.5 bg-paper-50 border-b border-paper-300 text-xs font-medium text-ink-500">
            <span>Patient</span>
            <span>Diagnosis</span>
            <span>Caregiver</span>
            <span>Critical understood</span>
            <span>Status</span>
            <span />
          </div>

          {patients.length === 0 && (
            <div className="p-10 text-center">
              <p className="text-base font-semibold text-ink">{state.patients.length === 0 ? 'No discharges today' : 'No matching patients'}</p>
              <p className="text-ink-500 text-sm mt-1">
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

          <ul key={filter} className="divide-y divide-paper-300">
            {patients.map((p, idx) => {
              const prog = criticalProgress(state, p);
              const pct = prog.total > 0 ? Math.round((prog.ok / prog.total) * 100) : 0;
              const openAlerts = state.alerts.filter((a) => a.patient_id === p.id && !a.resolved);
              const isAlert = p.status === 'alert';
              return (
                <li key={p.id} className="animate-card" style={{ animationDelay: `${Math.min(idx * 30, 200)}ms` }}>
                  <Link
                    to={`/patient/${p.id}`}
                    className={`group block px-4 sm:px-5 py-4 transition-colors hover:bg-med-50/50 border-l-[3px] ${
                      isAlert ? 'border-l-ember-600 bg-ember-50/40' : 'border-l-transparent'
                    }`}
                  >
                    <div className="grid gap-3 md:gap-4 md:items-center md:grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_minmax(0,1.6fr)_minmax(0,1.3fr)_120px_24px]">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="grid place-items-center h-9 w-9 rounded-full bg-med-50 text-med-700 text-xs font-bold shrink-0" aria-hidden>
                          {initials(p.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate">
                            {p.name} <span className="font-normal text-ink-400 tabular-nums">· {p.age} y</span>
                          </p>
                          <p className="text-xs text-ink-400 truncate">
                            {p.ehr_mrn ? (/^mrn/i.test(p.ehr_mrn) ? p.ehr_mrn : `MRN ${p.ehr_mrn}`) : `Discharge ${p.discharge_date}`}
                            {p.plan_source && p.plan_source !== 'template' ? ` · ${p.plan_source.toUpperCase()}` : ''}
                          </p>
                        </div>
                        <span className="md:hidden ml-auto">
                          <StatusPill status={p.status} />
                        </span>
                      </div>
                      <p className="text-sm text-ink-700 line-clamp-2">{p.condition}</p>
                      <div className="text-sm min-w-0">
                        <p className="text-ink-700 truncate">
                          <span className="font-medium">{p.caregiver}</span> <span className="text-ink-400">({p.caregiver_relation})</span>
                        </p>
                        <p className="text-xs text-ink-400 inline-flex items-center gap-1">
                          <GlobeIcon width={11} height={11} /> {patientLangLabel(p.language)}
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-ink-400 md:hidden">Critical understood</span>
                          <span className="font-semibold tabular-nums text-ink-700 md:ml-0 ml-auto">
                            {prog.ok}/{prog.total}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-paper-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-700 ${
                              isAlert ? 'bg-ember-600' : prog.ok === prog.total && prog.total > 0 ? 'bg-sage' : 'bg-med-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <span className="hidden md:flex flex-col items-start gap-1">
                        <StatusPill status={p.status} />
                        {risk.get(p.id) && <RiskPill risk={risk.get(p.id)!} />}
                      </span>
                      <span className="hidden md:grid place-items-center text-ink-300 group-hover:text-med-600 transition" aria-hidden>
                        <ChevronRightIcon width={16} height={16} />
                      </span>
                    </div>

                    {(p.active_session || openAlerts.length > 0) && (
                      <div className="mt-3 md:pl-12 space-y-1.5">
                        {p.active_session && (
                          <p className="inline-flex items-center gap-2 text-xs font-semibold text-med-700">
                            <span className="h-2 w-2 rounded-full bg-med-600 animate-breathe" />
                            {p.active_session === 'day3' ? 'Day-3 call in progress' : 'Family check in progress'}
                          </p>
                        )}
                        {openAlerts.map((a) => (
                          <p key={a.id} className="flex items-start gap-1.5 text-xs text-ember-700">
                            <AlertIcon width={13} height={13} className="mt-px shrink-0" />
                            <span>
                              <b>{a.kind === 'red_flag' ? 'Red flag' : 'Not understood'}:</b> {a.reason}
                            </span>
                          </p>
                        ))}
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {showAdd && (
        <AddPatientModal
          onClose={() => setShowAdd(false)}
          onCreated={(p) => {
            setShowAdd(false);
            navigate(`/plan/${p.id}`);
          }}
        />
      )}
      {showEhr && (
        <EhrImportModal
          onClose={() => setShowEhr(false)}
          onImported={(p) => {
            setShowEhr(false);
            navigate(`/plan/${p.id}`);
          }}
        />
      )}
    </NurseShell>
  );
}
