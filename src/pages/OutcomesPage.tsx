// /outcomes — what the hospital gets: measured outcomes across the ward, with every estimate's assumption shown.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../api';
import { NurseShell, Spinner } from '../components/common';
import { RiskPill } from '../components/CareJourney';
import { ASSUMPTIONS, computeOutcomes } from '../shared/outcomes';
import { wardRisk } from '../shared/risk';

/** One measured number and what it means. Plain rows: no tiles, no traffic-light colours on ordinary counts. */
function Row({ value, label, sub, danger = false }: { value: string; label: string; sub?: string; danger?: boolean }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-4 border-t border-ink/20 py-4">
      <dt className="order-2">
        <span className="block text-[18px] font-semibold leading-snug">{label}</span>
        {sub && <span className="mt-0.5 block text-[16px] leading-snug text-ink-500">{sub}</span>}
      </dt>
      <dd className={`font-display text-[34px] leading-none tabular-nums ${danger ? 'text-ember-600' : ''}`}>{value}</dd>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 font-display text-[26px] leading-tight">{title}</h2>
      <dl>{children}</dl>
    </section>
  );
}

const NONE = '\u2013';
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : NONE);

export default function OutcomesPage() {
  const { state } = useStore();
  if (!state)
    return (
      <NurseShell>
        <Spinner label="Loading outcomes…" />
      </NurseShell>
    );
  const o = computeOutcomes(state);
  const risk = wardRisk(state);
  const ranked = state.patients
    .filter((p) => p.cohort !== 'jury')
    .map((p) => ({ p, r: risk.get(p.id)! }))
    .sort((a, b) => b.r.score - a.r.score)
    .slice(0, 5);
  const tiers = { high: 0, medium: 0, low: 0 };
  for (const r of risk.values()) tiers[r.tier]++;

  return (
    <NurseShell>
      <h1 className="font-display text-[34px] leading-[1.04] sm:text-[52px]">Outcomes</h1>
      <p className="mt-3 max-w-[70ch] text-[18px] text-ink-500">
        Counted from real events in this system. Estimates are marked. 30-day readmission, the number that matters most, is not reported until the
        day-30 calls have happened.
      </p>

      <section aria-label="Problems closed on understanding" className="mt-8 grid overflow-hidden rounded-[28px] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="bg-sage p-7 text-white sm:p-10">
          <p className="font-display text-[96px] leading-[0.8] tabular-nums sm:text-[150px]">{o.cases.provenUnderstood}</p>
          <p className="mt-7 max-w-[24ch] font-display text-[26px] leading-[1.1] sm:text-[34px]">
            {o.cases.provenUnderstood === 1 ? 'problem' : 'problems'} closed because the family explained the answer back
          </p>
          <p className="mt-4 text-[18px] text-white/85">
            {o.cases.solved} of {o.cases.opened} problems from home solved so far
            {o.cases.medianSolveMin === null ? '' : `, in a median of ${o.cases.medianSolveMin} min`}
          </p>
        </div>
        <div className="flex flex-col justify-between gap-8 bg-marigold p-7 sm:p-10">
          <div>
            <p className="font-display text-[72px] leading-[0.8] tabular-nums sm:text-[96px]">{o.cases.wrongThenRight}</p>
            <p className="mt-5 max-w-[26ch] text-[21px] font-semibold leading-snug">got it wrong first, then right. A plain “yes” would have hidden every one.</p>
          </div>
          <p className="text-[18px]">
            <b className="font-display text-[28px] tabular-nums">{o.cases.overdue}</b> overdue now, passed one owner up
          </p>
        </div>
      </section>

      <div className="mt-12 grid gap-x-14 gap-y-12 lg:grid-cols-2 [&>*]:min-w-0">
        <Group title="At discharge">
          <Row value={`${o.checkedAtBedside}/${o.patients}`} label="Families checked at the bedside" />
          <Row value={pct(o.criticalFirstTry, o.criticalItems)} label="Critical instructions right first time" sub={`${o.criticalFirstTry} of ${o.criticalItems} asked`} />
          <Row
            value={String(o.criticalCaught)}
            label="Misunderstandings caught before going home"
            sub={`${o.criticalAfterReexplain} fixed by explaining again, ${o.criticalCaught - o.criticalAfterReexplain} sent to a nurse`}
          />
          <Row value={String(o.followUpCalls)} label="Follow-up calls completed" sub="Understanding checked again, plus danger-sign questions" />
        </Group>
        <Group title="At home">
          <Row value={String(o.redFlags)} label="Danger signs caught" sub="Each told to call 108, and passed to the hospital" danger={o.redFlags > 0} />
          <Row value={o.medianAckMin === null ? NONE : `${o.medianAckMin} min`} label="Median time until a nurse responds" sub="After 10 min it calls the doctor" />
          <Row value={o.doseAdherencePct === null ? NONE : `${o.doseAdherencePct}%`} label="Medicines taken, by reminder call" sub={`${o.doseChecks} dose checks answered by voice`} />
          <Row value={pct(o.questionsAutoAnswered, o.questions)} label="Questions answered without a nurse" sub={`${o.questionsAutoAnswered} automatic, ${o.questionsToNurse} to a nurse`} />
        </Group>
        <section>
          <h2 className="mb-4 font-display text-[26px] leading-tight">Who to call first</h2>
          <p className="mb-3 text-[16px] text-ink-500">Readmission risk: the LACE score plus what the voice system heard.</p>
          <ul>
            {ranked.map(({ p, r }) => (
              <li key={p.id} className="border-t border-ink/20">
                <Link to={`/patient/${p.id}`} className="flex items-center gap-4 py-3.5 hover:bg-marigold-50">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[18px] font-semibold">{p.name}</span>
                    <span className="block truncate text-[16px] text-ink-500">{r.factors.slice(0, 2).map((f) => f.label).join(', ') || 'No risk factors'}</span>
                  </span>
                  <RiskPill risk={r} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <div className="grid content-start gap-10">
          <Group title="Running it">
            <Row value={`${Math.round(o.nurseMinutesSaved / 6) / 10} h`} label="Nurse time saved (estimate)" />
            <Row value={String(o.highRiskNow)} label="High-risk families now" sub={`${tiers.medium} medium, ${tiers.low} low`} />
            <Row value={o.consentRate === null ? NONE : `${o.consentRate}%`} label="Gave voice consent" sub="Of families asked. Recorded word for word (DPDP Act 2023)" />
            <Row value={NONE} label="30-day readmissions" sub="Reported once the day-30 calls are complete" />
          </Group>
          <details className="text-[16px] text-ink-700">
            <summary className="cursor-pointer font-semibold">How the estimate is worked out</summary>
            <p className="mt-2">
              Nurse minutes counted per task: teach-back answer {ASSUMPTIONS.minutesPerTeachbackItem}, follow-up call {ASSUMPTIONS.minutesPerFollowUpCall}, dose check{' '}
              {ASSUMPTIONS.minutesPerDoseCheck}, family question {ASSUMPTIONS.minutesPerAnsweredQuestion}. These are planning assumptions, not measurements. A pilot should time
              nurses doing the same tasks and replace them.
            </p>
          </details>
        </div>
      </div>
    </NurseShell>
  );
}
