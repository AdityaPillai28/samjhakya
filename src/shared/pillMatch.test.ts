import { describe, expect, it } from 'vitest';
import { matchStrip, nameOnStrip, normalizeStrip, strengthsOnStrip } from './pillMatch';
import { buildInstructions } from './seed';
import type { Medication } from './types';

const plan = buildInstructions('t');
const med = (key: string) => plan.find((i) => i.template_key === key)!.medication!;
const CLOPI = med('i1');
const ASPIRIN = med('i2');
const STATIN = med('i3');
const METO = med('i4');
const PLAN: Medication[] = [CLOPI, ASPIRIN, STATIN, METO];

describe('pill strip matching', () => {
  it('matches generic and brand names, including OCR spelling errors', () => {
    expect(matchStrip({ text: 'Clopidogrel Tablets IP 75 mg' }, CLOPI, PLAN).status).toBe('match');
    expect(matchStrip({ text: 'CLOPILET 75' }, CLOPI, PLAN).status).toBe('match');
    expect(matchStrip({ text: 'Cl0pilet 75 mg' }, CLOPI, PLAN).status).toBe('match');
    expect(matchStrip({ text: 'clopilet75' }, CLOPI, PLAN).matched).toBe('Clopilet');
    expect(matchStrip({ text: 'Ecospr1n 75' }, ASPIRIN, PLAN).status).toBe('match');
    expect(matchStrip({ text: 'Atorvastatn Calcium Tablets' }, STATIN, PLAN).status).toBe('match');
    expect(matchStrip({ text: 'Met XL 25' }, METO, PLAN).status).toBe('match');
    expect(matchStrip({ text: 'METXL 25' }, METO, PLAN).status).toBe('match');
  });

  it('names the other plan medicine when the wrong strip is shown', () => {
    const r = matchStrip({ text: 'ATORVA 40 Atorvastatin Tablets IP' }, CLOPI, PLAN);
    expect(r.status).toBe('mismatch');
    expect(r.other_drug).toContain('atorvastatin');
  });

  it('flags medicines outside the plan, and unknown names from the vision reader', () => {
    expect(matchStrip({ text: 'Pantocid 40 Pantoprazole' }, CLOPI, PLAN).status).toBe('mismatch');
    const r = matchStrip({ text: 'Xyzol 10', drug_names: ['xyzolamide'] }, CLOPI, PLAN);
    expect(r.status).toBe('mismatch');
    expect(r.other_drug).toBe('xyzolamide');
  });

  it('does not read a combination strip as the single medicine (Ecosprin vs Ecosprin-AV)', () => {
    const av = matchStrip({ text: 'ECOSPRIN-AV 75/10' }, ASPIRIN, PLAN);
    expect(av.status).toBe('combination');
    expect(av.other_drug).toContain('atorvastatin');
    expect(matchStrip({ text: 'ECOSPRIN-AV 75/10' }, CLOPI, PLAN).status).toBe('mismatch');
    expect(matchStrip({ text: 'ECOSPRIN 75' }, ASPIRIN, PLAN).status).toBe('match');
  });

  it('never fails the family on text it cannot read', () => {
    expect(matchStrip({ text: '' }, CLOPI, PLAN).status).toBe('unreadable');
    expect(matchStrip({ text: 'Batch No B2345 Mfd 03/2026 Exp 02/2028' }, CLOPI, PLAN).status).toBe('unreadable');
  });

  it('flags a strength that differs from the plan', () => {
    const r = matchStrip({ text: 'Clopidogrel 150 mg' }, CLOPI, PLAN);
    expect(r.status).toBe('match');
    expect(r.strength_mismatch).toBe(true);
    expect(matchStrip({ text: 'Clopidogrel 75 mg' }, CLOPI, PLAN).strength_mismatch).toBe(false);
  });

  it('short brand names never match fuzzily', () => {
    expect(nameOnStrip(normalizeStrip('Pain relief'), 'Pan')).toBe(false);
    expect(nameOnStrip(normalizeStrip('Warp 5'), 'Warf')).toBe(false);
    expect(strengthsOnStrip(normalizeStrip('Atorva 40mg / 10 mg'))).toEqual([40, 10]);
  });
});
