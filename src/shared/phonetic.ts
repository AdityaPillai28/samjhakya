// Phonetic "skeleton" matching, so speech-recognition spelling drift
// (nashte / naste / nasthe, daktar / doctor, Devanagari ↔ Roman) still matches
// a key phrase without listing every variant by hand.
//
// Safety: this only ever ADDS matches. It is applied to key elements (so it can
// turn a false "partly" into "understood") and to danger phrases (so it can only
// make a verdict stricter). Short words never match fuzzily — "raat" must not
// match "rote" — so the skeleton must be ≥ 3 consonants for equality and ≥ 4 for
// a one-letter edit.

const DEVANAGARI: Record<string, string> = {
  क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n',
  ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n',
  प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 's',
  ष: 's', स: 's', ह: 'h', ळ: 'l', 'ं': 'n', 'ः': 'h',
};

const KANNADA: Record<string, string> = {
  ಕ: 'k', ಖ: 'k', ಗ: 'g', ಘ: 'g', ಙ: 'n', ಚ: 'c', ಛ: 'c', ಜ: 'j', ಝ: 'j', ಞ: 'n',
  ಟ: 't', ಠ: 't', ಡ: 'd', ಢ: 'd', ಣ: 'n', ತ: 't', ಥ: 't', ದ: 'd', ಧ: 'd', ನ: 'n',
  ಪ: 'p', ಫ: 'f', ಬ: 'b', ಭ: 'b', ಮ: 'm', ಯ: 'y', ರ: 'r', ಲ: 'l', ವ: 'v', ಶ: 's',
  ಷ: 's', ಸ: 's', ಹ: 'h', ಳ: 'l', 'ಂ': 'n', 'ಃ': 'h',
};

const isRoman = (t: string) => /^[a-z0-9]+$/.test(t);

/** Roman spelling simplification shared by both keys. */
function simplifyRoman(t: string): string {
  return t
    .replace(/chh|ch/g, 'C') // keep "ch" distinct from hard "c" (doctor)
    .replace(/ck/g, 'k')
    .replace(/c/g, 'k')
    .replace(/C/g, 'c')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/jh/g, 'j')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/sh/g, 's')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks');
}

/** Consonant skeleton of one normalised token, script-independent. */
export function skeleton(token: string): string {
  let out = '';
  if (isRoman(token)) {
    out = simplifyRoman(token).replace(/[aeiou]/g, '');
  } else {
    for (const ch of token) {
      if (/[0-9]/.test(ch)) out += ch;
      else out += DEVANAGARI[ch] ?? KANNADA[ch] ?? (/[a-z]/.test(ch) ? ch : '');
    }
    // Indic nasal + following consonant often appears as "n" in Roman (and vice versa); keep it.
  }
  return out.replace(/(.)\1+/g, '$1');
}

/** Vowel-keeping Roman key for short words: baad == bad, roz == roj; raat != rote. */
function looseRoman(token: string): string | null {
  if (!isRoman(token)) return null;
  return simplifyRoman(token)
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/(.)\1+/g, '$1');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Does text token `t` sound like phrase token `p`? `last` allows a word-start prefix match (month → months). */
export function tokensMatch(t: string, p: string, last = false): boolean {
  if (t === p || (last && t.startsWith(p))) return true;
  const kt = skeleton(t);
  const kp = skeleton(p);
  if (kp.length >= 3 && kt.length >= 3) {
    if (kt === kp || (last && kt.startsWith(kp) && kt.length - kp.length <= 1)) return true;
    return kt.length >= 4 && kp.length >= 4 && levenshtein(kt, kp) <= 1;
  }
  const lt = looseRoman(t);
  const lp = looseRoman(p);
  if (lt !== null && lp !== null) return lt === lp;
  // Cross-script short word (के ↔ ke): only reached inside a phrase anchored by a longer word.
  return !!kt && kt === kp;
}

/**
 * Fuzzy phrase search over already-normalised text. Returns the token index range
 * of the first match, or null. Short phrases (skeleton < 4) only match words that
 * differ in vowel length or z/j spelling, never by a consonant edit.
 */
export function fuzzyFind(normText: string, normPhrase: string): { start: number; end: number } | null {
  const tt = normText.split(' ').filter(Boolean);
  const pt = normPhrase.split(' ').filter(Boolean);
  if (!pt.length || pt.length > tt.length) return null;
  // Needs a real anchor: total skeleton ≥ 4 and at least one word with ≥ 3 consonants.
  const keys = pt.map(skeleton);
  const anchored = keys.join('').length >= 4 && keys.some((k) => k.length >= 3);
  // Short Roman phrases (saal, raat, roz) only match on vowel-length / z↔j drift: sal, rat, roj.
  const match = anchored
    ? (t: string, p: string, last: boolean) => tokensMatch(t, p, last)
    : (t: string, p: string) => {
        const lt = looseRoman(t);
        return lt !== null && lt === looseRoman(p);
      };
  for (let i = 0; i + pt.length <= tt.length; i++) {
    let ok = true;
    for (let j = 0; j < pt.length && ok; j++) ok = match(tt[i + j], pt[j], j === pt.length - 1);
    if (ok) return { start: i, end: i + pt.length };
  }
  return null;
}
