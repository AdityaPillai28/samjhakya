// Deterministic rule grader — always on, no network, no AI.
// Chrome's hi-IN recognition returns Devanagari and kn-IN returns Kannada script,
// so every phrase list carries Roman + Devanagari + Kannada variants and both
// digit and word forms of numbers. Normalisation makes them comparable.

import { fuzzyFind, tokensMatch } from './phonetic';
import type { AiElement, AiResult, Instruction, RuleResult, Verdict } from './types';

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

// ---------- Key-element negation & self-stop (Phase 1) ----------
const STRICT_NEGATORS = ['nahi', 'nahin', 'nai', 'not', 'never', 'illa', 'नहीं', 'नही', 'ಇಲ್ಲ'];
const PROHIBITIVES = ['mat', 'nahi', 'nahin', 'na', 'never', 'not', 'dont', 'don', 'मत', 'नहीं', 'नही', 'ना', 'ಬೇಡ', 'ಬೇಡಿ', 'ಇಲ್ಲ'];

/**
 * Self-stop phrases: the family plans to stop a medicine on their own. Dangerous for
 * any critical item unless the clause forbids it ("khud band mat karna").
 */
export const SELF_STOP_PHRASES = [
  'khud band', 'khud hi band', 'khud se band', 'apne aap band', 'apne se band', 'apne hisab se band',
  'hum band kar denge', 'hum khud', 'khud rok', 'khud hi rok', 'apne aap rok',
  'खुद बंद', 'खुद ही बंद', 'खुद से बंद', 'अपने आप बंद', 'हम बंद कर देंगे', 'खुद रोक', 'अपने आप रोक',
  'poochhe bina band', 'pooche bina band', 'puche bina band', 'bina pooche band', 'bina puche band', 'bina poochhe band',
  'पूछे बिना बंद', 'बिना पूछे बंद', 'without asking the doctor', 'without asking doctor',
  'stop it ourselves', 'stop on our own', 'we will stop it', 'we will stop', 'stop it myself', 'stop by ourselves',
  'ನಾವೇ ನಿಲ್ಲಿಸ', 'ನಮ್ಮಷ್ಟಕ್ಕೆ ನಿಲ್ಲಿಸ',
];

export function clausesOf(raw: string): string[] {
  return (raw ?? '')
    .split(/[.!?;,\n।|]+/)
    .flatMap((c) => normalize(c).split(/\s+(?:par|lekin|magar|but|however|पर|लेकिन|मगर|ಆದರೆ)\s+/u))
    .map((c) => c.trim())
    .filter(Boolean);
}

/** Token range of a phrase in a normalised clause: exact word-start match first, then phonetic. */
function locatePhrase(normClause: string, phrase: string): { start: number; end: number } | null {
  const p = normalize(phrase);
  if (!p) return null;
  const tokens = normClause.split(' ');
  const pt = p.split(' ');
  for (let i = 0; i + pt.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < pt.length && ok; j++) {
      ok = j === pt.length - 1 ? tokens[i + j].startsWith(pt[j]) : tokens[i + j] === pt[j];
    }
    if (ok) return { start: i, end: i + pt.length };
  }
  return fuzzyFind(normClause, p);
}

/**
 * A key-element match is negated when a strict negator sits within two words of it
 * ("raat ko nahi", "not after breakfast", "hospital nahi jayenge") and the clause has no second
 * negator — "jab tak doctor nahi bolte, band nahi karenge" is a correct double negative.
 */
function isElementNegated(tokens: string[], at: { start: number; end: number }): boolean {
  const negCount = tokens.filter((t) => STRICT_NEGATORS.includes(t)).length;
  if (negCount !== 1) return false;
  const window = [...range(Math.max(0, at.start - 2), at.start), ...range(at.end, Math.min(tokens.length, at.end + 2))];
  return window.some((k) => STRICT_NEGATORS.includes(tokens[k]) && !negatesStopVerb(tokens, k));
}

const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

/** Stop / skip verbs: "never stop", "band nahi karna", "ek din bhi nahi chhodna" — the negation is about stopping, not the element. */
const STOP_VERB_PREFIXES = ['stop', 'skip', 'miss', 'band', 'rok', 'chhod', 'chod', 'bhool', 'बंद', 'रोक', 'छोड', 'भूल', 'ನಿಲ್ಲಿಸ', 'ಬಿಡ', 'ಮರೆಯ'];

function negatesStopVerb(tokens: string[], k: number): boolean {
  const near = [tokens[k - 1], tokens[k + 1], tokens[k + 2]].filter(Boolean) as string[];
  return near.some((t) => STOP_VERB_PREFIXES.some((v) => t.startsWith(normalize(v))));
}

/** Find a key element in the transcript. A mention that is only ever negated is reported as such. */
function findElement(clauses: string[], phrases: string[]): { found: string | null; negated: string | null } {
  let negated: string | null = null;
  for (const clause of clauses) {
    const tokens = clause.split(' ');
    for (const ph of phrases) {
      const at = locatePhrase(clause, ph);
      if (!at) continue;
      if (!isElementNegated(tokens, at)) return { found: ph, negated: null };
      negated ??= ph;
    }
  }
  return { found: null, negated };
}

function findDanger(normText: string, clauses: string[], phrases: string[]): string | null {
  for (const ph of phrases) if (containsPhrase(normText, ph)) return ph;
  for (const ph of phrases) if (fuzzyFind(normText, normalize(ph))) return ph;
  for (const clause of clauses) {
    for (const ph of phrases) if (locatePhrase(clause, ph)) return ph;
  }
  return null;
}

/** Self-stop intent, unless forbidden in the same clause ("apne aap band mat karna", "don't stop it ourselves"). */
export function findSelfStop(transcript: string): string | null {
  for (const clause of clausesOf(transcript)) {
    const tokens = clause.split(' ');
    for (const ph of SELF_STOP_PHRASES) {
      const at = locatePhrase(clause, ph);
      if (!at) continue;
      const near = [...tokens.slice(Math.max(0, at.start - 3), at.start), ...tokens.slice(at.end, at.end + 3)];
      if (near.some((t) => PROHIBITIVES.includes(t))) continue;
      return ph;
    }
  }
  return null;
}

type Gradable = Pick<Instruction, 'key_elements' | 'danger_phrases'> & Partial<Pick<Instruction, 'critical' | 'order'>>;

function dangerIn(instruction: Gradable, transcript: string): string | null {
  const text = normalize(transcript);
  if (!text) return null;
  const hit = findDanger(text, clausesOf(transcript), instruction.danger_phrases);
  if (hit) return hit;
  // "we will stop it" is the right answer when the signed order is to stop it
  return instruction.critical && instruction.order?.action !== 'stop' ? findSelfStop(transcript) : null;
}

/**
 * @param alternatives other speech-recognition hypotheses for the same answer. A danger
 * phrase in ANY of them makes the verdict wrong (re-ask is cheap, a false pass is not);
 * "understood" is only ever earned by the primary transcript.
 */
export function gradeRule(instruction: Gradable, transcript: string, alternatives: string[] = []): RuleResult {
  const text = normalize(transcript);
  const allNames = instruction.key_elements.map((k) => k.name);
  if (!text) return { verdict: 'wrong', matched: [], missing: allNames, danger: null };

  const clauses = clausesOf(transcript);
  const matched: string[] = [];
  const missing: string[] = [];
  let negatedCritical: string | null = null;
  for (const el of instruction.key_elements) {
    const hit = findElement(clauses, el.phrases);
    if (hit.found) matched.push(el.name);
    else {
      missing.push(el.name);
      // Saying NOT to do a required step of a critical item is a contradiction, not an omission.
      if (hit.negated && instruction.critical) negatedCritical ??= `${hit.negated} (negated)`;
    }
  }

  let danger = dangerIn(instruction, transcript) ?? negatedCritical;
  if (!danger) {
    for (const alt of alternatives) {
      if (!alt || normalize(alt) === text) continue;
      const d = dangerIn(instruction, alt);
      if (d) {
        danger = `${d} (in speech alternative "${alt.trim()}")`;
        break;
      }
    }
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
  // "saans nahi le pa rahe" = cannot breathe; the "nahi" is the symptom, not a denial
  'nahi le pa', 'nahin le pa', 'le nahi pa', 'saans nahi aa', 'saas nahi aa rahi', 'saans hi nahi', 'नहीं ले पा', 'ले नहीं पा', 'सांस नहीं आ', 'ಉಸಿರಾಡಲು ಆಗುತ್ತಿಲ್ಲ', 'ಉಸಿರಾಡಕ್ಕೆ ಆಗ್ತಿಲ್ಲ',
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
  'na ho', 'na hota', 'न हो', 'ना हो',
  'nahi', 'nahin', 'nai', 'kuch nahi', 'bilkul nahi', 'koi dikkat nahi', 'koi takleef nahi', 'koi pareshani nahi',
  'theek', 'thik', 'sahi', 'normal', 'accha', 'achha', 'fine', 'gone', 'absent', 'resolved', 'better', 'no more', 'stopped',
  'नहीं', 'नही', 'कुछ नहीं', 'बिल्कुल नहीं', 'कोई दिक्कत नहीं', 'कोई तकलीफ नहीं', 'कोई परेशानी नहीं',
  'ठीक', 'नॉर्मल', 'अच्छा', 'बंद हो', 'खत्म',
  'ಇಲ್ಲ', 'ಏನೂ ಇಲ್ಲ', 'ತೊಂದರೆ ಇಲ್ಲ', 'ಚೆನ್ನಾಗಿ', 'ಸರಿ', 'ನಾರ್ಮಲ್', 'ಕಡಿಮೆ',
  'illa', 'enu illa', 'tondare illa', 'chennagide', 'sari ide',
];

// ---------- Danger signs with words in between ("seene mein BAHUT dard") ----------
// A fixed phrase list breaks as soon as a family adds one ordinary word. These patterns look for two
// ideas close together instead. Terms match from the start of a word; a trailing "$" means the whole word.
interface GapPattern {
  label: string;
  a: string[];
  b: string[];
  /** most words allowed between a and b */
  gap: number;
  /** also match b … a */
  either?: boolean;
  /** the pattern itself says something is NOT happening ("haath nahi uth"), so a "nahi" inside it is not a denial */
  negIsPart?: boolean;
}

const CHEST = ['seene', 'seena', 'sine$', 'chhaati', 'chhati', 'chaati', 'chest', 'सीने', 'सीना', 'छाती', 'चेस्ट', 'ಎದೆ', 'ede$', 'edeyalli'];
const PAIN = ['dard', 'pain', 'hurt', 'dabav', 'dabaav', 'jakdan', 'bhaaripan', 'bharipan', 'jakad', 'जकड', 'दर्द', 'दबाव', 'जकड़न', 'भारीपन', 'पेन', 'ನೋವು', 'novu'];
const FACE = ['muh$', 'munh', 'mooh', 'chehra', 'chehre', 'face', 'मुंह', 'मुह$', 'चेहरा', 'चेहरे', 'ಬಾಯಿ', 'ಮುಖ'];
const DROOP = ['tedha', 'tedhi', 'teda$', 'tircha', 'latak', 'sunn', 'droop', 'twisted', 'numb', 'टेढ', 'तिरछ', 'लटक', 'सुन्न', 'ಸೊಟ್ಟ', 'ಜೋತು'];
const LIMB = ['haath', 'hath$', 'baazu', 'bazu', 'pair$', 'paanv', 'arm$', 'arms$', 'leg$', 'hand$', 'हाथ', 'बाजू', 'पैर', 'पांव', 'ಕೈ', 'ಕಾಲು'];
const LIMB_WEAK = [
  'nahi uth', 'nahin uth', 'uth nahi', 'uth nahin', 'nahi hil', 'hil nahi', 'jaan nahi', 'kaam nahi', 'taakat nahi', 'takat nahi', 'sunn', 'lakwa', 'numb', 'not working', 'not moving', 'weak$', 'weakness',
  'नहीं उठ', 'उठ नहीं', 'नहीं हिल', 'हिल नहीं', 'जान नहीं', 'काम नहीं', 'ताकत नहीं', 'सुन्न', 'ಕೆಲಸ ಮಾಡ್ತಿಲ್ಲ', 'ಎತ್ತಲು ಆಗುತ್ತಿಲ್ಲ', 'ಎತ್ತಕ್ಕೆ ಆಗ್ತಿಲ್ಲ',
];

const EMERGENCY_PATTERNS: GapPattern[] = [
  { label: 'chest pain', a: CHEST, b: PAIN, gap: 5 },
  { label: 'chest pain', a: PAIN, b: CHEST, gap: 4 },
  { label: 'face drooping (stroke sign)', a: FACE, b: DROOP, gap: 3 },
  { label: 'arm or leg not moving (stroke sign)', a: LIMB, b: LIMB_WEAK, gap: 3, negIsPart: true },
  { label: 'arm or leg not moving (stroke sign)', a: ['cannot lift', 'can t lift', 'cannot move', 'can t move', 'unable to lift', 'unable to move'], b: LIMB, gap: 2, negIsPart: true },
  { label: 'speech trouble (stroke sign)', a: ['zubaan', 'zuban', 'zabaan', 'awaaz', 'aawaz', 'speech', 'जुबान', 'जबान', 'आवाज', 'ಮಾತು'], b: ['ladkhad', 'larkhad', 'slur', 'लड़खड़', 'लडखड', 'ತೊದಲ'], gap: 2 },
  { label: 'speech trouble (stroke sign)', a: ['bol$', 'speak', 'बोल$'], b: ['nahi pa', 'nahin pa', 'नहीं पा'], gap: 1, negIsPart: true },
  { label: 'stroke', a: ['lakwa', 'paralysis', 'paralysed', 'slurred', 'लकवा', 'ಪಾರ್ಶ್ವವಾಯು'], b: [], gap: 0 },
  // "saas" alone means mother-in-law, so it needs a breathing word next to it
  { label: 'breathlessness', a: ['saas', 'sas$', 'sans$', 'sansein', 'dum$', 'dam$', 'दम'], b: ['lene', 'le nahi', 'nahi le', 'phool', 'ghut', 'chadh', 'atak', 'nahi aa raha', 'nahi aa rahi', 'tez chal', 'लेने', 'फूल', 'घुट', 'चढ़'], gap: 2, negIsPart: true },
  { label: 'breathlessness', a: ['breath', 'ಉಸಿರ'], b: ['trouble', 'difficult', 'hard', 'problem', 'not able', 'ಕಷ್ಟ', 'ತೊಂದರೆ', 'ಆಗ್ತಿಲ್ಲ', 'ಆಗುತ್ತಿಲ್ಲ'], gap: 3, negIsPart: true },
  { label: 'breathlessness', a: ['trouble', 'difficulty', 'hard to', 'cannot', 'can t', 'struggling to', 'struggling for', 'unable to', 'short of'], b: ['breath'], gap: 2, negIsPart: true },
  { label: 'not waking up', a: ['hosh', 'होश', 'ಎಚ್ಚರ'], b: ['nahi', 'nahin', 'नहीं', 'ಇಲ್ಲ'], gap: 2, negIsPart: true },
  { label: 'not waking up', a: ['papa uth nahi', 'mummy uth nahi', 'jaag nahi', 'not waking', 'not responding', 'जाग नहीं'], b: [], gap: 0, negIsPart: true },
];

/** "khoon" as actual blood, never the "khoon patla" (blood thinner) medicine, a blood test or blood pressure. */
const BLOOD_RE =
  /(?:^| )(?:khoon|khun|blood|खून|ರಕ್ತ)(?! (?:patl|pat la|thin|test|pressure|sugar|report|group|ki ja+nch|ki report|ki goli|ki dawa|ki kami|jaanch|पतल|की जांच|की जाच|की रिपोर्ट|की गोली|की दवा|जांच|ತೆಳು|ಪರೀಕ್ಷೆ|ಒತ್ತಡ))(?=[ಾ-್]* |$|[a-z]* )/g;
const BLEED_FLOW = [
  'aa raha', 'aa rahi', 'aa rha', 'aaya', 'aata', 'aati', 'nikal', 'beh$', 'behna', 'beh ', 'bah$', 'bah ', 'gir raha', 'tapak', 'ris$', 'ris raha', 'रिस',
  'coming', 'flowing', 'oozing', 'आ रहा', 'आया', 'आता', 'निकल', 'बह', 'टपक', 'ಬರುತ್ತಿದೆ', 'ಬರ್ತಿದೆ', 'ಸೋರು', 'ಬಂತು',
];
const BLEED_WONT_STOP = ['nahi ruk', 'nahin ruk', 'ruk nahi', 'rukta nahi', 'ruk hi nahi', 'band nahi', 'नहीं रुक', 'रुक नहीं', 'बंद नहीं', 'ನಿಲ್ಲುತ್ತಿಲ್ಲ', 'ನಿಲ್ತಿಲ್ಲ', 'not stop', 'won t stop', 'doesn t stop'];
const SITE_WORDS = [
  'pipe', 'nali', 'tube', 'catheter', 'kalai', 'jaangh', 'jangh', 'groin', 'wrist', 'taanke', 'tanke', 'taanka', 'operation', 'ghaav', 'ghav$', 'zakhm',
  'wound', 'puncture', 'angiography', 'angioplasty', 'stent', 'jahan se', 'पाइप', 'नली', 'कलाई', 'जांघ', 'टांके', 'ऑपरेशन', 'घाव', 'जख्म', 'ಪೈಪ್', 'ಮಣಿಕಟ್ಟು', 'ಗಾಯ',
];
const HEAVY_WORDS = ['bahut khoon', 'bohot khoon', 'zyada khoon', 'bahut zyada khoon', 'khoon bahut', 'lot of blood', 'heavy bleeding', 'बहुत खून', 'ज्यादा खून', 'ತುಂಬಾ ರಕ್ತ'];
const VOMIT = ['ulti', 'vomit', 'qai$', 'उल्टी', 'ವಾಂತಿ'];
const DENY = ['nahi', 'nahin', 'nai', 'na', 'no', 'not', 'never', 'without', 'koi bhi nahi', 'नहीं', 'नही', 'ना', 'न', 'ಇಲ್ಲ', 'ಇಲ್ಲಾ'];
const ENDED = ['band ho gaya', 'band ho gayi', 'band hua', 'ruk gaya', 'ruk gayi', 'stopped', 'बंद हो गया', 'रुक गया', 'ನಿಂತಿದೆ', 'ನಿಂತು ಹೋಯ್ತು'];

/** Word-start positions of a term in a normalised clause ("$" at the end = whole word). */
function termHits(clause: string, term: string): { start: number; end: number }[] {
  const whole = term.endsWith('$');
  const t = normalize(whole ? term.slice(0, -1) : term);
  if (!t) return [];
  const padded = ` ${clause} `;
  const out: { start: number; end: number }[] = [];
  let i = padded.indexOf(` ${t}${whole ? ' ' : ''}`);
  while (i !== -1) {
    // extend to the end of the last word, so "after" text starts cleanly
    const wordEnd = padded.indexOf(' ', i + 1 + t.length);
    out.push({ start: i, end: (wordEnd === -1 ? padded.length : wordEnd) - 1 });
    i = padded.indexOf(` ${t}${whole ? ' ' : ''}`, i + 1);
  }
  return out;
}

const anyTerm = (clause: string, terms: string[]) => terms.some((t) => termHits(clause, t).length > 0);
const wordsIn = (s: string) => s.split(' ').filter(Boolean);

interface PatternHit {
  phrase: string;
  start: number;
  end: number;
  /** a denial sits between the two ideas ("seene mein koi dard nahi" has it after; "khoon nahi aa raha" inside) */
  denied: boolean;
}

function gapHits(clause: string, patterns: GapPattern[]): PatternHit[] {
  const out: PatternHit[] = [];
  for (const p of patterns) {
    const as = p.a.flatMap((t) => termHits(clause, t));
    if (p.b.length === 0) {
      out.push(...as.map((h) => ({ phrase: p.label, ...h, denied: false })));
      continue;
    }
    const bs = p.b.flatMap((t) => termHits(clause, t));
    for (const a of as) {
      for (const b of bs) {
        if (b.start < a.end) continue;
        const between = wordsIn(clause.slice(a.end, b.start));
        if (between.length > p.gap) continue;
        out.push({ phrase: p.label, start: a.start, end: b.end, denied: !p.negIsPart && between.some((w) => DENY.includes(w)) });
      }
    }
  }
  return out;
}

/** Active bleeding in this clause: where it starts/ends, and whether it is an emergency by itself. */
function bleedingIn(clause: string, whole: string): { start: number; end: number; emergency: boolean } | null {
  if (anyTerm(clause, ENDED)) return null;
  const english = termHits(clause, 'bleed');
  const bloods = [...` ${clause} `.matchAll(BLOOD_RE)].map((m) => m.index ?? 0);
  if (!english.length && !bloods.length) return null;
  const start = bloods[0] ?? english[0].start;
  const rest = clause.slice(start);
  const site = anyTerm(whole, SITE_WORDS);
  const heavy = anyTerm(whole, HEAVY_WORDS);
  const wontStop = anyTerm(rest, BLEED_WONT_STOP) || anyTerm(whole, ['ruk nahi', 'nahi ruk', 'नहीं रुक', 'रुक नहीं', 'not stopping', 'ನಿಲ್ಲುತ್ತಿಲ್ಲ']);
  const vomit = bloods.length > 0 && anyTerm(clause, VOMIT);
  if (wontStop || vomit) return { start, end: clause.length, emergency: true };
  // "khoon nahi aa raha" / "no bleeding"
  if (wordsIn(clause).some((w) => DENY.includes(w))) return null;
  const flowing = english.length > 0 || anyTerm(rest, BLEED_FLOW);
  if (!flowing) return null;
  return { start, end: clause.length, emergency: site || heavy };
}

export function isSiteBleeding(transcript: string): boolean {
  const whole = normalize(transcript);
  return splitRedFlagClauses(transcript).some((c) => bleedingIn(c, whole)) && anyTerm(whole, SITE_WORDS);
}

const STOOL = ['potty', 'poti$', 'latrine', 'tatti', 'stool', 'motion', 'पॉटी', 'पोटी', 'लैट्रिन', 'टट्टी', 'मल$', 'ಮಲ$', 'ಕಕ್ಕ'];
const BLACK = ['kaala$', 'kaali', 'kaale$', 'kala$', 'kali$', 'kale$', 'black', 'tarry', 'काला', 'काली', 'काले', 'ಕಪ್ಪು'];
const DIZZY = ['chakkar', 'चक्कर'];

const URGENT_PATTERNS: GapPattern[] = [
  { label: 'black stool', a: STOOL, b: BLACK, gap: 3 },
  { label: 'black stool', a: BLACK, b: STOOL, gap: 3 },
  // "hospital ke chakkar lagana" = running around, not dizziness: the dizzy kind "comes"
  { label: 'dizziness', a: DIZZY, b: ['aa$', 'aa raha', 'aa rahe', 'aata', 'aate', 'aaya', 'aaye', 'aane', 'आ$', 'आ रहा', 'आ रहे', 'आता', 'आते', 'आया', 'आए', 'kha kar', 'khakar', 'sa$', 'jaisa'], gap: 2 },
  { label: 'dizziness', a: ['dizz', 'giddy', 'sar ghoom', 'sir ghoom', 'सिर घूम', 'सर घूम', 'ತಲೆ ಸುತ್ತ', 'ತಲೆಸುತ್ತ', 'tale sutt'], b: [], gap: 0 },
  { label: 'dizziness', a: ['aankhon ke aage andhera', 'aankho ke aage andhera', 'aankhon ke saamne andhera', 'आंखों के आगे अंधेरा', 'आंखों के सामने अंधेरा', 'blacking out', 'lightheaded', 'light headed'], b: [], gap: 0 },
  { label: 'burning or heaviness in the chest', a: CHEST, b: ['jalan', 'jal raha', 'bhaari', 'bhari$', 'ghabrahat', 'bechaini', 'burn', 'heavy', 'tight', 'जलन', 'भारी', 'बेचैनी', 'ಉರಿ', 'ಭಾರ'], gap: 4 },
  { label: 'vomiting', a: ['ulti$', 'ultiyan', 'vomit', 'उल्टी', 'उल्टियां', 'ವಾಂತಿ'], b: [], gap: 0 },
  { label: 'fever', a: ['bukhar', 'bukhaar', 'fever', 'बुखार', 'ಜ್ವರ'], b: [], gap: 0 },
  { label: 'racing or irregular heartbeat', a: ['dhadkan', 'धड़कन', 'heartbeat', 'heart beat'], b: ['tez', 'bahut', 'badh', 'तेज', 'बढ', 'fast', 'irregular', 'racing'], gap: 2 },
  { label: 'low blood pressure', a: ['bp$', 'बीपी'], b: ['gir', 'low$', 'kam ho', 'गिर', 'लो$', 'कम हो'], gap: 2 },
  { label: 'rash or itching', a: ['khujli', 'daane nikal', 'rash$', 'खुजली', 'दाने निकल'], b: [], gap: 0 },
];

/**
 * A symptom that needs a doctor today but is not a 108 call by itself: black stool, dizziness,
 * minor bleeding, vomiting, fever, palpitations. Check detectRedFlag first.
 */
export function detectUrgentSymptom(transcript: string): string | null {
  const whole = normalize(transcript);
  for (const clause of splitRedFlagClauses(transcript)) {
    if (bleedingIn(clause, whole)) return 'bleeding';
    for (const h of gapHits(clause, URGENT_PATTERNS)) {
      const persistent = hasAnyPhrase(clause, PERSISTENT_SYMPTOM_PHRASES);
      if (h.denied && !persistent) continue;
      if (!isClauseMatchNegated(clause, h, 0, clause.length)) return h.phrase;
    }
  }
  return null;
}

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
  const whole = normalize(transcript);
  for (const clause of clauses) {
    const bleed = bleedingIn(clause, whole);
    if (bleed?.emergency) return { flag: 'bleeding', negated };
    const matches = findRedFlagMatches(clause);
    for (const h of gapHits(clause, EMERGENCY_PATTERNS)) {
      if (matches.some((m) => !(h.end <= m.start || h.start >= m.end))) continue; // already covered by a fixed phrase
      const persistent = hasAnyPhrase(clause, PERSISTENT_SYMPTOM_PHRASES);
      if (h.denied && !persistent) negated.push(h.phrase);
      else matches.push({ phrase: h.phrase, start: h.start, end: h.end });
    }
    matches.sort((a, b) => a.start - b.start);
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

// ---------- Per-element AI reply (Phase 1) ----------
// The model judges each key element and must quote the transcript as evidence.
// The verdict is computed HERE, not taken from the model:
//   any contradicted (or unsafe) → wrong · all correct → understood · some correct → partly · none → wrong.
// A "correct" claim whose quote is not actually in the transcript is treated as missing.

/** Every evidence word must appear in the transcript (exact or phonetic match). */
export function evidenceInTranscript(evidence: string, transcript: string): boolean {
  const ev = normalize(evidence).split(' ').filter(Boolean);
  const tt = normalize(transcript).split(' ').filter(Boolean);
  if (!ev.length) return false;
  return ev.every((w) => tt.some((t) => tokensMatch(t, w)));
}

export function parseAiElements(raw: string, elementNames: string[], transcript: string): AiResult {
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
  // Model ignored the per-element schema → fall back to the legacy single verdict.
  if (!Array.isArray(obj?.elements)) return parseAiVerdict(body);

  const confidence = Number(obj.confidence);
  if (!Number.isFinite(confidence)) return forcedWrong('AI confidence missing');

  const key = (s: string) => normalize(s);
  const byName = new Map<string, any>();
  for (const e of obj.elements) if (e && typeof e.name === 'string') byName.set(key(e.name), e);

  const elements: AiElement[] = elementNames.map((name) => {
    const e = byName.get(key(name));
    const status = e?.status === 'correct' || e?.status === 'contradicted' ? e.status : 'missing';
    const evidence = typeof e?.evidence === 'string' ? e.evidence : '';
    const verified = status !== 'correct' || evidenceInTranscript(evidence, transcript);
    return { name, status: status === 'correct' && !verified ? 'missing' : status, evidence, verified };
  });

  const unsafe = obj.unsafe === true;
  const correct = elements.filter((e) => e.status === 'correct').length;
  let verdict: Verdict;
  if (unsafe || elements.some((e) => e.status === 'contradicted')) verdict = 'wrong';
  else if (elementNames.length > 0 && correct === elementNames.length) verdict = 'understood';
  else if (correct > 0) verdict = 'partly';
  else verdict = 'wrong';

  const notes: string[] = [];
  const unverified = elements.filter((e) => !e.verified).map((e) => e.name);
  if (unverified.length) notes.push(`unverified evidence: ${unverified.join(', ')}`);
  if (unsafe) notes.push('model flagged unsafe');
  const modelMissing = typeof obj.missing === 'string' ? obj.missing : Array.isArray(obj.missing) ? obj.missing.join(', ') : '';
  const missing =
    modelMissing ||
    elements
      .filter((e) => e.status !== 'correct')
      .map((e) => (e.status === 'contradicted' ? `${e.name} (contradicted)` : e.name))
      .join(', ');

  if (confidence < AI_MIN_CONFIDENCE) {
    return { verdict: 'wrong', elements, missing, confidence, forced: true, note: `AI confidence ${confidence} < ${AI_MIN_CONFIDENCE}` };
  }
  return { verdict, elements, missing, confidence, forced: false, note: notes.join('; ') };
}
