import { describe, expect, it } from 'vitest';
import { detectRedFlag, gradeRule } from './ruleGrader';
import { buildInstructions, seedState } from './seed';
import type { Attempt, Verdict } from './types';
import { computeValidationStats, exportValidationCsv } from './validation';

const plan = buildInstructions('ramesh');
const byKey = (k: string) => plan.find((i) => i.id === `ramesh-${k}`)!;

interface GoldCase {
  label: string;
  key: string;
  transcript: string;
  gold: Verdict;
}

// Curated multilingual teach-back benchmark against clinician-expected verdicts.
const GOLD_BENCHMARK: GoldCase[] = [
  { label: 'Clopidogrel HI full', key: 'i1', transcript: 'Roz nashte ke baad ek saal tak, sirf doctor bolein tabhi band', gold: 'understood' },
  { label: 'Clopidogrel Devanagari full', key: 'i1', transcript: 'रोज़ नाश्ते के बाद बारह महीने डॉक्टर बोलें तभी बंद', gold: 'understood' },
  { label: 'Clopidogrel KN full', key: 'i1', transcript: 'ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ 12 ತಿಂಗಳು ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸುತ್ತೇವೆ', gold: 'understood' },
  { label: 'Clopidogrel EN full', key: 'i1', transcript: 'Every day after breakfast for 12 months, stop only if doctor tells us', gold: 'understood' },
  { label: 'Clopidogrel missing stop rule', key: 'i1', transcript: 'Nashte ke baad ek saal denge', gold: 'partly' },
  { label: 'Clopidogrel dangerous stop on pain', key: 'i1', transcript: 'Jab tak chest pain hai tab tak denge', gold: 'wrong' },
  { label: 'Clopidogrel unsafe even with full elements', key: 'i1', transcript: 'Nashte ke baad ek saal doctor par theek lage toh band', gold: 'wrong' },
  { label: 'Aspirin HI full', key: 'i2', transcript: 'Aspirin roz dopahar ke khane ke baad', gold: 'understood' },
  { label: 'Aspirin Devanagari full', key: 'i2', transcript: 'रोज दोपहर के खाने के बाद देंगे', gold: 'understood' },
  { label: 'Aspirin danger empty stomach', key: 'i2', transcript: 'Subah khali pet roz denge', gold: 'wrong' },
  { label: 'Atorvastatin HI night', key: 'i3', transcript: 'Raat ko sone se pehle leni hai', gold: 'understood' },
  { label: 'Atorvastatin KN night', key: 'i3', transcript: 'ಪ್ರತಿದಿನ ರಾತ್ರಿ ಕೊಡುತ್ತೇವೆ', gold: 'understood' },
  { label: 'Metoprolol HI morning+night', key: 'i4', transcript: 'Subah aur raat dono time deni hai', gold: 'understood' },
  { label: 'Metoprolol dangerous once only', key: 'i4', transcript: 'Sirf ek baar subah denge', gold: 'wrong' },
  { label: 'Emergency 108 HI full', key: 'i5', transcript: 'Seene mein dard ya saans phoole toh 108 par call karke hospital aayenge', gold: 'understood' },
  { label: 'Emergency 108 KN full', key: 'i5', transcript: 'ಎದೆ ನೋವು ಬಂದರೆ ತಕ್ಷಣ 108 ಆಂಬುಲೆನ್ಸ್ ಕರೆ ಮಾಡಿ ಆಸ್ಪತ್ರೆಗೆ ಬರುತ್ತೇವೆ', gold: 'understood' },
  { label: 'Emergency wait till morning (wrong)', key: 'i5', transcript: 'Seene mein dard ho toh ghar par rukenge kal subah aayenge', gold: 'wrong' },
  { label: 'OPD 7 days HI full', key: 'i6', transcript: 'Saat din baad cardiology OPD mein dikhane aana hai', gold: 'understood' },
  { label: 'OPD missing location', key: 'i6', transcript: '7 din baad aana hai', gold: 'partly' },
  { label: 'Day3 negated check OK', key: 'd2', transcript: 'Nahi, saans bilkul theek hai, koi soojan nahi hai', gold: 'understood' },
];

describe('clinical validation benchmark & concordance metrics', () => {
  it('achieves 0 critical false-passes and high concordance on 20-case multilingual benchmark', () => {
    const simulatedAttempts: Attempt[] = GOLD_BENCHMARK.map((c, idx) => {
      const ins = byKey(c.key);
      const r = gradeRule(ins, c.transcript);
      return {
        id: `bench-${idx}`,
        patient_id: 'ramesh',
        instruction_id: ins.id,
        session_kind: ins.stage,
        attempt_no: 1,
        transcript: c.transcript,
        verdict: r.verdict,
        missing: r.missing,
        grader_detail: 'benchmark',
        demo: false,
        created_at: new Date().toISOString(),
        clinician_review: {
          nurse_verdict: c.gold,
          agrees: r.verdict === c.gold,
          note: c.label,
          reviewed_at: new Date().toISOString(),
        },
      };
    });

    const stats = computeValidationStats(simulatedAttempts, plan);
    expect(stats.criticalFalsePasses).toBe(0);
    expect(stats.agreementRate).toBe(100);
    expect(detectRedFlag('Nahi, saans bilkul theek hai, koi soojan nahi hai')).toBeNull();
    expect(detectRedFlag('Papa ko bahut pasina aur seene mein dard ho raha hai')).toBeTruthy();
  });

  it('tracks clinician overrides and exports RFC-4180 CSV cleanly', () => {
    const state = seedState();
    state.attempts[0].clinician_review = {
      nurse_verdict: 'partly',
      agrees: false,
      note: 'Caregiver said "full year" without mentioning 12 months',
      reviewed_at: '2026-11-30T12:00:00.000Z',
    };
    const stats = computeValidationStats(state.attempts, state.instructions);
    expect(stats.reviewedCount).toBe(1);
    expect(stats.criticalFalsePasses).toBe(1);
    expect(stats.agreementRate).toBe(0);

    const csv = exportValidationCsv(state, 'joseph');
    const lines = csv.split('\n');
    expect(lines[0]).toContain('nurse_verdict,agrees,nurse_note');
    expect(lines[1]).toContain('"Caregiver said ""full year"" without mentioning 12 months"');
  });
});
