// Hospital-level outcomes: what the system measured, and what it saved. Every number is either
// counted from real events in the store, or an estimate built from an assumption that is shown
// next to it (ASSUMPTIONS below). Nothing here is a projection presented as a result.
import { needsHospital } from './cases/engine';
import { adherence } from './doses';
import { wardRisk } from './risk';
import type { DbState } from './types';

/** Nurse minutes a human would have spent on each task the voice system handled. Shown in the UI. */
export const ASSUMPTIONS = {
  minutesPerTeachbackItem: 3,
  minutesPerFollowUpCall: 8,
  minutesPerDoseCheck: 2,
  minutesPerAnsweredQuestion: 4,
} as const;

export interface Outcomes {
  patients: number;
  checkedAtBedside: number;
  criticalItems: number;
  criticalFirstTry: number;
  criticalAfterReexplain: number;
  /** critical misunderstandings caught BEFORE the family went home */
  criticalCaught: number;
  followUpCalls: number;
  redFlags: number;
  /** median minutes from an urgent alert to a nurse acknowledging it; null when none acknowledged */
  medianAckMin: number | null;
  doseAdherencePct: number | null;
  doseChecks: number;
  questions: number;
  questionsAutoAnswered: number;
  questionsToNurse: number;
  approvedAnswers: number;
  highRiskNow: number;
  consentRate: number | null;
  nurseMinutesSaved: number;
  /** Problems from home: closed only when the family explained the answer back (or confirmed a practical fix). */
  cases: {
    opened: number;
    solved: number;
    /** solved after the app heard the family explain the answer back correctly */
    provenUnderstood: number;
    /** explained it back wrongly at least once, and got it right before the case closed */
    wrongThenRight: number;
    /** median minutes from the family's first sentence to solved; null when none solved */
    medianSolveMin: number | null;
    overdue: number;
  };
}

function caseOutcomes(s: DbState, nowMs: number): Outcomes['cases'] {
  const cases = s.cases ?? [];
  const solved = cases.filter((c) => c.status === 'solved');
  const proven = solved.filter((c) => c.events.some((e) => e.verdict === 'understood'));
  const mins = solved.map((c) => (Date.parse(c.solved_at!) - Date.parse(c.opened_at)) / 60_000).sort((a, b) => a - b);
  return {
    opened: cases.length,
    solved: solved.length,
    provenUnderstood: proven.length,
    wrongThenRight: proven.filter((c) => c.events.some((e) => e.verdict === 'wrong' || e.verdict === 'partly')).length,
    medianSolveMin: mins.length ? Math.round(mins[Math.floor(mins.length / 2)] * 10) / 10 : null,
    overdue: cases.filter((c) => needsHospital(c) && nowMs >= Date.parse(c.due_at)).length,
  };
}

export function computeOutcomes(s: DbState, nowMs = Date.now()): Outcomes {
  const A = ASSUMPTIONS;
  const discharge = s.attempts.filter((a) => a.session_kind === 'discharge');
  const critIds = new Set(s.instructions.filter((i) => i.critical && i.stage === 'discharge').map((i) => i.id));
  const byItem = new Map<string, typeof discharge>();
  for (const a of discharge.filter((x) => critIds.has(x.instruction_id))) {
    byItem.set(a.instruction_id, [...(byItem.get(a.instruction_id) ?? []), a]);
  }
  let firstTry = 0;
  let afterRe = 0;
  let caught = 0;
  for (const list of byItem.values()) {
    const sorted = [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (first.verdict === 'understood') firstTry++;
    else {
      caught++;
      if (last.verdict === 'understood') afterRe++;
    }
  }

  const followSessions = new Set(
    s.attempts.filter((a) => a.session_kind === 'day3').map((a) => `${a.patient_id}|${Math.floor(Date.parse(a.created_at) / (30 * 60_000))}`),
  ).size;

  const urgent = s.alerts.filter((a) => a.kind === 'red_flag');
  const acks = urgent
    .filter((a) => a.acknowledged_at)
    .map((a) => (Date.parse(a.acknowledged_at!) - Date.parse(a.created_at)) / 60_000)
    .sort((x, y) => x - y);
  const medianAckMin = acks.length ? Math.round(acks[Math.floor(acks.length / 2)] * 10) / 10 : null;

  const qs = s.questions;
  const auto = qs.filter((q) => q.status === 'auto').length;
  const toNurse = qs.filter((q) => (q.status ?? 'open') !== 'auto').length;
  const risk = wardRisk(s, nowMs);
  const withConsent = s.patients.filter((p) => p.consent?.granted).length;
  const consentAsked = s.patients.filter((p) => p.consent).length;
  const adh = adherence(s.doses);

  const nurseMinutesSaved = Math.round(
    discharge.length * A.minutesPerTeachbackItem +
      followSessions * A.minutesPerFollowUpCall +
      s.doses.length * A.minutesPerDoseCheck +
      auto * A.minutesPerAnsweredQuestion,
  );

  return {
    patients: s.patients.length,
    checkedAtBedside: new Set(discharge.map((a) => a.patient_id)).size,
    criticalItems: byItem.size,
    criticalFirstTry: firstTry,
    criticalAfterReexplain: afterRe,
    criticalCaught: caught,
    followUpCalls: followSessions,
    redFlags: urgent.length,
    medianAckMin,
    doseAdherencePct: adh.pct,
    doseChecks: s.doses.length,
    questions: qs.length,
    questionsAutoAnswered: auto,
    questionsToNurse: toNurse,
    approvedAnswers: s.answers.length,
    highRiskNow: [...risk.values()].filter((r) => r.tier === 'high').length,
    consentRate: consentAsked ? Math.round((withConsent / consentAsked) * 100) : null,
    nurseMinutesSaved,
    cases: caseOutcomes(s, nowMs),
  };
}
