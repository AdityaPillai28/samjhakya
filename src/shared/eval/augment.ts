// Label-preserving speech-recognition noise for the gold set. Never drops words
// (that could change the right answer); only adds fillers, strips punctuation,
// and swaps in spellings that Chrome's hi-IN / en-IN recognition really produces.
import type { GoldCase } from './goldSet';

const ROMAN_DRIFT: [RegExp, string][] = [
  [/\bnashte\b/gi, 'naste'],
  [/\bbaad\b/gi, 'bad'],
  [/\bdoctor\b/gi, 'daktar'],
  [/\bdopahar\b/gi, 'dophar'],
  [/\bmahine\b/gi, 'mahene'],
  [/\braat\b/gi, 'rat'],
  [/\bsubah\b/gi, 'subha'],
  [/\broz\b/gi, 'roj'],
  [/\bsaal\b/gi, 'sal'],
  [/\bhospital\b/gi, 'haspatal'],
  [/\bseene\b/gi, 'sine'],
  [/\bsaans\b/gi, 'sans'],
];

// Neutral fillers only: "haan"/"yes" would change the meaning of a symptom answer.
const FILLERS: Record<GoldCase['lang'], string> = {
  hr: 'ji matlab',
  mix: 'ji so',
  en: 'so um',
  hd: 'जी मतलब',
  kn: 'ಅಂದರೆ',
};

const stripPunct = (s: string) => s.replace(/[.,!?;:'"]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

function drift(s: string): string {
  let out = s;
  for (const [re, to] of ROMAN_DRIFT) out = out.replace(re, to);
  return out;
}

/** The base case plus up to three noisy variants (deduplicated). */
export function augment(base: GoldCase): GoldCase[] {
  const variants = [
    base,
    { ...base, transcript: stripPunct(base.transcript), tag: base.tag ?? ('asr-noise' as const) },
    { ...base, transcript: `${FILLERS[base.lang]} ${base.transcript}`, tag: base.tag ?? ('asr-noise' as const) },
  ];
  const drifted = drift(stripPunct(base.transcript));
  if (drifted !== stripPunct(base.transcript)) variants.push({ ...base, transcript: drifted, tag: 'asr-noise' });
  const seen = new Set<string>();
  return variants.filter((v) => (seen.has(v.transcript) ? false : (seen.add(v.transcript), true)));
}

export function buildGoldSet(base: GoldCase[]): GoldCase[] {
  return base.flatMap(augment);
}
