// Reads one spoken, typed or imported order into fields. Rules only, no AI.
//
// Two promises: nothing is filled in by guesswork, and no word is dropped in silence. Every word of the line is
// either understood or kept in `leftover`, and a leftover word blocks the plan ("… on alternate days", "… if BP is high").
import { COMBINATION_BRANDS } from '../pillMatch';
import type { DoseSlot } from '../types';
import { MEDICINES } from './library';
import type { Duration, Order } from './types';

const NUMBER_WORDS: Record<string, number> = {
  half: 0.5, aadhi: 0.5, aadha: 0.5, one: 1, ek: 1, two: 2, three: 3, teen: 3, four: 4, chaar: 4, char: 4, five: 5, paanch: 5, panch: 5, six: 6, chhe: 6, chhah: 6,
  seven: 7, saat: 7, eight: 8, aath: 8, nine: 9, nau: 9, ten: 10, das: 10, eleven: 11, twelve: 12, barah: 12, baarah: 12, fourteen: 14, chaudah: 14, fifteen: 15, pandrah: 15,
  twenty: 20, bees: 20, thirty: 30, tees: 30, forty: 40, chaalis: 40, chalis: 40, fifty: 50, pachaas: 50, pachas: 50, sixty: 60, seventy: 70, eighty: 80, assi: 80, ninety: 90,
  pachhattar: 75, pachattar: 75, pichhattar: 75, pachees: 25, pachis: 25, dedh: 1.5, sau: 100, hundred: 100,
};
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const UNITS = 'one|two|three|four|five|six|seven|eight|nine';

/** "seventy five" → "75", "ek saal" stays words until the duration rule reads it. */
function numbers(s: string): string {
  return s
    .replace(new RegExp(`\\b(${TENS})[ -](${UNITS})\\b`, 'g'), (_m, a: string, b: string) => String(NUMBER_WORDS[a] + NUMBER_WORDS[b]))
    // "do" is two only in front of something countable: "do not stop" and "kar do" are not numbers
    .replace(/\bdo (?=baar|mahin|haft|din\b|goli|saal|sau)/g, '2 ')
    .replace(/\b(\d+) point (\d+)\b/g, '$1.$2')
    .replace(/\b(one|two|three|five|teen|2|ek) (?:hundred|sau)(?: and)?(?: (\d+))?\b/g, (_m, a: string, b?: string) => String((NUMBER_WORDS[a] ?? Number(a)) * 100 + Number(b ?? 0)))
    .replace(/\b[a-z]+\b/g, (w) => (w in NUMBER_WORDS ? String(NUMBER_WORDS[w]) : w));
}

/** Devanagari a doctor's speech recogniser is likely to hand back for the words an order uses. */
const DEV: [RegExp, string][] = [
  [/मिलीग्राम|मिग्रा|एमजी|एम जी/g, 'mg'], [/नाश्ते के बाद/g, 'after breakfast'], [/नाश्ते से पहले/g, 'before breakfast'], [/खाली पेट/g, 'empty stomach'],
  [/दोपहर के खाने के बाद|लंच के बाद/g, 'after lunch'], [/रात के खाने के बाद|डिनर के बाद/g, 'after dinner'], [/सुबह/g, 'morning'], [/दोपहर/g, 'afternoon'], [/रात/g, 'night'],
  [/रोज़|रोज|हर दिन/g, 'daily'], [/महीने|महीना/g, 'months'], [/हफ्ते|हफ़्ते|हफ्ता/g, 'weeks'], [/दिन/g, 'days'], [/साल/g, 'year'], [/तक|को|में|और|की|गोली/g, ' '],
  [/बंद मत|बंद नहीं/g, 'never stop'], [/बंद कर(?:ो|ें|ना|िए| दो| दें)?|बंद/g, 'stop'],
];
const DEV_DIGITS = '०१२३४५६७८९';

function tidy(raw: string): string {
  let s = ` ${raw.normalize('NFC').toLowerCase()} `.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  for (const [re, en] of DEV) s = s.replace(re, en);
  return numbers(
    s
      .replace(/\[critical\]/g, ' ')
      .replace(/[()[\]"“”]/g, ' ')
      .replace(/(\d)\s*[-–—xX*/ ]\s*(\d)\s*[-–—xX*/ ]\s*(\d)(?!\d|\s*mg)/g, '$1-$2-$3')
      .replace(/(\d)(mg|days?|weeks?|months?|years?)\b/g, '$1 $2')
      .replace(/[–—]/g, ' ')
      .replace(/\bmilli ?grams?\b|\bm\.g\.?/g, 'mg')
      .replace(/(?<!\d)[.,;:!?।]|[.,;:!?।](?!\d)/g, ' ')
      .replace(/'/g, '')
      .replace(/(?<![\d])-|-(?![\d])/g, ' ')
      .replace(/\s+/g, ' '),
  );
}

/** Words that carry no instruction of their own. Anything outside this list and the rules below is a leftover. */
const IGNORE = new Set(
  ('tab tabs tablet tablets cap caps capsule capsules goli goliyan dawai medicine take taken give given giving start started new order please and then the a an of to is in on at for ka ki ke ko se mein me hai hain '
    + 'lena leni lene dena deni dene karna karni karein kar de do patient him her his mr mrs oral orally po after before with by week food meal meals khana khane only as it should be must also plus '
    + 'aur tak blood thinner cholesterol heart rate pressure bp acidity gas daily once twice thrice every day everyday roz rozana din critical important prescribed mg').split(' '),
);
// words above that matter when a rule did not use them
for (const w of ['after', 'before', 'with', 'week', 'food', 'meal', 'meals', 'khana', 'khane', 'mg', 'do', 'only']) IGNORE.delete(w);

const lev = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Medicines whose name is close to what was heard, nearest first. Never used without a person saying yes. */
export function closeNames(word: string): string[] {
  const w = word.replace(/\s+/g, '');
  if (w.length < 5) return [];
  return MEDICINES.flatMap((m) => [m.generic, ...m.brands.filter((b) => b.length > 4)].map((n) => ({ g: m.generic, d: lev(w, n.toLowerCase()) / Math.max(w.length, n.length) })))
    .filter((x) => x.d <= 0.34)
    .sort((a, b) => a.d - b.d)
    .map((x) => x.g)
    .filter((g, i, all) => all.indexOf(g) === i)
    .slice(0, 3);
}

export const blankOrder = (id: string, source_line: string, source: Order['source']): Order => ({
  id, kind: 'unknown', source_line, source, drug: null, action: 'new', strength: null, tablets: 1, slots: [], food: null, duration: null, reason: null, leftover: [],
});

const SLOT_ORDER: DoseSlot[] = ['morning', 'afternoon', 'night'];

export function parseOrder(line: string, id: string, source: Order['source']): Order {
  const o = blankOrder(id, line.trim(), source);
  let s = ` ${tidy(line.replace(/^\s*\d+[.)]\s+/, '')).trim()} `;
  /** use a pattern and take its words out of the line */
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = s.match(re);
    if (m) s = s.replace(re, ' ').replace(/\s+/g, ' ');
    return m;
  };

  // ---- which medicine ----
  const combo = Object.keys(COMBINATION_BRANDS).find((b) => s.includes(` ${b} `));
  const names = MEDICINES.flatMap((m) => [m.generic, ...m.brands].map((n) => ({ m, n: n.toLowerCase() }))).sort((a, b) => b.n.length - a.n.length);
  const found = new Set<string>();
  if (!combo) for (const { m, n } of names) if (take(new RegExp(`(?<= )${esc(n)}(?= )`))) found.add(m.generic);

  // ---- "never stop unless the doctor says" is the rule every critical medicine already carries, not a stop order ----
  const never = !!take(/(?:(?:and|but) )?(?:never|do ?n[o']?t|not to) (?:stop|miss|skip)(?: (?:it|this|the (?:medicine|tablet)))?(?: (?:a|any|1) (?:day|dose))?(?: (?:unless|until|without) (?:the |your |asking |telling )*(?:doctor|cardiologist)(?: (?:says?|tells?|advises?)(?: so| to)?)?)?/)
    || !!take(/(?:doctor (?:se )?(?:pooche|puche|bole|bina)\w* )*(?:band|stop) (?:mat|nahi|nahin|na)(?: kar\w*)?(?: hai)?/);
  const stop = take(/(?:permanently |immediately )?\b(?:stop(?:ped)?|discontinued?|withhold|hold|omit|band|bandh)\b(?: (?:kar do|kar dein|kar dena|karein|karna|karni|karo|kar|kijiye|taking|giving|it|now)(?= ))*/);
  if (stop) o.action = 'stop';
  else if (take(/\b(?:increased?|reduced?|decreased?|changed?|raise|lower|badha\w*|kam karo)\b(?: (?:the )?dose)?(?: to)?/)) o.action = 'change';
  else if (take(/\b(?:continued?|cont|same as before|already taking|chalu rakh\w*|jaari rakh\w*)\b/)) o.action = 'continue';
  void never;

  // ---- how long ----
  const days = (n: number, u: string): Duration =>
    /^(?:year|yr|saal)/.test(u) ? { n: n * 12, unit: 'month' } : /^(?:month|mahin)/.test(u) ? { n, unit: 'month' } : /^(?:week|haft)/.test(u) ? { n, unit: 'week' } : { n, unit: 'day' };
  const UNIT = '(days?|weeks?|wks?|months?|mahin[ae]|haft[ae]|years?|yrs?|saal|din)';
  if (/follow.?up|\bopd\b|\breview\b|check.?up/.test(s) && !found.size && !combo) {
    o.kind = 'visit';
    const d = take(new RegExp(`(?:after |in |within )?(\\d+) ${UNIT}(?: baad)?`));
    const dur = d && days(Number(d[1]), d[2]);
    o.visit_days = dur && dur !== 'ongoing' ? dur.n * (dur.unit === 'week' ? 7 : dur.unit === 'month' ? 30 : 1) : null;
    take(/follow.?up|check.?up|review/);
    take(/\bopd\b/);
    take(/\b(?:visit|clinic|appointment)\b/);
    take(/\bcardiology\b/);
    o.leftover = rest(s);
    return o;
  }
  if (!found.size && !combo) {
    if (/\b(?:weight|weigh|wazan)\b/.test(s)) return advice(o, 'weight', take, () => s, /\b(?:check|weight|weigh|wazan|self|morning|body)\b/);
    if (/\b(?:salt|namak)\b/.test(s)) return advice(o, 'salt', take, () => s, /\b(?:low|less|reduce|restrict|salt|namak|kam|diet|food|khana|khane)\b/);
  }

  o.kind = 'medicine';
  const dur = take(new RegExp(`(?:for |x |next )*(?:a |poore |full )*(\\d+) ${UNIT}(?: tak)?(?= )`)) ?? take(new RegExp('(?:for )(a) (week|month|year)(?= )'));
  if (dur) o.duration = days(dur[1] === 'a' ? 1 : Number(dur[1]), dur[2]);
  const ongoing = take(/\b(?:ongoing|life ?long|long.?term|indefinitely|permanently|hamesha|no end date|till (?:the )?(?:next )?review|until (?:the )?doctor (?:says|stops))\b/);
  // "for 12 months, ongoing" contradicts itself: keep the words so a person settles it
  if (ongoing) o.duration = o.duration ? ((o.leftover = [ongoing[0]]), o.duration) : 'ongoing';

  // ---- strength and tablets ----
  const mg = take(/(\d+(?:\.\d+)?) ?mg/);
  if (mg) o.strength = Number(mg[1]);
  const tabs = take(/(?<= )(0\.5|1\.5|1|2|3) (?:tab|tabs|tablets?|goli|goliyan|cap|caps|capsules?)(?= )/);
  if (tabs) o.tablets = Number(tabs[1]);

  // ---- what time, and food ----
  const slots = new Set<DoseSlot>();
  const pattern = take(/(?<= )(\d(?:\.5)?)-(\d(?:\.5)?)-(\d(?:\.5)?)(?= )/);
  if (pattern) {
    const n = pattern.slice(1).map(Number);
    n.forEach((x, i) => x > 0 && slots.add(SLOT_ORDER[i]));
    const given = [...new Set(n.filter((x) => x > 0))];
    if (given.length === 1) o.tablets = given[0];
    else o.leftover.push(`${pattern[0].trim()} (a different dose at each time)`);
  }
  const meal = (re: string, slot: DoseSlot) => {
    const m = take(new RegExp(`(?<= )(after|before|with|post|pre) (?:the |your )?(?:${re})(?= )`)) ?? take(new RegExp(`(?<= )(?:${re}) (?:ke |se )?(baad|pehle)(?= )`));
    if (!m) return;
    slots.add(slot);
    o.food = /before|pre|pehle/.test(m[1]) ? 'before' : 'after';
  };
  meal('breakfast|nasht[ae]|naasht[ae]', 'morning');
  meal('lunch|afternoon meal|dopahar ke khane', 'afternoon');
  meal('dinner|supper|evening meal|raat ke khane', 'night');
  if (take(/\b(?:on )?(?:an )?(?:empty stomach|khaali pet|khali pet)\b/)) {
    o.food = 'before';
    if (!slots.size) slots.add('morning');
  }
  if (take(/(?<= )(?:after|with|post) (?:food|meals?|khane|khana)(?= )|(?<= )(?:khane|khana) (?:ke )?baad(?= )|(?<= )pc(?= )/)) o.food = 'after';
  if (take(/(?<= )(?:before|pre) (?:food|meals?|khane|khana)(?= )|(?<= )(?:khane|khana) (?:se )?pehle(?= )|(?<= )ac(?= )/)) o.food = 'before';
  for (const [re, slot] of [[/\b(?:in the )?(?:every )?(?:mornings?|subah|am)\b/, 'morning'], [/\b(?:in the )?(?:every )?(?:afternoons?|noon|dopahar|lunch ?time)\b/, 'afternoon'], [/\b(?:at )?(?:every )?(?:nights?|bed ?time|raat|hs|pm)\b/, 'night']] as [RegExp, DoseSlot][])
    if (take(re)) slots.add(slot);
  const twice = take(/\b(?:twice|2 times|2 baar|bd|bid|b d|12 hourly)\b(?: (?:a|per|every))? ?(?:day|daily)?/);
  const thrice = take(/\b(?:thrice|3 times|3 baar|tds|tid|8 hourly)\b(?: (?:a|per|every))? ?(?:day|daily)?/);
  const once = take(/\b(?:once|1 time|1 baar|od|qd)\b(?: (?:a|per|every))? ?(?:day|daily)?/);
  if (thrice) SLOT_ORDER.forEach((x) => slots.add(x));
  else if (twice) {
    // "twice daily" with one time given ("twice daily after breakfast") is not enough to know the other one
    if (slots.size === 0) ['morning', 'night'].forEach((x) => slots.add(x as DoseSlot));
    else if (slots.size !== 2) o.leftover.push('twice daily, but the line names a different number of times');
  }
  if (once && slots.size > 1) o.leftover.push('once daily, but more than one time is given');
  o.slots = SLOT_ORDER.filter((x) => slots.has(x));

  // ---- why ("due to bleeding"): kept for the staff, never spoken ----
  const why = take(/(?<= )(?:due to|because of|in view of|ki wajah se) ((?:[a-z]+ ?){1,4})/);
  if (why) o.reason = why[1].trim();

  // ---- the medicine itself ----
  if (combo) {
    o.leftover.push(`${combo} is a combination (${COMBINATION_BRANDS[combo].join(' + ')})`);
    return o;
  }
  if (found.size > 1) {
    o.leftover.push(`more than one medicine: ${[...found].join(', ')}`);
    return o;
  }
  if (found.size === 1) o.drug = [...found][0];
  else {
    // the name is whatever came first that no rule used; only a suggestion until someone confirms it
    const word = rest(s).filter((w) => /^[a-z]{4,}$/.test(w))[0];
    if (!word) {
      o.kind = o.strength || o.slots.length ? 'medicine' : 'unknown';
      o.leftover.push(...rest(s));
      return o;
    }
    s = s.replace(` ${word} `, ' ');
    o.heard = word;
    o.guesses = closeNames(word);
    if (!o.guesses.length && !o.strength && !o.slots.length && !stop) o.kind = 'unknown';
  }
  o.leftover.push(...rest(s));
  return o;
}

const rest = (s: string) => s.split(' ').filter((w) => w && !IGNORE.has(w));

function advice(o: Order, key: 'weight' | 'salt', take: (re: RegExp) => unknown, line: () => string, words: RegExp): Order {
  o.kind = 'advice';
  o.advice = key;
  while (take(words));
  o.leftover = rest(line());
  return o;
}

/** A dictation or a pasted summary, one order per line. A full stop inside "2.5 mg" does not end a line. */
export function splitOrders(text: string): string[] {
  return text
    .split(/\n+|;\s*|(?<=[a-z)])\.\s+(?=[A-Z[])|\b(?:next (?:line|medicine|order)|agli dawai)\b/i)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}
