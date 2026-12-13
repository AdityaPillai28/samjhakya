// Dose-time voice reminders: a 20-second call at each dose time — "Have you given the Aspirin? Say yes or no."
// The schedule is derived from the discharge plan itself; answers are logged; misses escalate to the nurse.
import { containsPhrase, normalize } from './ruleGrader';
import type { DoseLog, DoseSlot, Instruction, Lang, Localized } from './types';

export interface ScheduledDose {
  instruction_id: string;
  /** e.g. "Clopidogrel 75 mg" */
  medicine: string;
  /** e.g. "Clopidogrel" (what is spoken) */
  name: string;
  slot: DoseSlot;
  time: string;
  critical: boolean;
}

export const SLOT_TIME: Record<DoseSlot, string> = { morning: '08:30', afternoon: '13:30', night: '21:00' };
export const SLOT_LABEL: Record<DoseSlot, string> = { morning: 'Morning', afternoon: 'Afternoon', night: 'Night' };
const SLOT_ORDER: DoseSlot[] = ['morning', 'afternoon', 'night'];

export const DOSE_PHRASES: Record<string, Localized> = {
  time: { hi: 'Dawai ka samay ho gaya hai.', en: 'It is time for the medicine.', kn: 'ಔಷಧಿಯ ಸಮಯವಾಗಿದೆ.' },
  ask: {
    hi: 'ki goli de di? Haan ya nahi boliye.',
    en: 'tablet: has it been given? Please say yes or no.',
    kn: 'ಮಾತ್ರೆ ಕೊಟ್ಟಿದ್ದೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  },
  taken: { hi: 'Bahut achha. Dhanyavaad.', en: 'Very good. Thank you.', kn: 'ತುಂಬಾ ಒಳ್ಳೆಯದು. ಧನ್ಯವಾದ.' },
  why: { hi: 'Yeh goli kyun nahi di? Boliye.', en: 'Why was this tablet not given? Please tell me.', kn: 'ಈ ಮಾತ್ರೆ ಯಾಕೆ ಕೊಡಲಿಲ್ಲ? ಹೇಳಿ.' },
  missed: {
    hi: 'Theek hai. Maine nurse ko bata diya hai, woh aapko call karengi.',
    en: 'All right. I have told the nurse; she will call you.',
    kn: 'ಸರಿ. ನರ್ಸ್‌ಗೆ ತಿಳಿಸಿದ್ದೇನೆ, ಅವರು ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತಾರೆ.',
  },
  unclear: { hi: 'Samajh nahi aaya. Haan ya nahi boliye.', en: "Sorry, I didn't get that. Please say yes or no.", kn: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.' },
};

export function dosePrompt(d: ScheduledDose, lang: Lang): string {
  return `${DOSE_PHRASES.time[lang]} ${d.name} ${DOSE_PHRASES.ask[lang]}`;
}

function slotsFromWords(t: string): Set<DoseSlot> {
  const slots = new Set<DoseSlot>();
  if (/breakfast|morning|subah/.test(t)) slots.add('morning');
  if (/lunch|afternoon|noon|dopahar/.test(t)) slots.add('afternoon');
  if (/night|bedtime|dinner|evening|raat/.test(t)) slots.add('night');
  if (/thrice|three times/.test(t)) SLOT_ORDER.forEach((s) => slots.add(s));
  if (/twice/.test(t) && slots.size < 2) ['morning', 'night'].forEach((s) => slots.add(s as DoseSlot));
  if (slots.size === 0) slots.add('morning');
  return slots;
}

/** Medicines and their dose times, read from the plan's own wording ("once daily after lunch", "twice daily, morning and night"). */
export function doseSchedule(instructions: Instruction[]): ScheduledDose[] {
  const out: ScheduledDose[] = [];
  for (const ins of instructions) {
    if (ins.order && ins.order.slots.length === 0) continue; // stopped, or not a medicine
    if (ins.stage !== 'discharge' || !/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|units?)\b/i.test(ins.text)) continue;
    const head = ins.text.split(':')[0];
    const medicine = head.replace(/\s*\([^)]*\)/g, '').trim();
    const name = medicine.split(/\s+/)[0];
    const t = ins.text.toLowerCase().split(':').slice(1).join(':') || ins.text.toLowerCase();
    // A signed order says when. Only the older sample plans are read from their wording.
    const slots = new Set<DoseSlot>(ins.order ? ins.order.slots : slotsFromWords(t));
    for (const slot of SLOT_ORDER)
      if (slots.has(slot)) out.push({ instruction_id: ins.id, medicine, name, slot, time: SLOT_TIME[slot], critical: ins.critical });
  }
  return out.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
}

const NO = ['nahi', 'nahin', 'nai', 'na', 'no', 'not', 'nope', 'bhool', 'bhul', 'forgot', 'missed', 'abhi nahi', 'नहीं', 'नही', 'ना', 'भूल', 'ಇಲ್ಲ', 'ಮರೆತೆ', 'ಮರೆತು'];
const YES = [
  'haan', 'haa', 'han', 'ha', 'hanji', 'ji', 'yes', 'yeah', 'yep', 'done', 'given', 'gave', 'taken', 'took',
  'de di', 'di hai', 'diya', 'de diya', 'le li', 'li hai', 'kha li', 'kha liya', 'ho gaya', 'ho gayi',
  'हाँ', 'हां', 'हा', 'जी', 'दे दी', 'दी है', 'दिया', 'ले ली', 'खा ली', 'ಹೌದು', 'ಕೊಟ್ಟೆ', 'ಕೊಟ್ಟಿದ್ದೇನೆ', 'ಕೊಟ್ಟಿದ್ದೀನಿ',
];

/** Yes/no from a short spoken answer. Any "no" wins (a missed critical dose must never be logged as taken). */
export function parseYesNo(transcript: string): 'taken' | 'missed' | 'unclear' {
  const text = normalize(transcript);
  if (!text) return 'unclear';
  const has = (w: string) => ` ${text} `.includes(` ${normalize(w)} `) || (w.includes(' ') && containsPhrase(text, w));
  if (NO.some(has)) return 'missed';
  if (YES.some(has)) return 'taken';
  return 'unclear';
}

export function localDay(ms = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Latest log per (day, medicine, slot). */
export function latestDose(logs: DoseLog[], date: string, instructionId: string, slot: DoseSlot): DoseLog | undefined {
  return logs
    .filter((l) => l.date === date && l.instruction_id === instructionId && l.slot === slot)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .pop();
}

export interface AdherenceSummary {
  taken: number;
  missed: number;
  unclear: number;
  /** taken / answered reminders, 0–100; null when nothing logged */
  pct: number | null;
}

export function adherence(logs: DoseLog[]): AdherenceSummary {
  const latest = new Map<string, DoseLog>();
  for (const l of [...logs].sort((a, b) => a.created_at.localeCompare(b.created_at))) latest.set(`${l.date}|${l.instruction_id}|${l.slot}`, l);
  const v = [...latest.values()];
  const taken = v.filter((l) => l.status === 'taken').length;
  const missed = v.filter((l) => l.status === 'missed').length;
  const unclear = v.filter((l) => l.status === 'unclear').length;
  return { taken, missed, unclear, pct: v.length ? Math.round((taken / v.length) * 100) : null };
}

/**
 * Should this dose answer go to the nurse's call-back list?
 * - a critical medicine missed: yes, straight away
 * - any medicine missed twice in a row: yes
 * - no clear answer twice in a row: yes (someone needs to check)
 */
export function doseNeedsCallback(log: DoseLog, history: DoseLog[], critical: boolean): string | null {
  if (log.status === 'taken') return null;
  if (log.status === 'missed' && critical) return `Critical medicine missed: ${log.medicine} (${SLOT_LABEL[log.slot].toLowerCase()})`;
  const prev = history
    .filter((l) => l.instruction_id === log.instruction_id && l.id !== log.id && l.created_at <= log.created_at)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .pop();
  if (prev && prev.status === log.status) {
    return log.status === 'missed'
      ? `${log.medicine} missed twice in a row`
      : `No clear answer twice in a row for ${log.medicine}: check the family is managing`;
  }
  return null;
}
