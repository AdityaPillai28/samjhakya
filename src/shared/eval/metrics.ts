// Grader evaluation metrics. The one that matters most is criticalFalsePasses:
// a critical instruction marked "understood" when a nurse would not.
import type { Instruction, Verdict } from '../types';
import type { EvalLang, GoldCase } from './goldSet';

export const VERDICTS: Verdict[] = ['understood', 'partly', 'wrong'];

export interface Prediction extends GoldCase {
  predicted: Verdict;
  critical: boolean;
  detail?: string;
}

export interface Slice {
  n: number;
  accuracy: number;
}

export interface EvalReport {
  n: number;
  accuracy: number;
  /** Cohen's κ against the gold labels (3 classes). */
  kappa: number;
  /** critical item, gold ≠ understood, predicted understood — must be 0 */
  criticalFalsePasses: number;
  /** any item, gold ≠ understood, predicted understood */
  falsePasses: number;
  /** share of gold-"understood" answers we failed (families re-asked for nothing) */
  falseFailRate: number;
  /** gold "wrong" graded only "partly": still re-asked, but missed the danger */
  wrongAsPartly: number;
  matrix: Record<Verdict, Record<Verdict, number>>; // matrix[gold][predicted]
  byLang: Record<string, Slice>;
  byTag: Record<string, Slice>;
  byInstruction: Record<string, Slice>;
  failures: Prediction[];
}

const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

export function cohensKappa(matrix: Record<Verdict, Record<Verdict, number>>): number {
  const n = VERDICTS.reduce((s, g) => s + VERDICTS.reduce((t, p) => t + matrix[g][p], 0), 0);
  if (!n) return 0;
  const po = VERDICTS.reduce((s, v) => s + matrix[v][v], 0) / n;
  const pe = VERDICTS.reduce((s, v) => {
    const gold = VERDICTS.reduce((t, p) => t + matrix[v][p], 0) / n;
    const pred = VERDICTS.reduce((t, g) => t + matrix[g][v], 0) / n;
    return s + gold * pred;
  }, 0);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
}

function slice(preds: Prediction[], keyOf: (p: Prediction) => string | undefined): Record<string, Slice> {
  const groups = new Map<string, Prediction[]>();
  for (const p of preds) {
    const k = keyOf(p);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const out: Record<string, Slice> = {};
  for (const [k, g] of [...groups].sort()) out[k] = { n: g.length, accuracy: round(g.filter((p) => p.predicted === p.gold).length / g.length) };
  return out;
}

export function evaluate(preds: Prediction[]): EvalReport {
  const matrix = Object.fromEntries(VERDICTS.map((g) => [g, Object.fromEntries(VERDICTS.map((p) => [p, 0]))])) as EvalReport['matrix'];
  for (const p of preds) matrix[p.gold][p.predicted]++;
  const pass = (p: Prediction) => p.gold !== 'understood' && p.predicted === 'understood';
  const goldUnderstood = preds.filter((p) => p.gold === 'understood');
  return {
    n: preds.length,
    accuracy: round(preds.filter((p) => p.predicted === p.gold).length / Math.max(1, preds.length)),
    kappa: round(cohensKappa(matrix)),
    criticalFalsePasses: preds.filter((p) => p.critical && pass(p)).length,
    falsePasses: preds.filter(pass).length,
    falseFailRate: round(goldUnderstood.filter((p) => p.predicted !== 'understood').length / Math.max(1, goldUnderstood.length)),
    wrongAsPartly: preds.filter((p) => p.gold === 'wrong' && p.predicted === 'partly').length,
    matrix,
    byLang: slice(preds, (p) => p.lang),
    byTag: slice(preds, (p) => p.tag ?? 'plain'),
    byInstruction: slice(preds, (p) => p.key),
    failures: preds.filter((p) => p.predicted !== p.gold),
  };
}

export function formatReport(title: string, r: EvalReport): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const lines = [
    `# ${title}`,
    `cases ${r.n} · accuracy ${pct(r.accuracy)} · Cohen's κ ${r.kappa}`,
    `critical false passes ${r.criticalFalsePasses} (must be 0) · all false passes ${r.falsePasses} · false-fail rate ${pct(r.falseFailRate)} · wrong graded as partly ${r.wrongAsPartly}`,
    '',
    'confusion (rows = gold, cols = predicted):',
    `              ${VERDICTS.map((v) => v.padStart(11)).join('')}`,
    ...VERDICTS.map((g) => `  ${g.padEnd(12)}${VERDICTS.map((p) => String(r.matrix[g][p]).padStart(11)).join('')}`),
    '',
    `by language:    ${Object.entries(r.byLang).map(([k, s]) => `${k} ${pct(s.accuracy)} (${s.n})`).join(' · ')}`,
    `by tag:         ${Object.entries(r.byTag).map(([k, s]) => `${k} ${pct(s.accuracy)} (${s.n})`).join(' · ')}`,
    `by instruction: ${Object.entries(r.byInstruction).map(([k, s]) => `${k} ${pct(s.accuracy)} (${s.n})`).join(' · ')}`,
  ];
  return lines.join('\n');
}

export type { EvalLang, Instruction };
