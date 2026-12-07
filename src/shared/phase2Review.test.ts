// Phase 2: rule/AI disagreement is flagged for nurse review; self-consistency sampling.
import { describe, expect, it } from 'vitest';
import { SessionEngine, itemsForSession, type EngineIO } from './engine';
import { combineAiSamples, combineGrades, gradersDisagree } from './grade';
import { gradeRule } from './ruleGrader';
import { buildInstructions, seedState } from './seed';
import type { AiResult, Attempt } from './types';
import { computeValidationStats, exportValidationCsv } from './validation';

const plan = buildInstructions('ramesh');
const i1 = plan.find((i) => i.id === 'ramesh-i1')!;
const ai = (verdict: AiResult['verdict'], confidence = 0.9, forced = false): AiResult => ({ verdict, confidence, forced, missing: '', note: '' });

describe('gradersDisagree', () => {
  it('flags only disagreement about "understood"', () => {
    expect(gradersDisagree('understood', ai('partly'))).toBe(true);
    expect(gradersDisagree('partly', ai('understood'))).toBe(true);
    expect(gradersDisagree('partly', ai('wrong'))).toBe(false);
    expect(gradersDisagree('understood', ai('understood'))).toBe(false);
  });
  it('ignores missing or unusable AI replies', () => {
    expect(gradersDisagree('understood', null)).toBe(false);
    expect(gradersDisagree('understood', ai('wrong', 0, true))).toBe(false);
  });
  it('combineGrades keeps the stricter verdict but sets needsReview', () => {
    const g = combineGrades(gradeRule(i1, 'Roz nashte ke baad, ek saal, doctor bole tabhi band'), ai('partly'), 'on');
    expect(g.verdict).toBe('partly');
    expect(g.needsReview).toBe(true);
    expect(g.detail).toContain('REVIEW: graders disagree');
    expect(combineGrades(gradeRule(i1, 'Roz nashte ke baad'), null, 'off').needsReview).toBe(false);
  });
});

describe('combineAiSamples (self-consistency)', () => {
  it('strictest sample wins and confidence = agreement', () => {
    const r = combineAiSamples([ai('understood', 0.95), ai('understood', 0.95), ai('partly', 0.9)])!;
    expect(r.verdict).toBe('partly');
    expect(r.confidence).toBe(0.33);
    expect(r.note).toContain('understood×2 partly×1');
  });
  it('unanimous samples keep their confidence; failed samples are skipped', () => {
    expect(combineAiSamples([ai('understood', 0.9), null, ai('understood', 0.8)])).toMatchObject({ verdict: 'understood', confidence: 0.85 });
    expect(combineAiSamples([null, null])).toBeNull();
    expect(combineAiSamples([ai('wrong')])).toEqual(ai('wrong'));
  });
});

describe('needs_review flows into attempts, stats and CSV', () => {
  it('engine records needs_review from the grade result', async () => {
    const attempts: any[] = [];
    const io: EngineIO = {
      speak: async () => {},
      listen: async () => 'Roz nashte ke baad, ek saal, doctor bole tabhi band',
      grade: async (item, t) => combineGrades(gradeRule(item, t), ai('understood'), 'on'),
      recordAttempt: async (a) => void attempts.push(a),
      raiseAlert: async () => {},
      logQuestion: async () => {},
    };
    const items = itemsForSession(plan, 'discharge').slice(0, 1);
    await new SessionEngine({ kind: 'discharge', lang: 'hi', items }, io).run();
    expect(attempts[0]).toMatchObject({ verdict: 'understood', needs_review: false });

    const flagged: any[] = [];
    await new SessionEngine(
      { kind: 'discharge', lang: 'hi', items },
      { ...io, grade: async (item, t) => combineGrades(gradeRule(item, t), ai('partly'), 'on'), recordAttempt: async (a) => void flagged.push(a) },
    ).run();
    expect(flagged[0].needs_review).toBe(true);
  });
  it('stats count disagreements and unreviewed ones; CSV has the column', () => {
    const base: Omit<Attempt, 'id' | 'needs_review' | 'clinician_review'> = {
      patient_id: 'ramesh', instruction_id: i1.id, session_kind: 'discharge', attempt_no: 1, transcript: 't',
      verdict: 'partly', missing: [], grader_detail: '', demo: false, created_at: new Date().toISOString(),
    };
    const attempts: Attempt[] = [
      { ...base, id: 'a', needs_review: true },
      { ...base, id: 'b', needs_review: true, clinician_review: { nurse_verdict: 'understood', agrees: false, note: '', reviewed_at: base.created_at } },
      { ...base, id: 'c' },
    ];
    const s = computeValidationStats(attempts, plan);
    expect(s.disagreements).toBe(2);
    expect(s.disagreementsUnreviewed).toBe(1);
    const csv = exportValidationCsv({ ...seedState(), attempts }, 'ramesh').split('\n');
    expect(csv[0].endsWith(',graders_disagree')).toBe(true);
    expect(csv[1].endsWith(',true')).toBe(true);
    expect(csv[3].endsWith(',false')).toBe(true);
  });
});
