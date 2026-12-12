// Comprehension over time: discharge readiness + predicted recall per instruction + the
// spaced follow-up call schedule from the memory model (src/shared/memory.ts).
import { orderItems } from '../shared/engine';
import {
  DAY_MS,
  FOLLOW_UP_DAYS,
  RECALL_BAR,
  dischargeReadiness,
  dischargeStartMs,
  memoryFor,
  planFollowUps,
  recallAt,
} from '../shared/memory';
import type { Alert, Attempt, Instruction, Patient } from '../shared/types';

function recallCell(p: number, critical: boolean, tested: boolean) {
  if (!tested) return { text: '—', cls: 'bg-paper-100 text-ink-400' };
  const bar = critical ? RECALL_BAR.critical : RECALL_BAR.normal;
  const pct = Math.round(p * 100);
  if (p >= bar) return { text: `${pct}%`, cls: 'bg-emerald-50 text-emerald-800' };
  if (p >= bar - 0.25) return { text: `${pct}%`, cls: 'bg-amber-50 text-amber-800' };
  return { text: `${pct}%`, cls: 'bg-ember-50 text-ember-700' };
}

const OUTCOME_LABEL = {
  first_try: 'First try',
  after_retry: 'After re-explaining',
  not_understood: 'Not understood',
} as const;

export function ComprehensionCard({
  patient,
  items,
  attempts,
  alerts,
}: {
  patient: Patient;
  items: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
}) {
  const discharge = orderItems(items.filter((i) => i.stage === 'discharge'));
  if (discharge.length === 0) return null;
  const readiness = dischargeReadiness(discharge, attempts, alerts);
  const start = dischargeStartMs(attempts, patient.discharge_date);
  const calls = planFollowUps(discharge, attempts, start);
  const order = new Map(discharge.map((d, i) => [d.id, i + 1]));
  const short = (i: Instruction) => i.text.split(':')[0];

  return (
    <section className="card mt-4 overflow-hidden" aria-label="Comprehension and follow-up">
      <div
        className={`px-5 sm:px-6 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-b ${
          readiness.ready ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
        }`}
      >
        <p className={`font-semibold ${readiness.ready ? 'text-emerald-800' : 'text-amber-900'}`}>
          {readiness.ready ? '✓ Ready to go home: the family can explain every critical instruction' : '⚠ Not ready for discharge yet'}
        </p>
        {!readiness.ready && <p className="text-sm text-amber-900/80">{readiness.reasons.join(' · ')}</p>}
      </div>

      <div className="px-5 sm:px-6 pt-4">
        <p className="eyebrow">Comprehension over time</p>
        <p className="text-sm text-ink-500 mt-1 max-w-3xl">
          Families forget most of what they hear at discharge. Each instruction gets a memory half-life from how it was explained back; follow-up
          calls re-check only what is predicted to slip below {Math.round(RECALL_BAR.critical * 100)}% (critical) or{' '}
          {Math.round(RECALL_BAR.normal * 100)}% (other).
        </p>
      </div>

      <div className="overflow-x-auto px-5 sm:px-6 pb-2 mt-3">
        <table className="w-full text-sm min-w-[620px]">
          <thead>
            <tr className="text-left text-ink-400 text-xs">
              <th className="font-semibold py-1.5 pr-3">Instruction</th>
              <th className="font-semibold py-1.5 pr-3">At bedside</th>
              {FOLLOW_UP_DAYS.map((d) => (
                <th key={d} className="font-semibold py-1.5 px-1 text-center w-16">
                  Day {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {discharge.map((ins) => {
              const mem = memoryFor(ins, attempts);
              const last = mem.episodes[mem.episodes.length - 1];
              return (
                <tr key={ins.id} className="border-t border-paper-200">
                  <td className="py-2 pr-3">
                    <span className="text-ink-400 tabular-nums mr-2">{order.get(ins.id)}</span>
                    {ins.critical && <span className="tag bg-ember-50 text-ember-700 mr-1.5">CRITICAL</span>}
                    <span className="font-medium text-ink">{short(ins)}</span>
                  </td>
                  <td className="py-2 pr-3 text-ink-500 whitespace-nowrap">{last ? OUTCOME_LABEL[last] : 'Not asked'}</td>
                  {FOLLOW_UP_DAYS.map((d) => {
                    // predicted recall at that day if nobody re-checks it
                    const c = recallCell(recallAt(mem, start + d * DAY_MS), ins.critical, mem.tested);
                    return (
                      <td key={d} className="py-1.5 px-1">
                        <span className={`block text-center rounded-md py-1 text-xs font-semibold tabular-nums ${c.cls}`}>{c.text}</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            <tr className="border-t-2 border-paper-300">
              <td className="py-2.5 pr-3 font-semibold text-ink" colSpan={2}>
                Follow-up calls will re-check
              </td>
              {calls.map((c) => (
                <td key={c.day} className="py-2 px-1 text-center align-top">
                  {c.instructionIds.length === 0 ? (
                    <span className="text-xs text-ink-400">symptoms only</span>
                  ) : (
                    <span className="flex flex-wrap justify-center gap-1">
                      {c.instructionIds.map((id) => (
                        <span key={id} className="inline-grid place-items-center h-6 min-w-6 px-1 rounded-md bg-brand-600 text-white text-xs font-bold tabular-nums">
                          {order.get(id)}
                        </span>
                      ))}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-5 sm:px-6 pb-4 text-xs text-ink-400">
        Cells: predicted recall if not re-checked (half-life regression, p = 2<sup>−t/h</sup>). Each follow-up call also asks the red-flag symptom
        questions; the schedule assumes each re-check is answered correctly, which spaces the next one further out.
      </p>
    </section>
  );
}
