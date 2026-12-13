// The medicine cabinet: every strip in the house against the discharge plan.
// A model may READ a strip. This code DECIDES. Anything that is not simply right goes to a pharmacist;
// nothing here ever tells a family to stop or throw away a medicine.
import { doseSchedule, localDay } from '../doses';
import { COMBINATION_BRANDS, COMMON_OTHER_DRUGS, nameOnStrip, normalizeStrip, strengthsOnStrip, type StripReading } from '../pillMatch';
import type { Instruction, Medication } from '../types';
import type { CabinetView, RunsOut, StripEntry, StripView } from './types';

const DAY_MS = 86_400_000;
export const REFILL_DAYS = 3;
const pretty = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Which medicines are printed on this strip. Combination brands first: "Ecosprin AV" is not plain "Ecosprin". */
export function identifyStrip(reading: StripReading, planMeds: Medication[]): Pick<StripEntry, 'brand' | 'generics' | 'strengths'> {
  const norm = normalizeStrip([reading.text, ...(reading.drug_names ?? [])].join(' '));
  const strengths = strengthsOnStrip(norm);
  if (!norm) return { brand: '', generics: [], strengths };
  const combo = Object.entries(COMBINATION_BRANDS).find(([b]) => nameOnStrip(norm, b));
  if (combo) return { brand: pretty(combo[0]).replace(/\bAv\b/, 'AV').replace(/\bAm\b/, 'AM'), generics: combo[1], strengths };

  const known = [...planMeds, ...COMMON_OTHER_DRUGS.filter((o) => !planMeds.some((m) => m.generic === o.generic))];
  const hits = known
    .map((m) => ({ generic: m.generic, name: [...m.brand_aliases, m.generic].find((n) => nameOnStrip(norm, n)) }))
    .filter((h): h is { generic: string; name: string } => !!h.name);
  if (hits.length) return { brand: pretty(hits[0].name), generics: hits.map((h) => h.generic), strengths };
  // A name we do not know is still a fact worth showing the pharmacist.
  const unknown = (reading.drug_names ?? []).map((d) => d.trim()).find(Boolean);
  return unknown ? { brand: unknown.slice(0, 60), generics: [unknown.toLowerCase().slice(0, 60)], strengths } : { brand: '', generics: [], strengths };
}

const mg = (s?: string) => Number(s?.match(/(\d+(?:\.\d+)?)/)?.[1] ?? NaN);
const sameBrand = (a: StripEntry, b: StripEntry) => normalizeStrip(a.brand) === normalizeStrip(b.brand);

export function assessCabinet(strips: StripEntry[], instructions: Instruction[], nowMs = Date.now()): CabinetView {
  const plan = instructions.filter((i) => i.stage === 'discharge' && i.medication);
  const forGeneric = (g: string) => plan.find((i) => i.medication!.generic === g);
  const sorted = [...strips].sort((a, b) => a.added_at.localeCompare(b.added_at));

  const view = sorted.map((s, idx): StripView => {
    const mine = s.generics.map(forGeneric).filter((i): i is Instruction => !!i);
    const base = { ...s, instruction_ids: mine.map((i) => i.id) };
    const combo = s.generics.length > 1;
    if (!s.generics.length) return { ...base, status: 'unreadable', note: 'The strip could not be read.' };
    if (!mine.length) return { ...base, status: 'not_on_plan', note: `${s.brand} (${s.generics.join(' + ')}) is not in the discharge plan.` };

    // The same medicine twice. A combination tablet is the one flagged, whichever strip came first;
    // between two brands of one medicine, the later one is. More of the SAME strip is just more stock.
    const clash = sorted.filter((o, j) => o !== s && !sameBrand(o, s) && o.generics.some((g) => s.generics.includes(g)) && (combo ? o.generics.length === 1 || j < idx : o.generics.length === 1 && j < idx));
    if (clash.length) {
      const overlap = s.generics.filter((g) => clash.some((o) => o.generics.includes(g)));
      return {
        ...base, status: 'duplicate', with: clash.map((o) => o.brand), overlap,
        note: combo
          ? `${s.brand} holds ${s.generics.join(' and ')}. Together with ${clash.map((o) => o.brand).join(' and ')}, the family may give ${overlap.join(' and ')} twice.`
          : `${s.brand} and ${clash.map((o) => o.brand).join(' and ')} are the same medicine (${overlap.join(', ')}). Giving both would be a double dose.`,
      };
    }
    if (combo) return { ...base, status: 'not_on_plan', note: `${s.brand} holds ${s.generics.join(' and ')} in one tablet. The plan lists them separately.` };

    const want = mg(mine[0].medication!.strength);
    if (Number.isFinite(want) && s.strengths.length && !s.strengths.includes(want)) {
      return { ...base, status: 'wrong_strength', note: `The strip says ${s.strengths.join('/')} mg. The plan says ${mine[0].medication!.strength}.` };
    }
    const g = mine[0].medication!;
    const same = normalizeStrip(s.brand) === normalizeStrip(g.generic);
    return { ...base, status: 'on_plan', note: `${same ? `This is the plan's ${g.generic}` : `${s.brand} is the same medicine as the plan's ${g.generic}`}${g.strength ? ` ${g.strength}` : ''}.${s.strengths.length ? '' : ' The strength could not be read.'}` };
  });

  const covered = new Set(view.flatMap((v) => v.instruction_ids));
  const missing = plan.filter((i) => !covered.has(i.id)).map((i) => ({ instruction_id: i.id, medicine: medName(i), critical: i.critical }));

  const runs_out: RunsOut[] = [];
  for (const ins of plan) {
    const perDay = doseSchedule([ins]).length;
    // Two brands of one medicine are one stock. A combination or wrong-strength strip is not counted as the plan's medicine.
    const stock = view.filter((v) => v.generics.length === 1 && v.instruction_ids.includes(ins.id) && (v.status === 'on_plan' || v.status === 'duplicate'));
    if (!perDay || !stock.length) continue;
    const firstDay = Math.min(...stock.map((v) => Date.parse(v.added_at)));
    const total = stock.reduce((n, v) => n + v.tablets, 0);
    const used = Math.floor(Math.max(0, nowMs - firstDay) / DAY_MS) * perDay;
    const left = Math.max(0, total - used);
    const days = Math.floor(left / perDay);
    runs_out.push({ instruction_id: ins.id, medicine: medName(ins), critical: ins.critical, tablets_left: left, per_day: perDay, days_left: days, date: localDay(nowMs + days * DAY_MS) });
  }
  return { strips: view, missing, runs_out: runs_out.sort((a, b) => a.days_left - b.days_left) };
}

export function medName(i: Instruction): string {
  return pretty(i.medication?.generic ?? i.text.split(/[\s:(]/)[0]);
}

export const refillDue = (v: CabinetView) => v.runs_out.filter((r) => r.days_left <= REFILL_DAYS);
export const needsPharmacist = (s: StripView) => s.status !== 'on_plan' && s.status !== 'unreadable';
