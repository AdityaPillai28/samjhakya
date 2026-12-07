// npm run eval:ai — live evaluation of the AI grader and the combined (rule + AI) verdict
// on the held-out set. Needs LLM_API_KEY (and optionally LLM_BASE_URL / LLM_MODEL /
// LLM_SAMPLES) in the environment; it calls the provider once per case per sample.
//   npm run eval:ai             → held-out set (120 cases)
//   npm run eval:ai -- --all    → tuning + held-out sets
import { aiEnabled, gradeWithAi, SAMPLES } from '../server/aiGrader';
import { combineGrades } from '../src/shared/grade';
import { evaluate, formatReport, type Prediction } from '../src/shared/eval/metrics';
import { GOLD_SET, HOLDOUT_SET, instructionFor } from '../src/shared/eval/runRule';
import { detectRedFlag, gradeRule } from '../src/shared/ruleGrader';

if (!aiEnabled) {
  console.error('LLM_API_KEY is not set — nothing to evaluate. Set it (see .env.example) and run again.');
  process.exit(1);
}

const cases = process.argv.includes('--all') ? [...GOLD_SET, ...HOLDOUT_SET] : HOLDOUT_SET;
const CONCURRENCY = 3;
const aiOnly: Prediction[] = [];
const combined: Prediction[] = [];
let unavailable = 0;
let disagreements = 0;

async function one(i: number) {
  const c = cases[i];
  const ins = instructionFor(c.key);
  const flag = ins.stage === 'day3' ? detectRedFlag(c.transcript) : null;
  if (flag) {
    const p = { ...c, critical: ins.critical, predicted: 'wrong' as const, detail: `red flag "${flag}"` };
    aiOnly.push(p);
    combined.push(p);
    return;
  }
  const rule = gradeRule(ins, c.transcript);
  const ai = await gradeWithAi(ins, c.transcript, c.lang === 'kn' ? 'kn' : c.lang === 'en' ? 'en' : 'hi');
  if (!ai) unavailable++;
  const g = combineGrades(rule, ai, ai ? 'on' : 'unavailable');
  if (g.needsReview) disagreements++;
  aiOnly.push({ ...c, critical: ins.critical, predicted: ai?.verdict ?? 'wrong', detail: ai ? `${ai.missing} ${ai.note}` : 'AI unavailable' });
  combined.push({ ...c, critical: ins.critical, predicted: g.verdict, detail: g.detail });
}

let next = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < cases.length) await one(next++);
  }),
);

console.log(`samples per answer: ${SAMPLES} · AI unavailable on ${unavailable}/${cases.length} · graders disagreed on ${disagreements}\n`);
console.log(formatReport('AI grader alone', evaluate(aiOnly)));
console.log('');
const report = evaluate(combined);
console.log(formatReport('Combined (stricter of rule + AI) — what families experience', report));
console.log(`\nfailures (${report.failures.length}):`);
for (const f of report.failures) console.log(`  [${f.key}${f.critical ? '*' : ''} ${f.lang}] gold=${f.gold} got=${f.predicted}  "${f.transcript}"\n      ${f.detail}`);
