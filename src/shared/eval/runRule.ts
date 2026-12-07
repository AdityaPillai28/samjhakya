// Run the deterministic pipeline (day-3 red-flag check → rule grader) over the gold set.
import { detectRedFlag, gradeRule } from '../ruleGrader';
import { buildInstructions } from '../seed';
import { buildGoldSet } from './augment';
import { GOLD_BASE, GOLD_HOLDOUT, type GoldCase } from './goldSet';
import { evaluate, type Prediction } from './metrics';

const plan = buildInstructions('ramesh');
export const instructionFor = (key: string) => {
  const ins = plan.find((i) => i.id === `ramesh-${key}`);
  if (!ins) throw new Error(`gold set references unknown instruction ${key}`);
  return ins;
};

export const GOLD_SET = buildGoldSet(GOLD_BASE);
export const HOLDOUT_SET = buildGoldSet(GOLD_HOLDOUT);

export function predictRule(cases: GoldCase[] = GOLD_SET): Prediction[] {
  return cases.map((c) => {
    const ins = instructionFor(c.key);
    // Same order as the engine: on the day-3 call a red flag stops the call before grading.
    const flag = ins.stage === 'day3' ? detectRedFlag(c.transcript) : null;
    const r = flag ? null : gradeRule(ins, c.transcript);
    return {
      ...c,
      critical: ins.critical,
      predicted: flag ? 'wrong' : r!.verdict,
      detail: flag ? `red flag "${flag}"` : `missing: ${r!.missing.join('; ') || '-'}${r!.danger ? ` · danger "${r!.danger}"` : ''}`,
    };
  });
}

export const ruleReport = (cases: GoldCase[] = GOLD_SET) => evaluate(predictRule(cases));
