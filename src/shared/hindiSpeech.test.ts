import { describe, expect, it } from 'vitest';
import { FOLLOWUPS, PLAN_TEMPLATE } from './seed';
import { PHRASES } from './engine';
import { HINDI_DEVANAGARI, toSpokenHindi } from './hindiSpeech';
import { LINE_PHRASES } from './careLine';
import { DOSE_PHRASES } from './doses';
import { CONSENT_PROMPT, CONSENT_REPLY } from './consent';
import { CASE_PHRASES, CRISIS_PROMISE, PLAYBOOKS, SITE_BLEED } from './cases/playbooks';

const spokenHindi = (): string[] => {
  const out = new Set<string>();
  for (const it of PLAN_TEMPLATE as any[]) {
    out.add(it.simple_text.hi);
    it.questions.hi.forEach((q: string) => out.add(q));
  }
  for (const k of Object.values(FOLLOWUPS)) for (const v of Object.values(k)) out.add((v as any).hi);
  for (const v of Object.values(PHRASES)) out.add((v as any).hi);
  for (const v of [...Object.values(LINE_PHRASES), ...Object.values(DOSE_PHRASES), CONSENT_PROMPT, ...Object.values(CONSENT_REPLY)]) out.add(v.hi);
  for (const v of [...Object.values(CASE_PHRASES), CRISIS_PROMISE, SITE_BLEED]) out.add(v.hi);
  for (const pb of Object.values(PLAYBOOKS)) {
    out.add(pb.promise.hi);
    if (pb.check) out.add(pb.check.question.hi);
  }
  return [...out];
};

describe('natural Hindi speech', () => {
  it('every approved Hindi sentence the agent can say has a hand-checked Devanagari twin', () => {
    const missing = spokenHindi().filter((t) => !HINDI_DEVANAGARI[t]);
    expect(missing).toEqual([]);
  });

  it('twins are Devanagari (no Latin letters left for the voice to mispronounce)', () => {
    for (const d of Object.values(HINDI_DEVANAGARI)) expect(d).not.toMatch(/[A-Za-z]/);
  });

  it('replaces whole sentences inside combined prompts and leaves unknown text alone', () => {
    expect(toSpokenHindi('Koi baat nahi, main phir se samjhata hoon. Phir se boliye.')).toBe('कोई बात नहीं, मैं फिर से समझाता हूँ। फिर से बोलिए।');
    expect(toSpokenHindi('Dawai ka naya schedule')).toBe('Dawai ka naya schedule');
    // a dose reminder is built from pieces; every piece is converted
    expect(toSpokenHindi('Dawai ka samay ho gaya hai. Aspirin ki goli de di? Haan ya nahi boliye.')).not.toMatch(/[A-Za-z]/);
  });
});
