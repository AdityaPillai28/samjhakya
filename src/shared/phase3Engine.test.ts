// Phase 3: targeted follow-up on a "partly" answer, and a free re-listen on unclear audio.
import { describe, expect, it } from 'vitest';
import { PHRASES, SessionEngine, itemsForSession, pickFollowup, type EngineIO } from './engine';
import { gradeLocally } from './grade';
import { buildInstructions } from './seed';

const plan = buildInstructions('ramesh');
const i1 = plan.find((i) => i.id === 'ramesh-i1')!;
const FIRST = itemsForSession(plan, 'discharge').slice(0, 1); // i1, critical

function harness(answers: string[], confidences: (number | null)[] = []) {
  const spoken: string[] = [];
  const graded: string[] = [];
  const attempts: any[] = [];
  const alerts: any[] = [];
  let i = 0;
  let conf: number | null = null;
  const io: EngineIO = {
    speak: async (t) => void spoken.push(t),
    listen: async () => {
      conf = confidences[i] ?? null;
      return answers[i++] ?? '';
    },
    listenConfidence: () => conf,
    grade: async (item, t) => {
      graded.push(t);
      return gradeLocally(item, t);
    },
    recordAttempt: async (a) => void attempts.push(a),
    raiseAlert: async (a) => void alerts.push(a),
    logQuestion: async () => {},
  };
  return { io, spoken, graded, attempts, alerts };
}

describe('pickFollowup', () => {
  it('returns the first missing element that has an approved question', () => {
    expect(pickFollowup(i1, ['duration (12 months)', 'stop rule (only when doctor says)'], 'en')).toEqual({
      element: 'duration (12 months)',
      question: 'For how many months will you give this tablet?',
    });
    expect(pickFollowup(i1, ['not an element'], 'hi')).toBeNull();
  });
  it('every seeded follow-up exists in all three languages and is never yes/no', () => {
    for (const ins of plan) {
      for (const el of ins.key_elements) {
        if (!el.followup) continue;
        for (const l of ['hi', 'en', 'kn'] as const) expect(el.followup[l].length).toBeGreaterThan(5);
        expect(el.followup.en).not.toMatch(/^(is|are|do|does|did|will|can|should)\b/i);
      }
    }
  });
});

describe('targeted follow-up', () => {
  it('partly → re-explain → asks only about the missing piece → graded with the previous answer', async () => {
    const h = harness(['nashte ke baad ek saal denge', 'jab doctor bolenge tabhi band']);
    const view = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.spoken).toContain('Yeh goli kab, aur kiske kehne par band ho sakti hai?');
    expect(h.graded[1]).toBe('nashte ke baad ek saal denge jab doctor bolenge tabhi band');
    expect(h.attempts.map((a) => a.verdict)).toEqual(['partly', 'understood']);
    expect(h.attempts[1].transcript).toBe('jab doctor bolenge tabhi band'); // the report shows what was actually said
    expect(h.attempts[1].grader_detail).toContain('follow-up on "stop rule (only when doctor says)"');
    expect(view.outcomes[0].outcome).toBe('understood');
  });
  it('a dangerous follow-up answer is still wrong, and the next question is a full one again', async () => {
    const h = harness(['nashte ke baad ek saal denge', 'theek lage to band kar denge', 'Roz nashte ke baad, ek saal, doctor bole tabhi band']);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.attempts.map((a) => a.verdict)).toEqual(['partly', 'wrong', 'understood']);
    expect(h.graded[2]).toBe('Roz nashte ke baad, ek saal, doctor bole tabhi band'); // no carry after a wrong answer
  });
  it('a wrong first answer gets the normal re-ask, not a follow-up', async () => {
    const h = harness(['Jab tak chest pain hai tab tak', 'Roz nashte ke baad, ek saal, doctor bole tabhi band']);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.graded[1]).toBe('Roz nashte ke baad, ek saal, doctor bole tabhi band');
    expect(h.spoken.some((s) => s.startsWith('Yeh goli kab, aur'))).toBe(false);
  });
  it('still escalates after the last retry on a critical item', async () => {
    const h = harness(['nashte ke baad', 'pata nahi', 'pata nahi']);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.attempts).toHaveLength(3);
    expect(h.alerts).toHaveLength(1);
  });
});

describe('unclear audio', () => {
  it('low confidence + not understood → one free re-listen, no attempt used', async () => {
    const h = harness(['nashte ek', 'Roz nashte ke baad, ek saal, doctor bole tabhi band'], [0.3, 0.9]);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.spoken).toContain(PHRASES.notClear.hi);
    expect(h.attempts).toHaveLength(1);
    expect(h.attempts[0]).toMatchObject({ attempt_no: 1, verdict: 'understood' });
  });
  it('only once per item; unknown (null / 0) confidence never triggers it', async () => {
    const twice = harness(['nashte ek', 'nashte ek', 'Roz nashte ke baad, ek saal, doctor bole tabhi band'], [0.3, 0.3, 0.9]);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, twice.io).run();
    expect(twice.spoken.filter((s) => s === PHRASES.notClear.hi)).toHaveLength(1);
    expect(twice.attempts).toHaveLength(2);

    const unknown = harness(['nashte ek', 'Roz nashte ke baad, ek saal, doctor bole tabhi band'], [0, null]);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, unknown.io).run();
    expect(unknown.spoken).not.toContain(PHRASES.notClear.hi);
  });
  it('a danger phrase is graded even when confidence is low', async () => {
    const h = harness(['Jab tak chest pain hai tab tak', 'Roz nashte ke baad, ek saal, doctor bole tabhi band'], [0.2, 0.9]);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.spoken).not.toContain(PHRASES.notClear.hi);
    expect(h.attempts[0].verdict).toBe('wrong');
  });
});
