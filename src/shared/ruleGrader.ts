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

// ---------- Day-3 red flags (keyword + negation check, runs BEFORE any AI call; OFF at the bedside) ----------
export const RED_FLAG_PHRASES: string[] = [
  // chest pain
  'chest pain', 'chest me dard', 'seene mein dard', 'seene me dard', 'sine me dard', 'seena dard',
  'सीने में दर्द', 'सीने मे दर्द', 'छाती में दर्द', 'चेस्ट पेन', 'chest pen',
  'ಎದೆ ನೋವು', 'ಎದೆನೋವು', 'ede novu',
  // breathlessness
  // ("saas" is deliberately absent: it also means mother-in-law)
  'saans', 'sans phool', 'सांस', 'साँस', 'श्वास', 'breathless', 'short of breath', 'breathing problem',
  'ಉಸಿರು', 'usiru', 'ಉಸಿರಾಟದ ತೊಂದರೆ', 'usiratada tondare',
  // fainting
  'behosh', 'behoshi', 'बेहोश', 'fainted', 'faint', 'unconscious', 'ಪ್ರಜ್ಞೆ', 'ಮೂರ್ಛೆ',
  // sweating
  'pasina', 'paseena', 'पसीना', 'पसीने', 'sweating', 'ಬೆವರು', 'bevaru',
  // swelling
  'soojan', 'sujan', 'sooja', 'सूजन', 'सूजा', 'swelling', 'swollen', 'ಊತ', 'ಬಾವು',
];

const RED_FLAG_SORTED = [...RED_FLAG_PHRASES].sort((a, b) => normalize(b).length - normalize(a).length);

const UNCERTAINTY_WORDS = [
  'pata nahi', 'malum nahi', 'maalum nahi', 'shayad', 'maybe', 'not sure', 'dont know', 'do not know',
  'पता नहीं', 'मालूम नहीं', 'शायद', 'ಗೊತ್ತಿಲ್ಲ', 'ಬಹುಶಃ',
];

// Double-negative / persistent symptom phrases: even though they contain "nahi"/"not",
// they mean the symptom is NOT stopping or NOT fine, so they MUST escalate.
const PERSISTENT_SYMPTOM_PHRASES = [
  'band nahi', 'band nahin', 'kam nahi', 'kam nahin', 'ruk nahi', 'ruk nahin',
  'theek nahi', 'thik nahi', 'sahi nahi', 'theek nahin', 'thik nahin',
  'not stopping', 'not reducing', 'not better', 'not fine', 'not gone', 'wont stop', 'will not stop', 'doesnt stop', 'did not stop',
  'नहीं रुक', 'कम नहीं', 'बंद नहीं', 'ठीक नहीं', 'सही नहीं',
  'ಕಡಿಮೆ ಆಗಿಲ್ಲ', 'ನಿಲ್ಲುತ್ತಿಲ್ಲ', 'ಸರಿ ಇಲ್ಲ',
];

const ACTIVE_ENGLISH_SYMPTOM = [
  'is happening', 'is present', 'is there', 'started', 'hurts', 'hurting', 'getting worse', 'worsening', 'is back', 'having',
];

const PRE_NEGATORS = [
  'no', 'not', 'without', 'never', 'zero', 'neither', 'nor', 'denied', 'denies', 'free of', 'absent',
  'bina', 'बिना', 'ಯಾವುದೇ',
];

const POST_NEGATORS = [
  'nahi', 'nahin', 'nai', 'kuch nahi', 'bilkul nahi', 'koi dikkat nahi', 'koi takleef nahi', 'koi pareshani nahi',
  'theek', 'thik', 'sahi', 'normal', 'accha', 'achha', 'fine', 'gone', 'absent', 'resolved', 'better', 'no more', 'stopped',
  'नहीं', 'नही', 'कुछ नहीं', 'बिल्कुल नहीं', 'कोई दिक्कत नहीं', 'कोई तकलीफ नहीं', 'कोई परेशानी नहीं',
  'ठीक', 'नॉर्मल', 'अच्छा', 'बंद हो', 'खत्म',
  'ಇಲ್ಲ', 'ಏನೂ ಇಲ್ಲ', 'ತೊಂದರೆ ಇಲ್ಲ', 'ಚೆನ್ನಾಗಿ', 'ಸರಿ', 'ನಾರ್ಮಲ್', 'ಕಡಿಮೆ',
  'illa', 'enu illa', 'tondare illa', 'chennagide', 'sari ide',
];

function splitRedFlagClauses(raw: string): string[] {
  const punctSplit = (raw ?? '')
    .split(/[.!?;,\n।|]+/)
    .map((c) => normalize(c))
    .filter(Boolean);
  const out: string[] = [];
  const contrastRe = /\s+(?:par|lekin|magar|but|however|yet|although|though|पर|लेकिन|मगर|ಆದರೆ)\s+/gu;
  for (const part of punctSplit) {
    for (const sub of part.split(contrastRe)) {
      const s = sub.trim();
      if (s) out.push(s);
    }
  }
  return out;
}

function findRedFlagMatches(normClause: string): { phrase: string; start: number; end: number }[] {
  const padded = ` ${normClause} `;
  const hits: { phrase: string; start: number; end: number }[] = [];
  for (const rawPhrase of RED_FLAG_SORTED) {
    const p = normalize(rawPhrase);
    if (!p) continue;
    let from = 0;
    while (from < padded.length) {
      const idx = padded.indexOf(` ${p}`, from);
      if (idx === -1) break;
      const start = idx + 1;
      const end = start + p.length;
      const overlaps = hits.some((h) => !(end <= h.start || start >= h.end));
      if (!overlaps) hits.push({ phrase: rawPhrase, start, end });
      from = idx + 1;
    }
  }
  return hits.sort((a, b) => a.start - b.start).map((h) => ({ phrase: h.phrase, start: Math.max(0, h.start - 1), end: Math.max(0, h.end - 1) }));
}

function hasAnyPhrase(text: string, list: string[]): boolean {
  return list.some((p) => containsPhrase(text, p));
}

function hasWholeWordSuffix(text: string, list: string[]): boolean {
  return list.some((p) => (p.includes(' ') ? containsPhrase(text, p) : containsWord(text, p) || containsPhrase(text, p)));
}

function hasWordIn(text: string, words: string[]): boolean {
  const padded = ` ${text} `;
  return words.some((w) => padded.includes(` ${normalize(w)} `));
}

function splitAtConjunction(text: string, conjWords: string[]): { before: string; matched: boolean } {
  const tokens = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    if (conjWords.includes(tokens[i])) {
      return { before: tokens.slice(0, i).join(' '), matched: true };
    }
  }
  return { before: text, matched: false };
}

const POSITIVE_PRE_VERBS = ['has', 'have', 'got', 'feels', 'feeling', 'experiencing', 'getting', 'suffering'];
const POSITIVE_FINITE_VERBS = [
  'hai', 'hain', 'tha', 'thi', 'the', 'ho', 'hota', 'hoti', 'is', 'are', 'was', 'were',
  'phool', 'aa raha', 'aa rahi', 'ho raha', 'ho rahi', 'badh',
  'है', 'हैं', 'था', 'थी', 'फूल', 'आ रहा', 'आ रही', 'हो रहा', 'हो रही',
  'ಇದೆ', 'ಆಗಿದೆ', 'ಹೆಚ್ಚಾಗುತ್ತಿದೆ',
];

function isClauseMatchNegated(
  normClause: string,
  match: { phrase: string; start: number; end: number },
  prevMatchEnd: number,
  nextMatchStart: number,
): boolean {
  // Never ignore uncertainty or persistent double-negatives anywhere in the clause.
  if (hasAnyPhrase(normClause, UNCERTAINTY_WORDS)) return false;
  if (hasAnyPhrase(normClause, PERSISTENT_SYMPTOM_PHRASES)) return false;

  const beforeLocal = normClause.slice(prevMatchEnd, match.start).trim();
  const afterLocal = normClause.slice(match.end, nextMatchStart).trim();
  const afterTail = normClause.slice(match.end).trim();

  // Check if an active positive English verb follows this symptom (e.g., "no chest pain is happening").
  if (hasAnyPhrase(afterLocal, ACTIVE_ENGLISH_SYMPTOM)) return false;

  // Split around coordinating conjunctions (aur/and) using token matching (Unicode-safe).
  const conj = splitAtConjunction(afterLocal, ['aur', 'and', 'ಮತ್ತು', 'और']);
  const immediateAfter = conj.before;

  // 1) Post-symptom negation / wellness right after this symptom (e.g., "saans theek hai", "soojan nahi hai", "ಎದೆ ನೋವು ಇಲ್ಲ").
  if (hasWholeWordSuffix(immediateAfter, POST_NEGATORS)) return true;

  // 2) Pre-symptom negation right before this symptom (within up to 4 words, e.g., "no chest pain", "without swelling").
  // Guard against "no, papa has chest pain" when ASR drops the comma.
  const wordsBeforeList = beforeLocal.split(/\s+/).filter(Boolean).slice(-4);
  const wordsBefore = wordsBeforeList.join(' ');
  const hasPosBetweenPreNeg = hasWordIn(wordsBefore, POSITIVE_PRE_VERBS) && !wordsBeforeList.includes('not');
  if (!hasPosBetweenPreNeg && hasWholeWordSuffix(wordsBefore, PRE_NEGATORS)) return true;

  // 3) Shared predicate across "X ya/or/aur Y <negator>" or "no X or/ya Y"
  const siblingAfter = splitAtConjunction(afterLocal, ['ya', 'or', 'nor', 'athava', 'athwa', 'या', 'अथवा', 'ಅಥವಾ', 'aur', 'and', 'ಮತ್ತು', 'और']);
  if (siblingAfter.matched && hasWholeWordSuffix(afterTail, POST_NEGATORS)) {
    const hasPositiveInFirst = hasWordIn(immediateAfter, POSITIVE_FINITE_VERBS) || hasAnyPhrase(immediateAfter, POSITIVE_FINITE_VERBS);
    if (!hasPositiveInFirst) return true;
  }
  const siblingBefore = splitAtConjunction(beforeLocal, ['ya', 'or', 'nor', 'athava', 'athwa', 'या', 'अथवा', 'ಅಥವಾ']);
  if (siblingBefore.matched && hasWholeWordSuffix(normClause.slice(0, match.start), PRE_NEGATORS)) {
    return true;
  }

  // 4) Hindi "na X ... na Y" ("neither X nor Y") where both clauses use "na" before the symptom.
  const naBeforeCount = (` ${normClause} `.match(/\s(?:na|न)\s/g) ?? []).length;
  const lastWordBefore = wordsBeforeList[wordsBeforeList.length - 1];
  if (naBeforeCount >= 2 && (lastWordBefore === 'na' || lastWordBefore === 'न')) return true;

  return false;
}

export interface RedFlagAnalysis {
  flag: string | null;
  negated: string[];
}

export function analyzeRedFlag(transcript: string): RedFlagAnalysis {
  const clauses = splitRedFlagClauses(transcript);
  if (clauses.length === 0) return { flag: null, negated: [] };

  const negated: string[] = [];
  for (const clause of clauses) {
    const matches = findRedFlagMatches(clause);
    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      const prevEnd = i > 0 ? matches[i - 1].end : 0;
      const nextStart = i + 1 < matches.length ? matches[i + 1].start : clause.length;
      if (isClauseMatchNegated(clause, m, prevEnd, nextStart)) {
        negated.push(m.phrase);
      } else {
        return { flag: m.phrase, negated };
      }
    }
  }
  return { flag: null, negated };
}

export function detectRedFlag(transcript: string): string | null {
  return analyzeRedFlag(transcript).flag;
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
