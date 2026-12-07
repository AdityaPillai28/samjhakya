// Per-element AI replies: the verdict is computed in code, and a "correct"
// claim must quote words that are really in the transcript.
import { describe, expect, it } from 'vitest';
import { buildGradeMessages } from '../../server/aiGrader';
import { combineGrades } from './grade';
import { evidenceInTranscript, gradeRule, parseAiElements } from './ruleGrader';
import { buildInstructions } from './seed';

const plan = buildInstructions('ramesh');
const i1 = plan.find((i) => i.id === 'ramesh-i1')!;
const names = i1.key_elements.map((k) => k.name);
const T = 'roz nashte ke baad dena hai ek saal tak, doctor bolein tabhi band';
const reply = (elements: object[], extra: object = {}) => JSON.stringify({ elements, unsafe: false, missing: '', confidence: 0.9, ...extra });
const all = (status: string, evidence: string[]) => names.map((name, i) => ({ name, status, evidence: evidence[i] ?? '' }));

describe('parseAiElements', () => {
  it('all correct with real quotes → understood', () => {
    const r = parseAiElements(reply(all('correct', ['nashte ke baad', 'ek saal tak', 'doctor bolein tabhi band'])), names, T);
    expect(r.verdict).toBe('understood');
    expect(r.forced).toBe(false);
    expect(r.elements?.every((e) => e.verified)).toBe(true);
  });
  it('a quote that is not in the transcript is counted as missing', () => {
    const r = parseAiElements(reply(all('correct', ['nashte ke baad', 'barah mahine', 'doctor bolein tabhi band'])), names, T);
    expect(r.verdict).toBe('partly');
    expect(r.elements?.[1]).toMatchObject({ status: 'missing', verified: false });
    expect(r.note).toContain('unverified evidence');
  });
  it('any contradicted element, or unsafe, → wrong', () => {
    const els = all('correct', ['nashte ke baad', 'ek saal tak', 'doctor bolein tabhi band']);
    expect(parseAiElements(reply([els[0], els[1], { ...els[2], status: 'contradicted' }]), names, T).verdict).toBe('wrong');
    expect(parseAiElements(reply(els, { unsafe: true }), names, T).verdict).toBe('wrong');
  });
  it('elements the model left out count as missing; none correct → wrong', () => {
    expect(parseAiElements(reply([{ name: names[0], status: 'correct', evidence: 'nashte ke baad' }]), names, T).verdict).toBe('partly');
    expect(parseAiElements(reply([]), names, T).verdict).toBe('wrong');
  });
  it('low confidence or bad JSON → forced wrong', () => {
    const els = all('correct', ['nashte ke baad', 'ek saal tak', 'doctor bolein tabhi band']);
    expect(parseAiElements(reply(els, { confidence: 0.5 }), names, T)).toMatchObject({ verdict: 'wrong', forced: true });
    expect(parseAiElements('not json', names, T)).toMatchObject({ verdict: 'wrong', forced: true });
    expect(parseAiElements(reply(els, { confidence: 'high' }), names, T)).toMatchObject({ verdict: 'wrong', forced: true });
  });
  it('falls back to the legacy single-verdict format', () => {
    expect(parseAiElements('{"verdict":"partly","missing":"x","confidence":0.9}', names, T).verdict).toBe('partly');
  });
});

describe('evidenceInTranscript', () => {
  it('accepts phonetic drift, rejects invented words', () => {
    expect(evidenceInTranscript('nasthe ke bad', T)).toBe(true);
    expect(evidenceInTranscript('khali pet', T)).toBe(false);
    expect(evidenceInTranscript('', T)).toBe(false);
  });
});

describe('few-shot prompt', () => {
  it('every few-shot "correct" quote passes our own evidence check', () => {
    const msgs = buildGradeMessages(i1, T, 'hi');
    for (let i = 1; i + 1 < msgs.length - 1; i += 2) {
      const transcript = /"""([\s\S]*)"""/.exec(msgs[i].content)![1];
      const parsed = parseAiElements(msgs[i + 1].content, names, transcript);
      expect(parsed.elements?.every((e) => e.verified), transcript).toBe(true);
    }
  });
  it('lists every key element and the transcript last', () => {
    const msgs = buildGradeMessages(i1, T, 'hi');
    const last = msgs[msgs.length - 1].content;
    for (const n of names) expect(last).toContain(`- ${n}`);
    expect(last).toContain(T);
  });
});

describe('combineGrades with per-element AI', () => {
  it('stricter still wins and detail shows each element', () => {
    const ai = parseAiElements(reply(all('correct', ['nashte ke baad', 'ek saal tak', 'doctor bolein tabhi band'])), names, T);
    const g = combineGrades(gradeRule(i1, 'nashte ke baad ek saal'), ai, 'on');
    expect(g.verdict).toBe('partly');
    expect(g.detail).toContain('timing (after breakfast): correct');
  });
});
