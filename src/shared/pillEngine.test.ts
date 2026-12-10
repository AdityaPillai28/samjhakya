// "Show me the pill" inside the session engine.
import { describe, expect, it } from 'vitest';
import { PHRASES, SessionEngine, itemsForSession, type EngineIO } from './engine';
import { gradeLocally } from './grade';
import { matchStrip } from './pillMatch';
import { buildInstructions } from './seed';
import type { Instruction, PillCheck } from './types';

const plan = buildInstructions('ramesh');
const FIRST = itemsForSession(plan, 'discharge').slice(0, 1); // i1 clopidogrel, critical
const STATIN = plan.filter((i) => i.template_key === 'i3'); // non-critical
const GOOD_I1 = 'Roz nashte ke baad, ek saal, doctor bole tabhi band';
const GOOD_I3 = 'Atorvastatin raat ko sone se pehle';
const meds = plan.filter((i) => i.medication).map((i) => i.medication!);

const strip = (item: Instruction, text: string): PillCheck => ({
  ...matchStrip({ text }, item.medication!, meds),
  read_text: text,
  source: 'ocr',
});

function harness(answers: string[], strips: (string | null)[]) {
  const spoken: string[] = [];
  const attempts: any[] = [];
  const alerts: any[] = [];
  let a = 0;
  let s = 0;
  const io: EngineIO = {
    speak: async (t) => void spoken.push(t),
    listen: async () => answers[a++] ?? '',
    grade: async (item, t) => gradeLocally(item, t),
    recordAttempt: async (x) => void attempts.push(x),
    raiseAlert: async (x) => void alerts.push(x),
    logQuestion: async () => {},
    showPill: async (item) => {
      const t = strips[s++];
      return t === null || t === undefined ? null : strip(item, t);
    },
  };
  return { io, spoken, attempts, alerts };
}

describe('show me the pill', () => {
  it('right strip after a correct answer → confirmed, recorded as evidence', async () => {
    const h = harness([GOOD_I1], ['CLOPILET 75 Clopidogrel Tablets']);
    const v = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(v.outcomes[0].outcome).toBe('understood');
    expect(h.spoken).toContain(PHRASES.pillMatch.hi);
    const pill = h.attempts.find((x) => x.pill_check);
    expect(pill.pill_check.status).toBe('match');
    expect(pill.verdict).toBe('understood');
    expect(pill.attempt_no).toBe(2);
    expect(h.alerts).toHaveLength(0);
  });

  it('wrong strip → names it, asks once more → right strip is fine', async () => {
    const h = harness([GOOD_I1], ['ATORVA 40', 'Deplatt 75']);
    const v = await new SessionEngine({ kind: 'discharge', lang: 'en', items: FIRST }, h.io).run();
    expect(v.outcomes[0].outcome).toBe('understood');
    expect(h.spoken.some((t) => t.startsWith('That looks like atorvastatin'))).toBe(true);
    expect(h.attempts.filter((x) => x.pill_check).map((x) => x.verdict)).toEqual(['wrong', 'understood']);
    expect(h.alerts).toHaveLength(0);
  });

  it('wrong strip twice on a CRITICAL medicine → nurse alert', async () => {
    const h = harness([GOOD_I1], ['ATORVA 40', 'Pantocid 40']);
    const v = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(v.outcomes[0].outcome).toBe('alert');
    expect(h.alerts).toHaveLength(1);
    expect(h.alerts[0].reason).toContain('wrong strip twice for clopidogrel');
  });

  it('wrong strip twice on a non-critical medicine → needs review, no alert', async () => {
    const h = harness([GOOD_I3], ['Clopilet 75', 'Clopilet 75']);
    const v = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: STATIN }, h.io).run();
    expect(v.outcomes[0].outcome).toBe('needs_review');
    expect(h.alerts).toHaveLength(0);
  });

  it('unreadable strip or no camera never fails the family', async () => {
    const h1 = harness([GOOD_I1], ['Batch B123 Exp 02/2028']);
    const v1 = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h1.io).run();
    expect(v1.outcomes[0].outcome).toBe('understood');
    expect(h1.attempts.some((x) => x.pill_check)).toBe(false);
    expect(h1.spoken).toContain(PHRASES.pillUnreadable.hi);

    const h2 = harness([GOOD_I1], [null]);
    const v2 = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h2.io).run();
    expect(v2.outcomes[0].outcome).toBe('understood');
  });

  it('combination strip → right drug, flagged for nurse review', async () => {
    const aspirin = plan.filter((i) => i.template_key === 'i2');
    const h = harness(['Aspirin roz dopahar ke khane ke baad'], ['ECOSPRIN-AV 75/10']);
    const v = await new SessionEngine({ kind: 'discharge', lang: 'hi', items: aspirin }, h.io).run();
    expect(v.outcomes[0].outcome).toBe('understood');
    const pill = h.attempts.find((x) => x.pill_check);
    expect(pill.needs_review).toBe(true);
    expect(pill.verdict).toBe('understood');
  });

  it('is not asked when the voice answer was not understood, nor on the day-3 call', async () => {
    const h = harness(['Jab tak chest pain hai', 'pata nahi', 'theek lage toh band'], ['Clopilet 75']);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items: FIRST }, h.io).run();
    expect(h.attempts.some((x) => x.pill_check)).toBe(false);
    const d = harness([GOOD_I1, 'theek hain'], ['Clopilet 75']);
    await new SessionEngine({ kind: 'day3', lang: 'hi', items: itemsForSession(plan, 'day3') }, d.io).run();
    expect(d.attempts.some((x) => x.pill_check)).toBe(false);
  });
});
