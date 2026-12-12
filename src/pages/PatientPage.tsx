// /patient/:id — who they are, open cases, can they explain the plan, what happened; the reasoning and the plan editor are folded.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { EditPatientModal, InstructionEditorModal } from '../components/PatientPlanModals';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  EditIcon,
  MicSmallIcon,
  MoreIcon,
  PhoneIcon,
  PlusIcon,
  ResetIcon,
  TrashIcon,
} from '../components/Icons';
import { NurseShell, Spinner, StatusPill, VerdictPill } from '../components/common';
import { Donut, SegmentBar } from '../components/Charts';
import { ComprehensionCard } from '../components/ComprehensionCard';
import { CallPhoneModal, LiveCallSlot } from '../components/LiveCall';
import { CareJourneyCard } from '../components/CareJourney';
import { AdherenceCard, ALERT_TITLE, AlertCard, FamilyQuestions } from '../components/HomeCare';
import { patientLangLabel } from '../shared/seed';
import { OWNER_LABEL, timeLeft } from '../components/desk/cases';
import { MAX_RETRIES, orderItems } from '../shared/engine';
import { computeValidationStats, exportValidationCsv } from '../shared/validation';
import type { Alert, Attempt, DbState, Instruction, Patient, SessionKind, Verdict } from '../shared/types';

const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

/** Number shown to nurses: the order items are actually asked in (D1, D2… for the day-3 call). */
const itemLabel = (i: Instruction, idx: number) => (i.stage === 'day3' ? `D${idx + 1}` : String(idx + 1));

/* ------------------------------------------------------------------ */

export default function PatientPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { state, ivrEnabled } = useStore();
  const [tab, setTab] = useState<'plan' | 'report'>('plan');
  const [editingPatient, setEditingPatient] = useState(false);
  const [calling, setCalling] = useState(false);

  if (!state) return <NurseShell><Spinner /></NurseShell>;
  const p = state.patients.find((x) => x.id === id);
  if (!p)
    return (
      <NurseShell>
        <div className="card p-10 text-center">
          <p className="text-lg font-semibold text-ink">Patient not found</p>
          <Link className="btn-primary mt-4" to="/patients">
            Back to patients
          </Link>
        </div>
      </NurseShell>
    );

  const items = state.instructions.filter((i) => i.patient_id === id);
  const openAlerts = state.alerts
    .filter((a) => a.patient_id === id && !a.resolved)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const mine = <T extends { patient_id: string }>(xs: T[]) => xs.filter((x) => x.patient_id === p.id);
  const { cases } = state;
  const openCases = cases.filter((c) => c.patient_id === p.id && c.status !== 'solved');

  return (
    <NurseShell>
      <nav className="flex items-center gap-1.5 text-sm text-ink-500 mb-4" aria-label="Breadcrumb">
        <Link to="/patients" className="font-medium text-med-700 hover:underline">
          Patients
        </Link>
        <ChevronRightIcon width={14} height={14} />
        <span className="text-ink-700 font-medium">{p.name}</span>
      </nav>

      {/* 1. Who they are, and the one main action */}
      <section className="rounded-[28px] bg-med-600 p-6 text-white sm:p-8 flex flex-wrap items-end gap-x-6 gap-y-6">
        <div className="mr-auto min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[40px] leading-none sm:text-[56px]">{p.name}</h1>
            <StatusPill status={p.status} />
          </div>
          <p className="mt-3 text-[20px]">
            {p.age} years, {p.condition}
          </p>
          <p className="mt-1.5 text-white/80">
            Family: <span className="font-semibold text-white">{p.caregiver}</span> ({p.caregiver_relation}) · {patientLangLabel(p.language)} · {p.phone} · Discharged{' '}
            {p.discharge_date}
            {p.ehr_mrn ? ` · ${/^mrn/i.test(p.ehr_mrn) ? p.ehr_mrn : `MRN ${p.ehr_mrn}`}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/session/${p.id}`} className="btn bg-marigold text-ink hover:bg-marigold-400 !min-h-[52px] !px-6 text-[18px]">
            <MicSmallIcon width={15} height={15} />
            <span>Start family check</span>
          </Link>
          <MoreMenu
            items={[
              { label: 'Simulate day-3 call', icon: <PhoneIcon width={14} height={14} />, onClick: () => navigate(`/call/${p.id}`) },
              { label: 'Open the family’s phone', icon: <MicSmallIcon width={14} height={14} />, onClick: () => navigate(`/home/${p.id}`) },
              {
                label: ivrEnabled ? 'Call a phone' : 'Call a phone (Twilio not set up)',
                icon: <PhoneIcon width={14} height={14} />,
                onClick: () => setCalling(true),
              },
              { label: 'Edit details', icon: <EditIcon width={14} height={14} />, onClick: () => setEditingPatient(true) },
              {
                label: 'Clear session history',
                icon: <ResetIcon width={14} height={14} />,
                onClick: () => {
                  if (confirm(`Clear all attempts and alerts for ${p.name}?`)) void api.clearPatient(p.id);
                },
              },
              {
                label: 'Delete patient',
                danger: true,
                icon: <TrashIcon width={14} height={14} />,
                onClick: async () => {
                  if (!confirm(`Delete ${p.name} and their discharge plan?`)) return;
                  await api.deletePatient(p.id);
                  navigate('/patients');
                },
              },
            ]}
          />
        </div>
      </section>

      <LiveCallSlot patientId={p.id} />

      {/* 2. Open cases, then open alerts */}
      {(openCases.length > 0 || openAlerts.length > 0) && (
        <section className="mt-5" aria-labelledby="open-h">
          <h2 id="open-h" className="font-display text-[24px] leading-tight text-ink">
            Open now
          </h2>
          {openCases.length > 0 && (
            <ul className="mt-2 card divide-y divide-paper-300 overflow-hidden">
              {openCases.map((c) => (
                <li key={c.id}>
                  <Link to={`/nurse?case=${encodeURIComponent(c.id)}`} className="group flex items-start gap-3 px-5 py-3.5 hover:bg-paper-50">
                    <div className="min-w-0 flex-1">
                      <p lang={c.lang} className="text-[17px] font-medium text-ink">
                        “{c.said}”
                      </p>
                      <p className="mt-0.5 text-[15px] text-ink-500">
                        {c.status === 'answered' ? 'Answered, waiting for the family to explain it back' : `${OWNER_LABEL[c.owner]} · ${timeLeft(c.due_at, Date.now()).text}`}
                      </p>
                    </div>
                    <span className="mt-1 text-sm font-medium text-med-700 group-hover:underline whitespace-nowrap">Open on the desk</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {openAlerts.length > 0 && (
            <div className="mt-2 space-y-2">
              {openAlerts.map((a) => (
                <AlertCard key={a.id} alert={a} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Can they explain the plan? */}
      <ExplainBack state={state} items={items} />

      {/* 4. Everything that happened, in one line */}
      <Timeline state={state} patientId={p.id} />

      {/* 5. The reasoning, folded */}
      <details className="mt-5 card group/why">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon width={16} height={16} className="-rotate-90 transition-transform group-open/why:rotate-0 text-ink-500" />
          <span className="font-display text-[24px] leading-tight text-ink">Why we think so</span>
          <span className="text-sm text-ink-500">Risk score, memory curve, call schedule, medicines at home, questions</span>
        </summary>
        <div className="px-4 sm:px-5 pb-5">
          <PatientSummary state={state} patient={p} items={items} openAlerts={openAlerts.length} />
          <CareJourneyCard patient={p} items={items} attempts={mine(state.attempts)} alerts={mine(state.alerts)} doses={mine(state.doses)} questions={mine(state.questions)} />
          <ComprehensionCard patient={p} items={items} attempts={mine(state.attempts)} alerts={mine(state.alerts)} />
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <AdherenceCard patient={p} items={items} doses={mine(state.doses)} />
            <FamilyQuestions patient={p} questions={mine(state.questions)} answers={state.answers} />
          </div>
        </div>
      </details>

      {/* The plan and every graded answer, folded */}
      <details className="mt-4 card group/plan">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon width={16} height={16} className="-rotate-90 transition-transform group-open/plan:rotate-0 text-ink-500" />
          <span className="font-display text-[24px] leading-tight text-ink">Discharge plan and every answer</span>
          <span className="text-sm text-ink-500">Edit instructions, review the grader</span>
        </summary>
        <div className="px-4 sm:px-5 pb-5">
          <div className="border-b border-paper-300 flex gap-6" role="tablist">
            <button role="tab" aria-selected={tab === 'plan'} onClick={() => setTab('plan')} className={tab === 'plan' ? 'tab-active' : 'tab-idle'}>
              Discharge plan
              <span className="rounded bg-paper-200 text-ink-500 px-1.5 py-px text-[14px] font-bold tabular-nums">{items.length}</span>
            </button>
            <button role="tab" aria-selected={tab === 'report'} onClick={() => setTab('report')} className={tab === 'report' ? 'tab-active' : 'tab-idle'}>
              Teach-back report
            </button>
          </div>
          <div key={tab} className="animate-panel mt-5">
            {tab === 'plan' ? <PlanTab items={items} patient={p} /> : <ReportTab state={state} patient={p} items={items} />}
          </div>
        </div>
      </details>

      {editingPatient && <EditPatientModal patient={p} onClose={() => setEditingPatient(false)} />}
      {calling && <CallPhoneModal patient={p} onClose={() => setCalling(false)} />}
    </NurseShell>
  );
}

/** "Can they explain the plan?" — the latest answer to each discharge instruction, critical first. */
function ExplainBack({ state, items }: { state: DbState; items: Instruction[] }) {
  const rows = orderItems(items.filter((i) => i.stage === 'discharge')).map((ins) => {
    const tries = state.attempts.filter((a) => a.instruction_id === ins.id && a.session_kind === 'discharge').sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { ins, last: tries[tries.length - 1], n: tries.length };
  });
  const ok = rows.filter((r) => r.last?.verdict === 'understood').length;
  return (
    <section className="mt-5 card overflow-hidden" aria-labelledby="explain-h">
      <header className="flex flex-wrap items-baseline gap-x-3 px-5 pt-4 pb-2">
        <h2 id="explain-h" className="font-display text-[24px] leading-tight text-ink">
          Can they explain the plan?
        </h2>
        <span className="text-sm text-ink-500">
          {ok} of {rows.length} explained back correctly
        </span>
      </header>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-ink-500">No discharge instructions yet. Add them under “Discharge plan and every answer”.</p>
      ) : (
        <ul className="divide-y divide-paper-300">
          {rows.map(({ ins, last, n }) => (
            <li key={ins.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[17px] text-ink">
                  {ins.critical && <span className="tag bg-ember-50 text-ember-700 mr-2">Critical</span>}
                  {ins.text}
                </p>
                {last && last.verdict !== 'understood' && last.missing.length > 0 && <p className="mt-0.5 text-sm text-ink-500">Missed: {last.missing.join(', ')}</p>}
              </div>
              <span className="flex items-center gap-2 text-xs text-ink-500">
                {n > 1 && `${n} tries`}
                <VerdictPill verdict={last?.verdict ?? null} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type TimelineItem = { at: string; text: string; tone?: 'danger' | 'good' | 'plain'; quote?: string };

/** One timeline of everything that happened with this family, newest first. */
function Timeline({ state, patientId }: { state: DbState; patientId: string }) {
  const [all, setAll] = useState(false);
  const ins = (id: string | null | undefined) => state.instructions.find((i) => i.id === id)?.text;
  const short = (t?: string) => (t && t.length > 70 ? `${t.slice(0, 67)}…` : t ?? 'an instruction');
  const out: TimelineItem[] = [];
  for (const a of state.attempts.filter((x) => x.patient_id === patientId))
    out.push({
      at: a.created_at,
      text: `${a.session_kind === 'day3' ? 'Day-3 call' : 'Bedside check'}: ${a.verdict === 'understood' ? 'explained back' : a.verdict === 'partly' ? 'partly explained' : 'not understood'}: ${short(ins(a.instruction_id))}`,
      tone: a.verdict === 'understood' ? 'good' : a.verdict === 'wrong' ? 'danger' : 'plain',
      quote: a.transcript || undefined,
    });
  for (const a of state.alerts.filter((x) => x.patient_id === patientId))
    out.push({ at: a.created_at, text: `${ALERT_TITLE[a.kind]}${a.resolved ? ' (resolved)' : ''}`, tone: a.kind === 'red_flag' ? 'danger' : 'plain', quote: a.transcript || undefined });
  for (const q of state.questions.filter((x) => x.patient_id === patientId))
    out.push({ at: q.created_at, text: q.status === 'answered' ? 'Question, answered by the ward' : q.status === 'auto' ? 'Question, answered by voice' : 'Question for the ward', quote: q.transcript });
  for (const d of state.doses.filter((x) => x.patient_id === patientId))
    out.push({ at: d.created_at, text: `Dose reminder, ${d.medicine} (${d.slot}): ${d.status}`, tone: d.status === 'missed' ? 'danger' : 'plain' });
  const { cases } = state;
  for (const c of cases.filter((x) => x.patient_id === patientId))
    for (const e of c.events) out.push({ at: e.at, text: `${OWNER_LABEL[e.who]}${e.verdict ? ` · ${e.verdict === 'understood' ? 'explained back' : e.verdict}` : ''}`, quote: e.text, tone: e.verdict === 'understood' ? 'good' : e.verdict === 'wrong' ? 'danger' : 'plain' });
  out.sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? out : out.slice(0, 5);
  return (
    <section className="mt-5 card" aria-labelledby="tl-h">
      <header className="px-5 pt-4 pb-1">
        <h2 id="tl-h" className="font-display text-[24px] leading-tight text-ink">
          What happened
        </h2>
      </header>
      {out.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-ink-500">Nothing yet. Start the family check at the bedside.</p>
      ) : (
        <>
          <ol className="px-5 pb-2">
            {shown.map((t, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,auto)_1fr] sm:grid-cols-[140px_1fr] gap-x-3 gap-y-0.5 py-2 border-b border-paper-200 last:border-0 text-sm">
                <span className="text-ink-500 tabular-nums whitespace-nowrap">{fmtDateTime(t.at)}</span>
                <div>
                  <p className={t.tone === 'danger' ? 'text-ember-700 font-medium' : 'text-ink-700'}>{t.text}</p>
                  {t.quote && <p className="mt-0.5 text-ink-500">“{t.quote}”</p>}
                </div>
              </li>
            ))}
          </ol>
          {out.length > 5 && (
            <button className="mx-5 mb-4 text-sm font-semibold text-med-700 hover:underline" onClick={() => setAll((v) => !v)}>
              {all ? 'Show fewer' : `Show all ${out.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function PatientSummary({ state, patient, items, openAlerts }: { state: DbState; patient: Patient; items: Instruction[]; openAlerts: number }) {
  const attempts = state.attempts.filter((a) => a.patient_id === patient.id);
  const latest = (insId: string, kind: SessionKind) =>
    attempts
      .filter((a) => a.instruction_id === insId && a.session_kind === kind)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .pop();
  const discharge = items.filter((i) => i.stage === 'discharge');
  const day3 = items.filter((i) => i.stage === 'day3');
  const critical = discharge.filter((i) => i.critical);
  const critOk = critical.filter((i) => latest(i.id, 'discharge')?.verdict === 'understood').length;
  const mix = { understood: 0, partly: 0, wrong: 0 };
  for (const a of attempts) mix[a.verdict] += 1;
  const day3Done = day3.filter((i) => latest(i.id, 'day3')).length;

  return (
    <section className="mt-4 grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <div className="tile-mint !p-4 sm:!p-5">
        <p className="kpi-label text-emerald-800/70">Plan items</p>
        <p className="text-[34px] font-semibold tracking-tight tabular-nums text-ink mt-1.5 leading-none">{items.length}</p>
        <p className="text-xs text-ink-500 mt-2.5">
          {discharge.length} at discharge · {day3.length} on day 3
        </p>
      </div>
      <div className="tile-sky !p-4 sm:!p-5">
        <p className="kpi-label text-med-800/70">Critical understood</p>
        <div className="flex items-center justify-between gap-3 mt-1.5">
          <p className="text-[34px] font-semibold tracking-tight tabular-nums text-ink leading-none">
            {critOk}
            <span className="text-xl text-ink-400">/{critical.length}</span>
          </p>
          <Donut
            size={56}
            thickness={8}
            slices={[
              { label: 'Understood', value: critOk, color: '#25337F' },
              { label: 'Remaining', value: Math.max(critical.length - critOk, 0), color: '#E2E6F5' },
            ]}
          />
        </div>
      </div>
      <div className="tile-lav !p-4 sm:!p-5">
        <p className="kpi-label text-violet-800/70">Answers graded</p>
        <p className="text-[34px] font-semibold tracking-tight tabular-nums text-ink mt-1.5 leading-none">{attempts.length}</p>
        <SegmentBar
          className="mt-3"
          slices={[
            { label: 'Understood', value: mix.understood, color: '#0E7A52' },
            { label: 'Partly', value: mix.partly, color: '#FFB31A' },
            { label: 'Wrong', value: mix.wrong, color: '#C42436' },
          ]}
        />
        <p className="text-[14px] text-ink-500 mt-2">
          {mix.understood} understood · {mix.partly} partly · {mix.wrong} wrong
        </p>
      </div>
      <div className={`${openAlerts > 0 ? 'tile-rose' : 'tile-plain'} !p-4 sm:!p-5`}>
        <p className={`kpi-label ${openAlerts > 0 ? 'text-ember-700/80' : 'text-ink-400'}`}>Open alerts</p>
        <p className={`text-[34px] font-semibold tracking-tight tabular-nums mt-1.5 leading-none ${openAlerts > 0 ? 'text-ember-700' : 'text-ink'}`}>
          {openAlerts}
        </p>
        <p className="text-xs text-ink-500 mt-2.5">
          Day-3 call: {day3.length === 0 ? 'not planned' : day3Done === 0 ? 'not done yet' : `${day3Done}/${day3.length} asked`}
        </p>
      </div>
    </section>
  );
}

function Field({ label, value, sub, mono = false }: { label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <div className="px-5 sm:px-6 py-2.5 min-w-0 lg:[&:not(:first-child)]:border-l lg:border-paper-300">
      <dt className="eyebrow">{label}</dt>
      <dd className={`text-sm font-medium text-ink truncate mt-0.5 ${mono ? 'tabular-nums' : ''}`}>
        {value}
        {sub && <span className="font-normal text-ink-400"> · {sub}</span>}
      </dd>
    </div>
  );
}

function MoreMenu({ items }: { items: { label: string; icon: ReactNode; danger?: boolean; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="btn-secondary !min-h-[36px] !px-2.5"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <MoreIcon width={16} height={16} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-1.5 w-56 z-30 rounded-lg bg-white border border-paper-300 shadow-lg py-1 animate-panel">
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              type="button"
              className={`w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-left hover:bg-paper-100 ${
                it.danger ? 'text-ember-700' : 'text-ink-700'
              }`}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------- Plan tab ---------------------------- */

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

  const loadTemplate = () =>
    confirm('Replace this patient’s plan with the default Post-MI template?') && api.applyTemplatePlan(patient.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-ink-500 mr-auto">
          Asked in this order, critical items first. Each must be explained back in {patientLangLabel(patient.language)}.
        </p>
        <button className="btn-ghost !min-h-[36px] text-xs" onClick={loadTemplate}>
          <ResetIcon width={13} height={13} />
          <span>Load Post-MI template</span>
        </button>
        <button className="btn-primary !min-h-[36px] text-xs" onClick={() => setEditingIns('new')}>
          <PlusIcon width={13} height={13} />
          <span>Add instruction</span>
        </button>
      </div>

      {items.length === 0 && (
        <div className="card p-10 text-center">
          <p className="font-semibold text-ink">No instructions yet</p>
          <p className="text-sm text-ink-500 mt-1">Add an instruction or load the Post-MI template.</p>
        </div>
      )}

      {discharge.length > 0 && (
        <PlanTable
          title="At discharge"
          subtitle="Bedside teach-back before the family leaves"
          list={discharge}
          patient={patient}
          onMove={move}
          onEdit={setEditingIns}
        />
      )}
      {day3.length > 0 && (
        <PlanTable
          title="Day-3 follow-up call"
          subtitle="Asked on the phone call, plus a re-check of the top discharge item"
          list={day3}
          patient={patient}
          onMove={move}
          onEdit={setEditingIns}
        />
      )}

      {editingIns && (
        <InstructionEditorModal patient={patient} existing={editingIns === 'new' ? null : editingIns} onClose={() => setEditingIns(null)} />
      )}
    </div>
  );
}

function PlanTable({
  title,
  subtitle,
  list,
  patient,
  onMove,
  onEdit,
}: {
  title: string;
  subtitle: string;
  list: Instruction[];
  patient: Patient;
  onMove: (list: Instruction[], idx: number, dir: -1 | 1) => Promise<void>;
  onEdit: (i: Instruction) => void;
}) {
  return (
    <section className="card overflow-hidden">
      <header className="px-5 py-3.5 border-b border-paper-300 flex items-baseline gap-3">
        <h2 className="text-sm font-bold text-ink">{title}</h2>
        <p className="text-xs text-ink-400">{subtitle}</p>
        <span className="ml-auto text-xs text-ink-400 tabular-nums">{list.length} items</span>
      </header>
      <ol className="divide-y divide-paper-300">
        {list.map((i, idx) => (
          <PlanRow
            key={i.id}
            ins={i}
            label={itemLabel(i, idx)}
            patient={patient}
            first={idx === 0}
            last={idx === list.length - 1}
            onUp={() => void onMove(list, idx, -1)}
            onDown={() => void onMove(list, idx, 1)}
            onEdit={() => onEdit(i)}
          />
        ))}
      </ol>
    </section>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid place-items-center h-8 w-8 rounded-md text-ink-400 transition-colors disabled:opacity-25 disabled:pointer-events-none ${
        danger ? 'hover:bg-ember-50 hover:text-ember-700' : 'hover:bg-paper-200 hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

function PlanRow({
  ins: i,
  label,
  patient,
  first,
  last,
  onUp,
  onDown,
  onEdit,
}: {
  ins: Instruction;
  label: string;
  patient: Patient;
  first: boolean;
  last: boolean;
  onUp: () => void;
  onDown: () => void;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`border-l-[3px] ${i.critical ? 'border-l-ember-600' : 'border-l-transparent'}`}>
      <div className="flex items-start gap-3 px-4 sm:px-5 py-3.5">
        <span className="mt-0.5 w-7 text-xs font-semibold text-ink-400 tabular-nums shrink-0">{label}</span>
        <button type="button" className="flex-1 min-w-0 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <p className="font-semibold text-ink">
            {i.text}{' '}
            {i.critical && <span className="tag bg-ember-50 text-ember-700 border border-ember-600/25 align-middle">Critical</span>}
          </p>
          <p className="text-sm text-ink-500 mt-0.5 line-clamp-2">{i.simple_text[patient.language]}</p>
          <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-med-700">
            <ChevronDownIcon width={13} height={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            {open ? 'Hide' : 'Show'} questions & grading keys
          </span>
        </button>
        <div className="flex items-center shrink-0">
          <IconBtn label="Move up" onClick={onUp} disabled={first}>
            <ArrowUpIcon width={15} height={15} />
          </IconBtn>
          <IconBtn label="Move down" onClick={onDown} disabled={last}>
            <ArrowDownIcon width={15} height={15} />
          </IconBtn>
          <IconBtn label="Edit instruction" onClick={onEdit}>
            <EditIcon width={15} height={15} />
          </IconBtn>
          <IconBtn label="Delete instruction" danger onClick={() => confirm('Delete this instruction?') && api.deleteInstruction(i.id)}>
            <TrashIcon width={15} height={15} />
          </IconBtn>
        </div>
      </div>

      {open && (
        <div className="px-4 sm:px-5 pb-4 pl-[3.25rem] sm:pl-[3.75rem] grid gap-4 md:grid-cols-2 animate-panel">
          <div>
            <p className="eyebrow mb-1.5">Questions asked</p>
            <ol className="list-decimal ml-4 space-y-1 text-sm text-ink-700">
              {i.questions[patient.language].map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>
          </div>
          <div className="space-y-3">
            <div>
              <p className="eyebrow mb-1.5">Must mention</p>
              <div className="flex flex-wrap gap-1.5">
                {i.key_elements.map((k) => (
                  <span key={k.name} className="rounded-md bg-med-50 text-med-800 border border-med-100 text-xs font-medium px-2 py-0.5">
                    {k.name}
                  </span>
                ))}
              </div>
            </div>
            {i.danger_phrases.length > 0 && (
              <div>
                <p className="eyebrow mb-1.5">Danger phrases ({i.danger_phrases.length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {i.danger_phrases.slice(0, 10).map((d) => (
                    <span key={d} className="rounded-md bg-ember-50 text-ember-700 border border-ember-600/20 text-xs px-2 py-0.5">
                      {d}
                    </span>
                  ))}
                  {i.danger_phrases.length > 10 && <span className="text-xs text-ink-400 self-center">+{i.danger_phrases.length - 10} more</span>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/* --------------------------- Report tab --------------------------- */

function ReportTab({ state, patient, items }: { state: DbState; patient: Patient; items: Instruction[] }) {
  const alerts = state.alerts.filter((a) => a.patient_id === patient.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const attempts = state.attempts.filter((a) => a.patient_id === patient.id);
  const questions = state.questions.filter((q) => q.patient_id === patient.id);
  const dischargeItems = orderItems(items.filter((i) => i.stage === 'discharge'));
  const day3Items = items.filter((i) => i.stage === 'day3').sort((a, b) => a.position - b.position);
  const ordered = [...dischargeItems.map((ins, idx) => ({ ins, label: itemLabel(ins, idx) })), ...day3Items.map((ins, idx) => ({ ins, label: itemLabel(ins, idx) }))];
  const stats = computeValidationStats(attempts, items);

  return (
    <div className="space-y-5">
      {/* Summary metrics */}
      <section className="card overflow-hidden">
        <header className="px-5 py-3.5 border-b border-paper-300 flex items-center gap-3">
          <h2 className="text-sm font-bold text-ink mr-auto">Nurse validation</h2>
          <button
            type="button"
            className="btn-secondary !min-h-[32px] text-xs"
            disabled={attempts.length === 0}
            onClick={() => downloadCsv(`${patient.id}-validation.csv`, exportValidationCsv(state, patient.id))}
          >
            <DownloadIcon width={13} height={13} />
            <span>Export audit CSV</span>
          </button>
        </header>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4">
          <Metric tile="tile-lav" label="Answers reviewed" value={`${stats.reviewedCount}/${stats.totalAttempts}`} />
          <Metric tile="tile-sky" label="Nurse agreement" value={stats.agreementRate !== null ? `${stats.agreementRate}%` : '-'} />
          <Metric
            tile={stats.criticalFalsePasses > 0 ? 'tile-rose' : 'tile-mint'}
            label="Critical false passes"
            value={String(stats.criticalFalsePasses)}
            tone={stats.criticalFalsePasses > 0 ? 'bad' : 'plain'}
          />
          <Metric
            tile="tile-plain"
            label="Graders disagreed"
            value={String(stats.disagreements)}
            sub={stats.disagreementsUnreviewed > 0 ? `${stats.disagreementsUnreviewed} to review` : undefined}
            tone={stats.disagreementsUnreviewed > 0 ? 'warn' : 'plain'}
          />
        </div>
      </section>

      {/* Per-instruction results */}
      <section className="card overflow-hidden">
        <header className="px-5 py-3.5 border-b border-paper-300">
          <h2 className="text-sm font-bold text-ink">Results by instruction</h2>
        </header>
        <div className="hidden md:grid grid-cols-[minmax(0,1fr)_110px_110px_90px_20px] gap-4 px-5 py-2 bg-paper-50 border-b border-paper-300 text-[14px] font-semibold uppercase tracking-[0.06em] text-ink-400">
          <span>Instruction</span>
          <span>Discharge</span>
          <span>Day 3</span>
          <span>Attempts</span>
          <span />
        </div>
        <ul className="divide-y divide-paper-300">
          {ordered.map(({ ins, label }) => (
            <InstructionReport key={ins.id} ins={ins} label={label} attempts={attempts.filter((a) => a.instruction_id === ins.id)} />
          ))}
        </ul>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <header className="px-5 py-3.5 border-b border-paper-300">
            <h2 className="text-sm font-bold text-ink">Alert log</h2>
          </header>
          {alerts.length === 0 ? (
            <p className="px-5 py-4 text-sm text-ink-400">No alerts raised.</p>
          ) : (
            <ul className="divide-y divide-paper-300">
              {alerts.map((a) => (
                <li key={a.id} className="px-5 py-3 flex items-start gap-3 text-sm">
                  <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${a.resolved ? 'bg-ink-300' : 'bg-ember-600'}`} />
                  <div className="flex-1 min-w-0">
                    <p className={a.resolved ? 'text-ink-500' : 'text-ink font-medium'}>{a.reason}</p>
                    <p className="text-xs text-ink-400 mt-0.5">
                      {ALERT_TITLE[a.kind]} · {fmtDateTime(a.created_at)}
                    </p>
                  </div>
                  {a.resolved ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sage">
                      <CheckIcon width={12} height={12} /> Resolved
                    </span>
                  ) : (
                    <button className="text-xs font-semibold text-med-700 hover:underline shrink-0" onClick={() => api.resolveAlert(a.id)}>
                      Resolve
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  sub,
  tone = 'plain',
  tile,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'plain' | 'bad' | 'warn';
  tile: string;
}) {
  const color = tone === 'bad' ? 'text-ember-700' : tone === 'warn' ? 'text-amber-700' : 'text-ink';
  return (
    <div className={`${tile} !p-4`}>
      <p className="kpi-label text-ink-400">{label}</p>
      <p className={`text-[28px] font-semibold tracking-tight tabular-nums mt-1.5 ${color}`}>{value}</p>
      {sub && <p className={`text-xs font-semibold ${color}`}>{sub}</p>}
    </div>
  );
}

function InstructionReport({ ins, label, attempts }: { ins: Instruction; label: string; attempts: Attempt[] }) {
  const byKind = (k: SessionKind) => attempts.filter((a) => a.session_kind === k).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const latest = (k: SessionKind) => byKind(k).slice(-1)[0] ?? null;
  const d = latest('discharge');
  const h = latest('day3');
  const unreviewedDisagree = attempts.some((a) => a.needs_review && !a.clinician_review);
  const exhausted = !!d && d.verdict !== 'understood' && d.attempt_no > MAX_RETRIES && !ins.critical;
  const problem = (d && d.verdict !== 'understood') || (h && h.verdict !== 'understood') || unreviewedDisagree;
  const [open, setOpen] = useState(!!problem);
  const all = [...byKind('discharge'), ...byKind('day3')];

  return (
    <li className={`border-l-[3px] ${ins.critical ? 'border-l-ember-600' : 'border-l-transparent'}`}>
      <button
        type="button"
        className="w-full text-left px-4 sm:px-5 py-3.5 grid gap-2 md:gap-4 md:items-center md:grid-cols-[minmax(0,1fr)_110px_110px_90px_20px] hover:bg-paper-50 transition-colors"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        disabled={all.length === 0}
      >
        <div className="min-w-0 flex items-start gap-3">
          <span className="mt-0.5 w-7 shrink-0 text-xs font-semibold text-ink-400 tabular-nums">{label}</span>
          <div className="min-w-0">
            <p className="font-semibold text-ink inline">{ins.text}</p>{' '}
            <span className="inline-flex flex-wrap gap-1.5 align-middle">
            {ins.critical && <span className="tag bg-ember-50 text-ember-700 border border-ember-600/25">Critical</span>}
            {unreviewedDisagree && (
              <span
                className="tag bg-amber-50 text-amber-800 border border-amber-300"
                title="The rule grader and the AI grader disagreed. The stricter verdict was used."
              >
                Review
              </span>
            )}
            {exhausted && <span className="tag bg-paper-200 text-ink-500">Retries used</span>}
            </span>
          </div>
        </div>
        <span className="flex items-center gap-2 text-xs text-ink-400">
          <span className="md:hidden w-16">Discharge</span>
          {ins.stage === 'discharge' ? <VerdictPill verdict={d?.verdict ?? null} /> : <span className="text-ink-300">-</span>}
        </span>
        <span className="flex items-center gap-2 text-xs text-ink-400">
          <span className="md:hidden w-16">Day 3</span>
          {ins.stage === 'day3' || h ? <VerdictPill verdict={h?.verdict ?? null} /> : <span className="text-ink-300">-</span>}
        </span>
        <span className="text-sm text-ink-500 tabular-nums">
          <span className="md:hidden text-xs text-ink-400 mr-2">Attempts</span>
          {all.length}
        </span>
        <span className="hidden md:grid place-items-center text-ink-400">
          {all.length > 0 && <ChevronDownIcon width={16} height={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />}
        </span>
      </button>

      {open && all.length > 0 && (
        <ol className="px-4 sm:px-5 pb-4 pl-[3.25rem] sm:pl-[3.75rem] animate-panel">
          {all.map((a, idx) => (
            <AttemptRow key={a.id} attempt={a} last={idx === all.length - 1} />
          ))}
        </ol>
      )}
    </li>
  );
}

const DOT: Record<Verdict, string> = { understood: 'bg-sage', partly: 'bg-amber-500', wrong: 'bg-ember-600' };

function AttemptRow({ attempt: a, last }: { attempt: Attempt; last: boolean }) {
  const [detail, setDetail] = useState(false);
  return (
    <li className="relative pl-6 pb-4">
      {!last && <span className="absolute left-[5px] top-4 bottom-0 w-px bg-paper-300" aria-hidden />}
      <span className={`absolute left-0 top-1.5 h-[11px] w-[11px] rounded-full ring-2 ring-white ${DOT[a.verdict]}`} aria-hidden />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-ink-700">
          {a.session_kind === 'day3' ? 'Day-3 call' : 'Discharge'} · attempt {a.attempt_no}
        </span>
        <VerdictPill verdict={a.verdict} />
        {a.demo && <span className="tag bg-paper-200 text-ink-500">Demo</span>}
        {a.needs_review && !a.clinician_review && (
          <span className="tag bg-amber-50 text-amber-800 border border-amber-300" title="The rule grader and the AI grader disagreed. The stricter verdict was used.">
            Graders disagree
          </span>
        )}
        <span className="text-ink-400 ml-auto tabular-nums">{fmtTime(a.created_at)}</span>
      </div>
      <blockquote className="mt-1.5 rounded-lg bg-paper-50 border border-paper-300 px-3 py-2 text-sm text-ink">
        “{a.transcript || '(no answer)'}”
      </blockquote>
      {a.missing.length > 0 && a.verdict !== 'understood' && (
        <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink-400">Missing:</span>
          {a.missing.map((m) => (
            <span key={m} className="rounded bg-ember-50 text-ember-700 px-1.5 py-px font-medium">
              {m}
            </span>
          ))}
        </p>
      )}
      <AttemptReviewBar attempt={a} onToggleDetail={a.grader_detail ? () => setDetail((x) => !x) : undefined} detailOpen={detail} />
      {detail && <p className="mt-1.5 text-[14px] leading-relaxed text-ink-400 font-mono break-words">{a.grader_detail}</p>}
    </li>
  );
}

function AttemptReviewBar({ attempt, onToggleDetail, detailOpen }: { attempt: Attempt; onToggleDetail?: () => void; detailOpen: boolean }) {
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

  const detailBtn = onToggleDetail && (
    <button type="button" className="text-ink-400 hover:text-ink-700 font-medium" onClick={onToggleDetail}>
      {detailOpen ? 'Hide grader detail' : 'Grader detail'}
    </button>
  );

  if (editing) {
    return (
      <div className="mt-2 rounded-lg border border-med-200 bg-med-50/50 p-2.5 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-ink-700">Nurse judgement</span>
        <div className="inline-flex rounded-md border border-paper-300 bg-white overflow-hidden">
          {(['understood', 'partly', 'wrong'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVerdict(v)}
              className={`px-2.5 py-1 font-semibold capitalize border-l first:border-l-0 border-paper-300 ${
                verdict === v ? 'bg-med-600 text-white' : 'text-ink-700 hover:bg-paper-100'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
        <input
          className="flex-1 min-w-[160px] glass-input px-2.5 py-1.5 text-xs"
          placeholder="Optional clinical note…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="button" className="btn-primary !min-h-[30px] !px-3 text-xs" disabled={busy} onClick={() => void submit(verdict, note)}>
          Save
        </button>
        <button type="button" className="btn-ghost !min-h-[30px] !px-2 text-xs" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    );
  }

  const rev = attempt.clinician_review;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
      {rev ? (
        <>
          <span className={`inline-flex items-center gap-1 font-semibold ${rev.agrees ? 'text-sage' : 'text-ember-700'}`}>
            {rev.agrees ? <CheckIcon width={12} height={12} /> : <AlertIcon width={12} height={12} />}
            {rev.agrees ? `Nurse confirmed: ${rev.nurse_verdict}` : `Nurse override: ${rev.nurse_verdict}`}
          </span>
          {rev.note && <span className="text-ink-500">“{rev.note}”</span>}
          <button type="button" className="text-med-700 font-semibold hover:underline" onClick={() => setEditing(true)}>
            Edit review
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-paper-300 bg-white text-ink-700 px-2 py-1 font-semibold hover:border-sage hover:text-sage"
            disabled={busy}
            onClick={() => void submit(attempt.verdict, '')}
          >
            <CheckIcon width={11} height={11} /> Agree
          </button>
          <button
            type="button"
            className="rounded-md border border-paper-300 bg-white text-ink-700 px-2 py-1 font-semibold hover:border-ink-300"
            onClick={() => setEditing(true)}
          >
            Override
          </button>
        </>
      )}
      <span className="ml-auto">{detailBtn}</span>
    </div>
  );
}
