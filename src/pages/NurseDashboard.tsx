// /nurse is the desk: what families said, who owns it, how long is left (components/desk).
// /patients is every patient on the ward as a searchable table, with Import EHR and Add patient.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { AlertIcon, ChevronRightIcon, GlobeIcon, PlusIcon, ResetIcon, SearchIcon, UploadIcon } from '../components/Icons';
import { AddPatientModal, EhrImportModal } from '../components/PatientPlanModals';
import { NurseShell, STATUS_ORDER, Spinner, StatusPill } from '../components/common';
import { Desk } from '../components/desk/Desk';
import { patientLangLabel } from '../shared/seed';
import { wardRisk, type RiskResult } from '../shared/risk';
import { RiskPill } from '../components/CareJourney';
import type { DbState, Patient, PatientStatus } from '../shared/types';

export default function NurseDashboard() {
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
