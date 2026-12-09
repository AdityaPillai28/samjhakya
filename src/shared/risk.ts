// Explainable readmission risk: a validated baseline (LACE index) + live signals the voice
// system hears every day. Every point has a plain-language reason, so a nurse can see WHY a
// family is at the top of today's call list and the hospital can audit the score.
//
// LACE: van Walraven C, et al. "Derivation and validation of an index to predict early death or
// unplanned readmission after discharge from hospital to the community." CMAJ 2010;182(6):551-7.
// LACE >= 10 is the usual "high risk" cut-off.
//
// The live-signal weights below are heuristics chosen with clinicians in mind, NOT fitted to
// outcome data. They are kept in one table so they can be re-fitted once day-30 outcomes exist.
import { DAY_MS, RECALL_BAR, memoryFor, recallAt } from './memory';
import type { AdmissionInfo, Alert, Attempt, DoseLog, Instruction, OutOfPlanQuestion, Patient } from './types';

export type RiskTier = 'high' | 'medium' | 'low';

export interface RiskFactor {
  label: string;
  points: number;
  source: 'baseline' | 'live';
}

export interface RiskResult {
  score: number;
  tier: RiskTier;
  lace: number | null;
  factors: RiskFactor[];
}

export const RISK_WEIGHTS = {
  /** LACE (0–19) is scaled to at most this many points */
  laceMax: 40,
  openRedFlag: 40,
  criticalNotUnderstood: 15,
  criticalForgetting: 8,
  missedCriticalDose: 15,
  missedOtherDose: 5,
  openQuestion: 4,
  noContact48h: 10,
  age75: 5,
} as const;

export const TIER_CUTOFF = { high: 60, medium: 30 } as const;

export function laceScore(a: AdmissionInfo): number {
  const los = a.los_days;
  const L = los < 1 ? 0 : los <= 3 ? Math.floor(los) : los <= 6 ? 4 : los <= 13 ? 5 : 7;
  const A = a.emergent ? 3 : 0;
  const c = Math.max(0, Math.floor(a.charlson));
  const C = c >= 4 ? 5 : c;
  const E = Math.min(4, Math.max(0, Math.floor(a.ed_visits_6m)));
  return L + A + C + E;
}

export function patientRisk(input: {
  patient: Patient;
  items: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
  doses: DoseLog[];
  questions: OutOfPlanQuestion[];
  nowMs?: number;
}): RiskResult {
  const now = input.nowMs ?? Date.now();
  const W = RISK_WEIGHTS;
  const f: RiskFactor[] = [];
  const add = (label: string, points: number, source: RiskFactor['source'] = 'live') => points > 0 && f.push({ label, points, source });

  // Baseline
  const lace = input.patient.admission ? laceScore(input.patient.admission) : null;
  if (lace !== null) add(`LACE index ${lace}/19${lace >= 10 ? ' (high)' : ''}`, Math.round((lace / 19) * W.laceMax), 'baseline');
  if (input.patient.age >= 75) add('Age 75 or over', W.age75, 'baseline');

  // Emergencies at home
  const openUrgent = input.alerts.filter((a) => !a.resolved && a.kind === 'red_flag');
  if (openUrgent.length) add('Danger sign reported at home, not yet resolved', W.openRedFlag);

  // Comprehension: critical items not understood, or predicted to be forgotten by now
  const critical = input.items.filter((i) => i.stage === 'discharge' && i.critical);
  const asked = input.attempts.some((a) => a.session_kind === 'discharge');
  let notUnderstood = 0;
  let forgetting = 0;
  for (const item of critical) {
    const latest = input.attempts
      .filter((a) => a.instruction_id === item.id && a.session_kind === 'discharge')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .pop();
    if (latest && latest.verdict !== 'understood') notUnderstood++;
    else if (latest) {
      const mem = memoryFor(item, input.attempts);
      if (recallAt(mem, now) < RECALL_BAR.critical) forgetting++;
    }
  }
  if (notUnderstood) add(`${notUnderstood} critical instruction${notUnderstood > 1 ? 's' : ''} not understood`, Math.min(2, notUnderstood) * W.criticalNotUnderstood);
  if (forgetting) add(`${forgetting} critical instruction${forgetting > 1 ? 's' : ''} likely forgotten by now`, Math.min(2, forgetting) * W.criticalForgetting);

  // Adherence over the last 3 days
  const recent = input.doses.filter((d) => now - Date.parse(d.created_at) <= 3 * DAY_MS && d.status === 'missed');
  const critIds = new Set(critical.map((i) => i.id));
  const critMissed = recent.filter((d) => critIds.has(d.instruction_id)).length;
  const otherMissed = recent.length - critMissed;
  if (critMissed) add(`${critMissed} critical dose${critMissed > 1 ? 's' : ''} missed (3 days)`, Math.min(2, critMissed) * W.missedCriticalDose);
  if (otherMissed) add(`${otherMissed} other dose${otherMissed > 1 ? 's' : ''} missed (3 days)`, Math.min(3, otherMissed) * W.missedOtherDose);

  // Unanswered worries
  const open = input.questions.filter((q) => (q.status ?? 'open') === 'open').length;
  if (open) add(`${open} family question${open > 1 ? 's' : ''} waiting for an answer`, Math.min(2, open) * W.openQuestion);

  // Silence: discharged (teach-back done) but no contact with the family for 48 h
  if (asked) {
    const last = Math.max(
      ...[...input.attempts.map((a) => a.created_at), ...input.doses.map((d) => d.created_at), ...input.questions.map((q) => q.created_at)].map((t) =>
        Date.parse(t),
      ),
    );
    if (Number.isFinite(last) && now - last > 2 * DAY_MS) add('No contact with the family for 48 h', W.noContact48h);
  }

  const score = Math.min(100, f.reduce((s, x) => s + x.points, 0));
  const tier: RiskTier = score >= TIER_CUTOFF.high ? 'high' : score >= TIER_CUTOFF.medium ? 'medium' : 'low';
  return { score, tier, lace, factors: f.sort((a, b) => b.points - a.points) };
}

/** Risk for every patient from the whole state. */
export function wardRisk(state: {
  patients: Patient[];
  instructions: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
  doses: DoseLog[];
  questions: OutOfPlanQuestion[];
}, nowMs = Date.now()): Map<string, RiskResult> {
  const by = <T extends { patient_id: string }>(xs: T[], id: string) => xs.filter((x) => x.patient_id === id);
  return new Map(
    state.patients.map((p) => [
      p.id,
      patientRisk({
        patient: p,
        items: by(state.instructions, p.id),
        attempts: by(state.attempts, p.id),
        alerts: by(state.alerts, p.id),
        doses: by(state.doses, p.id),
        questions: by(state.questions, p.id),
        nowMs,
      }),
    ]),
  );
}
