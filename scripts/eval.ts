// npm run eval — grader report on the tuning set and the held-out set. Prints every failure with the reason.
import { evaluate, formatReport, type Prediction } from '../src/shared/eval/metrics';
import { GOLD_SET, HOLDOUT_SET, predictRule } from '../src/shared/eval/runRule';

function show(title: string, preds: Prediction[]) {
  const report = evaluate(preds);
  console.log(formatReport(title, report));
  console.log(`\nfailures (${report.failures.length}):`);
  for (const f of report.failures) {
    console.log(`  [${f.key}${f.critical ? '*' : ''} ${f.lang}${f.tag ? ` ${f.tag}` : ''}] gold=${f.gold} got=${f.predicted}  "${f.transcript}"  — ${f.detail}`);
  }
  console.log('');
}

show('Rule grader — tuning set (GOLD_BASE + ASR noise)', predictRule(GOLD_SET));
show('Rule grader — HELD-OUT set (never tuned on)', predictRule(HOLDOUT_SET));
