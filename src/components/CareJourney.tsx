// Patient chart: explainable readmission risk + the 30-day voice care journey.
import { careJourney, type Touchpoint } from '../shared/journey';
import { TIER_CUTOFF, patientRisk, type RiskResult } from '../shared/risk';
import type { Alert, Attempt, DoseLog, Instruction, OutOfPlanQuestion, Patient } from '../shared/types';

export const TIER_STYLE: Record<RiskResult['tier'], { label: string; pill: string; ring: string }> = {
  high: { label: 'High risk', pill: 'bg-ember-600 text-white', ring: '#D92D20' },
  medium: { label: 'Medium risk', pill: 'bg-amber-400 text-amber-950', ring: '#F5A524' },
  low: { label: 'Low risk', pill: 'bg-emerald-100 text-emerald-800', ring: '#12A26B' },
};

export function RiskPill({ risk }: { risk: RiskResult }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${TIER_STYLE[risk.tier].pill}`} title={risk.factors.map((f) => `+${f.points} ${f.label}`).join('\n')}>
      {risk.score}
      <span className="font-semibold opacity-80">{risk.tier}</span>
    </span>
  );
}

const STATUS: Record<Touchpoint['status'], { dot: string; text: string; label: string }> = {
  done: { dot: 'bg-emerald-500', text: 'text-emerald-700', label: 'Done' },
  due: { dot: 'bg-med-600 ring-4 ring-med-100', text: 'text-med-700', label: 'Due now' },
  upcoming: { dot: 'bg-paper-300', text: 'text-ink-400', label: 'Scheduled' },
  missed: { dot: 'bg-amber-500', text: 'text-amber-700', label: 'Missed' },
  attention: { dot: 'bg-ember-600 ring-4 ring-ember-50', text: 'text-ember-700', label: 'Needs attention' },
};

export function CareJourneyCard({
  patient,
  items,
  attempts,
  alerts,
  doses,
  questions,
}: {
  patient: Patient;
  items: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
  doses: DoseLog[];
  questions: OutOfPlanQuestion[];
}) {
  const risk = patientRisk({ patient, items, attempts, alerts, doses, questions });
  const journey = careJourney({ patient, items, attempts, alerts, doses });
  const style = TIER_STYLE[risk.tier];
  const r = 34;
  const c = 2 * Math.PI * r;

  return (
    <section className="card mt-4 overflow-hidden grid lg:grid-cols-[300px_minmax(0,1fr)]">
      {/* Risk */}
      <div className="p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-paper-200 bg-paper-50/60">
        <p className="eyebrow">Readmission risk · live</p>
        <div className="flex items-center gap-4 mt-3">
          <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden>
            <circle cx="42" cy="42" r={r} fill="none" stroke="#E8EDF3" strokeWidth="9" />
            <circle
              cx="42"
              cy="42"
              r={r}
              fill="none"
              stroke={style.ring}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={`${(risk.score / 100) * c} ${c}`}
              transform="rotate(-90 42 42)"
            />
            <text x="42" y="48" textAnchor="middle" className="fill-ink" style={{ font: '600 22px Inter, sans-serif' }}>
              {risk.score}
            </text>
          </svg>
          <div>
            <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${style.pill}`}>{style.label}</span>
            <p className="text-xs text-ink-500 mt-1.5">
              {risk.lace !== null ? `LACE ${risk.lace}/19 baseline` : 'No admission data: live signals only'}
            </p>
          </div>
        </div>
        <ul className="mt-4 space-y-1.5 text-sm">
          {risk.factors.length === 0 && <li className="text-ink-400">No risk factors</li>}
          {risk.factors.map((f) => (
            <li key={f.label} className="flex gap-2">
              <span className="tabular-nums font-semibold text-ink w-8 shrink-0 text-right">+{f.points}</span>
              <span className="text-ink-700">
                {f.label}
                {f.source === 'baseline' && <span className="text-ink-400"> · admission</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-ink-400 mt-4 leading-snug">
          LACE (van Walraven, CMAJ 2010) plus what the voice system hears at home. High ≥ {TIER_CUTOFF.high}, medium ≥ {TIER_CUTOFF.medium}. Live
          weights are clinician heuristics until re-fitted on day-30 outcomes.
        </p>
      </div>

      {/* Journey */}
      <div className="p-5 sm:p-6 min-w-0">
        <div className="flex flex-wrap items-end gap-2">
          <div className="mr-auto">
            <p className="eyebrow">30-day voice care journey</p>
            <h2 className="text-lg font-semibold text-ink mt-0.5">Every contact with the family, planned from the discharge plan</h2>
          </div>
          {patient.consent ? (
            <span className={`tag ${patient.consent.granted ? 'bg-emerald-50 text-emerald-800' : 'bg-ember-50 text-ember-700'}`}>
              {patient.consent.granted ? 'Voice consent recorded' : 'Consent refused: calls off'}
            </span>
          ) : (
            <span className="tag bg-amber-100 text-amber-900">Consent not yet given</span>
          )}
        </div>
        <ol className="mt-4 relative">
          <span className="absolute left-[46px] top-2 bottom-2 w-px bg-paper-300" aria-hidden />
          {journey.map((t) => {
            const st = STATUS[t.status];
            return (
              <li key={t.id} className="relative flex gap-3 py-1.5">
                <span className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums text-ink-400 pt-0.5">D{t.day}</span>
                <span className={`relative z-10 mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${st.dot}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm break-words">
                    <span className="font-semibold text-ink">{t.title}</span>
                    <span className="text-ink-400"> · {t.channel}</span>
                    <span className={`ml-2 text-xs font-semibold ${st.text}`}>{st.label}</span>
                  </p>
                  <p className="text-xs text-ink-500 truncate" title={t.detail}>
                    {t.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
