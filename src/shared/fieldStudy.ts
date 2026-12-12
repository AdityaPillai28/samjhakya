// Field study: real people (cohort "field") do the teach-back; a team member labels each answer
// WITHOUT seeing the app's grade; we report how often the app agreed with the human.
import { cohensKappa } from './eval/metrics';
import type { Attempt, DbState, Lang, Verdict } from './types';

export interface FieldStudyStats {
  participants: number;
  /** participants who answered at least one question */
  active: number;
  answers: number;
  labelled: number;
  unlabelled: number;
  languages: Lang[];
  /** % of labelled answers where app verdict = human verdict */
  agreementPct: number | null;
  kappa: number | null;
  /** critical answers the human judged not understood, which the app also flagged (not "understood") */
  criticalCaught: number;
  /** critical answers the human judged not understood */
  criticalMisunderstandings: number;
  /** critical answers the app passed but the human did not: must be 0 */
  criticalFalsePasses: number;
  /** median length of a session (first to last answer), in minutes */
  medianSessionMin: number | null;
  /** answers that came in over a real phone call */
  phoneAnswers: number;
}

const V: Verdict[] = ['understood', 'partly', 'wrong'];

/** Answers that count: spoken (not pill photos), not demo autopilot, from field participants. */
export function fieldAttempts(state: DbState): Attempt[] {
  const ids = new Set(state.patients.filter((p) => p.cohort === 'field').map((p) => p.id));
  return state.attempts.filter((a) => ids.has(a.patient_id) && !a.demo && !a.pill_check);
}

export function fieldStudyStats(state: DbState): FieldStudyStats {
  const people = state.patients.filter((p) => p.cohort === 'field');
  const attempts = fieldAttempts(state);
  const critical = new Set(state.instructions.filter((i) => i.critical).map((i) => i.id));
  const matrix = Object.fromEntries(V.map((g) => [g, Object.fromEntries(V.map((p) => [p, 0]))])) as Record<Verdict, Record<Verdict, number>>;

  let labelled = 0;
  let agree = 0;
  let criticalCaught = 0;
  let criticalMisunderstandings = 0;
  let criticalFalsePasses = 0;
  for (const a of attempts) {
    const human = a.clinician_review?.nurse_verdict;
    if (!human) continue;
    labelled++;
    matrix[human][a.verdict]++;
    if (human === a.verdict) agree++;
    if (critical.has(a.instruction_id) && human !== 'understood') {
      criticalMisunderstandings++;
      if (a.verdict !== 'understood') criticalCaught++;
      else criticalFalsePasses++;
    }
  }

  // A session = one participant's answers of one kind, split where answers are more than 20 minutes apart.
  const spans: number[] = [];
  const groups = new Map<string, number[]>();
  for (const a of attempts) {
    const k = `${a.patient_id}|${a.session_kind}`;
    groups.set(k, [...(groups.get(k) ?? []), Date.parse(a.created_at)]);
  }
  for (const times of groups.values()) {
    times.sort((x, y) => x - y);
    let start = times[0];
    let prev = times[0];
    for (const t of [...times.slice(1), Infinity]) {
      if (t - prev > 20 * 60_000) {
        if (prev > start) spans.push((prev - start) / 60_000);
        start = t;
      }
      prev = t;
    }
  }
  spans.sort((x, y) => x - y);
  const median = spans.length ? spans[Math.floor((spans.length - 1) / 2)] : null;

  const langs = new Set<Lang>();
  const activeIds = new Set(attempts.map((a) => a.patient_id));
  for (const p of people) if (activeIds.has(p.id)) langs.add(p.language);

  return {
    participants: people.length,
    active: activeIds.size,
    answers: attempts.length,
    labelled,
    unlabelled: attempts.length - labelled,
    languages: [...langs],
    agreementPct: labelled ? Math.round((agree / labelled) * 100) : null,
    kappa: labelled >= 5 ? Math.round(cohensKappa(matrix) * 100) / 100 : null,
    criticalCaught,
    criticalMisunderstandings,
    criticalFalsePasses,
    medianSessionMin: median === null ? null : Math.round(median * 10) / 10,
    phoneAnswers: attempts.filter((a) => a.grader_detail.startsWith('ivr')).length,
  };
}
