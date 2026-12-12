// /outcomes — what the hospital gets: measured outcomes across the ward, with every estimate's assumption shown.
import { Link } from 'react-router-dom';
import { useStore } from '../api';
import { NurseShell, Spinner } from '../components/common';
import { RiskPill } from '../components/CareJourney';
import { ASSUMPTIONS, computeOutcomes } from '../shared/outcomes';
import { wardRisk } from '../shared/risk';

function Stat({ label, value, sub, tone = 'plain' }: { label: string; value: string; sub?: string; tone?: 'plain' | 'good' | 'bad' }) {
  return (
    <div className={tone === 'good' ? 'tile-mint' : tone === 'bad' ? 'tile-rose' : 'tile-plain'}>
      <p className="kpi-label text-ink-500">{label}</p>
      <p className="text-[32px] font-semibold tracking-tight tabular-nums text-ink mt-1.5 leading-none">{value}</p>
      {sub && <p className="text-xs text-ink-500 mt-2">{sub}</p>}
    </div>
  );
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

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
      <section className="mb-6">
        <p className="eyebrow">Cardiology · Ward 4B · for hospital leadership</p>
        <h1 className="font-display text-3xl font-semibold text-ink mt-1">Outcomes</h1>
        <p className="text-sm text-ink-500 mt-1 max-w-3xl">
          Counted from real events in this system. Estimates are marked and their assumptions listed below. The headline metric, 30-day
          readmission, is measured by the day-30 outcome call and is not reported until those calls have happened.
        </p>
      </section>

      <h2 className="eyebrow mb-2">Problems from home: closed on understanding</h2>
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <Stat label="Solved with understanding proven" value={String(o.cases.provenUnderstood)} sub="the family explained the answer back correctly" tone={o.cases.provenUnderstood ? 'good' : 'plain'} />
        <Stat label="Wrong first, then corrected" value={String(o.cases.wrongThenRight)} sub="a plain yes would have missed these" />
        <Stat label="Median time to solve" value={o.cases.medianSolveMin === null ? '—' : `${o.cases.medianSolveMin} min`} sub={`${o.cases.solved} of ${o.cases.opened} problems solved`} />
        <Stat label="Overdue now" value={String(o.cases.overdue)} sub="passed one owner up" tone={o.cases.overdue ? 'bad' : 'plain'} />
      </section>

      <h2 className="eyebrow mb-2">At discharge: understanding, measured</h2>
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <Stat label="Families checked at the bedside" value={`${o.checkedAtBedside}/${o.patients}`} />
        <Stat label="Critical instructions right first time" value={pct(o.criticalFirstTry, o.criticalItems)} sub={`${o.criticalFirstTry} of ${o.criticalItems} asked`} />
        <Stat
          label="Misunderstandings caught before going home"
          value={String(o.criticalCaught)}
          sub={`${o.criticalAfterReexplain} fixed by re-explaining, ${o.criticalCaught - o.criticalAfterReexplain} sent to a nurse`}
          tone={o.criticalCaught ? 'good' : 'plain'}
        />
        <Stat label="Follow-up calls completed" value={String(o.followUpCalls)} sub="memory-model re-checks + danger-sign questions" />
      </section>

      <h2 className="eyebrow mb-2">At home: the 30 days nobody used to see</h2>
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <Stat label="Danger signs caught at home" value={String(o.redFlags)} sub="each told to call 108 and escalated" tone={o.redFlags ? 'bad' : 'plain'} />
        <Stat label="Median time to nurse acknowledgement" value={o.medianAckMin === null ? '—' : `${o.medianAckMin} min`} sub={`auto-calls the doctor after 10 min`} />
        <Stat label="Medicine adherence (reminder calls)" value={o.doseAdherencePct === null ? '—' : `${o.doseAdherencePct}%`} sub={`${o.doseChecks} dose checks answered by voice`} />
        <Stat
          label="Family questions answered by voice"
          value={pct(o.questionsAutoAnswered, o.questions)}
          sub={`${o.questionsAutoAnswered} automatic · ${o.questionsToNurse} to a nurse · ${o.approvedAnswers} approved answers reused`}
        />
      </section>

      <h2 className="eyebrow mb-2">Operations and trust</h2>
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-6">
        <Stat label="Nurse time saved (estimate)" value={`${Math.round(o.nurseMinutesSaved / 6) / 10} h`} sub="see assumptions below" tone="good" />
        <Stat label="High-risk families right now" value={String(o.highRiskNow)} sub={`${tiers.medium} medium · ${tiers.low} low`} tone={o.highRiskNow ? 'bad' : 'plain'} />
        <Stat label="Voice consent (DPDP Act 2023)" value={o.consentRate === null ? '—' : `${o.consentRate}%`} sub="of families asked; recorded verbatim" />
        <Stat label="30-day readmissions" value="—" sub="reported once day-30 outcome calls are complete" />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Who to call first</h2>
          <p className="text-xs text-ink-400">Live readmission risk: LACE baseline + what the voice system heard</p>
          <ul className="mt-3 divide-y divide-paper-200">
            {ranked.map(({ p, r }) => (
              <li key={p.id} className="py-2.5 flex items-start gap-3">
                <RiskPill risk={r} />
                <Link to={`/patient/${p.id}`} className="min-w-0 flex-1">
                  <p className="font-semibold text-ink text-sm">{p.name}</p>
                  <p className="text-xs text-ink-500 truncate">{r.factors.slice(0, 3).map((f) => f.label).join(' · ') || 'No risk factors'}</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="card p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-ink">Assumptions behind the estimates</h2>
          <ul className="mt-3 text-sm text-ink-700 space-y-1.5">
            <li>Teach-back answer handled by voice = {ASSUMPTIONS.minutesPerTeachbackItem} nurse minutes</li>
            <li>Follow-up call = {ASSUMPTIONS.minutesPerFollowUpCall} nurse minutes</li>
            <li>Dose check = {ASSUMPTIONS.minutesPerDoseCheck} nurse minutes</li>
            <li>Family question answered automatically = {ASSUMPTIONS.minutesPerAnsweredQuestion} nurse minutes</li>
          </ul>
          <p className="text-xs text-ink-400 mt-3">
            These are planning assumptions, not measurements. A pilot should time nurses doing the same tasks by hand and replace them.
          </p>
        </div>
      </section>
    </NurseShell>
  );
}
