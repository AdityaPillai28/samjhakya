import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  dischargeReadiness,
  followUpCallMs,
  isDue,
  memoryFor,
  planFollowUps,
  recallAt,
  selectRechecks,
} from './memory';
import { itemsForSession, orderItems } from './engine';
import { buildInstructions } from './seed';
import type { Alert, Attempt, Verdict } from './types';

const plan = buildInstructions('ramesh');
const discharge = orderItems(plan.filter((i) => i.stage === 'discharge'));
const byKey = (k: string) => plan.find((i) => i.id === `ramesh-${k}`)!;
const T0 = Date.parse('2026-12-01T10:00:00Z');

let n = 0;
function att(key: string, attempt_no: number, verdict: Verdict, atMs: number, kind: 'discharge' | 'day3' = 'discharge'): Attempt {
  return {
    id: `a${n++}`,
    patient_id: 'ramesh',
    instruction_id: `ramesh-${key}`,
    session_kind: kind,
    attempt_no,
    transcript: '',
    verdict,
    missing: [],
    grader_detail: '',
    demo: false,
    created_at: new Date(atMs).toISOString(),
  };
}

/** Bedside session: every item first-try correct, except i1 which needed one re-explanation. */
function scenarioA(): Attempt[] {
  const out = [att('i1', 1, 'wrong', T0), att('i1', 2, 'understood', T0 + 60_000)];
  ['i2', 'i5', 'i3', 'i4', 'i6'].forEach((k, i) => out.push(att(k, 1, 'understood', T0 + (i + 2) * 60_000)));
  return out;
}

describe('memory model (half-life regression)', () => {
  it('untested and never-understood items are due now', () => {
    expect(memoryFor(byKey('i1'), []).tested).toBe(false);
    expect(isDue(memoryFor(byKey('i1'), []), T0)).toBe(true);
    const failed = [att('i1', 1, 'wrong', T0), att('i1', 2, 'wrong', T0 + 1), att('i1', 3, 'partly', T0 + 2)];
    const m = memoryFor(byKey('i1'), failed);
    expect(m.episodes).toEqual(['not_understood']);
    expect(recallAt(m, T0 + 1000)).toBe(0);
  });

  it('first-try answers are remembered longer than answers that needed a re-explanation', () => {
    const a = scenarioA();
    const weak = memoryFor(byKey('i1'), a);
    const strong = memoryFor(byKey('i2'), a);
    expect(weak.episodes).toEqual(['after_retry']);
    expect(strong.episodes).toEqual(['first_try']);
    expect(recallAt(weak, T0 + 3 * DAY_MS)).toBeLessThan(recallAt(strong, T0 + 3 * DAY_MS));
    expect(recallAt(strong, strong.lastReviewMs!)).toBeCloseTo(1);
  });

  it('a correct recall at home stretches the half-life; a lapse resets it', () => {
    const a = [...scenarioA(), att('i1', 1, 'understood', T0 + 1 * DAY_MS, 'day3')];
    expect(memoryFor(byKey('i1'), a).halfLife).toBeGreaterThan(memoryFor(byKey('i1'), scenarioA()).halfLife);
    const lapse = [...scenarioA(), att('i2', 1, 'wrong', T0 + 3 * DAY_MS, 'day3')];
    expect(memoryFor(byKey('i2'), lapse).halfLife).toBe(0);
  });
});

describe('selecting re-checks for a follow-up call', () => {
  it('day-3 call re-checks what the family is most likely to have forgotten, not a fixed item', () => {
    const a = scenarioA();
    const picked = selectRechecks(discharge, a, T0 + 3 * DAY_MS).map((i) => i.id);
    expect(picked).toEqual(['ramesh-i1']); // needed a re-explanation → weakest
  });

  it('a failed item is re-checked first, critical before non-critical, max 3', () => {
    const a = scenarioA().map((x) => (x.instruction_id === 'ramesh-i3' ? { ...x, verdict: 'wrong' as Verdict } : x));
    const picked = selectRechecks(discharge, a, T0 + 3 * DAY_MS).map((i) => i.id);
    expect(picked).toEqual(['ramesh-i1', 'ramesh-i3']);
    expect(selectRechecks(discharge, [], T0).length).toBe(3); // nothing known: cap at 3
  });

  it('safety floor: always re-checks at least one critical instruction', () => {
    const solid = discharge.map((i) => att(i.id.replace('ramesh-', ''), 1, 'understood', T0));
    const picked = selectRechecks(discharge, solid, T0 + 1 * DAY_MS);
    expect(picked).toHaveLength(1);
    expect(picked[0].critical).toBe(true);
  });

  it('itemsForSession(day3) with history = memory-based re-checks + home questions', () => {
    const items = itemsForSession(plan, 'day3', { attempts: scenarioA(), atMs: T0 + 3 * DAY_MS }).map((i) => i.id);
    expect(items).toEqual(['ramesh-i1', 'ramesh-d1', 'ramesh-d2']);
  });

  it('the home call is evaluated at day 3, or later if it happens later', () => {
    const a = scenarioA();
    expect(followUpCallMs(a, undefined, T0 + 1000)).toBe(T0 + 3 * DAY_MS);
    expect(followUpCallMs(a, undefined, T0 + 10 * DAY_MS)).toBe(T0 + 10 * DAY_MS);
  });
});

describe('projected follow-up schedule (spacing)', () => {
  it('spaces re-checks out: weak item on day 1, again day 7 and 21; solid critical items around day 7', () => {
    const calls = planFollowUps(discharge, scenarioA(), T0);
    const days = (id: string) => calls.filter((c) => c.instructionIds.includes(id)).map((c) => c.day);
    expect(days('ramesh-i1')).toEqual([1, 7, 21]);
    expect(days('ramesh-i2')).toEqual([7]);
    expect(calls.every((c) => c.instructionIds.length <= 3)).toBe(true);
  });
});

describe('discharge readiness', () => {
  it('not ready until every critical item is understood and no alert is open', () => {
    expect(dischargeReadiness(discharge, [], []).ready).toBe(false);
    expect(dischargeReadiness(discharge, scenarioA(), []).ready).toBe(true);
    const alert: Alert = {
      id: 'x', patient_id: 'ramesh', instruction_id: 'ramesh-i1', kind: 'not_understood',
      reason: 'r', transcript: '', resolved: false, created_at: new Date(T0).toISOString(),
    };
    const r = dischargeReadiness(discharge, scenarioA(), [alert]);
    expect(r.ready).toBe(false);
    expect(r.reasons[0]).toMatch(/open alert/);
  });
});
