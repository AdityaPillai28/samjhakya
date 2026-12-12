// Family voice line: "ask anything", answered ONLY from clinician-approved content.
//
// Order of checks (safety first):
//   1. red flag in the question ("papa ki saans phool rahi hai")  -> 108 + urgent alert
//   2. an answer a nurse/doctor already approved for this question -> spoken back
//   3. a schedule question about a medicine in the discharge plan   -> the plan's own plain-language line
//   4. anything else                                                -> becomes a case with an owner and a deadline
//                                                                     (src/shared/cases); answers can be reused
// A sentence about stopping a medicine, a wrong dose or a new symptom never gets a canned answer: step 2 and 3
// are skipped for it, because "khoon patla wali goli kab band karein" is not a schedule question.
// The line never composes medical content of its own.
import { classify } from './cases/classify';
import { containsPhrase, normalize } from './ruleGrader';
import type { ApprovedAnswer, Instruction, Lang, Localized } from './types';

export type LineResult =
  | { kind: 'red_flag'; flag: string; reply: string }
  | { kind: 'approved'; answer: ApprovedAnswer; reply: string }
  | { kind: 'plan'; instruction: Instruction; reply: string }
  | { kind: 'nurse'; reply: string };

export const LINE_PHRASES: Record<string, Localized> = {
  intro: {
    hi: 'Namaste, yeh hospital ki parivaar line hai. Ilaaj ke baare mein jo bhi sawaal ho, boliye.',
    en: 'Hello, this is the hospital family line. Ask any question about the treatment.',
    kn: 'ನಮಸ್ಕಾರ, ಇದು ಆಸ್ಪತ್ರೆಯ ಕುಟುಂಬ ಸಹಾಯವಾಣಿ. ಚಿಕಿತ್ಸೆಯ ಬಗ್ಗೆ ಯಾವುದೇ ಪ್ರಶ್ನೆ ಕೇಳಿ.',
  },
  approved: { hi: 'Hospital ka jawab hai:', en: "The hospital's answer:", kn: 'ಆಸ್ಪತ್ರೆಯ ಉತ್ತರ:' },
  plan: { hi: 'Aapke discharge plan mein likha hai:', en: 'Your discharge plan says:', kn: 'ನಿಮ್ಮ ಡಿಸ್ಚಾರ್ಜ್ ಯೋಜನೆಯಲ್ಲಿ ಹೀಗಿದೆ:' },
  nurse: {
    hi: 'Yeh sawaal maine nurse ko bhej diya hai. Nurse aapko jald hi call karengi.',
    en: 'I have sent this question to the nurse. The nurse will call you back soon.',
    kn: 'ಈ ಪ್ರಶ್ನೆಯನ್ನು ನರ್ಸ್‌ಗೆ ಕಳುಹಿಸಿದ್ದೇನೆ. ನರ್ಸ್ ಬೇಗ ಕರೆ ಮಾಡುತ್ತಾರೆ.',
  },
  redFlag: {
    hi: 'Abhi 108 par call kijiye. Hospital ko khabar de di gayi hai.',
    en: 'Call 108 right now. The hospital has been alerted.',
    kn: 'ಈಗಲೇ 108 ಗೆ ಕರೆ ಮಾಡಿ. ಆಸ್ಪತ್ರೆಗೆ ತಿಳಿಸಲಾಗಿದೆ.',
  },
};

/** Words that carry no topic: question words, fillers, relations, pronouns. */
const STOP = new Set(
  (
    'kya kyun kyon kaise kaisa kab kitna kitni kitne kaun kaunsa kahan ko ka ki ke se me mein main mai hum ham aap tum ' +
    'woh wo yeh ye hai hain tha thi the ho hota hoti hote sakte sakta sakti skte skta kar karna karein kare karo lena leni lene ' +
    'de dena deni dene par pe aur ya bhi toh to na nahi ji haan papa mummy maa ammi abbu dadi dada nani nana bhai behen beta beti ' +
    'unko unhe usko use inko mujhe hamein apne apna apni bas sirf thoda zyada ab abhi phir ' +
    'can could should would will may might is it its ok okay to the a an of for and or with we i he she they him her my our ' +
    'what why how when where which who do does did are was were be been have has had take taking give giving eat drink ' +
    'please tell me about dad mom father mother patient doctor nurse ' +
    'क्या क्यों कैसे कब कितना कितनी कौन है हैं को का की के से में मैं हम आप वो यह और या भी तो ना नहीं जी पापा माँ मां ' +
    'ಏನು ಯಾಕೆ ಏಕೆ ಹೇಗೆ ಯಾವಾಗ ಎಷ್ಟು ಅವರು ನಾನು ನಾವು ಮತ್ತು ಅಥವಾ ಹೌದು ಇಲ್ಲ ಅಪ್ಪ ಅಮ್ಮ'
  ).split(/\s+/),
);

/** Topic words of a question, used to file a nurse's answer so it can be found again. */
export function extractKeywords(question: string, max = 4): string[] {
  const out: string[] = [];
  for (const w of normalize(question).split(' ')) {
    if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w) || out.includes(w)) continue;
    out.push(w);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Best approved answer for a question, or null. An answer is used only if at least half of its
 * keywords (and at least one) appear in the question; ties go to the patient's own answer.
 */
export function matchApprovedAnswer(question: string, answers: ApprovedAnswer[], patientId: string): ApprovedAnswer | null {
  const text = normalize(question);
  let best: { a: ApprovedAnswer; score: number } | null = null;
  for (const a of answers) {
    if (a.patient_id !== null && a.patient_id !== patientId) continue;
    const kws = a.keywords.map((k) => k.trim()).filter(Boolean);
    if (!kws.length) continue;
    const hits = kws.filter((k) => containsPhrase(text, k)).length;
    if (hits === 0 || hits / kws.length < 0.5) continue;
    const score = hits / kws.length + (a.patient_id ? 0.01 : 0) + hits * 0.001;
    if (!best || score > best.score) best = { a, score };
  }
  return best?.a ?? null;
}

const SCHEDULE_WORDS = [
  'kab', 'kitne', 'kitni', 'kitna', 'samay', 'time', 'waqt', 'kab tak', 'subah', 'raat', 'dopahar',
  'when', 'how long', 'how many', 'what time', 'how often', 'कब', 'कितने', 'कितनी', 'समय', 'ಯಾವಾಗ', 'ಎಷ್ಟು', 'ಸಮಯ',
];

/** Names a family might use for a plan item: drug name, its "(blood thinner)" note, Hindi aliases. */
export function itemNames(ins: Instruction): string[] {
  const t = ins.text.toLowerCase();
  const names = [t.split(/[\s(:,]/)[0]];
  const note = t.match(/\(([^)]+)\)/)?.[1];
  if (note) names.push(...note.split(/[,/]/).map((x) => x.trim()));
  if (/blood thinner/.test(t)) names.push('khoon patla', 'खून पतला', 'ख़ून पतला');
  if (/cholesterol|atorvastatin|statin/.test(t)) names.push('cholesterol', 'कोलेस्ट्रॉल');
  if (/metoprolol/.test(t)) names.push('dhadkan', 'धड़कन');
  if (/\bopd\b|follow-up/.test(t)) names.push('opd', 'checkup', 'follow up', 'dikhane');
  return names.filter((n) => n && n.length >= 3);
}

/** A "when / how long" question about something in the discharge plan → that item. */
export function matchPlanItem(question: string, instructions: Instruction[]): Instruction | null {
  const text = normalize(question);
  const asksSchedule = SCHEDULE_WORDS.some((w) => containsPhrase(text, w));
  if (!asksSchedule) return null;
  for (const ins of instructions.filter((i) => i.stage === 'discharge')) {
    if (itemNames(ins).some((n) => containsPhrase(text, n))) return ins;
  }
  return null;
}

export function answerFamilyQuestion(
  question: string,
  ctx: { patientId: string; lang: Lang; instructions: Instruction[]; answers: ApprovedAnswer[] },
): LineResult {
  const { lang } = ctx;
  const mine = ctx.instructions.filter((i) => i.patient_id === ctx.patientId);
  const heard = classify(question, mine);
  if (heard.kind === 'emergency') return { kind: 'red_flag', flag: heard.facts.sign ?? 'danger sign', reply: LINE_PHRASES.redFlag[lang] };
  // These need a person every time, whatever words they share with an older answer.
  if (['stop_medicine', 'symptom', 'wellbeing'].includes(heard.kind)) return { kind: 'nurse', reply: LINE_PHRASES.nurse[lang] };

  const approved = matchApprovedAnswer(question, ctx.answers, ctx.patientId);
  if (approved) return { kind: 'approved', answer: approved, reply: `${LINE_PHRASES.approved[lang]} ${approved.answer}` };

  const item = heard.kind === 'question' || heard.kind === 'appointment' ? matchPlanItem(question, mine) : null;
  if (item) return { kind: 'plan', instruction: item, reply: `${LINE_PHRASES.plan[lang]} ${item.simple_text[lang]}` };

  return { kind: 'nurse', reply: LINE_PHRASES.nurse[lang] };
}
