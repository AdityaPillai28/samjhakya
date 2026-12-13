// Layer 3 of the rulebook: from signed-off fields to the exact sentences the family hears. Code only: no AI writes,
// rewrites or translates anything here. The same order always gives the same sentence, in all three languages.
import { DAILY, DOCTOR, MORNING, NIGHT, PLAN_TEMPLATE } from '../seed';
import type { DoseSlot, Instruction, KeyElement, Lang, Localized } from '../types';
import { ADVICE, medicine, nameOf } from './library';
import { parseOrder } from './parse';
import type { Block, Duration, Order, PlanVersion } from './types';

// ---------- what blocks a plan ----------

/** Every hard block, in plain words. Shown on the rulebook page, so the page and the code cannot drift apart. */
export const BLOCK_RULES: Record<Block['code'], string> = {
  unknown_medicine: 'The medicine is not in the library.',
  confirm_name: 'The name was heard only roughly. A person must choose the right medicine.',
  combination: 'A combination tablet (for example Ecosprin AV) must be entered as its separate medicines.',
  two_medicines: 'One line names two medicines.',
  no_strength: 'The strength is missing.',
  odd_strength: 'No strip is sold in that strength, so it was probably misheard.',
  no_time: 'The time of day is missing. "Once daily" alone is not enough.',
  no_duration: 'How long to take it is missing. The doctor may say "ongoing".',
  leftover: 'Some words of the order were not understood. No word is dropped in silence.',
  stop_conflict: 'A stop order also gives a time or a duration.',
  not_a_stop_line: 'The fields say stop but the line does not, or the line says stop but the fields do not.',
  no_sentence: 'There is no approved sentence for this line. The nurse explains it in person, or it is added to the library.',
  no_visit_day: 'The follow-up visit has no date.',
  duplicate: 'The same medicine is ordered twice.',
  home_undecided: 'A medicine the patient already takes at home has no decision: continue, change or stop.',
  dropped: 'A medicine in the family’s current plan has vanished from the new one. It needs a decision: continue or stop.',
  empty: 'The plan has no orders.',
};

export function orderBlocks(o: Order): Block[] {
  const out: Block[] = [];
  const add = (code: Block['code'], message: string) => out.push({ code, order_id: o.id, message });
  if (o.in_person) return out;
  const combo = o.leftover.find((w) => w.includes('is a combination'));
  const two = o.leftover.find((w) => w.startsWith('more than one medicine'));
  if (combo) add('combination', `${combo}. Enter each medicine as its own order.`);
  if (two) add('two_medicines', `This line names ${two}. Give each its own line.`);
  const left = o.leftover.filter((w) => w !== combo && w !== two);
  if (left.length) add('leftover', `Not understood: “${left.join(' ')}”. Correct the line, or confirm these words change nothing.`);
  if (o.kind === 'unknown') add('no_sentence', 'No approved sentence for this line. Mark it “nurse explains in person”, or reword it.');
  if (o.kind === 'visit' && !o.visit_days) add('no_visit_day', 'After how many days is the visit?');
  if (o.kind !== 'medicine' || combo || two) return out;

  const m = medicine(o.drug);
  if (!m) {
    if (o.guesses?.length) add('confirm_name', `Heard “${o.heard}”. Which medicine is it?`);
    else add('unknown_medicine', o.heard ? `“${o.heard}” is not in the library.` : 'Which medicine?');
  }
  if ((o.action === 'stop') !== (parseOrder(o.source_line, o.id, o.source).action === 'stop')) add('not_a_stop_line', 'A medicine is stopped only by a line that says stop. Say or type the line again.');
  if (o.action === 'stop') {
    if (o.slots.length || o.duration) add('stop_conflict', 'This says stop, but also gives a time or a duration. Which is it?');
    return out;
  }
  if (o.strength === null) add('no_strength', 'What strength, in mg?');
  else if (m && !m.strengths.includes(o.strength)) add('odd_strength', `${nameOf(m.generic)} is not sold as ${o.strength} mg. Known strengths: ${m.strengths.join(', ')}.`);
  if (!o.slots.length) add('no_time', 'At what time of day?');
  if (!o.duration) add('no_duration', 'For how long? Say the number of days or months, or “ongoing”.');
  return out;
}

/** Pointed out to whoever signs. Not a block: the doctor may have a reason. */
export function orderWarnings(o: Order): string[] {
  const out: string[] = [];
  if (o.set_aside?.length) out.push(`Set aside as changing nothing: “${o.set_aside.join(' ')}”.`);
  if (o.in_person) out.push('Never spoken by the app. The nurse explains this line in person.');
  const was = parseOrder(o.source_line, o.id, o.source);
  const edited = (['drug', 'strength', 'tablets', 'food'] as const).filter((k) => was[k] !== null && was[k] !== o[k]);
  if (was.slots.length && was.slots.join() !== o.slots.join()) out.push('The time was changed by hand.');
  if (was.duration && durationText(was.duration) !== durationText(o.duration)) out.push('The duration was changed by hand.');
  if (edited.length) out.push(`Changed by hand: ${edited.join(', ')}.`);
  const m = medicine(o.drug);
  if (!m || o.action === 'stop' || !o.slots.length || m.usual.includes(o.slots.length)) return out;
  const times = ['', 'once', 'twice', 'three times'];
  return [...out, `${nameOf(m.generic)} is usually given ${m.usual.map((n) => times[n]).join(' or ')} a day. This order says ${times[o.slots.length]}.`];
}

export function planBlocks(plan: Pick<PlanVersion, 'orders' | 'home_meds'>, current?: Pick<PlanVersion, 'orders'>): Block[] {
  const out = plan.orders.flatMap(orderBlocks);
  if (!plan.orders.length) out.push({ code: 'empty', message: 'No orders yet. Say, type or load them.' });
  const meds = plan.orders.filter((o) => o.kind === 'medicine' && o.drug);
  const decided = new Set(meds.map((o) => o.drug));
  for (const drug of decided) {
    const same = meds.filter((o) => o.drug === drug);
    if (same.length > 1) out.push({ code: 'duplicate', order_id: same[1].id, message: `${nameOf(drug!)} is ordered ${same.length === 2 ? 'twice' : `${same.length} times`}.` });
  }
  for (const h of plan.home_meds) if (!decided.has(h)) out.push({ code: 'home_undecided', message: `${nameOf(h)} is already taken at home. Continue, change or stop it?` });
  for (const o of current?.orders ?? [])
    if (o.kind === 'medicine' && o.drug && o.action !== 'stop' && !decided.has(o.drug) && !plan.home_meds.includes(o.drug))
      out.push({ code: 'dropped', message: `${nameOf(o.drug)} is in the family’s plan today but missing here. Continue or stop it?` });
  return out;
}

// ---------- sentences ----------

const SLOT: Record<Lang, Record<DoseSlot, [none: string, after: string, before: string]>> = {
  hi: {
    morning: ['subah', 'subah nashte ke baad', 'subah khaali pet, nashte se pehle'],
    afternoon: ['dopahar ko', 'dopahar ke khane ke baad', 'dopahar ke khane se pehle'],
    night: ['raat ko', 'raat ke khane ke baad', 'raat ke khane se pehle'],
  },
  en: {
    morning: ['in the morning', 'in the morning after breakfast', 'in the morning on an empty stomach, before breakfast'],
    afternoon: ['in the afternoon', 'after lunch', 'before lunch'],
    night: ['at night', 'at night after dinner', 'at night before dinner'],
  },
  kn: {
    morning: ['ಬೆಳಿಗ್ಗೆ', 'ಬೆಳಿಗ್ಗೆ ತಿಂಡಿಯ ನಂತರ', 'ಬೆಳಿಗ್ಗೆ ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ, ತಿಂಡಿಗೆ ಮೊದಲು'],
    afternoon: ['ಮಧ್ಯಾಹ್ನ', 'ಮಧ್ಯಾಹ್ನ ಊಟದ ನಂತರ', 'ಮಧ್ಯಾಹ್ನ ಊಟಕ್ಕೆ ಮೊದಲು'],
    night: ['ರಾತ್ರಿ', 'ರಾತ್ರಿ ಊಟದ ನಂತರ', 'ರಾತ್ರಿ ಊಟಕ್ಕೆ ಮೊದಲು'],
  },
};
const AND: Localized = { hi: ' aur ', en: ' and ', kn: ' ಮತ್ತು ' };
const TABLETS: Record<string, Localized> = {
  '0.5': { hi: 'aadhi goli', en: 'half a tablet', kn: 'ಅರ್ಧ ಮಾತ್ರೆ' },
  '1': { hi: 'ek goli', en: 'one tablet', kn: 'ಒಂದು ಮಾತ್ರೆ' },
  '1.5': { hi: 'dedh goli', en: 'one and a half tablets', kn: 'ಒಂದೂವರೆ ಮಾತ್ರೆ' },
  '2': { hi: 'do goliyan', en: 'two tablets', kn: 'ಎರಡು ಮಾತ್ರೆ' },
  '3': { hi: 'teen goliyan', en: 'three tablets', kn: 'ಮೂರು ಮಾತ್ರೆ' },
};
const UNIT: Record<'day' | 'week' | 'month', Localized> = {
  day: { hi: 'din', en: 'day', kn: 'ದಿನ' },
  week: { hi: 'hafte', en: 'week', kn: 'ವಾರ' },
  month: { hi: 'mahine', en: 'month', kn: 'ತಿಂಗಳು' },
};

const when = (o: Order, lang: Lang) => o.slots.map((s) => SLOT[lang][s][o.food === 'after' ? 1 : o.food === 'before' ? 2 : 0]).join(AND[lang]);

function howLong(d: Duration | null, lang: Lang): string {
  if (!d) return '';
  if (d === 'ongoing') return { hi: 'Yeh goli chalti rahegi, jab tak doctor na rokein.', en: 'This tablet continues until the doctor stops it.', kn: 'ಡಾಕ್ಟರ್ ನಿಲ್ಲಿಸುವವರೆಗೆ ಈ ಮಾತ್ರೆ ಮುಂದುವರಿಯುತ್ತದೆ.' }[lang];
  const u = UNIT[d.unit][lang];
  return { hi: `Poore ${d.n} ${u} tak deni hai.`, en: `Give it for the full ${d.n} ${u}${d.n === 1 ? '' : 's'}.`, kn: `ಪೂರ್ತಿ ${d.n} ${u} ಕೊಡಿ.` }[lang];
}

/** How this order differs from what the family is following today. */
export type Diff = 'same' | 'new' | 'changed' | 'stopped';

export function familySentence(o: Order, diff: Diff = 'new'): Localized {
  if (o.kind === 'visit') {
    const n = o.visit_days;
    return {
      hi: `${n} din baad hospital ki cardiology OPD mein dikhane aana hai.`,
      en: `Come back to the hospital cardiology OPD after ${n} days.`,
      kn: `${n} ದಿನಗಳ ನಂತರ ಆಸ್ಪತ್ರೆಯ ಕಾರ್ಡಿಯಾಲಜಿ ಒಪಿಡಿಗೆ ತೋರಿಸಲು ಬನ್ನಿ.`,
    };
  }
  if (o.kind === 'advice') return ADVICE[o.advice!].say;
  const m = medicine(o.drug)!;
  const name = nameOf(m.generic);
  if (o.action === 'stop')
    return {
      hi: `Dhyaan dijiye. ${name}, ${m.purpose.hi}, ab band hai. Yeh goli ab nahi deni hai. Ghar par bachi ho toh alag rakh dijiye. Doctor kahein tabhi dobara shuru karna.`,
      en: `Please note. ${name}, ${m.purpose.en}, is now stopped. Do not give this tablet any more. If some are left at home, keep them aside. Start again only when the doctor says.`,
      kn: `ಗಮನಿಸಿ. ${m.kn}, ${m.purpose.kn}, ಈಗ ನಿಲ್ಲಿಸಲಾಗಿದೆ. ಈ ಮಾತ್ರೆಯನ್ನು ಇನ್ನು ಕೊಡಬೇಡಿ. ಮನೆಯಲ್ಲಿ ಉಳಿದಿದ್ದರೆ ಬೇರೆ ಇಡಿ. ಡಾಕ್ಟರ್ ಹೇಳಿದರೆ ಮಾತ್ರ ಮತ್ತೆ ಶುರು ಮಾಡಿ.`,
    };
  const changed = diff === 'changed';
  const rule = m.critical;
  return {
    hi: [
      changed && 'Dhyaan dijiye, yeh goli badli hai.',
      `${name} ${o.strength} mg, ${m.purpose.hi}.`,
      `Roz ${when(o, 'hi')} ${TABLETS[o.tablets].hi} deni hai.`,
      howLong(o.duration, 'hi'),
      rule && 'Theek lage tab bhi deni hai. Doctor bolein tabhi band karna.',
    ].filter(Boolean).join(' '),
    en: [
      changed && 'Please note, this tablet has changed.',
      `${name} ${o.strength} mg, ${m.purpose.en}.`,
      `Give ${TABLETS[o.tablets].en} every day ${when(o, 'en')}.`,
      howLong(o.duration, 'en'),
      rule && 'Give it even when he feels well. Stop it only when the doctor says.',
    ].filter(Boolean).join(' '),
    kn: [
      changed && 'ಗಮನಿಸಿ, ಈ ಮಾತ್ರೆ ಬದಲಾಗಿದೆ.',
      `${m.kn} ${o.strength} ಎಂ.ಜಿ., ${m.purpose.kn}.`,
      `ಪ್ರತಿದಿನ ${when(o, 'kn')} ${TABLETS[o.tablets].kn} ಕೊಡಿ.`,
      howLong(o.duration, 'kn'),
      rule && 'ಆರಾಮಾಗಿದ್ದರೂ ಕೊಡಿ. ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸಿ.',
    ].filter(Boolean).join(' '),
  };
}

// ---------- what the family must say back ----------

const HI_NUM: Record<number, string[]> = {
  1: ['ek', 'एक'], 2: ['do', 'दो'], 3: ['teen', 'तीन'], 4: ['chaar', 'चार'], 5: ['paanch', 'panch', 'पांच'], 6: ['chhe', 'chhah', 'छह', 'छे'], 7: ['saat', 'sat', 'सात'], 8: ['aath', 'आठ'], 9: ['nau', 'नौ'], 10: ['das', 'दस'],
  12: ['barah', 'baarah', 'बारह'], 14: ['chaudah', 'चौदह'], 15: ['pandrah', 'pandra', 'पंद्रह'], 21: ['ikkis', 'इक्कीस'], 28: ['atthais', 'अट्ठाईस'], 30: ['tees', 'तीस'],
};
const EN_NUM: Record<number, string> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 12: 'twelve', 14: 'fourteen', 15: 'fifteen', 21: 'twenty one', 28: 'twenty eight', 30: 'thirty' };
const KN_NUM: Record<number, string> = { 1: 'ಒಂದು', 2: 'ಎರಡು', 3: 'ಮೂರು', 4: 'ನಾಲ್ಕು', 5: 'ಐದು', 6: 'ಆರು', 7: 'ಏಳು', 8: 'ಎಂಟು', 9: 'ಒಂಬತ್ತು', 10: 'ಹತ್ತು', 12: 'ಹನ್ನೆರಡು', 14: 'ಹದಿನಾಲ್ಕು', 15: 'ಹದಿನೈದು', 30: 'ಮೂವತ್ತು' };
const UNIT_SAID = { day: ['din', 'दिन'], week: ['hafte', 'hafta', 'हफ्ते', 'हफ्ता'], month: ['mahine', 'mahina', 'महीने', 'महीना'] };

/** Every ordinary way to say a length of time, including equal ones: 12 months = a year, 2 weeks = 14 days. */
function lengthPhrases(n: number, unit: 'day' | 'week' | 'month', depth = 0): string[] {
  const out = [
    ...[String(n), ...(HI_NUM[n] ?? [])].flatMap((x) => UNIT_SAID[unit].map((u) => `${x} ${u}`)),
    ...[String(n), ...(EN_NUM[n] ? [EN_NUM[n]] : [])].map((x) => `${x} ${unit}`),
    ...[String(n), ...(KN_NUM[n] ? [KN_NUM[n]] : [])].map((x) => `${x} ${UNIT[unit].kn}`),
  ];
  if (depth) return out;
  if (unit === 'month' && n === 12) out.push('ek saal', '1 saal', 'saal bhar', 'one year', '1 year', 'a year', 'full year', 'एक साल', '1 साल', 'साल भर', 'ಒಂದು ವರ್ಷ', '1 ವರ್ಷ');
  if (unit === 'month' && n === 24) out.push('do saal', '2 saal', 'two years', '2 years', 'दो साल', 'ಎರಡು ವರ್ಷ');
  if (unit === 'month' && n === 1) out.push(...lengthPhrases(30, 'day', 1));
  if (unit === 'week') out.push(...lengthPhrases(n * 7, 'day', 1));
  if (unit === 'day' && n % 7 === 0) out.push(...lengthPhrases(n / 7, 'week', 1));
  return out;
}

const AFTERNOON = ['dopahar', 'dophar', 'lunch', 'afternoon', 'दोपहर', 'लंच', 'ಮಧ್ಯಾಹ್ನ', 'madhyahna'];
const BREAKFAST = ['nashte', 'nashta', 'naashte', 'naashta', 'breakfast', 'नाश्ते', 'नाश्ता', 'ब्रेकफास्ट', 'tindi', 'ತಿಂಡಿ'];
const ASK = {
  time: { hi: 'Yeh goli din mein kis waqt deni hai?', en: 'At what time of day is this tablet given?', kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ದಿನದ ಯಾವ ಸಮಯದಲ್ಲಿ ಕೊಡಬೇಕು?' },
  long: { hi: 'Yeh goli kitne din tak deni hai?', en: 'For how long is this tablet given?', kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ಎಷ್ಟು ದಿನ ಕೊಡಬೇಕು?' },
  stop: { hi: 'Yeh goli kab, aur kiske kehne par band ho sakti hai?', en: 'When can this tablet stop, and who decides?', kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ಯಾವಾಗ, ಯಾರು ಹೇಳಿದಾಗ ನಿಲ್ಲಿಸಬಹುದು?' },
  off: { hi: 'Ab is goli ka kya karna hai?', en: 'What will you do with this tablet now?', kn: 'ಈಗ ಈ ಮಾತ್ರೆಯನ್ನು ಏನು ಮಾಡಬೇಕು?' },
} satisfies Record<string, Localized>;

function checks(o: Order): { key_elements: KeyElement[]; danger_phrases: string[] } {
  if (o.action === 'stop')
    return {
      key_elements: [
        {
          name: 'not to give it any more',
          phrases: [
            'band', 'nahi deni', 'nahi dena', 'nahi denge', 'nahi leni', 'nahi lena', 'nahi doongi', 'nahi dungi', 'nahi dunga', 'mat deni', 'mat dena', 'nahi khilani', 'nahi khilayenge', 'alag rakh',
            'stop', 'do not give', 'dont give', 'don t give', 'not give', 'will not give', 'no longer', 'not take', 'keep it aside', 'keep them aside',
            'बंद', 'नहीं देनी', 'नहीं देना', 'नहीं देंगे', 'नहीं लेनी', 'नहीं दूंगी', 'मत देना', 'अलग रख', 'ನಿಲ್ಲಿಸ', 'ಕೊಡಬಾರದು', 'ಕೊಡುವುದಿಲ್ಲ', 'ಕೊಡಲ್ಲ', 'ಕೊಡಬೇಡ', 'ಬೇಡ', 'ಬಂದ್',
          ],
          followup: ASK.off,
        },
      ],
      danger_phrases: [
        'roz deni', 'roz denge', 'roz leni', 'roz doongi', 'roz dungi', 'dete rahenge', 'dete rahna', 'deti rahungi', 'lete rahenge', 'chalu rakh', 'jaari rakh', 'chalti rahegi', 'khatam hone tak',
        'give it every day', 'keep giving', 'continue', 'रोज देनी', 'रोज देंगे', 'देते रहेंगे', 'देती रहूंगी', 'चालू रख', 'खत्म होने तक', 'ಪ್ರತಿದಿನ ಕೊಡ', 'ದಿನಾ ಕೊಡ', 'ಮುಂದುವರಿಸ',
      ],
    };
  const m = medicine(o.drug)!;
  const el: KeyElement[] = [];
  for (const s of o.slots) {
    if (s === 'morning') el.push({ name: 'morning', phrases: [...MORNING, ...BREAKFAST], followup: ASK.time });
    if (s === 'afternoon') el.push({ name: 'afternoon', phrases: AFTERNOON, followup: ASK.time });
    if (s === 'night') el.push({ name: 'night', phrases: [...NIGHT, 'dinner'], followup: ASK.time });
  }
  if (o.duration && o.duration !== 'ongoing') el.push({ name: `for ${o.duration.n} ${o.duration.unit}${o.duration.n === 1 ? '' : 's'}`, phrases: lengthPhrases(o.duration.n, o.duration.unit), followup: ASK.long });
  if (m.critical) el.push({ name: 'stop rule (only when doctor says)', phrases: DOCTOR, followup: ASK.stop });
  else if (el.length === 1) el.push({ name: 'every day', phrases: [...DAILY, 'har raat', 'har subah', 'every night', 'every morning', 'हर रात', 'हर सुबह'], followup: ASK.time });
  return {
    key_elements: el,
    danger_phrases: [
      'jab tak dard', 'jab dard ho', 'theek lage toh band', 'theek lage to band', 'thik lage to band', 'dard khatam', 'जब तक दर्द', 'ठीक लगे तो बंद', 'until the pain', 'only when pain', 'stop when he feels better', 'kabhi kabhi', 'sometimes',
      'ನೋವು ಇರುವವರೆಗೆ', 'ಸರಿ ಆದ ಮೇಲೆ ನಿಲ್ಲಿಸ',
      ...(o.food === 'after' ? ['khali pet', 'khaali pet', 'khane se pehle', 'nashte se pehle', 'before food', 'before breakfast', 'before lunch', 'empty stomach', 'खाली पेट', 'खाने से पहले', 'नाश्ते से पहले', 'ಖಾಲಿ ಹೊಟ್ಟೆ', 'ಊಟಕ್ಕೆ ಮೊದಲು'] : []),
      ...(o.food === 'before' ? ['khane ke baad', 'nashte ke baad', 'after food', 'after breakfast', 'after lunch', 'after dinner', 'खाने के बाद', 'नाश्ते के बाद', 'ಊಟದ ನಂತರ', 'ತಿಂಡಿಯ ನಂತರ'] : []),
    ],
  };
}

function questions(o: Order): Record<Lang, string[]> {
  const m = medicine(o.drug)!;
  const n = nameOf(m.generic);
  if (o.action === 'stop')
    return {
      hi: [`${n} ki goli ka ab kya karna hai?`, `Ghar par ${n} ki goli bachi hai. Ab kya karoge?`, `${n} ke baare mein doctor ne kya badla hai?`],
      en: [`What will you do with ${n} now?`, `Some ${n} tablets are left at home. What will you do?`, `What has the doctor changed about ${n}?`],
      kn: [`${m.kn} ಮಾತ್ರೆಯನ್ನು ಈಗ ಏನು ಮಾಡಬೇಕು?`, `ಮನೆಯಲ್ಲಿ ${m.kn} ಮಾತ್ರೆ ಉಳಿದಿದೆ. ಈಗ ಏನು ಮಾಡುತ್ತೀರಿ?`, `${m.kn} ಬಗ್ಗೆ ಡಾಕ್ಟರ್ ಏನು ಬದಲಿಸಿದ್ದಾರೆ?`],
    };
  return {
    hi: [`${n} ki goli kab deni hai, aur kab tak?`, `${n} ghar par kaise doge? Apne shabdon mein bataiye.`, `Agar bilkul theek lage, toh ${n} ki goli ka kya karoge?`],
    en: [`When is ${n} given, and for how long?`, `How will you give ${n} at home? Tell me in your own words.`, `If he feels completely well, what will you do with ${n}?`],
    kn: [`${m.kn} ಮಾತ್ರೆಯನ್ನು ಯಾವಾಗ ಕೊಡಬೇಕು, ಎಷ್ಟು ದಿನ?`, `ಮನೆಯಲ್ಲಿ ${m.kn} ಹೇಗೆ ಕೊಡುತ್ತೀರಿ? ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.`, `ಪೂರ್ತಿ ಆರಾಮಾಗಿದ್ದರೆ ${m.kn} ಮಾತ್ರೆಯನ್ನು ಏನು ಮಾಡುತ್ತೀರಿ?`],
  };
}

// ---------- one order, in the hospital's words ----------

const EN_SLOT = (o: Order) => when(o, 'en');
export const durationText = (d: Duration | null) => (!d ? '' : d === 'ongoing' ? 'ongoing' : `${d.n} ${d.unit}${d.n === 1 ? '' : 's'}`);

/** One line for the staff; also what is read back to the doctor, so a mishearing is heard at once. */
export function staffLine(o: Order): string {
  if (o.kind === 'visit') return `Follow-up in Cardiology OPD after ${o.visit_days} days.`;
  if (o.kind === 'advice') return ADVICE[o.advice!].text;
  if (o.kind === 'unknown' || !o.drug) return o.source_line;
  const thinner = medicine(o.drug)!.purpose.en.includes('thinner') ? ' (blood thinner)' : '';
  if (o.action === 'stop') return `STOPPED ${nameOf(o.drug)}${o.strength ? ` ${o.strength} mg` : ''}${thinner}: do not give.`;
  const tabs = TABLETS[o.tablets].en;
  return `${nameOf(o.drug)} ${o.strength} mg${thinner}: ${tabs} ${EN_SLOT(o)}${o.duration === 'ongoing' ? ', ongoing' : `, for ${durationText(o.duration)}`}.${medicine(o.drug)!.critical ? ' Never stop unless the doctor says.' : ''}`;
}

/** What the family has to do, without the words around it. Two orders with the same key need no new teaching. */
export function orderKey(o: Order): string {
  if (o.kind === 'visit') return `visit|${o.visit_days}`;
  if (o.kind === 'advice') return `advice|${o.advice}`;
  if (o.action === 'stop') return `stop|${o.drug}`;
  return ['give', o.drug, o.strength, o.tablets, o.slots.join('+'), o.food, durationText(o.duration)].join('|');
}

export function diffOf(o: Order, current?: Pick<PlanVersion, 'orders'>): Diff {
  if (!current) return o.action === 'stop' ? 'stopped' : o.action === 'change' ? 'changed' : 'new';
  if (current.orders.some((x) => orderKey(x) === orderKey(o))) return 'same';
  if (o.action === 'stop') return 'stopped';
  const had = o.kind === 'medicine' ? current.orders.some((x) => x.drug === o.drug) : o.kind === 'visit' && current.orders.some((x) => x.kind === 'visit');
  return had ? 'changed' : 'new';
}

const always = (patientId: string, key: 'i5' | 'd2', position: number): Instruction => {
  const { key: _k, ...t } = structuredClone(PLAN_TEMPLATE.find((x) => x.key === key)!);
  return { ...t, id: `${patientId}-${key}`, patient_id: patientId, position, template_key: key };
};

/**
 * Orders with no blocks → the instructions the family is taught. `previous` is what they follow now: an unchanged
 * order keeps its instruction (and everything the family already explained back), so only the changes are taught again.
 */
export function compilePlan(plan: Pick<PlanVersion, 'id' | 'patient_id' | 'orders'>, current?: Pick<PlanVersion, 'orders'>, previous: Instruction[] = []): { instructions: Instruction[]; taught: string[] } {
  const pid = plan.patient_id;
  const taught: string[] = [];
  let pos = 0;
  const instructions = plan.orders
    .filter((o) => !o.in_person)
    .map((o): Instruction => {
      pos++;
      const key = orderKey(o);
      const diff = diffOf(o, current);
      const kept = diff === 'same' ? previous.find((i) => i.order?.key === key) : undefined;
      if (kept) return { ...kept, position: pos };
      const id = `${plan.id}-${o.id}`;
      taught.push(id);
      const base = { id, patient_id: pid, position: pos, stage: 'discharge' as const, text: staffLine(o), simple_text: familySentence(o, diff), source: 'nurse' as const };
      if (o.kind === 'visit') {
        const t = always(pid, 'i5', pos);
        const v = PLAN_TEMPLATE.find((x) => x.key === 'i6')!;
        return { ...t, ...base, template_key: undefined, critical: false, questions: v.questions, danger_phrases: [], order: { key, action: 'new', slots: [] }, key_elements: [{ name: `after ${o.visit_days} days`, phrases: lengthPhrases(o.visit_days!, 'day') }, v.key_elements[1]] };
      }
      if (o.kind === 'advice') return { ...base, critical: false, questions: ADVICE[o.advice!].ask, key_elements: ADVICE[o.advice!].phrases, danger_phrases: [], order: { key, action: 'new', slots: [] } };
      const m = medicine(o.drug)!;
      const stop = o.action === 'stop';
      return {
        ...base,
        // a stopped medicine is always critical: giving it by habit is the harm
        critical: stop || m.critical,
        questions: questions(o),
        ...checks(o),
        order: { key, action: o.action, slots: stop ? [] : o.slots },
        ...(stop ? {} : { medication: { generic: m.generic, brand_aliases: m.brands, strength: `${o.strength} mg`, label: { hi: `${m.purpose.hi} (${nameOf(m.generic)})`, en: `${nameOf(m.generic)} (${m.purpose.en})`, kn: `${m.purpose.kn} (${m.kn})` } } }),
      };
    });
  // Two things every family is taught, whatever the prescription says.
  return { instructions: [...instructions, always(pid, 'i5', pos + 1), always(pid, 'd2', 101)], taught };
}
