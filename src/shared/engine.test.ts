import { describe, expect, it } from 'vitest';
import { decide, itemsForSession, orderItems, pickQuestion, SessionEngine, type EngineIO } from './engine';
import { gradeLocally } from './grade';
import { buildInstructions } from './seed';
import { SCENARIOS } from '../speech/demoSpeech';

const plan = buildInstructions('ramesh');

function fakeIO(script: string[]) {
  const spoken: string[] = [];
  const attempts: any[] = [];
  const alerts: any[] = [];
  const questions: any[] = [];
  let i = 0;
  const io: EngineIO = {
    speak: async (t) => void spoken.push(t),
    listen: async () => script[i++] ?? '',
    grade: async (item, t) => gradeLocally(item, t),
    recordAttempt: async (a) => void attempts.push(a),
    raiseAlert: async (a) => void alerts.push(a),
    logQuestion: async (q) => void questions.push(q),
  };
  return { io, spoken, attempts, alerts, questions };
}

describe('pure helpers', () => {
  it('orders critical first, then by position', () => {
    expect(orderItems(plan.filter((p) => p.stage === 'discharge')).map((i) => i.position)).toEqual([1, 2, 5, 3, 4, 6]);
  });
  it('day-3 session = re-check of #1 + home questions', () => {
    expect(itemsForSession(plan, 'day3').map((i) => i.id)).toEqual(['ramesh-i1', 'ramesh-d1', 'ramesh-d2']);
  });
  it('uses a different wording on each retry', () => {
    const i1 = plan[0];
    const qs = [1, 2, 3].map((n) => pickQuestion(i1, 'hi', n));
    expect(new Set(qs).size).toBe(3);
    expect(qs[0]).toBe('Ghar jaake yeh khoon patla karne wali goli kab tak loge?');
  });
  it('decide(): retries then alert (critical) / review (non-critical)', () => {
    expect(decide({ critical: true }, 1, 'understood')).toBe('confirm');
    expect(decide({ critical: true }, 1, 'wrong')).toBe('reexplain');
    expect(decide({ critical: true }, 2, 'partly')).toBe('reexplain');
    expect(decide({ critical: true }, 3, 'wrong')).toBe('alert');
    expect(decide({ critical: false }, 3, 'partly')).toBe('review');
  });
});

describe('SessionEngine — demo scenarios through the real engine', () => {
  it('Scenario A: wrong → re-explain (simple_text) → understood after 1 retry, all clear, summary spoken', async () => {
    const f = fakeIO(SCENARIOS.A.script);
    const e = new SessionEngine({ kind: 'discharge', lang: 'hi', items: itemsForSession(plan, 'discharge') }, f.io);
    const v = await e.run();
    expect(v.phase).toBe('END');
    expect(f.alerts).toHaveLength(0);
    expect(f.attempts.map((a) => a.verdict)).toEqual(['wrong', 'understood', 'understood', 'understood', 'understood', 'understood', 'understood']);
    expect(f.spoken.some((s) => s.includes(plan[0].simple_text.hi))).toBe(true);
    expect(f.spoken.filter((s) => s === 'Bilkul sahi.')).toHaveLength(6);
    expect(v.outcomes.every((o) => o.outcome === 'understood')).toBe(true);
  });

  it('Scenario B: three wrong answers on a critical item → ALERT', async () => {
    const f = fakeIO(SCENARIOS.B.script);
    const e = new SessionEngine({ kind: 'discharge', lang: 'hi', items: itemsForSession(plan, 'discharge'), maxItems: 1 }, f.io);
    const v = await e.run();
    expect(f.attempts).toHaveLength(3);
    expect(f.alerts).toHaveLength(1);
    expect(f.alerts[0].kind).toBe('not_understood');
    expect(v.outcomes[0].outcome).toBe('alert');
  });

  it('Scenario C: day-3 red flag stops the call and says 108', async () => {
    const f = fakeIO(SCENARIOS.C.script);
    const e = new SessionEngine({ kind: 'day3', lang: 'hi', items: itemsForSession(plan, 'day3') }, f.io);
    const v = await e.run();
    expect(v.phase).toBe('RED_FLAG');
    expect(f.spoken).toContain('Abhi 108 par call kijiye.');
    expect(f.alerts).toEqual([expect.objectContaining({ kind: 'red_flag' })]);
    expect(f.attempts).toHaveLength(2); // call stopped — 3rd item never asked
  });

  it('day-3 negated symptom answer completes normally instead of false 108 alert', async () => {
    const f = fakeIO([
      'Roz nashte ke baad, ek saal, doctor bole tabhi band',
      'Aaj clopidogrel aur aspirin dono di hai',
      'Nahi, saans bilkul theek hai, koi soojan nahi hai',
    ]);
    const e = new SessionEngine({ kind: 'day3', lang: 'hi', items: itemsForSession(plan, 'day3') }, f.io);
    const v = await e.run();
    expect(v.phase).toBe('END');
    expect(f.alerts).toHaveLength(0);
    expect(v.outcomes.every((o) => o.outcome === 'understood')).toBe(true);
  });

  it('red-flag check is OFF at the bedside', async () => {
    const f = fakeIO(['Jab tak chest pain hai, tab tak', 'Roz nashte ke baad, ek saal, doctor bole tabhi band']);
    const e = new SessionEngine({ kind: 'discharge', lang: 'hi', items: itemsForSession(plan, 'discharge'), maxItems: 1 }, f.io);
    const v = await e.run();
    expect(v.phase).toBe('END');
    expect(f.alerts).toHaveLength(0);
  });

  it('non-critical item wrong 3x → needs review, no alert', async () => {
    const i3 = plan.find((i) => i.id === 'ramesh-i3')!;
    const f = fakeIO(['pata nahi', 'subah', 'malum nahi']);
    const e = new SessionEngine({ kind: 'discharge', lang: 'hi', items: [i3] }, f.io);
    const v = await e.run();
    expect(f.alerts).toHaveLength(0);
    expect(v.outcomes[0].outcome).toBe('needs_review');
  });

  it('out-of-plan question → "Yeh main nurse ko bata deta hoon", logged, item re-asked', async () => {
    const f = fakeIO(['Kya papa chai pee sakte hain?', 'Roz nashte ke baad, ek saal, doctor bole tabhi band']);
    const e = new SessionEngine({ kind: 'discharge', lang: 'hi', items: [plan[0]] }, f.io);
    await e.run();
    expect(f.questions).toHaveLength(1);
    expect(f.spoken).toContain('Yeh main nurse ko bata deta hoon.');
    expect(f.attempts.map((a) => a.verdict)).toEqual(['understood']);
  });

  it('first silent answer is re-listened without using an attempt', async () => {
    const f = fakeIO(['', 'Roz nashte ke baad, ek saal, doctor bole tabhi band']);
    const e = new SessionEngine({ kind: 'discharge', lang: 'hi', items: [plan[0]] }, f.io);
    await e.run();
    expect(f.attempts).toHaveLength(1);
    expect(f.spoken).toContain('Phir se boliye.');
  });
});
