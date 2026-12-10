import { describe, expect, it } from 'vitest';
import { consentFromAnswer, mayCall } from './consent';
import { careJourney, followUpSessions } from './journey';
import { DAY_MS } from './memory';
import { computeOutcomes } from './outcomes';
import { laceScore, patientRisk } from './risk';
import { buildInstructions, seedState } from './seed';
import type { Alert, Attempt, DoseLog, Verdict } from './types';

const T0 = Date.parse('2026-12-01T10:00:00Z');
const plan = buildInstructions('ramesh');
const ramesh = { ...seedState(new Date(T0)).patients.find((p) => p.id === 'ramesh')! };
let n = 0;
const att = (key: string, no: number, verdict: Verdict, at: number, kind: 'discharge' | 'day3' = 'discharge'): Attempt => ({
  id: `a${n++}`, patient_id: 'ramesh', instruction_id: `ramesh-${key}`, session_kind: kind, attempt_no: no, transcript: '', verdict,
  missing: [], grader_detail: '', demo: false, created_at: new Date(at).toISOString(),
});
/** bedside: blood thinner needed one re-explanation, the rest right first time */
const bedside = (): Attempt[] => [
  att('i1', 1, 'wrong', T0), att('i1', 2, 'understood', T0 + 60_000),
  ...['i2', 'i5', 'i3', 'i4', 'i6'].map((k, i) => att(k, 1, 'understood', T0 + (i + 2) * 60_000)),
];
const risk = (over: Partial<Parameters<typeof patientRisk>[0]> = {}) =>
  patientRisk({ patient: ramesh, items: plan, attempts: [], alerts: [], doses: [], questions: [], nowMs: T0, ...over });

describe('readmission risk: LACE baseline + live voice signals', () => {
  it('LACE matches the published scoring', () => {
    expect(laceScore({ los_days: 5, emergent: true, charlson: 2, ed_visits_6m: 1 })).toBe(10); // 4+3+2+1
    expect(laceScore({ los_days: 8, emergent: true, charlson: 4, ed_visits_6m: 1 })).toBe(14); // 5+3+5+1
    expect(laceScore({ los_days: 0.5, emergent: false, charlson: 0, ed_visits_6m: 9 })).toBe(4);
  });

  it('baseline only: LACE 10 → 21 points, low tier, with the reason shown', () => {
    const r = risk();
    expect(r.score).toBe(21);
    expect(r.tier).toBe('low');
    expect(r.factors[0].label).toMatch(/LACE index 10\/19 \(high\)/);
  });

  it('three days after discharge: a forgotten-by-now critical item and silence raise it to medium', () => {
    const r = risk({ attempts: bedside(), nowMs: T0 + 3 * DAY_MS });
    expect(r.factors.map((f) => f.label)).toEqual([
      'LACE index 10/19 (high)',
      'No contact with the family for 48 h',
      '1 critical instruction likely forgotten by now',
    ]);
    expect(r.tier).toBe('medium');
  });

  it('a missed blood thinner plus a danger sign makes the family the top call of the day', () => {
    const dose: DoseLog = { id: 'd', patient_id: 'ramesh', instruction_id: 'ramesh-i1', medicine: 'Clopidogrel 75 mg', slot: 'morning', date: '2026-12-02', status: 'missed', transcript: 'nahi', created_at: new Date(T0 + DAY_MS).toISOString() };
    const flag: Alert = { id: 'f', patient_id: 'ramesh', instruction_id: null, kind: 'red_flag', reason: 'saans', transcript: '', resolved: false, created_at: new Date(T0 + DAY_MS).toISOString() };
    const r = risk({ attempts: bedside(), doses: [dose], alerts: [flag], nowMs: T0 + DAY_MS + 60_000 });
    expect(r.tier).toBe('high');
    expect(r.factors[0].label).toMatch(/Danger sign/);
  });
});

describe('30-day care journey', () => {
  it('lays out every touchpoint from the plan: teach-back, spaced calls, doses, OPD, day-30 outcome', () => {
    const j = careJourney({ patient: ramesh, items: plan, attempts: bedside(), alerts: [], doses: [], nowMs: T0 + 3_600_000 });
    expect(j.map((t) => `${t.day}:${t.kind}`)).toEqual([
      '0:teachback', '1:recheck_call', '1:dose_calls', '3:recheck_call', '6:opd_reminder', '7:recheck_call', '7:opd_visit', '21:recheck_call', '30:outcome_call',
    ]);
    expect(j[0].status).toBe('done');
    expect(j.find((t) => t.id === 'recheck-1')!.detail).toMatch(/Clopidogrel/);
    expect(j.find((t) => t.id === 'opd-visit')!.title).toBe('Cardiology OPD visit · day 7');
  });

  it('a follow-up call that happened marks the next scheduled call done; a past one with no call is missed', () => {
    const a = [...bedside(), att('i1', 1, 'understood', T0 + 1.1 * DAY_MS, 'day3'), att('d1', 1, 'understood', T0 + 1.1 * DAY_MS + 60_000, 'day3')];
    expect(followUpSessions(a)).toHaveLength(1);
    const j = careJourney({ patient: ramesh, items: plan, attempts: a, alerts: [], doses: [], nowMs: T0 + 5 * DAY_MS });
    expect(j.find((t) => t.id === 'recheck-1')!.status).toBe('done');
    expect(j.find((t) => t.id === 'recheck-3')!.status).toBe('missed');
    expect(j.find((t) => t.id === 'recheck-7')!.status).toBe('upcoming');
  });
});

describe('voice consent (DPDP Act 2023)', () => {
  it('records yes / no verbatim; unclear asks again; no consent → no automated calls', () => {
    const yes = consentFromAnswer('Haan, theek hai', '2026-12-01T00:00:00Z')!;
    expect(yes).toMatchObject({ granted: true, method: 'voice', transcript: 'Haan, theek hai' });
    expect(consentFromAnswer('Nahi', 'x')!.granted).toBe(false);
    expect(consentFromAnswer('hmm', 'x')).toBeNull();
    expect(mayCall(yes)).toBe(true);
    expect(mayCall(undefined)).toBe(false);
  });
});

describe('hospital outcomes', () => {
  it('counts what happened from real events, with nurse time as a labelled estimate', () => {
    const o = computeOutcomes(seedState(new Date(T0)), T0);
    expect(o.patients).toBe(8);
    expect(o.criticalCaught).toBeGreaterThanOrEqual(1); // Sunita's family, caught before going home
    expect(o.doseChecks).toBe(10);
    expect(o.doseAdherencePct).toBe(90);
    expect(o.questionsToNurse).toBe(1);
    expect(o.consentRate).toBe(100);
    expect(o.nurseMinutesSaved).toBeGreaterThan(0);
  });
});
