// "Show me the pill": decide whether the text read off a medicine strip is the medicine the plan expects.
//
// The vision model (or on-device OCR) only READS the strip. This code DECIDES, the same split as the
// teach-back grader: the model supplies evidence, deterministic code gives the verdict.
//
//   match        the expected medicine's generic or brand name is on the strip
//   combination  it is there, but together with another medicine (e.g. Ecosprin-AV = aspirin + atorvastatin)
//   mismatch     the strip reads as a DIFFERENT medicine (another one in the plan, or one not in it)
//   unreadable   nothing recognisable: never counts against the family
import { levenshtein } from './phonetic';
import type { Medication, PillCheck } from './types';

/** Brand names that combine two medicines in one tablet, as printed on Indian strips. */
export const COMBINATION_BRANDS: Record<string, string[]> = {
  'ecosprin av': ['aspirin', 'atorvastatin'],
  'ecosprin gold': ['aspirin', 'atorvastatin', 'clopidogrel'],
  'clopitab a': ['clopidogrel', 'aspirin'],
  'deplatt a': ['clopidogrel', 'aspirin'],
  'clopilet a': ['clopidogrel', 'aspirin'],
  'atorva asp': ['atorvastatin', 'aspirin'],
  'starpress am': ['metoprolol', 'amlodipine'],
  'met xl am': ['metoprolol', 'amlodipine'],
};

/** Medicines often found in the same household box, so a wrong strip can be named. */
export const COMMON_OTHER_DRUGS: Medication[] = [
  { generic: 'pantoprazole', brand_aliases: ['Pan', 'Pantocid', 'Pan 40', 'Pantop'], label: { hi: 'gas ki goli', en: 'antacid', kn: 'ಗ್ಯಾಸ್ ಮಾತ್ರೆ' } },
  { generic: 'paracetamol', brand_aliases: ['Crocin', 'Dolo', 'Calpol'], label: { hi: 'bukhar ki goli', en: 'fever tablet', kn: 'ಜ್ವರದ ಮಾತ್ರೆ' } },
  { generic: 'metformin', brand_aliases: ['Glycomet', 'Gluconorm', 'Obimet'], label: { hi: 'sugar ki goli', en: 'diabetes tablet', kn: 'ಸಕ್ಕರೆ ಕಾಯಿಲೆ ಮಾತ್ರೆ' } },
  { generic: 'amlodipine', brand_aliases: ['Amlong', 'Amlokind', 'Stamlo'], label: { hi: 'BP ki goli', en: 'BP tablet', kn: 'ಬಿಪಿ ಮಾತ್ರೆ' } },
  { generic: 'telmisartan', brand_aliases: ['Telma', 'Telmikind'], label: { hi: 'BP ki goli', en: 'BP tablet', kn: 'ಬಿಪಿ ಮಾತ್ರೆ' } },
  { generic: 'ramipril', brand_aliases: ['Cardace', 'Ramistar'], label: { hi: 'BP ki goli', en: 'BP tablet', kn: 'ಬಿಪಿ ಮಾತ್ರೆ' } },
];

/** Lower-case, common OCR digit/letter confusions inside words, punctuation → space. */
export function normalizeStrip(text: string): string {
  return text
    .toLowerCase()
    .replace(/[®™©]/g, ' ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(' ')
    // inside a word, OCR reads o→0, i/l→1, s→5: undo it only where letters surround the digit,
    // so strengths glued to a name ("clopilet75", "atorva10") keep their digits
    .map((tok) => tok.replace(/(?<=[a-z])0(?=[a-z])/g, 'o').replace(/(?<=[a-z])1(?=[a-z])/g, 'i').replace(/(?<=[a-z])5(?=[a-z])/g, 's'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Allowed edit distance for a name: short brand names must match exactly ("Pan", "Warf"). */
function tolerance(name: string): number {
  if (name.length >= 9) return 2;
  if (name.length >= 6) return 1;
  return 0;
}

/**
 * Is `name` (one or more words) printed in `norm`? Fuzzy per word, and the strip's words may be
 * glued together ("clopilet75", "metxl").
 */
export function nameOnStrip(norm: string, name: string): boolean {
  const target = normalizeStrip(name).replace(/\./g, '');
  if (!target) return false;
  const words = norm.replace(/\./g, '').split(' ').filter(Boolean);
  const tw = target.split(' ');
  // exact containment on word boundaries (also catches "clopilet75" via the letter prefix below)
  for (let i = 0; i + tw.length <= words.length; i++) {
    let ok = true;
    for (let j = 0; j < tw.length; j++) {
      const w = words[i + j].replace(/\d+$/, ''); // "clopilet75" → "clopilet"
      const t = tw[j];
      if (w === t) continue;
      if (t.length >= 6 && w.length >= t.length - 2 && levenshtein(w, t) <= tolerance(t)) continue;
      ok = false;
      break;
    }
    if (ok) return true;
  }
  // glued multi-word names ("metxl", "ecosprinav")
  if (tw.length > 1) {
    const glued = tw.join('');
    if (words.some((w) => w.replace(/\d+$/, '') === glued)) return true;
  }
  return false;
}

/** Which names of this medicine are on the strip (first hit wins). */
function findMedication(norm: string, med: Medication): string | null {
  for (const n of [med.generic, ...med.brand_aliases]) if (nameOnStrip(norm, n)) return n;
  return null;
}

/** mg values printed on the strip, e.g. "75 mg", "75mg", "75/10". */
export function strengthsOnStrip(norm: string): number[] {
  const out = new Set<number>();
  for (const m of norm.matchAll(/(\d+(?:\.\d+)?)\s*mg/g)) out.add(Number(m[1]));
  return [...out];
}

function strengthValue(s?: string): number | null {
  const m = s?.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export interface StripReading {
  /** All text read off the strip. */
  text: string;
  /** Drug names the reader itself identified (vision model only). */
  drug_names?: string[];
}

export type PillMatch = Omit<PillCheck, 'source' | 'image_ref' | 'read_text'>;

/**
 * @param expected   the medicine this instruction is about
 * @param planMeds   the other medicines in the same patient's plan (named when a wrong strip is shown)
 */
export function matchStrip(reading: StripReading, expected: Medication, planMeds: Medication[] = []): PillMatch {
  const norm = normalizeStrip([reading.text, ...(reading.drug_names ?? [])].join(' '));
  if (!norm) return { status: 'unreadable', note: 'no text read' };

  // 1. combination brands first: "Ecosprin AV" must not read as plain "Ecosprin"
  for (const [brand, generics] of Object.entries(COMBINATION_BRANDS)) {
    if (!nameOnStrip(norm, brand)) continue;
    const pretty = brand.replace(/\b\w/g, (c) => c.toUpperCase());
    if (generics.includes(expected.generic.toLowerCase())) {
      const others = generics.filter((g) => g !== expected.generic.toLowerCase());
      return { status: 'combination', matched: pretty, other_drug: others.join(' + '), note: `${pretty} also contains ${others.join(' + ')}` };
    }
    return { status: 'mismatch', other_drug: `${pretty} (${generics.join(' + ')})` };
  }

  const others = [...planMeds.filter((m) => m.generic !== expected.generic), ...COMMON_OTHER_DRUGS.filter((m) => m.generic !== expected.generic)];
  const hit = findMedication(norm, expected);
  const otherHits = others.map((m) => ({ m, name: findMedication(norm, m) })).filter((x) => x.name);

  if (hit) {
    const want = strengthValue(expected.strength);
    const printed = strengthsOnStrip(norm);
    const strength_mismatch = want !== null && printed.length > 0 && !printed.includes(want);
    if (otherHits.length) {
      return { status: 'combination', matched: hit, other_drug: otherHits.map((x) => x.m.generic).join(' + '), strength_mismatch };
    }
    return {
      status: 'match',
      matched: hit,
      strength_mismatch,
      note: strength_mismatch ? `strip says ${printed.join('/')} mg, plan says ${expected.strength}` : undefined,
    };
  }
  if (otherHits.length) return { status: 'mismatch', other_drug: `${otherHits[0].m.generic} (${otherHits[0].name})` };
  // the reader named a drug we do not know: still the wrong strip
  const unknown = (reading.drug_names ?? []).map((d) => d.trim()).filter(Boolean);
  if (unknown.length) return { status: 'mismatch', other_drug: unknown[0], note: 'not a medicine in this plan' };
  return { status: 'unreadable', note: 'no medicine name recognised' };
}

/** The display name for a mismatch: "atorvastatin (Atorva)" → "atorvastatin". */
export function otherDrugShort(other?: string): string {
  return (other ?? '').replace(/\s*\(.*\)\s*$/, '').trim();
}
