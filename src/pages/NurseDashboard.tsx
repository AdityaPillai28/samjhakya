// /nurse — today's discharges, ALERT first, live via SSE with chime + toast on new alerts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, useStore } from '../api';
import { AddPatientModal, EhrImportModal } from '../components/PatientPlanModals';
import { NurseShell, STATUS_ORDER, Spinner, StatusPill, playChime } from '../components/common';
import { patientLangLabel } from '../shared/seed';
import { computeValidationStats, exportValidationCsv } from '../shared/validation';
import type { Alert, DbState, Patient } from '../shared/types';

interface Toast {
  id: string;
  text: string;
  patientId: string;
}

function criticalProgress(state: DbState, p: Patient) {
  const crit = state.instructions.filter((i) => i.patient_id === p.id && i.stage === 'discharge' && i.critical);
  const ok = crit.filter((ins) => {
    const latest = state.attempts
      .filter((a) => a.instruction_id === ins.id && a.session_kind === 'discharge')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .pop();
    return latest?.verdict === 'understood';
  }).length;
  return { ok, total: crit.length };
}

export default function NurseDashboard() {
  const { state } = useStore();
  const navigate = useNavigate();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pinnedAlert, setPinned] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showEhr, setShowEhr] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  // Detect alerts that arrive after the page loaded → chime + toast + pin to top.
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

  const patients = useMemo(() => {
    if (!state) return [];
    return [...state.patients].sort((a, b) => {
      if (a.id === pinnedAlert && a.status === 'alert') return -1;
      if (b.id === pinnedAlert && b.status === 'alert') return 1;
      return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name);
    });
  }, [state, pinnedAlert]);

  const reset = async () => {
    if (!confirm('Reset all demo data? Attempts and alerts will be cleared and the sample patients re-seeded.')) return;
    seen.current = null;
    await api.reset();
  };

  return (
    <NurseShell
      right={
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary !min-h-[40px] text-sm" onClick={() => setShowAdd(true)}>
            + Add patient
          </button>
          <button className="btn-secondary !min-h-[40px] text-sm" onClick={() => setShowEhr(true)}>
            ⬇ Import EHR
          </button>
          <button className="btn-secondary !min-h-[40px] text-sm" onClick={reset}>
            ↺ Reset demo data
          </button>
        </div>
      }
    >
      <div className="fixed top-20 right-4 z-30 space-y-2 w-[min(92vw,380px)]" aria-live="assertive">
        {toasts.map((t) => (
          <Link
            key={t.id}
            to={`/patient/${t.patientId}`}
            className="block rounded-xl bg-red-600 text-white shadow-2xl px-4 py-3 animate-slidein border-2 border-red-800"
          >
            <span className="font-black">⚠ NEW ALERT</span>
            <span className="block text-sm">{t.text}</span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-2xl font-extrabold">Today’s discharges</h1>
          <p className="text-slate-500 text-sm">Cardiology ward · family teach-back status</p>
        </div>
        {state && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-500">
            {(() => {
              const v = computeValidationStats(state.attempts, state.instructions);
              return (
                <>
                  <span>
                    {state.patients.filter((p) => p.status === 'alert').length} alert · {state.patients.length} patients
                  </span>
                  {v.totalAttempts > 0 && (
                    <button
                      type="button"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      onClick={() => {
                        const csv = exportValidationCsv(state);
                        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'samjhakya-ward-validation.csv';
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                    >
                      ⬇ Export audit CSV ({v.reviewedCount}/{v.totalAttempts} reviewed{v.agreementRate !== null ? ` · ${v.agreementRate}% agree` : ''})
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </div>

      {!state && <Spinner label="Loading discharges…" />}

      {state && patients.length === 0 && (
        <div className="card p-10 text-center">
          <p className="text-4xl" aria-hidden>
            🛏️
          </p>
          <p className="text-xl font-bold mt-2">No discharges today</p>
          <p className="text-slate-500 mt-1">When patients are added for discharge they appear here.</p>
          <button className="btn-primary mt-5" onClick={() => api.reset()}>
            Load sample patients
          </button>
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2">
        {state &&
          patients.map((p) => {
            const prog = criticalProgress(state, p);
            const openAlerts = state.alerts.filter((a) => a.patient_id === p.id && !a.resolved);
            return (
              <li key={p.id}>
                <Link
                  to={`/patient/${p.id}`}
                  className={`card block p-4 hover:shadow-md transition ${p.status === 'alert' ? '!border-red-500 border-2 ring-4 ring-red-100' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-lg font-bold">
                          {p.name}, {p.age}
                        </p>
                        {p.plan_source === 'ehr' && (
                          <span className="rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-bold px-2 py-0.5">
                            EHR
                          </span>
                        )}
                        {p.plan_source === 'nurse' && (
                          <span className="rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-bold px-2 py-0.5">
                            Custom
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-500">{p.condition}</p>
                    </div>
                    <StatusPill status={p.status} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                    <span>
                      👤 {p.caregiver} ({p.caregiver_relation})
                    </span>
                    <span>🗣 {patientLangLabel(p.language)}</span>
                    <span>
                      ❤ Critical understood: <b>{prog.ok}</b>/{prog.total}
                    </span>
                  </div>
                  {p.active_session && (
                    <p className="mt-2 text-sm font-semibold text-blue-700">
                      ● {p.active_session === 'day3' ? 'Day-3 call in progress' : 'Family check in progress'}
                    </p>
                  )}
                  {openAlerts.map((a) => (
                    <p key={a.id} className="mt-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm px-3 py-2">
                      <b>{a.kind === 'red_flag' ? '🚑 Red flag' : '⚠ Not understood'}:</b> {a.reason}
                    </p>
                  ))}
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
