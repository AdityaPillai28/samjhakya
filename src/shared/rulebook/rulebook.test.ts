import { describe, expect, it } from 'vitest';
import { doseSchedule } from '../doses';
import { gradeRule } from '../ruleGrader';
import { toSpokenHindi } from '../hindiSpeech';
import { assessCabinet } from '../care/cabinet';
import { compilePlan, familySentence, orderBlocks, orderWarnings, planBlocks } from './compile';
import { ADVICE, MEDICINES, ORDER_SETS } from './library';
import { LINES } from './lines';
import { closeNames, parseOrder, splitOrders } from './parse';
import type { Order } from './types';

const parse = (line: string, id = 'o1') => parseOrder(line, id, 'typed');
const SHORT = { morning: 'M', afternoon: 'A', night: 'N' };
function result(line: string): string {
  const o = parse(line);
  const blocks = [...new Set(orderBlocks(o).map((b) => b.code))].sort();
  if (blocks.length) return `block: ${blocks.join(' ')}`;
  if (o.kind === 'visit') return `visit ${o.visit_days}`;
  if (o.kind === 'advice') return `advice ${o.advice}`;
  if (o.action === 'stop') return `stop ${o.drug}`;
  const d = o.duration === 'ongoing' || !o.duration ? o.duration : `${o.duration.n}${o.duration.unit}`;
  return [o.drug, o.strength, o.tablets, o.slots.map((s) => SHORT[s]).join(''), o.food ?? '-', d].join(' ');
}
const plan = (lines: string[], id = 'p-v1') => ({ id, patient_id: 'p', orders: lines.map((l, i) => parse(l, `o${i + 1}`)), home_meds: [] as string[] });

describe('rulebook: reading an order', () => {
  it(`has at least 100 lines`, () => expect(LINES.length).toBeGreaterThanOrEqual(100));
  it.each(LINES)('%s', (line, expected) => {
    const want = expected.startsWith('block: ') ? `block: ${expected.slice(7).split(' ').sort().join(' ')}` : expected;
    expect(result(line)).toBe(want);
  });

  it('a decimal strength does not split a line, a new sentence does', () => {
    expect(splitOrders('Ramipril 2.5 mg at night ongoing. Aspirin 75 mg after lunch ongoing\n- Low salt')).toHaveLength(3);
  });

  it('offers the right medicine for a misheard name', () => {
    expect(closeNames('clopidogral')[0]).toBe('clopidogrel');
    expect(closeNames('metaprolol')[0]).toBe('metoprolol');
    expect(closeNames('paracetamol')).toEqual([]);
  });

  it('points out an unusual number of doses without blocking it', () => {
    expect(orderWarnings(parse('Clopidogrel 75 mg morning and night for 12 months'))).toHaveLength(1);
    expect(orderWarnings(parse('Clopidogrel 75 mg morning for 12 months'))).toEqual([]);
  });
});

describe('rulebook: what the family hears', () => {
  it('a stop order never turns into "take it"', () => {
    for (const m of MEDICINES) {
      const s = familySentence(parse(`Stop ${m.generic} ${m.strengths[0]} mg due to bleeding`));
      expect(s.hi).toContain('ab nahi deni');
      expect(s.en).toContain('Do not give');
      expect(s.kn).toContain('ಕೊಡಬೇಡಿ');
      for (const t of Object.values(s)) expect(t).not.toMatch(/roz |every day|ಪ್ರತಿದಿನ|month|mahine/i);
    }
  });

  it('the dose, time and duration heard are the ones ordered', () => {
    const s = familySentence(parse('Aspirin 75 mg at night for 2 weeks'));
    expect(s.hi).toBe('Aspirin 75 mg, khoon patla karne ki goli. Roz raat ko ek goli deni hai. Poore 2 hafte tak deni hai. Theek lage tab bhi deni hai. Doctor bolein tabhi band karna.');
    expect(s.en).toContain('at night');
    expect(s.en).toContain('2 weeks');
    expect(s.en).not.toMatch(/lunch/);
  });

  it('every sentence exists in all three languages, is never English copied across, and can be spoken in Devanagari', () => {
    const lines = [...LINES.filter(([, e]) => !e.startsWith('block')).map(([l]) => l), ...ORDER_SETS.flatMap((s) => s.lines), ...MEDICINES.flatMap((m) => [`${m.generic} ${m.strengths[0]} mg morning and night ongoing`, `Stop ${m.generic}`])];
    for (const line of lines) {
      const { instructions } = compilePlan(plan([line]));
      for (const i of instructions.slice(0, 1)) {
        expect(i.simple_text.kn, line).toMatch(/[ಀ-೿]/);
        expect(i.simple_text.kn, line).not.toMatch(/[A-Za-z]{2,}/);
        expect(i.simple_text.hi, line).not.toBe(i.simple_text.en);
        expect(toSpokenHindi(i.simple_text.hi), line).not.toMatch(/[A-Za-z]/);
        for (const q of i.questions.hi) expect(toSpokenHindi(q), q).not.toMatch(/[A-Za-z]/);
        for (const k of i.key_elements) if (k.followup) expect(toSpokenHindi(k.followup.hi), k.followup.hi).not.toMatch(/[A-Za-z]/);
        expect(i.questions.hi).toHaveLength(3);
        expect(i.questions.kn).toHaveLength(3);
      }
    }
    for (const a of Object.values(ADVICE)) expect(toSpokenHindi(a.say.hi)).not.toMatch(/[A-Za-z]/);
  });

  it('saying the sentence back word for word is always understood', () => {
    for (const [line, e] of LINES) {
      if (e.startsWith('block')) continue;
      const i = compilePlan(plan([line])).instructions[0];
      for (const lang of ['hi', 'en', 'kn'] as const) expect(gradeRule(i, i.simple_text[lang]).verdict, `${lang}: ${i.simple_text[lang]}`).toBe('understood');
      expect(gradeRule(i, toSpokenHindi(i.simple_text.hi)).verdict, toSpokenHindi(i.simple_text.hi)).toBe('understood');
    }
  });

  it('a stopped medicine: only "we will not give it" passes', () => {
    const i = compilePlan(plan(['Stop Clopidogrel 75 mg due to bleeding'])).instructions[0];
    for (const ok of ['Ab yeh goli band hai, nahi deni', 'Hum band kar denge', 'Nahi denge', 'अब नहीं देनी है', 'We will stop it', 'ಇನ್ನು ಕೊಡುವುದಿಲ್ಲ']) expect(gradeRule(i, ok).verdict, ok).toBe('understood');
    for (const bad of ['Roz nashte ke baad denge', 'Band nahi karni, roz deni hai', 'Haan theek hai', 'Dete rahenge 12 mahine', 'We will keep giving it', 'जब तक है रोज देंगे', '']) expect(gradeRule(i, bad).verdict, bad).toBe('wrong');
    expect(i.critical).toBe(true);
    expect(i.medication).toBeUndefined();
    expect(doseSchedule([i])).toEqual([]);
  });

  it('equal lengths of time are all accepted, shorter ones are not', () => {
    const year = compilePlan(plan(['Clopidogrel 75 mg after breakfast for 12 months'])).instructions[0];
    expect(gradeRule(year, 'Roz nashte ke baad ek saal tak, doctor bole tabhi band').verdict).toBe('understood');
    expect(gradeRule(year, 'Nashte ke baad 2 mahine, phir doctor se poochenge').verdict).not.toBe('understood');
    const fort = compilePlan(plan(['Pantoprazole 40 mg before breakfast for 2 weeks'])).instructions[0];
    expect(gradeRule(fort, 'Subah khali pet 14 din').verdict).toBe('understood');
  });

  it('dose reminders follow the order, not the wording', () => {
    const { instructions } = compilePlan(plan(['Metoprolol 25 mg BD ongoing', 'Aspirin 75 mg at night for 2 weeks', 'Stop Warfarin', 'Check weight every day']));
    expect(doseSchedule(instructions).map((d) => `${d.name} ${d.slot}`)).toEqual(['Metoprolol morning', 'Metoprolol night', 'Aspirin night']);
  });

  it('a strip of a stopped medicine at home is sent to the pharmacist', () => {
    const { instructions } = compilePlan(plan(['Stop Clopidogrel']));
    const strip = { id: 's', brand: 'Clopilet', generics: ['clopidogrel'], strengths: [75], tablets: 10, added_at: new Date().toISOString(), source: 'ocr' as const };
    expect(assessCabinet([strip], instructions).strips[0].status).toBe('not_on_plan');
  });
});

describe('rulebook: blocks across the whole plan', () => {
  const codes = (p: ReturnType<typeof plan>, cur?: { orders: Order[] }) => planBlocks(p, cur).map((b) => b.code);
  it('order sets are complete', () => ORDER_SETS.forEach((s) => expect(codes(plan(s.lines)), s.id).toEqual([])));
  it('empty, ordered twice (also by brand name), undecided home medicine', () => {
    expect(codes(plan([]))).toEqual(['empty']);
    expect(codes(plan(['Aspirin 75 mg at night ongoing', 'Ecosprin 150 mg after lunch ongoing']))).toEqual(['duplicate']);
    expect(codes({ ...plan(['Aspirin 75 mg at night ongoing']), home_meds: ['amlodipine'] })).toEqual(['home_undecided']);
    expect(codes({ ...plan(['Aspirin 75 mg at night ongoing', 'Stop amlodipine']), home_meds: ['amlodipine'] })).toEqual([]);
  });
  it('a medicine cannot vanish from a new version in silence', () => {
    const v1 = plan(['Clopidogrel 75 mg after breakfast for 12 months', 'Aspirin 75 mg after lunch ongoing']);
    expect(codes(plan(['Aspirin 75 mg after lunch ongoing'], 'p-v2'), v1)).toEqual(['dropped']);
    expect(codes(plan(['Aspirin 75 mg after lunch ongoing', 'Stop clopidogrel'], 'p-v2'), v1)).toEqual([]);
  });

  it('only what changed is taught again; what the family already explained stays', () => {
    const v1 = plan(['Clopidogrel 75 mg after breakfast for 12 months', 'Metoprolol 25 mg BD ongoing', 'Aspirin 75 mg after lunch ongoing']);
    const a = compilePlan(v1);
    const v2 = plan(['Stop clopidogrel', 'Metoprolol 50 mg BD ongoing', 'Continue Aspirin 75 mg after lunch ongoing', 'Ticagrelor 90 mg BD for 12 months'], 'p-v2');
    const b = compilePlan(v2, v1, a.instructions);
    expect(b.taught).toEqual(['p-v2-o1', 'p-v2-o2', 'p-v2-o4']);
    expect(b.instructions.find((i) => i.text.startsWith('Aspirin'))!.id).toBe('p-v1-o3');
    expect(b.instructions.find((i) => i.text.startsWith('Metoprolol'))!.simple_text.hi).toMatch(/^Dhyaan dijiye, yeh goli badli hai/);
  });

  it('a line explained in person is never spoken', () => {
    const p = plan(['Aspirin 75 mg after lunch ongoing', 'Avoid lifting heavy objects']);
    p.orders[1].in_person = true;
    expect(codes(p)).toEqual([]);
    expect(compilePlan(p).instructions.some((i) => /lifting/i.test(JSON.stringify(i)))).toBe(false);
  });

  it('no family gets another patient’s medicines: the sample day-3 list is never attached', () => {
    const { instructions } = compilePlan(plan(['Stop Clopidogrel', 'Warfarin 5 mg at night ongoing']));
    expect(JSON.stringify(instructions.map((i) => i.simple_text))).not.toMatch(/Roz chaar goliyan|Metoprolol|Atorvastatin/);
    expect(instructions.filter((i) => i.stage === 'day3')).toHaveLength(1);
  });
});
