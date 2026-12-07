// /patient/:id — Plan and Report tabs.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { EditPatientModal, InstructionEditorModal } from '../components/PatientPlanModals';
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  DownloadIcon,
  EditIcon,
  MicSmallIcon,
  PhoneIcon,
  PlusIcon,
  ResetIcon,
} from '../components/Icons';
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
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
        <p className="text-lg text-white">Patient not found.</p>
        <Link className="btn-primary mt-4" to="/nurse">
          Back to dashboard
        </Link>
      </NurseShell>
    );

  const items = state.instructions.filter((i) => i.patient_id === id);
  const openAlerts = state.alerts.filter((a) => a.patient_id === id && !a.resolved).length;

  return (
    <NurseShell>
      <Link
        to="/nurse"
        className="inline-flex items-center gap-1.5 rounded-full bg-white/80 backdrop-blur-md border border-white/85 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-white transition shadow-sm"
      >
        ← All discharges
      </Link>
      <div className="card p-6 mt-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="mr-auto">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900">
                {p.name}, <span className="tabular-nums font-medium text-slate-500">{p.age}</span>
              </h1>
              {p.plan_source && p.plan_source !== 'template' && (
                <span className="rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold px-2.5 py-0.5 uppercase tracking-wide">
                  {p.plan_source}
                  {p.ehr_mrn ? ` · ${p.ehr_mrn}` : ''}
                </span>
              )}
            </div>
            <p className="text-slate-600 mt-0.5">{p.condition}</p>
            <p className="text-sm text-slate-500 mt-1">
              Caregiver: <b className="text-slate-900">{p.caregiver}</b> ({p.caregiver_relation}) · {p.phone} · Language: {patientLangLabel(p.language)} · Discharge{' '}
              {p.discharge_date}
            </p>
          </div>
          <StatusPill status={p.status} big />
        </div>
        <div className="flex flex-wrap gap-2.5 mt-5">
          <Link to={`/session/${p.id}`} className="btn-primary text-sm px-5">
            <MicSmallIcon width={15} height={15} />
            <span>Start family check</span>
          </Link>
          <Link to={`/call/${p.id}`} className="btn-secondary text-sm px-5">
            <PhoneIcon width={14} height={14} />
            <span>Simulate day-3 call</span>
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
            <PhoneIcon width={14} height={14} />
            <span>{ivrBusy ? 'Calling…' : ivrEnabled ? 'Place live IVR call' : 'Real IVR call'}</span>
          </button>
          <div className="flex flex-wrap gap-2 ml-auto">
            <button className="btn-secondary text-xs" onClick={() => setEditingPatient(true)}>
              <EditIcon width={13} height={13} />
              <span>Edit</span>
            </button>
            <button
              className="btn-secondary text-xs"
              onClick={() => confirm(`Clear all attempts and alerts for ${p.name}?`) && api.clearPatient(p.id)}
            >
              Clear history
            </button>
            <button
              className="btn-secondary text-xs !text-rose-700"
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
            className={`mt-3 rounded-2xl border px-4 py-2.5 text-sm flex flex-wrap items-center justify-between gap-2 ${
              ivrBanner.mode === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-slate-100 border-slate-200 text-slate-800'
            }`}
          >
            <span>{ivrBanner.text}</span>
            <div className="flex items-center gap-3">
              {ivrBanner.callUrl && (
                <Link to={ivrBanner.callUrl} className="font-bold underline">
                  Open simulated call →
                </Link>
              )}
              <button type="button" className="text-xs font-bold opacity-70 hover:opacity-100" onClick={() => setIvrBanner(null)}>
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 mt-6 mb-4" role="tablist">
        {(['plan', 'report'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={tab === t ? 'pill-nav-active' : 'pill-nav-idle'}
          >
            <span>{t === 'plan' ? 'Discharge Plan' : 'Teach-Back Report'}</span>
            {t === 'report' && openAlerts > 0 && (
              <span className="rounded-full bg-rose-600 text-white text-xs px-2 py-0.5 tabular-nums">{openAlerts}</span>
            )}
          </button>
        ))}
      </div>

      <div key={tab} className="animate-panel">
        {tab === 'plan' ? <PlanTab items={items} patient={p} /> : <ReportTab state={state} patient={p} items={items} />}
      </div>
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
    <li key={i.id} className={`card p-5 ${i.critical ? 'border-l-4 !border-l-rose-600' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400 font-mono">#{i.position > 100 ? `D${i.position - 100}` : i.position}</span>
        {i.critical && <span className="rounded-full bg-rose-600 text-white text-[11px] font-bold px-2.5 py-0.5 tracking-wide">CRITICAL</span>}
        <p className="font-bold text-slate-900 mr-auto">{i.text}</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white/80 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-30"
            disabled={idx === 0}
            onClick={() => void move(list, idx, -1)}
            aria-label="Move up"
          >
            ↑
          </button>
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white/80 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-30"
            disabled={idx === list.length - 1}
            onClick={() => void move(list, idx, 1)}
            aria-label="Move down"
          >
            ↓
          </button>
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white/80 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-white"
            onClick={() => setEditingIns(i)}
          >
            Edit
          </button>
          <button
            type="button"
            className="rounded-full border border-slate-200 bg-white/80 p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50"
            onClick={() => confirm('Delete this instruction?') && api.deleteInstruction(i.id)}
            aria-label="Delete instruction"
          >
            <CloseIcon width={12} height={12} />
          </button>
        </div>
      </div>
      <p className="mt-2 text-slate-700">
        <span className="text-xs font-bold uppercase text-slate-400 mr-2">Spoken re-explanation</span>
        {i.simple_text[patient.language]}
      </p>
      <details className="mt-2 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold text-slate-800">Questions & grading keys</summary>
        <ol className="list-decimal ml-5 mt-1 space-y-0.5">
          {i.questions[patient.language].map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
        <p className="mt-2">
          <b className="text-slate-900">Must mention:</b> {i.key_elements.map((k) => k.name).join(' · ')}
        </p>
        {i.danger_phrases.length > 0 && (
          <p className="mt-1">
            <b className="text-slate-900">Danger phrases:</b> {i.danger_phrases.slice(0, 8).join(', ')}
            {i.danger_phrases.length > 8 ? '…' : ''}
          </p>
        )}
      </details>
    </li>
  );

  return (
    <div className="mt-4 space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary !min-h-[38px] text-xs" onClick={() => setEditingIns('new')}>
          <PlusIcon width={13} height={13} />
          <span>Add instruction</span>
        </button>
        <button
          className="btn-secondary !min-h-[38px] text-xs"
          onClick={() =>
            confirm('Replace this patient’s plan with the default Post-MI template?') && api.applyTemplatePlan(patient.id)
          }
        >
          <ResetIcon width={13} height={13} />
          <span>Load Post-MI template</span>
        </button>
      </div>

      {items.length === 0 && (
        <div className="card p-8 text-center text-slate-500">
          <p className="font-bold text-slate-900">No instructions yet</p>
          <p className="text-sm mt-1">Add a custom instruction above or load the Post-MI template.</p>
        </div>
      )}

      {discharge.length > 0 && (
        <section>
          <h2 className="font-bold text-slate-200/90 uppercase text-xs tracking-wider mb-2">Discharge plan (asked critical-first)</h2>
          <ul className="space-y-3">{discharge.map((ins, idx) => row(ins, idx, discharge))}</ul>
        </section>
      )}
      {day3.length > 0 && (
        <section>
          <h2 className="font-bold text-slate-200/90 uppercase text-xs tracking-wider mb-2">Day-3 call adds (plus a re-check of top discharge item)</h2>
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
      <section className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-xs font-bold uppercase text-slate-500">Clinical validation & nurse concordance</p>
          <p className="text-sm text-slate-700">
            Reviewed: <b className="text-slate-900">{stats.reviewedCount}</b>/{stats.totalAttempts} attempts
            {stats.agreementRate !== null && (
              <>
                {' '}
                · Agreement: <b className="text-slate-900">{stats.agreementRate}%</b> · Critical false-passes:{' '}
                <b className={stats.criticalFalsePasses > 0 ? 'text-rose-600' : 'text-slate-900'}>{stats.criticalFalsePasses}</b>
              </>
            )}
            {stats.disagreements > 0 && (
              <>
                {' '}
                · Graders disagreed: <b className="text-slate-900">{stats.disagreements}</b>
                {stats.disagreementsUnreviewed > 0 && <b className="text-amber-700"> ({stats.disagreementsUnreviewed} to review)</b>}
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary !min-h-[36px] text-xs"
          disabled={attempts.length === 0}
          onClick={() => downloadCsv(`${patient.id}-validation.csv`, exportValidationCsv(state, patient.id))}
        >
          <DownloadIcon width={13} height={13} />
          <span>Export CSV audit</span>
        </button>
      </section>

      <section>
        <h2 className="font-bold text-slate-200/90 uppercase text-xs tracking-wider mb-2">Alerts</h2>
        {alerts.length === 0 && <p className="text-slate-200/80 text-sm">No alerts.</p>}
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li
              key={a.id}
              className={`card p-4 flex flex-wrap items-start gap-3 ${a.resolved ? 'opacity-60' : '!border-rose-500 border-2'}`}
            >
              <div className="mr-auto">
                <p className="inline-flex items-center gap-1.5 font-bold text-rose-700 text-sm">
                  <AlertIcon width={14} height={14} />
                  {a.kind === 'red_flag' ? 'Day-3 red flag' : 'Critical item not understood'} · {fmtTime(a.created_at)}
                </p>
                <p className="text-slate-900 mt-0.5">{a.reason}</p>
                {a.transcript && <p className="text-sm text-slate-600 mt-1">Last answer: “{a.transcript}”</p>}
              </div>
              {a.resolved ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                  <CheckIcon width={13} height={13} /> Resolved
                </span>
              ) : (
                <button className="btn-primary !min-h-[36px] text-xs" onClick={() => api.resolveAlert(a.id)}>
                  Mark resolved
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-bold text-slate-200/90 uppercase text-xs tracking-wider mb-2">Per instruction</h2>
        <ul className="space-y-3">
          {ordered.map((ins) => (
            <InstructionReport key={ins.id} ins={ins} attempts={attempts.filter((a) => a.instruction_id === ins.id)} />
          ))}
        </ul>
      </section>

      <section>
        <h2 className="font-bold text-slate-200/90 uppercase text-xs tracking-wider mb-2">Questions outside the plan (for the nurse)</h2>
        {questions.length === 0 ? (
          <p className="text-slate-200/80 text-sm">None asked.</p>
        ) : (
          <ul className="space-y-2">
            {questions.map((q) => (
              <li key={q.id} className="card p-3.5 text-slate-900">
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
    <li className={`card p-5 ${ins.critical ? 'border-l-4 !border-l-rose-600' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        {ins.critical && <span className="rounded-full bg-rose-600 text-white text-[11px] font-bold px-2.5 py-0.5">CRITICAL</span>}
        <p className="font-bold text-slate-900 mr-auto">{ins.text}</p>
        {ins.stage === 'discharge' && (
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            Discharge <VerdictPill verdict={d?.verdict ?? null} />
          </span>
        )}
        {(ins.stage === 'day3' || h) && (
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            Day 3 <VerdictPill verdict={h?.verdict ?? null} />
          </span>
        )}
        {needsReview && <span className="rounded-full bg-slate-200 text-slate-800 text-xs font-semibold px-2.5 py-0.5">Needs review</span>}
      </div>
      {attempts.length === 0 ? (
        <p className="text-sm text-slate-400 mt-2">No attempts yet.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {[...byKind('discharge'), ...byKind('day3')].map((a) => (
            <li key={a.id} className="rounded-2xl bg-white/75 border border-slate-200/80 px-3.5 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {a.session_kind === 'day3' ? 'Day 3' : 'Discharge'} · attempt {a.attempt_no}
                </span>
                <VerdictPill verdict={a.verdict} />
                {a.demo && <span className="rounded-full bg-slate-200 text-slate-700 text-[11px] font-semibold px-2 py-0.5">demo</span>}
                {a.needs_review && !a.clinician_review && (
                  <span
                    className="rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold px-2 py-0.5"
                    title="The rule grader and the AI grader disagreed about whether this was understood. The stricter verdict was used."
                  >
                    ⚠ Graders disagree — please review
                  </span>
                )}
                <span className="text-xs text-slate-400 ml-auto">{fmtTime(a.created_at)}</span>
              </div>
              <p className="mt-1 text-base text-slate-900">“{a.transcript || '(no answer)'}”</p>
              {a.missing.length > 0 && a.verdict !== 'understood' && <p className="text-xs text-rose-700 mt-0.5">Missing: {a.missing.join(', ')}</p>}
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
            className={`rounded-full px-2.5 py-0.5 font-semibold border ${
              verdict === v ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {v}
          </button>
        ))}
        <input
          className="flex-1 min-w-[160px] glass-input px-2.5 py-1 text-xs"
          placeholder="Optional clinical note…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="button" className="rounded-full bg-slate-900 text-white px-3 py-1 font-semibold" disabled={busy} onClick={() => void submit(verdict, note)}>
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
    <div className="mt-2 pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-2 text-xs">
      {rev ? (
        <>
          <span className={`inline-flex items-center gap-1 font-semibold ${rev.agrees ? 'text-slate-800' : 'text-rose-700'}`}>
            {rev.agrees ? <CheckIcon width={12} height={12} /> : <AlertIcon width={12} height={12} />}
            {rev.agrees ? `Nurse confirmed (${rev.nurse_verdict})` : `Nurse override: ${rev.nurse_verdict}`}
          </span>
          {rev.note && <span className="text-slate-500">· “{rev.note}”</span>}
          <button type="button" className="ml-auto text-slate-800 font-semibold hover:underline" onClick={() => setEditing(true)}>
            Edit review
          </button>
        </>
      ) : (
        <>
          <span className="text-slate-500">Nurse validation:</span>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white text-slate-800 px-2.5 py-0.5 font-semibold hover:bg-slate-100"
            disabled={busy}
            onClick={() => void submit(attempt.verdict, '')}
          >
            <CheckIcon width={11} height={11} /> Agree ({attempt.verdict})
          </button>
          <button
            type="button"
            className="rounded-full border border-slate-300 bg-white text-slate-600 px-2.5 py-0.5 font-semibold hover:bg-slate-100"
            onClick={() => setEditing(true)}
          >
            Override / note
          </button>
        </>
      )}
    </div>
  );
}
