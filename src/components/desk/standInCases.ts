// STAND-IN, DELETE AT MERGE. Until Aditya's case engine is merged, `state.cases` does not exist.
// The desk then shows the family's real words from today's alerts and voice-line questions, shaped as
// CareCase so the screen is built against the shared contract. Nothing is invented: a fact that isn't in
// the data is left out, and nothing here can be "solved" (that needs the engine's explain-back check).
import type { CareCase, CaseKind, CaseOwner, CaseUrgency } from '../../shared/cases/types';
import type { Alert, DbState } from '../../shared/types';

const MIN = 60_000;

export const STAND_IN_PREFIX = 'standin:';
export const isStandIn = (c: CareCase) => c.id.startsWith(STAND_IN_PREFIX);

/** Alert id behind a stand-in case built from an alert, so the desk can acknowledge it for real. */
export function standInAlertId(c: CareCase): string | null {
  return c.id.startsWith(`${STAND_IN_PREFIX}alert:`) ? c.id.slice(`${STAND_IN_PREFIX}alert:`.length) : null;
}

const FROM_ALERT: Record<Alert['kind'], { kind: CaseKind; urgency: CaseUrgency; owner: CaseOwner; title: string } | null> = {
  red_flag: { kind: 'emergency', urgency: 'now', owner: 'doctor', title: 'Danger sign reported at home' },
  not_understood: { kind: 'question', urgency: 'today', owner: 'nurse', title: 'Did not understand a critical instruction' },
  dose_missed: { kind: 'dose_problem', urgency: 'today', owner: 'nurse', title: 'Critical medicine missed' },
  question: null, // the question itself is listed from state.questions
};

const DUE_MIN: Record<CaseUrgency, number> = { now: 60, today: 4 * 60, soon: 24 * 60 };

export function standInCases(state: DbState): CareCase[] {
  const out: CareCase[] = [];
  for (const a of state.alerts) {
    const m = FROM_ALERT[a.kind];
    if (!m || a.resolved) continue;
    const said = a.transcript.trim();
    if (!said) continue;
    const p = state.patients.find((x) => x.id === a.patient_id);
    out.push({
      id: `${STAND_IN_PREFIX}alert:${a.id}`,
      patient_id: a.patient_id,
      kind: m.kind,
      urgency: m.urgency,
      owner: m.owner,
      status: a.acknowledged_at ? 'taken' : 'open',
      title: m.title,
      said,
      lang: p?.language ?? 'hi',
      promise: '',
      next_step: a.reason,
      check_attempts: 0,
      facts: {},
      opened_at: a.created_at,
      due_at: new Date(new Date(a.created_at).getTime() + DUE_MIN[m.urgency] * MIN).toISOString(),
      instruction_id: a.instruction_id ?? undefined,
      alert_id: a.id,
      events: [],
    });
  }
  for (const q of state.questions) {
    if (q.status === 'auto') continue;
    const p = state.patients.find((x) => x.id === q.patient_id);
    const answer = q.answer_id ? state.answers.find((x) => x.id === q.answer_id) : undefined;
    out.push({
      id: `${STAND_IN_PREFIX}question:${q.id}`,
      patient_id: q.patient_id,
      kind: 'question',
      urgency: 'today',
      owner: 'nurse',
      status: q.status === 'answered' ? 'answered' : 'open',
      title: 'Question from the family',
      said: q.transcript,
      lang: answer?.lang ?? p?.language ?? 'hi',
      promise: '',
      next_step: 'Answer the family.',
      answer: answer?.answer,
      check_attempts: 0,
      facts: {},
      opened_at: q.created_at,
      due_at: new Date(new Date(q.created_at).getTime() + DUE_MIN.today * MIN).toISOString(),
      instruction_id: q.instruction_id || undefined,
      events: [],
    });
  }
  return out;
}
