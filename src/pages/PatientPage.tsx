// /patient/:id — Plan and Report tabs.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { NurseShell, Spinner, StatusPill, VerdictPill } from '../components/common';
import { patientLangLabel } from '../shared/seed';
import { MAX_RETRIES, orderItems } from '../shared/engine';
import type { Attempt, DbState, Instruction, Patient, SessionKind } from '../shared/types';

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export default function PatientPage() {
  const { id = '' } = useParams();
  const { state } = useStore();
  const [tab, setTab] = useState<'plan' | 'report'>('plan');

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
            <h1 className="text-2xl font-extrabold">
              {p.name}, {p.age}
            </h1>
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
            className="btn-secondary text-sm ml-auto"
            onClick={() => confirm(`Clear all attempts and alerts for ${p.name}?`) && api.clearPatient(p.id)}
          >
            Clear history
          </button>
        </div>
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
    </NurseShell>
  );
}

function PlanTab({ items, patient }: { items: Instruction[]; patient: Patient }) {
  const discharge = orderItems(items.filter((i) => i.stage === 'discharge'));
  const day3 = items.filter((i) => i.stage === 'day3');
  const row = (i: Instruction) => (
    <li key={i.id} className={`card p-4 ${i.critical ? 'border-l-8 !border-l-red-600' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-400 font-mono">#{i.position > 100 ? `D${i.position - 100}` : i.position}</span>
        {i.critical && <span className="rounded bg-red-600 text-white text-xs font-black px-2 py-0.5">⚠ CRITICAL</span>}
        <p className="font-bold">{i.text}</p>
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
            <b>Danger phrases:</b> {i.danger_phrases.slice(0, 8).join(', ')}…
          </p>
        )}
      </details>
    </li>
  );
  return (
    <div className="mt-4 space-y-6">
      <section>
        <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Discharge plan (asked critical-first)</h2>
        <ul className="space-y-3">{discharge.map(row)}</ul>
      </section>
      <section>
        <h2 className="font-bold text-slate-500 uppercase text-sm mb-2">Day-3 call adds (plus a re-check of #1)</h2>
        <ul className="space-y-3">{day3.map(row)}</ul>
      </section>
    </div>
  );
}

function ReportTab({ state, patient, items }: { state: DbState; patient: Patient; items: Instruction[] }) {
  const alerts = state.alerts.filter((a) => a.patient_id === patient.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const attempts = state.attempts.filter((a) => a.patient_id === patient.id);
  const questions = state.questions.filter((q) => q.patient_id === patient.id);
  const ordered = [...orderItems(items.filter((i) => i.stage === 'discharge')), ...items.filter((i) => i.stage === 'day3')];

  return (
    <div className="mt-4 space-y-6">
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
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
