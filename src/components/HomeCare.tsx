// Nurse-side home-care views: escalation ladder on alerts, medicine adherence, and answering family questions once.
import { useState } from 'react';
import { api } from '../api';
import { extractKeywords } from '../shared/careLine';
import { SLOT_LABEL, adherence, doseSchedule, latestDose, localDay } from '../shared/doses';
import { ACK_MINUTES, levelFor } from '../shared/escalation';
import type { Alert, AlertKind, ApprovedAnswer, DoseLog, Instruction, OutOfPlanQuestion, Patient } from '../shared/types';
import { AlertIcon, CheckIcon } from './Icons';
import { DictateButton } from './DictateButton';

const fmt = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const ALERT_TITLE: Record<AlertKind, string> = {
  red_flag: 'Home emergency (red flag)',
  not_understood: 'Critical instruction not understood',
  dose_missed: 'Medicine missed at home',
  question: 'Family question waiting',
};

const TO_LABEL = { family: 'Family', ward: 'Ward', doctor: 'On-call doctor', asha: 'ASHA worker' } as const;

/** Alert with its escalation ladder, acknowledge and resolve. */
export function AlertCard({ alert: a }: { alert: Alert }) {
  const urgent = (a.level ?? levelFor(a.kind)) === 'urgent';
  const waitingMin = Math.floor((Date.now() - Date.parse(a.created_at)) / 60_000);
  return (
    <div
      className={`rounded-[20px] rounded-bl-[4px] border-2 px-4 py-3 ${
        urgent ? 'border-ember-600/30 !border-l-ember-600 bg-ember-50' : 'border-amber-300/60 !border-l-amber-500 bg-amber-50/70'
      }`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertIcon width={18} height={18} className={`${urgent ? 'text-ember-600' : 'text-amber-600'} mt-0.5 shrink-0`} />
        <div className="mr-auto min-w-0 basis-[calc(100%-30px)] flex-1 sm:basis-0">
          <p className={`text-sm font-bold ${urgent ? 'text-ember-700' : 'text-amber-900'}`}>
            <span className={`tag mr-2 ${urgent ? 'bg-ember-600 text-white' : 'bg-amber-200 text-amber-900'}`}>{urgent ? "Urgent" : "Call back"}</span>
            {ALERT_TITLE[a.kind]}
            <span className="font-normal opacity-70"> · {fmt(a.created_at)}</span>
          </p>
          <p className="text-sm text-ink mt-1">{a.reason}</p>
          {a.transcript && <p className="text-sm text-ink-500 mt-0.5">Family said: “{a.transcript}”</p>}
        </div>
        <div className="flex gap-2 pl-[30px] sm:pl-0">
          {!a.acknowledged_at && (
            <button className="btn-secondary !min-h-[34px] text-xs" onClick={() => void api.ackAlert(a.id)}>
              I'm on it
            </button>
          )}
          <button className="btn-secondary !min-h-[34px] text-xs" onClick={() => void api.resolveAlert(a.id)}>
            <CheckIcon width={13} height={13} />
            <span>Resolved</span>
          </button>
        </div>
      </div>
      {!!a.escalations?.length && (
        <ol className="mt-3 ml-7 flex flex-wrap gap-x-1 gap-y-1.5 items-center text-xs">
          {a.escalations.map((e, i) => (
            <li key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-ink-300 px-0.5">→</span>}
              <span
                className={`rounded-full border px-2 py-0.5 ${e.to === 'doctor' && e.channel === 'call' ? 'bg-ember-600 text-white border-ember-600' : 'bg-white/80 border-paper-300 text-ink-700'}`}
                title={`${e.note} · ${fmt(e.at)}${e.simulated ? ' · simulated (no SMS provider set)' : ''}`}
              >
                <b>{TO_LABEL[e.to]}</b> · {e.channel}
                {e.simulated && <span className="opacity-60"> (sim)</span>}
              </span>
            </li>
          ))}
          {urgent && (
            <li className="text-ink-500 ml-2">
              {a.acknowledged_at
                ? `Acknowledged ${fmt(a.acknowledged_at)}`
                : a.escalations.some((e) => e.channel === 'call')
                  ? 'Escalated: nobody acknowledged in time'
                  : `Auto-calls the doctor if not acknowledged in ${Math.max(ACK_MINUTES - waitingMin, 0)} min`}
            </li>
          )}
        </ol>
      )}
    </div>
  );
}

/** Medicine adherence from dose-reminder calls: today + the last 6 days. */
export function AdherenceCard({ patient, items, doses }: { patient: Patient; items: Instruction[]; doses: DoseLog[] }) {
  const schedule = doseSchedule(items);
  if (schedule.length === 0) return null;
  const days = Array.from({ length: 7 }, (_, i) => localDay(Date.now() - (6 - i) * 86_400_000));
  const sum = adherence(doses);
  const cell = (log?: DoseLog) =>
    !log
      ? 'bg-paper-100'
      : log.status === 'taken'
        ? 'bg-emerald-500'
        : log.status === 'missed'
          ? 'bg-ember-600'
          : 'bg-amber-400';
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="eyebrow">Dose reminder calls</p>
          <h2 className="text-lg font-semibold text-ink mt-0.5">Medicines at home</h2>
        </div>
        <p className="text-sm text-ink-500">
          {sum.pct === null ? (
            'No reminder answered yet'
          ) : (
            <>
              <b className="text-2xl text-ink tabular-nums">{sum.pct}%</b> given · {sum.missed} missed · {sum.unclear} unclear
            </>
          )}
        </p>
      </div>
      <div className="overflow-x-auto mt-3">
        <table className="text-xs min-w-[460px] w-full">
          <thead>
            <tr className="text-ink-400">
              <th className="text-left font-semibold py-1 pr-3">Medicine</th>
              {days.map((d, i) => (
                <th key={d} className="font-semibold px-1 w-10">
                  {i === 6 ? 'Today' : new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'short' })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {schedule.map((d) => (
              <tr key={`${d.instruction_id}-${d.slot}`} className="border-t border-paper-200">
                <td className="py-1.5 pr-3 whitespace-nowrap">
                  <span className="font-medium text-ink">{d.name}</span>
                  <span className="text-ink-400"> · {SLOT_LABEL[d.slot].toLowerCase()}</span>
                  {d.critical && <span className="ml-1.5 text-[13px] font-bold text-ember-700">CRITICAL</span>}
                </td>
                {days.map((day) => {
                  const log = latestDose(doses, day, d.instruction_id, d.slot);
                  return (
                    <td key={day} className="px-1 py-1.5">
                      <span title={log ? `${log.status}: “${log.transcript}”` : 'no call answered'} className={`block h-4 rounded ${cell(log)}`} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[14px] text-ink-400 mt-2">
        Green given · red missed · amber unclear · grey no answer. Missed critical medicines go to the call-back queue at once.{' '}
        <a href={`/line/${patient.id}`} className="text-med-700 font-semibold">Open the family line →</a>
      </p>
    </section>
  );
}

/** Family questions: open ones get answered once by the nurse; auto-answered ones show what was said. */
export function FamilyQuestions({ patient, questions, answers }: { patient: Patient; questions: OutOfPlanQuestion[]; answers: ApprovedAnswer[] }) {
  const sorted = [...questions].sort((a, b) => Number((a.status ?? 'open') !== 'open') - Number((b.status ?? 'open') !== 'open') || b.created_at.localeCompare(a.created_at));
  const used = answers.filter((a) => a.patient_id === patient.id || a.patient_id === null);
  return (
    <section className="card overflow-hidden">
      <header className="px-5 sm:px-6 py-4 border-b border-paper-200 flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <p className="eyebrow">Family voice line</p>
          <h2 className="text-lg font-semibold text-ink mt-0.5">Questions from home</h2>
        </div>
        <p className="text-xs text-ink-500 max-w-sm">
          Answer once: the line then speaks your answer whenever this family (or, if you choose, any family) asks the same thing.{' '}
          <b className="text-ink">{used.length}</b> approved answer{used.length === 1 ? '' : 's'} in use.
        </p>
      </header>
      {sorted.length === 0 ? (
        <p className="px-6 py-4 text-sm text-ink-400">No questions yet.</p>
      ) : (
        <ul className="divide-y divide-paper-200">
          {sorted.map((q) => (
            <QuestionRow key={q.id} q={q} patient={patient} answer={answers.find((a) => a.id === q.answer_id)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function QuestionRow({ q, patient, answer }: { q: OutOfPlanQuestion; patient: Patient; answer?: ApprovedAnswer }) {
  const open = (q.status ?? 'open') === 'open';
  const [text, setText] = useState('');
  const [keywords, setKeywords] = useState(() => extractKeywords(q.transcript).join(', '));
  const [scope, setScope] = useState<'patient' | 'all'>('patient');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const emergency = q.status === 'auto' && !q.answer_id && !q.instruction_id && !!q.reply?.includes('108');
  const where = q.session_kind === 'line' ? 'Family line' : q.session_kind === 'day3' ? 'Day-3 call' : 'Bedside check';

  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await api.answerQuestion(q.id, {
        answer: text,
        keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean),
        scope,
        lang: patient.language,
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="px-5 sm:px-6 py-3.5 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <p className="text-ink font-medium mr-auto">“{q.transcript}”</p>
        <span
          className={`tag ${emergency ? 'bg-ember-600 text-white' : open ? 'bg-amber-100 text-amber-900' : q.status === 'answered' ? 'bg-emerald-50 text-emerald-800' : 'bg-sky-50 text-sky-800'}`}
        >
          {emergency ? '108 advised' : open ? 'Waiting for nurse' : q.status === 'answered' ? 'Answered by nurse' : 'Answered by voice'}
        </span>
      </div>
      <p className="text-xs text-ink-400 mt-0.5">
        {where} · {fmt(q.created_at)}
      </p>
      {!open && (q.reply || answer) && (
        <p className="text-sm text-ink-500 mt-1.5 border-l-2 border-paper-300 pl-3">
          {q.status === 'answered' ? answer?.answer : q.reply}
          {answer && <span className="text-xs text-ink-400"> · approved by {answer.approved_by}, spoken {answer.uses}×</span>}
        </p>
      )}
      {open && (
        <div className="mt-2.5 space-y-2">
          <div className="flex flex-wrap items-start gap-2">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Your answer, in ${patient.language === 'hi' ? 'Hindi (Roman is fine)' : patient.language === 'kn' ? 'Kannada' : 'English'}. It will be spoken to the family.`}
              className="glass-input p-2.5 text-sm flex-1 min-w-[240px]"
            />
            <DictateButton
              lang={patient.language === 'kn' ? 'kn-IN' : patient.language === 'hi' ? 'hi-IN' : 'en-IN'}
              onText={(line) => setText((t) => (t ? `${t} ${line}` : line))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-ink-500">Match on</span>
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} className="glass-input px-2 py-1 text-xs w-44" />
            </label>
            <label className="flex items-center gap-1.5 text-ink-500">
              <input type="checkbox" checked={scope === 'all'} onChange={(e) => setScope(e.target.checked ? 'all' : 'patient')} />
              Use for every family
            </label>
            <button type="button" className="btn-primary !min-h-[34px] text-xs ml-auto" disabled={busy || !text.trim() || !keywords.trim()} onClick={() => void save()}>
              Approve & speak next time
            </button>
          </div>
          {err && <p className="text-xs text-ember-700">{err}</p>}
        </div>
      )}
    </li>
  );
}
