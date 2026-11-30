// Deterministic rule grader — always on, no network, no AI.
// Chrome's hi-IN recognition returns Devanagari and kn-IN returns Kannada script,
// so every phrase list carries Roman + Devanagari + Kannada variants and both
// digit and word forms of numbers. Normalisation makes them comparable.

import type { AiResult, Instruction, RuleResult, Verdict } from './types';

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const KANNADA_DIGITS = '೦೧೨೩೪೫೬೭೮೯';

/** lowercase, NFC, native digits → ASCII, drop nukta, chandrabindu → anusvara, strip punctuation, collapse spaces */
export function normalize(input: string): string {
  let s = (input ?? '').normalize('NFC').toLowerCase();
  s = s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  s = s.replace(/[೦-೯]/g, (d) => String(KANNADA_DIGITS.indexOf(d)));
  s = s.replace(/़/g, ''); // nukta: ज़ → ज, so रोज़ == रोज
  s = s.replace(/ँ/g, 'ं'); // साँस → सांस
  s = s.replace(/[​-‍﻿]/g, ''); // zero-width joiners (common in Kannada output)
  s = s.replace(/[\p{P}\p{S}]+/gu, ' '); // punctuation incl. danda । and symbols
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * A phrase matches if it occurs starting at a word boundary. Matching only the
 * start lets "ತಿಂಡಿ" match "ತಿಂಡಿಯ" and "12 month" match "12 months", while
 * "saal" never fires inside an unrelated word.
 */
export function containsPhrase(normText: string, phrase: string): boolean {
  const p = normalize(phrase);
  if (!p || !normText) return false;
  const hay = ` ${normText}`;
  return hay.includes(` ${p}`);
}

export function findPhrase(normText: string, phrases: string[]): string | null {
  for (const ph of phrases) if (containsPhrase(normText, ph)) return ph;
  return null;
}

/** Whole-word match (used for short words like question words). */
export function containsWord(normText: string, word: string): boolean {
  const w = normalize(word);
  return ` ${normText} `.includes(` ${w} `);
}

export function gradeRule(instruction: Pick<Instruction, 'key_elements' | 'danger_phrases'>, transcript: string): RuleResult {
  const text = normalize(transcript);
  const allNames = instruction.key_elements.map((k) => k.name);
  if (!text) return { verdict: 'wrong', matched: [], missing: allNames, danger: null };

  const danger = findPhrase(text, instruction.danger_phrases);
  const matched: string[] = [];
  const missing: string[] = [];
  for (const el of instruction.key_elements) {
    if (findPhrase(text, el.phrases)) matched.push(el.name);
    else missing.push(el.name);
  }
  if (danger) return { verdict: 'wrong', matched, missing, danger };
  if (missing.length === 0) return { verdict: 'understood', matched, missing, danger: null };
  if (matched.length === 0) return { verdict: 'wrong', matched, missing, danger: null };
  return { verdict: 'partly', matched, missing, danger: null };
}

// ---------- Verdict merge: the stricter one wins (wrong > partly > understood) ----------
const STRICTNESS: Record<Verdict, number> = { understood: 0, partly: 1, wrong: 2 };
export function stricter(a: Verdict, b: Verdict): Verdict {
  return STRICTNESS[a] >= STRICTNESS[b] ? a : b;
}

// ---------- Day-3 red flags (keyword check, runs BEFORE any AI call; OFF at the bedside) ----------
export const RED_FLAG_PHRASES: string[] = [
  // chest pain
  'chest pain', 'chest me dard', 'seene mein dard', 'seene me dard', 'sine me dard', 'seena dard',
  'सीने में दर्द', 'सीने मे दर्द', 'छाती में दर्द', 'चेस्ट पेन', 'chest pen',
  'ಎದೆ ನೋವು', 'ಎದೆನೋವು', 'ede novu',
  // breathlessness
  // ("saas" is deliberately absent: it also means mother-in-law)
  'saans', 'sans phool', 'सांस', 'साँस', 'श्वास', 'breathless', 'short of breath', 'breathing problem',
  'ಉಸಿರು', 'usiru',
  // fainting
  'behosh', 'behoshi', 'बेहोश', 'fainted', 'faint', 'unconscious', 'ಪ್ರಜ್ಞೆ', 'ಮೂರ್ಛೆ',
  // sweating
  'pasina', 'paseena', 'पसीना', 'पसीने', 'sweating', 'ಬೆವರು', 'bevaru',
  // swelling
  'soojan', 'sujan', 'sooja', 'सूजन', 'सूजा', 'swelling', 'swollen', 'ಊತ', 'ಬಾವು',
];

export function detectRedFlag(transcript: string): string | null {
  const text = normalize(transcript);
  if (!text) return null;
  return findPhrase(text, RED_FLAG_PHRASES);
}

// ---------- Out-of-plan questions ----------
export const QUESTION_WORDS = [
  'kya', 'kyun', 'kyon', 'kaise', 'kaisa', 'can i', 'can we', 'should i', 'should we', 'what', 'why', 'how', 'is it ok',
  'क्या', 'क्यों', 'क्यूं', 'कैसे', 'ಏನು', 'ಯಾಕೆ', 'ಏಕೆ', 'ಹೇಗೆ',
];

export function isOutOfPlanQuestion(
  instruction: Pick<Instruction, 'key_elements' | 'danger_phrases'>,
  transcript: string,
): boolean {
  const text = normalize(transcript);
  if (!text) return false;
  const asks = QUESTION_WORDS.some((w) => containsWord(text, w) || (w.includes(' ') && containsPhrase(text, w)));
  if (!asks) return false;
  const anyElement = instruction.key_elements.some((el) => findPhrase(text, el.phrases));
  const anyDanger = !!findPhrase(text, instruction.danger_phrases);
  return !anyElement && !anyDanger;
}

// ---------- AI reply parsing (safety: anything unusable becomes "wrong") ----------
export const AI_MIN_CONFIDENCE = 0.7;

export function parseAiVerdict(raw: string): AiResult {
  const forcedWrong = (note: string): AiResult => ({ verdict: 'wrong', missing: '', confidence: 0, forced: true, note });
  if (!raw || typeof raw !== 'string') return forcedWrong('empty AI reply');
  let body = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const first = body.indexOf('{');
  const last = body.lastIndexOf('}');
  if (first === -1 || last <= first) return forcedWrong('AI reply was not JSON');
  body = body.slice(first, last + 1);
  let obj: any;
  try {
    obj = JSON.parse(body);
  } catch {
    return forcedWrong('AI reply was invalid JSON');
  }
  const verdict = obj?.verdict;
  const confidence = Number(obj?.confidence);
  if (verdict !== 'understood' && verdict !== 'partly' && verdict !== 'wrong') return forcedWrong('AI verdict missing/invalid');
  if (!Number.isFinite(confidence)) return forcedWrong('AI confidence missing');
  const missing = typeof obj.missing === 'string' ? obj.missing : Array.isArray(obj.missing) ? obj.missing.join(', ') : '';
  if (confidence < AI_MIN_CONFIDENCE) {
    return { verdict: 'wrong', missing, confidence, forced: true, note: `AI confidence ${confidence} < ${AI_MIN_CONFIDENCE}` };
  }
  return { verdict, missing, confidence, forced: false, note: '' };
}
