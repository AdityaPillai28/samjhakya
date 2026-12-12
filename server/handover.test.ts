import { describe, expect, it } from 'vitest';
import { ruleHandover, type HandoverFacts } from './handover';

const base: HandoverFacts = {
  condition: 'Heart attack (stent)',
  age: 62,
  caregiver_relation: 'son',
  language: 'hi',
  items: [
    { instruction: 'Clopidogrel 75 mg once daily after breakfast for 12 months.', critical: true, result: 'partly', missing: ['duration'], tries: 1 },
    { instruction: 'Atorvastatin 40 mg at night.', critical: false, result: 'not asked', missing: [], tries: 0 },
  ],
  open_alerts: [],
  risk: { tier: 'high', score: 70, factors: [] },
  ready: false,
};

describe('ruleHandover', () => {
  it('lists critical gaps first with what was missing, and the actions to take', () => {
    const h = ruleHandover(base);
    expect(h.source).toBe('rule');
    expect(h.ready).toBe(false);
    expect(h.headline).toMatch(/Not ready/);
    expect(h.gaps[0]).toMatch(/^Critical, partly understood: Clopidogrel.*missing: duration/);
    expect(h.gaps[1]).toMatch(/^Not checked yet: Atorvastatin/);
    expect(h.actions.join(' ')).toMatch(/Re-explain 1 critical instruction/);
    expect(h.actions.join(' ')).toMatch(/day-3/);
  });

  it('says ready and writes the family message in their language', () => {
    const h = ruleHandover({ ...base, language: 'kn', ready: true, risk: { tier: 'low', score: 10, factors: [] }, items: [{ ...base.items[0], result: 'understood', missing: [] }] });
    expect(h.headline).toMatch(/^Family ready/);
    expect(h.gaps).toEqual([]);
    expect(h.family_message).toMatch(/[ಀ-೿]/);
  });
});
