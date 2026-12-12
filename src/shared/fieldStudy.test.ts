import { describe, expect, it } from 'vitest';
import { fieldStudyStats } from './fieldStudy';
import { buildInstructions, seedState } from './seed';
import type { Attempt, DbState, Verdict } from './types';

function withField(): DbState {
  const s = seedState();
  for (const [id, language] of [['f1', 'hi'], ['f2', 'kn'], ['f3', 'en']] as const) {
    s.patients.push({ ...s.patients[0], id, name: id, caregiver: id, language, cohort: 'field', consent: undefined });
    s.instructions.push(...buildInstructions(id));
  }
  return s;
}

let n = 0;
function answer(s: DbState, patient: string, key: string, app: Verdict, human: Verdict | null, minute = 0, extra: Partial<Attempt> = {}) {
  s.attempts.push({
    id: `a${n++}`,
    patient_id: patient,
    instruction_id: `${patient}-${key}`,
    session_kind: 'discharge',
    attempt_no: 1,
    transcript: 'x',
    verdict: app,
    missing: [],
    grader_detail: 'rule',
    demo: false,
    created_at: new Date(Date.UTC(2026, 11, 12, 10, minute)).toISOString(),
    clinician_review: human ? { nurse_verdict: human, agrees: app === human, note: '', reviewed_at: '' } : undefined,
    ...extra,
  });
}

describe('field study stats', () => {
  it('counts only field participants, real (non-demo) spoken answers', () => {
    const s = withField();
    answer(s, 'ramesh', 'i1', 'wrong', 'wrong'); // ward patient: ignored
    answer(s, 'f1', 'i1', 'wrong', 'wrong', 0, { demo: true }); // demo autopilot: ignored
    const st = fieldStudyStats(s);
    expect(st.participants).toBe(3);
    expect(st.answers).toBe(0);
    expect(st.agreementPct).toBeNull();
  });

  it('agreement, κ, critical catches and false passes, median session length', () => {
    const s = withField();
    // f1: critical i1 wrong → caught; then understood (agree); session 0–4 min
    answer(s, 'f1', 'i1', 'wrong', 'wrong', 0);
    answer(s, 'f1', 'i1', 'understood', 'understood', 4);
    // f2: critical i1 passed by the app, human says partly → a critical false pass; critical i2 partly → caught
    answer(s, 'f2', 'i1', 'understood', 'partly', 0);
    answer(s, 'f2', 'i2', 'partly', 'partly', 2, { grader_detail: 'ivr; rule' });
    // f3: unlabelled
    answer(s, 'f3', 'i1', 'partly', null, 0);
    answer(s, 'f3', 'i1', 'understood', 'understood', 6);
    const st = fieldStudyStats(s);
    expect(st.active).toBe(3);
    expect(st.answers).toBe(6);
    expect(st.labelled).toBe(5);
    expect(st.unlabelled).toBe(1);
    expect(st.agreementPct).toBe(80);
    expect(st.kappa).not.toBeNull();
    expect(st.criticalMisunderstandings).toBe(3); // i1 wrong, i1 false pass, i2 partly (i2 is critical too)
    expect(st.criticalCaught).toBe(2);
    expect(st.criticalFalsePasses).toBe(1);
    expect(st.phoneAnswers).toBe(1);
    expect(st.languages.sort()).toEqual(['en', 'hi', 'kn']);
    expect(st.medianSessionMin).toBe(4); // spans 4, 2, 6
  });
});
