// /patient/:id — Plan and Report tabs.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { EditPatientModal, InstructionEditorModal } from '../components/PatientPlanModals';
import { NurseShell, Spinner, StatusPill, VerdictPill } from '../components/common';
import { patientLangLabel } from '../shared/seed';
import { MAX_RETRIES, orderItems } from '../shared/engine';
import { computeValidationStats, exportValidationCsv } from '../shared/validation';
import type { Attempt, DbState, Instruction, Patient, SessionKind, Verdict } from '../shared/types';

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function PatientPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { state, ivrEnabled } = useStore();
  const [tab, setTab] = useState<'plan' | 'report'>('plan');
  const [editingPatient, setEditingPatient] = useState(false);
  const [ivrBanner, setIvrBanner] = useState<{ mode: string; text: string; callUrl?: string } | null>(null);
  const [ivrBusy, setIvrBusy] = useState(false);

  if (!state) return <NurseShell><Spinner /></NurseShell>;
  const p = state.patients.find((x) => x.id === id);
  if (!p)
    return (
      <NurseShell>
        <p className="text-lg">Patient not found.</p>
        <Link className="btn-primary mt-4" to="/nurse">
          Back to dashboard
        </Link>
      </NurseShell>
    );

  const items = state.instructions.filter((i) => i.patient_id === id);
  const openAlerts = state.alerts.filter((a) => a.patient_id === id && !a.resolved).length;

  return (
    <NurseShell>
      <Link to="/nurse" className="text-sm font-semibold text-brand-700">
        ← All discharges
      </Link>
      <div className="card p-5 mt-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="mr-auto">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold">
                {p.name}, {p.age}
              </h1>
              {p.plan_source === 'ehr' && (
                <span className="rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold px-2.5 py-0.5">
                  EHR{p.ehr_mrn ? ` · ${p.ehr_mrn}` : ''}
                </span>
              )}
              {p.plan_source === 'nurse' && (
                <span className="rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-bold px-2.5 py-0.5">
                  Nurse-authored plan
                </span>
              )}
            </div>
            <p className="text-slate-600">{p.condition}</p>
            <p className="text-sm text-slate-500 mt-1">
              Caregiver: <b>{p.caregiver}</b> ({p.caregiver_relation}) · {p.phone} · Language: {patientLangLabel(p.language)} · Discharge{' '}
              {p.discharge_date}
            </p>
          </div>
          <StatusPill status={p.status} big />
        </div>
        <div className="flex flex-wrap gap-3 mt-4">
          <Link to={`/session/${p.id}`} className="btn-primary text-lg px-6">
            🎙 Start family check
          </Link>
          <Link to={`/call/${p.id}`} className="btn-secondary text-lg px-6">
            📞 Simulate day-3 call
          </Link>
          <button
            type="button"
            className="btn-secondary text-sm px-4"
            disabled={ivrBusy}
            title={ivrEnabled ? 'Place real outbound Twilio phone call' : 'Twilio IVR (set TWILIO_* env vars for live phone calls)'}
            onClick={async () => {
              setIvrBusy(true);
              try {
                const res = await api.startIvrCall(p.id);
                setIvrBanner({
                  mode: res.mode,
                  text:
                    res.mode === 'twilio'
                      ? `Live Twilio IVR call initiated to ${p.phone} (SID: ${res.sid}). Dashboard updates live as caregiver answers.`
                      : res.message || 'Twilio credentials not set — use the simulated day-3 call instead.',
                  callUrl: res.callUrl,
                });
              } catch (e) {
                setIvrBanner({ mode: 'error', text: (e as Error).message });
              } finally {
                setIvrBusy(false);
              }
            }}
          >
            {ivrBusy ? 'Calling…' : ivrEnabled ? '📲 Place live IVR call' : '📲 Real IVR call'}
          </button>
          <div className="flex flex-wrap gap-2 ml-auto">
            <button className="btn-secondary text-sm" onClick={() => setEditingPatient(true)}>
              ✎ Edit patient
            </button>
            <button
              className="btn-secondary text-sm"
              onClick={() => confirm(`Clear all attempts and alerts for ${p.name}?`) && api.clearPatient(p.id)}
            >
              Clear history
            </button>
            <button
              className="btn-secondary text-sm text-red-700"
              onClick={async () => {
                if (!confirm(`Delete ${p.name} and their discharge plan?`)) return;
                await api.deletePatient(p.id);
                navigate('/nurse');
              }}
            >
              Delete
            </button>
          </div>
        </div>
        {ivrBanner && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-sm flex flex-wrap items-center justify-between gap-2 ${
              ivrBanner.mode === 'twilio'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : ivrBanner.mode === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <span>{ivrBanner.text}</span>
            <div className="flex items-center gap-2">
              {ivrBanner.callUrl && (
                <Link to={ivrBanner.callUrl} className="font-bold underline">
                  Open simulated call →
                </Link>
              )}
              <button type="button" className="text-xs font-bold opacity-70" onClick={() => setIvrBanner(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 mt-5 border-b border-slate-200" role="tablist">
        {(['plan', 'report'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`px-5 py-3 font-bold border-b-4 -mb-px ${tab === t ? 'border-brand-500 text-brand-700' : 'border-transparent text-slate-500'}`}
          >
            {t === 'plan' ? 'Plan' : 'Report'}
            {t === 'report' && openAlerts > 0 && (
              <span className="ml-2 rounded-full bg-red-600 text-white text-xs px-2 py-0.5">{openAlerts}</span>
            )}
          </button>
        ))}
      </div>

      {tab === 'plan' ? <PlanTab items={items} patient={p} /> : <ReportTab state={state} patient={p} items={items} />}
      {editingPatient && <EditPatientModal patient={p} onClose={() => setEditingPatient(false)} />}
    </NurseShell>
  );
}

function PlanTab({ items, patient }: { items: Instruction[]; patient: Patient }) {
  const [editingIns, setEditingIns] = useState<Instruction | null | 'new'>(null);
  const discharge = orderItems(items.filter((i) => i.stage === 'discharge'));
  const day3 = items.filter((i) => i.stage === 'day3').sort((a, b) => a.position - b.position);

  const move = async (list: Instruction[], index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= list.length) return;
    const copy = [...list];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    const other = list[0]?.stage === 'day3' ? discharge : day3;
    await api.reorderInstructions(patient.id, [...copy, ...other].map((x) => x.id));
  };

  const row = (i: Instruction, idx: number, list: Instruction[]) => (
    <li key={i.id} className={`card p-4 ${i.critical ? 'border-l-8 !border-l-red-600' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-400 font-mono">#{i.position > 100 ? `D${i.position - 100}` : i.position}</span>
        {i.critical && <span className="rounded bg-red-600 text-white text-xs font-black px-2 py-0.5">⚠ CRITICAL</span>}
        <p className="font-bold mr-auto">{i.text}</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold hover:bg-slate-100 disabled:opacity-30"
            disabled={idx === 0}
            onClick={() => void move(list, idx, -1)}
            aria-label="Move up"
          >
            ↑
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold hover:bg-slate-100 disabled:opacity-30"
            disabled={idx === list.length - 1}
            onClick={() => void move(list, idx, 1)}
            aria-label="Move down"
          >
            ↓
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold hover:bg-slate-100"
            onClick={() => setEditingIns(i)}
          >
            Edit
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
            onClick={() => confirm('Delete this instruction?') && api.deleteInstruction(i.id)}
            aria-label="Delete instruction"
          >
            ✕
          </button>
        </div>
      </div>
      <p className="mt-2 text-slate-700">
        <span className="text-xs font-bold uppercase text-slate-400 mr-2">Spoken re-explanation</span>
        {i.simple_text[patient.language]}
      </p>
      <details className="mt-2 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold">Questions & grading keys</summary>
        <ol className="list-decimal ml-5 mt-1">
          {i.questions[patient.language].map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
        <p className="mt-2">
          <b>Must mention:</b> {i.key_elements.map((k) => k.name).join(' · ')}
        </p>
        {i.danger_phrases.length > 0 && (
          <p className="mt-1">
            <b>Danger phrases:</b> {i.danger_phrases.slice(0, 8).join(', ')}
            {i.danger_phrases.length > 8 ? '…' : ''}
          </p>
        )}
      </details>
    </li>
  );

  return (
    <div className="mt-4 space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary !min-h-[40px] text-sm" onClick={() => setEditingIns('new')}>
          + Add instruction
        </button>
        <button
          className="btn-secondary !min-h-[40px] text-sm"
          onClick={() =>
            confirm('Replace this patient’s plan with the default Post-MI template?') && api.applyTemplatePlan(patient.id)
          }
        >
          ↺ Load Post-MI template
        </button>
      </div>

      {items.length === 0 && (
        <div className="card p-8 text-center text-slate-500">
          <p className="font-bold text-ink">No instructions yet</p>
          <p className="text-sm mt-1">Add a custom instruction above or load the Post-MI template.</p>
        </div>
      )}

      {discharge.length > 0 && (
        <section>
          <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Discharge plan (asked critical-first)</h2>
          <ul className="space-y-3">{discharge.map((ins, idx) => row(ins, idx, discharge))}</ul>
        </section>
      )}
      {day3.length > 0 && (
        <section>
          <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Day-3 call adds (plus a re-check of top discharge item)</h2>
          <ul className="space-y-3">{day3.map((ins, idx) => row(ins, idx, day3))}</ul>
        </section>
      )}
      {editingIns && (
        <InstructionEditorModal
          patient={patient}
          existing={editingIns === 'new' ? null : editingIns}
          onClose={() => setEditingIns(null)}
        />
      )}
    </div>
  );
}

function ReportTab({ state, patient, items }: { state: DbState; patient: Patient; items: Instruction[] }) {
  const alerts = state.alerts.filter((a) => a.patient_id === patient.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const attempts = state.attempts.filter((a) => a.patient_id === patient.id);
  const questions = state.questions.filter((q) => q.patient_id === patient.id);
  const ordered = [...orderItems(items.filter((i) => i.stage === 'discharge')), ...items.filter((i) => i.stage === 'day3')];
  const stats = computeValidationStats(attempts, items);

  return (
    <div className="mt-4 space-y-6">
      <section className="card p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
        <div className="space-y-0.5">
          <p className="text-xs font-bold uppercase text-slate-500">Clinical validation & nurse concordance</p>
          <p className="text-sm text-slate-700">
            Reviewed: <b>{stats.reviewedCount}</b>/{stats.totalAttempts} attempts
            {stats.agreementRate !== null && (
              <>
                {' '}
                · Agreement: <b>{stats.agreementRate}%</b> · Critical false-passes: <b className={stats.criticalFalsePasses > 0 ? 'text-red-700' : 'text-emerald-700'}>{stats.criticalFalsePasses}</b>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary !min-h-[38px] text-xs"
          disabled={attempts.length === 0}
          onClick={() => downloadCsv(`${patient.id}-validation.csv`, exportValidationCsv(state, patient.id))}
        >
          ⬇ Export CSV audit
        </button>
      </section>

      <section>
        <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Alerts</h2>
        {alerts.length === 0 && <p className="text-slate-500">No alerts.</p>}
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li
              key={a.id}
              className={`card p-4 flex flex-wrap items-start gap-3 ${a.resolved ? 'opacity-60' : '!border-red-500 border-2'}`}
            >
              <div className="mr-auto">
                <p className="font-bold text-red-700">
                  {a.kind === 'red_flag' ? '🚑 Day-3 red flag' : '⚠ Critical item not understood'} · {fmtTime(a.created_at)}
                </p>
                <p>{a.reason}</p>
                {a.transcript && <p className="text-sm text-slate-600 mt-1">Last answer: “{a.transcript}”</p>}
              </div>
              {a.resolved ? (
                <span className="text-sm font-semibold text-emerald-700">✓ Resolved</span>
              ) : (
                <button className="btn-primary" onClick={() => api.resolveAlert(a.id)}>
                  Mark resolved
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Per instruction</h2>
        <ul className="space-y-3">
          {ordered.map((ins) => (
            <InstructionReport key={ins.id} ins={ins} attempts={attempts.filter((a) => a.instruction_id === ins.id)} />
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Questions outside the plan (for the nurse)</h2>
        {questions.length === 0 ? (
          <p className="text-slate-500">None asked.</p>
        ) : (
          <ul className="space-y-2">
            {questions.map((q) => (
              <li key={q.id} className="card p-3">
                “{q.transcript}” <span className="text-xs text-slate-500">· {q.session_kind === 'day3' ? 'Day 3' : 'Discharge'} · {fmtTime(q.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function InstructionReport({ ins, attempts }: { ins: Instruction; attempts: Attempt[] }) {
  const byKind = (k: SessionKind) => attempts.filter((a) => a.session_kind === k).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const latest = (k: SessionKind) => byKind(k).slice(-1)[0] ?? null;
  const d = latest('discharge');
  const h = latest('day3');
  const needsReview = d && d.verdict !== 'understood' && d.attempt_no > MAX_RETRIES && !ins.critical;
  return (
    <li className={`card p-4 ${ins.critical ? 'border-l-8 !border-l-red-600' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        {ins.critical && <span className="rounded bg-red-600 text-white text-xs font-black px-2 py-0.5">CRITICAL</span>}
        <p className="font-bold mr-auto">{ins.text}</p>
        {ins.stage === 'discharge' && (
          <span className="text-xs text-slate-500 flex items-center gap-1">
            Discharge <VerdictPill verdict={d?.verdict ?? null} />
          </span>
        )}
        {(ins.stage === 'day3' || h) && (
          <span className="text-xs text-slate-500 flex items-center gap-1">
            Day 3 <VerdictPill verdict={h?.verdict ?? null} />
          </span>
        )}
        {needsReview && <span className="rounded bg-amber-100 text-amber-900 text-xs font-bold px-2 py-0.5">Needs review</span>}
      </div>
      {attempts.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">No attempts yet.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {[...byKind('discharge'), ...byKind('day3')].map((a) => (
            <li key={a.id} className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {a.session_kind === 'day3' ? 'Day 3' : 'Discharge'} · attempt {a.attempt_no}
                </span>
                <VerdictPill verdict={a.verdict} />
                {a.demo && <span className="rounded bg-violet-100 text-violet-800 text-xs font-bold px-2">demo</span>}
                <span className="text-xs text-slate-400 ml-auto">{fmtTime(a.created_at)}</span>
              </div>
              <p className="mt-1 text-base">“{a.transcript || '(no answer)'}”</p>
              {a.missing.length > 0 && a.verdict !== 'understood' && <p className="text-xs text-amber-800 mt-0.5">Missing: {a.missing.join(', ')}</p>}
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono">{a.grader_detail}</p>
              <AttemptReviewBar attempt={a} />
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

function AttemptReviewBar({ attempt }: { attempt: Attempt }) {
  const [editing, setEditing] = useState(false);
  const [verdict, setVerdict] = useState<Verdict>(attempt.clinician_review?.nurse_verdict ?? attempt.verdict);
  const [note, setNote] = useState(attempt.clinician_review?.note ?? '');
  const [busy, setBusy] = useState(false);

  const submit = async (v: Verdict, n: string) => {
    setBusy(true);
    try {
      await api.reviewAttempt(attempt.id, v, n);
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <div className="mt-2 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-slate-600">Nurse judgement:</span>
        {(['understood', 'partly', 'wrong'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setVerdict(v)}
            className={`rounded-full px-2.5 py-0.5 font-bold border ${
              verdict === v ? 'bg-brand-500 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-300'
            }`}
          >
            {v}
          </button>
        ))}
        <input
          className="flex-1 min-w-[160px] rounded-lg border border-slate-300 px-2 py-1 text-xs"
          placeholder="Optional clinical note…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="button" className="rounded-lg bg-brand-500 text-white px-2.5 py-1 font-semibold" disabled={busy} onClick={() => void submit(verdict, note)}>
          Save
        </button>
        <button type="button" className="text-slate-500 px-1" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    );
  }

  const rev = attempt.clinician_review;
  return (
    <div className="mt-2 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2 text-xs">
      {rev ? (
        <>
          <span className={`font-semibold ${rev.agrees ? 'text-emerald-700' : 'text-amber-800'}`}>
            {rev.agrees ? `✓ Nurse confirmed (${rev.nurse_verdict})` : `⚠ Nurse override: ${rev.nurse_verdict}`}
          </span>
          {rev.note && <span className="text-slate-500">· “{rev.note}”</span>}
          <button type="button" className="ml-auto text-brand-700 font-semibold hover:underline" onClick={() => setEditing(true)}>
            Edit review
          </button>
        </>
      ) : (
        <>
          <span className="text-slate-500">Nurse validation:</span>
          <button
            type="button"
            className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 px-2 py-0.5 font-semibold hover:bg-emerald-100"
            disabled={busy}
            onClick={() => void submit(attempt.verdict, '')}
          >
            ✓ Agree ({attempt.verdict})
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-300 bg-white text-slate-700 px-2 py-0.5 font-semibold hover:bg-slate-100"
            onClick={() => setEditing(true)}
          >
            Override / note
          </button>
        </>
      )}
    </div>
  );
}
