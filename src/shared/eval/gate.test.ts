// CI gate for the grader. Run `npm run eval` for the full report with every failure.
// Thresholds are a ratchet: raise them when the grader improves, never lower them
// to make a change pass. Critical false passes must stay at zero.
import { describe, expect, it } from 'vitest';
import { GOLD_BASE, GOLD_HOLDOUT } from './goldSet';
import { cohensKappa } from './metrics';
import { GOLD_SET, HOLDOUT_SET, instructionFor, ruleReport } from './runRule';

describe('gold set integrity', () => {
  it('every case references a real instruction and covers every language', () => {
    for (const c of [...GOLD_BASE, ...GOLD_HOLDOUT]) expect(() => instructionFor(c.key)).not.toThrow();
    expect(new Set(GOLD_BASE.map((c) => c.lang))).toEqual(new Set(['hr', 'hd', 'kn', 'en', 'mix']));
    expect(GOLD_SET.length).toBeGreaterThanOrEqual(300);
  });
  it('held-out transcripts are not in the tuning set', () => {
    const tuning = new Set(GOLD_BASE.map((c) => c.transcript.toLowerCase()));
    for (const c of GOLD_HOLDOUT) expect(tuning.has(c.transcript.toLowerCase())).toBe(false);
  });
  it("Cohen's κ is 1 for perfect agreement and ~0 for chance", () => {
    expect(cohensKappa({ understood: { understood: 5, partly: 0, wrong: 0 }, partly: { understood: 0, partly: 5, wrong: 0 }, wrong: { understood: 0, partly: 0, wrong: 5 } })).toBe(1);
    expect(cohensKappa({ understood: { understood: 1, partly: 1, wrong: 1 }, partly: { understood: 1, partly: 1, wrong: 1 }, wrong: { understood: 1, partly: 1, wrong: 1 } })).toBe(0);
  });
});

describe('rule grader gate', () => {
  it('tuning set: no false passes, ≥ 99% accuracy', () => {
    const r = ruleReport(GOLD_SET);
    expect(r.criticalFalsePasses).toBe(0);
    expect(r.falsePasses).toBe(0);
    expect(r.accuracy).toBeGreaterThanOrEqual(0.99);
    expect(r.kappa).toBeGreaterThanOrEqual(0.98);
  });
  it('held-out set: no critical false passes, ≥ 85% accuracy', () => {
    const r = ruleReport(HOLDOUT_SET);
    expect(r.criticalFalsePasses).toBe(0);
    expect(r.falsePasses).toBe(0);
    expect(r.accuracy).toBeGreaterThanOrEqual(0.85);
  });
});
