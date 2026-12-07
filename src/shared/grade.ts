// Combines the rule grader with the (optional) AI grader.
// Final verdict = the stricter of the two. A critical item is never marked
// "understood" on a guess: unusable AI output is already forced to "wrong".
import { gradeRule, stricter } from './ruleGrader';
import type { AiResult, GradeResult, Instruction, Verdict } from './types';

export function combineGrades(
  rule: ReturnType<typeof gradeRule>,
  ai: AiResult | null,
  aiStatus: GradeResult['aiStatus'],
): GradeResult {
  const verdict = ai ? stricter(rule.verdict, ai.verdict) : rule.verdict;
  const missing = [...rule.missing];
  if (ai && ai.verdict !== 'understood' && ai.missing && !missing.includes(ai.missing)) missing.push(`AI: ${ai.missing}`);
  const parts = [`rule=${rule.verdict}${rule.danger ? ` (danger phrase "${rule.danger}")` : ''}`];
  if (ai) {
    const els = ai.elements?.length
      ? ` {${ai.elements.map((e) => `${e.name}: ${e.status}${e.verified ? '' : ' (unverified)'}`).join('; ')}}`
      : '';
    parts.push(`ai=${ai.verdict} conf=${ai.confidence}${els}${ai.note ? ` [${ai.note}]` : ''}`);
  }
  else parts.push(aiStatus === 'off' ? 'ai=off (key not set)' : 'ai=unavailable (rule verdict used)');
  parts.push(`final=${verdict}`);
  const needsReview = gradersDisagree(rule.verdict, ai);
  if (needsReview) parts.push('REVIEW: graders disagree');
  return { verdict, missing, rule, ai, aiStatus, needsReview, detail: parts.join('; ') };
}

/**
 * Disagreement worth a nurse's eyes: one grader says "understood" and the other does not.
 * Unusable (forced) AI replies are not a real opinion, so they never count.
 */
export function gradersDisagree(rule: Verdict, ai: AiResult | null): boolean {
  if (!ai || ai.forced) return false;
  return (rule === 'understood') !== (ai.verdict === 'understood');
}

/**
 * Self-consistency over several AI samples of the same answer. The strictest sample
 * wins; confidence becomes the share of samples that agree with it (capped by their
 * own mean confidence), so a split vote can never look certain.
 */
export function combineAiSamples(samples: (AiResult | null)[]): AiResult | null {
  const ok = samples.filter((s): s is AiResult => !!s);
  if (!ok.length) return null;
  if (ok.length === 1) return ok[0];
  const strictest = ok.reduce((a, b) => (stricter(a.verdict, b.verdict) === a.verdict ? a : b));
  const agree = ok.filter((s) => s.verdict === strictest.verdict).length;
  const meanConf = ok.reduce((s, x) => s + x.confidence, 0) / ok.length;
  const confidence = Math.round(Math.min(meanConf, agree / ok.length) * 100) / 100;
  const tally = (['understood', 'partly', 'wrong'] as Verdict[])
    .map((v) => [v, ok.filter((s) => s.verdict === v).length] as const)
    .filter(([, n]) => n > 0)
    .map(([v, n]) => `${v}×${n}`)
    .join(' ');
  const note = [`samples ${tally}`, strictest.note].filter(Boolean).join('; ');
  return { ...strictest, confidence, forced: ok.every((s) => s.forced), note };
}

/** Offline fallback used by the browser if /api/grade can't be reached. */
export function gradeLocally(item: Instruction, transcript: string, alternatives: string[] = []): GradeResult {
  return combineGrades(gradeRule(item, transcript, alternatives), null, 'unavailable');
}
