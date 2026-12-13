// The live agent's own words: one short, warm line acknowledging what the family just said.
// Everything medical on the call still comes word for word from the doctor-approved plan;
// this line may not contain advice, numbers, medicines or a verdict, and is dropped if it does.
import { aiEnabled, llm } from './aiGrader';
import type { Lang } from '../src/shared/types';

const ACK_TIMEOUT_MS = 2500;

const LANGUAGE: Record<Lang, string> = {
  hi: 'Hindi, written in Devanagari script',
  kn: 'Kannada, written in Kannada script',
  en: 'simple Indian English',
};

export function ackMessages(input: { lang: Lang; caregiver: string; question: string; said: string }) {
  return [
    {
      role: 'system' as const,
      content: `You are the voice of a hospital's follow-up phone call to a family in India caring for a heart patient at home.
The family member just answered or said something. Write ONE short spoken sentence (at most 14 words) in ${LANGUAGE[input.lang]} that shows you listened, warmly and respectfully.
Rules:
- Do NOT give any medical advice, instruction, medicine name, dose, time, number or date.
- Do NOT say whether their answer is right or wrong.
- Do NOT ask a question. The hospital's script continues after your sentence.
- If they sound worried, reassure them that the hospital is listening.
- The voice is a woman's. In Hindi never use masculine first-person verbs: speak as the hospital, "hum" (hum sun rahe hain).
Return only the sentence, nothing else.`,
    },
    {
      role: 'user' as const,
      content: `The call asked: """${input.question}"""\nThe family member${input.caregiver ? ` (${input.caregiver})` : ''} said: """${input.said}"""`,
    },
  ];
}

/** Rejects anything that could carry medical content or confuse the script that follows. */
/** Masculine first-person Hindi ("main poochhunga", "samjhata hoon") from a woman's voice: never spoken. */
export const MASCULINE_FIRST_PERSON = /(ूँगा|ूंगा|ुंगा|ता हूँ|ता हूं|रहा हूँ|रहा हूं|unga\b|raha hoon\b|ta hoon\b)/i;

export function cleanAck(raw: string): string | null {
  const line = raw.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!line || line.length > 160) return null;
  if (/[0-9०-९೦-೯]/.test(line)) return null; // doses, times, dates
  if (/[?？]/.test(line)) return null; // the script asks the questions
  if (/\b(mg|tablet|dose|doctor says|stop|take)\b/i.test(line)) return null;
  if (MASCULINE_FIRST_PERSON.test(line)) return null;
  return line;
}

export async function acknowledge(input: { lang: Lang; caregiver: string; question: string; said: string }): Promise<string | null> {
  if (!aiEnabled || !input.said.trim()) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ACK_TIMEOUT_MS);
  try {
    const res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
      body: JSON.stringify({ model: llm.model, temperature: 0.4, max_tokens: 80, messages: ackMessages(input) }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    return cleanAck(String(json?.choices?.[0]?.message?.content ?? ''));
  } catch {
    return null; // the call goes on with the script alone
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Coach: replies to what the family actually said ----------
// Right answer: a short, specific "well done". Wrong or partly right: what they got right, then the
// correction, using only facts from this instruction. Anything with a number that is not in the plan
// (a dose, time or duration) is dropped and the plan's own wording is spoken instead.

const COACH_TIMEOUT_MS = 3000;

export interface CoachInput {
  lang: Lang;
  verdict: 'understood' | 'partly' | 'wrong';
  said: string;
  /** The doctor's wording and the plan's plain-language explanation: the only facts allowed. */
  doctorText: string;
  planText: string;
  missing: string[];
}

export function coachMessages(input: CoachInput) {
  const task =
    input.verdict === 'understood'
      ? 'Their answer was RIGHT. Praise them warmly in one short sentence, naming one specific thing they got right. Do not repeat their whole answer.'
      : input.verdict === 'partly'
        ? `Their answer was PARTLY right. ${input.missing.length ? `Missing or wrong: ${input.missing.join('; ')}. ` : ''}In ONE short sentence: name the part they got right (only words they actually said), then give the correct advice for what was missing or wrong.`
        : `Their answer was WRONG. ${input.missing.length ? `Missing or wrong: ${input.missing.join('; ')}. ` : ''}Do not call any part of it right. In ONE short sentence, kindly give the correct advice.`;
  return [
    {
      role: 'system' as const,
      content: `You are a kind hospital nurse on a phone call in India, checking that a family understood one discharge instruction for a heart patient at home.
${task}
Rules:
- Use ONLY facts from the instruction below. Never add a medicine, dose, time, duration, number or advice that is not in it.
- Speak to them directly ("aap" in Hindi). Simple everyday words, like on a phone call.
- The voice is a woman's. In Hindi never use masculine first-person verbs (main bataunga, main samjhata hoon, kar raha hoon): speak as the hospital, "hum" (hum batate hain, hum samjhate hain).
- Do NOT ask a question: the call asks the next question itself.
- At most 20 words: this is spoken on a phone call, and the next question follows straight after. Write in ${LANGUAGE[input.lang]}${input.lang === 'en' ? '' : ' only: no Roman (English) letters at all, even though the plan below may be written in Roman letters'}. Return only what you would say.`,
    },
    {
      role: 'user' as const,
      content: `Instruction (doctor): ${input.doctorText}\nInstruction (plain words): ${input.planText}\nThe family member said: """${input.said}"""`,
    },
  ];
}

const DIGITS: Record<string, string> = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9', '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9' };
const numbersIn = (s: string) => new Set((s.replace(/[०-९೦-೯]/g, (d) => DIGITS[d]).match(/\d+/g) ?? []).map((n) => String(Number(n))));

/** Keeps the reply only if every number in it is in the plan, and it is short and not a question. */
/** Letters the call's voice can read: anything else (Urdu, Tamil…) means the model drifted. */
const SCRIPT_OK: Record<Lang, RegExp> = {
  hi: /^[\u0900-\u097F\u0000-\u024F\u2000-\u206F\s]*$/,
  kn: /^[\u0C80-\u0CFF\u0000-\u024F\u2000-\u206F\s]*$/,
  en: /^[\u0000-\u024F\u2000-\u206F\s]*$/,
};

export function groundedCoach(raw: string, input: Pick<CoachInput, 'doctorText' | 'planText'> & { lang?: Lang }): string | null {
  const line = raw.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!line || line.length > 220) return null;
  if (input.lang && !SCRIPT_OK[input.lang].test(line)) return null;
  if (MASCULINE_FIRST_PERSON.test(line)) return null;
  if (/[?？]/.test(line)) return null;
  const allowed = numbersIn(`${input.doctorText} ${input.planText}`);
  for (const n of numbersIn(line)) if (!allowed.has(n)) return null;
  return line;
}

export async function coach(input: CoachInput): Promise<string | null> {
  if (!aiEnabled || !input.said.trim()) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), COACH_TIMEOUT_MS);
  try {
    const res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
      body: JSON.stringify({ model: llm.model, temperature: 0.3, max_tokens: 160, messages: coachMessages(input) }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    return groundedCoach(String(json?.choices?.[0]?.message?.content ?? ''), input);
  } catch {
    return null; // the plan's own words are spoken instead
  } finally {
    clearTimeout(timer);
  }
}
