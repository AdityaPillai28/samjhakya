import { describe, expect, it } from 'vitest';
import { buildInstructions } from '../seed';
import { assessCabinet, identifyStrip, refillDue } from './cabinet';
import type { StripEntry } from './types';

const plan = buildInstructions('ramesh');
const meds = plan.filter((i) => i.medication).map((i) => i.medication!);
const T = Date.parse('2026-12-12T09:00:00+05:30');
const DAY = 86_400_000;
let n = 0;
const strip = (text: string, tablets = 30, daysAgo = 0): StripEntry => ({
  id: `s${n++}`, ...identifyStrip({ text }, meds), tablets, added_at: new Date(T - daysAgo * DAY + n).toISOString(), source: 'ocr',
});
const look = (...s: StripEntry[]) => assessCabinet(s, plan, T + 1000);
const status = (...s: StripEntry[]) => look(...s).strips.map((x) => `${x.brand}:${x.status}`);

describe('medicine cabinet', () => {
  it('a different brand of the plan medicine is fine, and says so', () => {
    const v = look(strip('DEPLATT 75 Clopidogrel Tablets IP 75 mg'));
    expect(v.strips[0]).toMatchObject({ status: 'on_plan', brand: 'Deplatt', instruction_ids: ['ramesh-i1'] });
    expect(v.strips[0].note).toContain('same medicine');
  });
  it('Clopilet and Deplatt together: one medicine, two brands, double dose', () => {
    expect(status(strip('Clopilet 75 mg'), strip('Deplatt 75 mg'))).toEqual(['Clopilet:on_plan', 'Deplatt:duplicate']);
  });
  it('a second strip of the same brand is just more stock', () => {
    expect(status(strip('Clopilet 75 mg'), strip('Clopilet 75 mg'))).toEqual(['Clopilet:on_plan', 'Clopilet:on_plan']);
  });
  it('Ecosprin-AV next to Ecosprin and Atorva doubles both, whichever came first', () => {
    const all = [strip('Ecosprin 75 mg'), strip('Atorva 40 mg'), strip('ECOSPRIN-AV 75/40')];
    for (const order of [all, [all[2], all[0], all[1]].map((s, i) => ({ ...s, added_at: new Date(T + i).toISOString() }))]) {
      const av = look(...order).strips.find((s) => s.brand === 'Ecosprin AV')!;
      expect(av).toMatchObject({ status: 'duplicate', overlap: ['aspirin', 'atorvastatin'] });
      expect(look(...order).strips.filter((s) => s.status === 'on_plan')).toHaveLength(2);
    }
  });
  it('Ecosprin-AV alone still goes to the pharmacist, and nothing it holds is "missing"', () => {
    const v = look(strip('Ecosprin AV 75'));
    expect(v.strips[0].status).toBe('not_on_plan');
    expect(v.missing.map((m) => m.medicine)).toEqual(['Clopidogrel', 'Metoprolol']);
  });
  it('metoprolol 50 is not the plan\'s 25', () => {
    expect(look(strip('Metolar 50 mg')).strips[0]).toMatchObject({ status: 'wrong_strength', note: 'The strip says 50 mg. The plan says 25 mg.' });
    expect(look(strip('Metolar 25 mg')).strips[0].status).toBe('on_plan');
  });
  it('someone else\'s medicine, and a blurry photo', () => {
    expect(status(strip('Glycomet 500 mg'), strip('~~ || --'))).toEqual(['Glycomet:not_on_plan', ':unreadable']);
  });
  it('nothing it writes tells a family to stop or throw a medicine away', () => {
    const v = look(strip('Clopilet 75'), strip('Deplatt 75'), strip('Ecosprin AV'), strip('Atorva 40'), strip('Metolar 50 mg'), strip('Glycomet'), strip(''));
    for (const s of v.strips) expect(s.note).not.toMatch(/\b(stop|throw|discard)\b/i);
  });
});

describe('when it runs out', () => {
  const left = (v: ReturnType<typeof look>, m: string) => v.runs_out.find((r) => r.medicine === m);
  it('metoprolol is twice a day, clopidogrel once', () => {
    const v = look(strip('Metolar 25 mg', 10), strip('Clopilet 75 mg', 10));
    expect(left(v, 'Metoprolol')).toMatchObject({ per_day: 2, days_left: 5, date: '2026-12-17' });
    expect(left(v, 'Clopidogrel')).toMatchObject({ per_day: 1, days_left: 10 });
  });
  it('counts down by itself, and two brands are one stock', () => {
    expect(left(look(strip('Clopilet 75', 10, 7)), 'Clopidogrel')).toMatchObject({ tablets_left: 3, days_left: 3 });
    expect(left(look(strip('Clopilet 75', 10), strip('Deplatt 75', 5)), 'Clopidogrel')!.tablets_left).toBe(15);
    expect(left(look(strip('Clopilet 75', 5, 40)), 'Clopidogrel')!.tablets_left).toBe(0);
  });
  it('a refill is due at three days, not four; a wrong-strength strip is not counted as stock', () => {
    expect(refillDue(look(strip('Clopilet 75', 4)))).toHaveLength(0);
    expect(refillDue(look(strip('Clopilet 75', 3)))).toHaveLength(1);
    expect(look(strip('Metolar 50 mg', 30)).runs_out).toHaveLength(0);
  });
});
