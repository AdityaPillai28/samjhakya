// Ordering by voice: the doctor speaks, the rulebook reads it back, and asks for exactly what is missing.
// It never suggests a value. A spoken order counts only after the read-back has been confirmed out loud or by tap.
import { orderBlocks, staffLine } from './compile';
import { nameOf } from './library';
import { parseOrder } from './parse';
import type { BlockCode, Order } from './types';

/** What to ask for each gap. Anything not listed here cannot be fixed by one more sentence: it goes to the screen. */
const ASK: Partial<Record<BlockCode, string>> = {
  no_strength: 'What strength, in milligrams?',
  no_time: 'What time of day?',
  no_duration: 'For how long?',
  no_visit_day: 'After how many days?',
};

export interface Turn {
  /** what the app says */
  say: string;
  need: BlockCode | 'confirm' | 'screen';
}

export function nextTurn(o: Order): Turn {
  const blocks = orderBlocks(o);
  if (!blocks.length) {
    const line = o.action === 'stop' ? `Stop ${nameOf(o.drug!)}${o.strength ? ` ${o.strength} milligrams` : ''}. The family will be told not to give it.` : staffLine(o).replace(/ mg/g, ' milligrams').replace(/ \(.*?\)/, '').replace(' Never stop unless the doctor says.', '');
    return { need: 'confirm', say: `${line} Correct?` };
  }
  const name = blocks.find((b) => b.code === 'confirm_name');
  if (name) return { need: 'confirm_name', say: `I heard ${o.heard}. Did you mean ${o.guesses!.map(nameOf).join(', or ')}?` };
  // anything that needs eyes comes before small gaps
  const hard = blocks.find((b) => !(b.code in ASK));
  if (hard) return { need: 'screen', say: hard.message };
  return { need: blocks[0].code, say: `${o.drug ? `${nameOf(o.drug)}. ` : ''}${ASK[blocks[0].code]}` };
}

const YES = /\b(?:yes|yeah|yep|correct|right|ok|okay|haan|han|ha|ji|sahi|theek|confirm(?:ed)?)\b|हाँ|हां|जी|सही|ठीक/i;
const NO = /\b(?:no|nahi|nahin|na|wrong|galat|cancel|not)\b|नहीं|ग़लत|गलत/i;
/** Any "no" wins. */
export const yesNo = (s: string): 'yes' | 'no' | null => (NO.test(s) ? 'no' : YES.test(s) ? 'yes' : null);

/** Puts the answer into the one field that was asked about, and nothing else. null = the answer did not fit. */
export function fill(o: Order, need: BlockCode, reply: string): Order | null {
  if (need === 'confirm_name') {
    const said = parseOrder(reply, o.id, o.source);
    const pick = said.drug && o.guesses!.includes(said.drug) ? said.drug : o.guesses!.length === 1 && yesNo(reply) === 'yes' ? o.guesses![0] : null;
    return pick === null ? null : { ...o, drug: pick, heard: undefined, guesses: undefined };
  }
  // read the answer as if it finished an order for the same medicine, so "BD", "one year" and "subah" all work
  const unit = need === 'no_strength' && reply.trim() && !/mg|milli/i.test(reply) ? ' mg' : '';
  if (need === 'no_visit_day') {
    const v = parseOrder(`follow-up opd ${/^\W*\w+\W*$/.test(reply) ? `${reply} days` : reply}`, o.id, o.source);
    return v.visit_days && !v.leftover.length ? { ...o, visit_days: v.visit_days } : null;
  }
  const a = parseOrder(`${o.drug ?? 'aspirin'} ${reply}${unit}`, o.id, o.source);
  if (a.leftover.length || a.action === 'stop') return null;
  if (need === 'no_strength') return a.strength === null ? null : { ...o, strength: a.strength };
  if (need === 'no_time') return a.slots.length ? { ...o, slots: a.slots, food: a.food ?? o.food, ...(a.duration && !o.duration ? { duration: a.duration } : {}) } : null;
  if (need === 'no_duration') return a.duration ? { ...o, duration: a.duration } : null;
  return null;
}
