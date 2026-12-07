// Phase 1 grader upgrades: phonetic matching, key-element negation,
// self-stop danger on critical items, and speech-recognition alternatives.
import { describe, expect, it } from 'vitest';
import { fuzzyFind, levenshtein, skeleton, tokensMatch } from './phonetic';
import { findSelfStop, gradeRule } from './ruleGrader';
import { buildInstructions } from './seed';

const plan = buildInstructions('ramesh');
const byKey = (k: string) => plan.find((i) => i.id === `ramesh-${k}`)!;
const i1 = byKey('i1');

describe('phonetic skeleton', () => {
  it('maps Roman spelling drift and Devanagari to the same skeleton', () => {
    expect(skeleton('nashte')).toBe(skeleton('nasthe'));
    expect(skeleton('nashte')).toBe(skeleton('naste'));
    expect(skeleton('doctor')).toBe(skeleton('daktar'));
    expect(skeleton('डाक्टर')).toBe(skeleton('doctor'));
    expect(skeleton('नाश्ते')).toBe(skeleton('nashte'));
  });
  it('never fuzzy-matches short words', () => {
    expect(tokensMatch('rote', 'raat')).toBe(false);
    expect(tokensMatch('bad', 'baad')).toBe(true); // vowel-length drift only
    expect(fuzzyFind('rote ko', 'rat ko')).toBeNull();
  });
  it('levenshtein', () => {
    expect(levenshtein('dktr', 'dkt')).toBe(1);
    expect(levenshtein('abc', 'abc')).toBe(0);
  });
});

describe('rule grader — phonetic matching', () => {
  it('ASR spelling drift still understood', () => {
    expect(gradeRule(i1, 'Roz nasthe ke bad, ek saal, daktar bole tabhi band').verdict).toBe('understood');
    expect(gradeRule(i1, 'नास्ते के बाद एक साल डाक्टर बोले तभी बंद').verdict).toBe('understood');
  });
  it('does not invent elements from look-alike short words', () => {
    expect(gradeRule(byKey('i3'), 'rote ko dena hai').verdict).toBe('wrong');
  });
});

describe('rule grader — key-element negation', () => {
  it('negated element on a critical item is a contradiction → wrong', () => {
    const r = gradeRule(i1, 'not after breakfast, 12 months, doctor');
    expect(r.verdict).toBe('wrong');
    expect(r.missing).toEqual(['timing (after breakfast)']);
    expect(r.danger).toContain('(negated)');
    expect(gradeRule(byKey('i5'), 'chest pain ho toh hospital nahi jayenge').verdict).toBe('wrong');
  });
  it('negated element on a non-critical item just counts as missing', () => {
    const r = gradeRule(byKey('i4'), 'subah denge, raat ko nahi');
    expect(r.verdict).toBe('partly');
    expect(r.missing).toEqual(['night']);
  });
  it('a negator that governs a stop verb does not negate the element', () => {
    expect(gradeRule(i1, 'once a day after breakfast for twelve months we never stop it unless the doctor says so').verdict).toBe('understood');
    expect(gradeRule(byKey('i2'), 'roz dopahar ke khane ke baad ek din bhi nahi chhodna').verdict).toBe('understood');
  });
  it('correct double negative is still understood', () => {
    expect(gradeRule(i1, 'Jab tak doctor nahi bolte tab tak band nahi karenge, nashte ke baad, ek saal').verdict).toBe('understood');
  });
});

describe('rule grader — self-stop on critical items', () => {
  it('"we will stop it ourselves" is wrong even with every element present', () => {
    const r = gradeRule(i1, 'nashte ke baad ek saal, doctor ne kaha par hum khud band kar denge');
    expect(r.verdict).toBe('wrong');
    expect(r.danger).toBe('khud band');
  });
  it('forbidding self-stop is fine', () => {
    expect(gradeRule(i1, 'nashte ke baad ek saal, apne aap band mat karna, doctor bolein tabhi').verdict).toBe('understood');
    expect(findSelfStop("don't stop it ourselves")).toBeNull();
    expect(findSelfStop('खुद बंद नहीं करेंगे')).toBeNull();
    expect(findSelfStop('ठीक लगा तो खुद बंद कर देंगे')).toBeTruthy();
  });
  it('only applies to critical items', () => {
    expect(gradeRule({ ...i1, critical: false }, 'nashte ke baad ek saal doctor, phir hum khud band kar denge').verdict).toBe('understood');
  });
});

describe('rule grader — speech-recognition alternatives', () => {
  const good = 'nashte ke baad ek saal doctor bolein tabhi band';
  it('a danger phrase in any alternative makes it wrong', () => {
    const r = gradeRule(i1, good, ['nashte ke baad jab tak dard hai']);
    expect(r.verdict).toBe('wrong');
    expect(r.danger).toContain('speech alternative');
  });
  it('safe alternatives change nothing, and cannot upgrade a partly answer', () => {
    expect(gradeRule(i1, good, ['nashte ke baad ek saal doctor']).verdict).toBe('understood');
    expect(gradeRule(i1, 'nashte ke baad', [good]).verdict).toBe('partly');
  });
});
