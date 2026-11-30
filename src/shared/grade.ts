// Combines the rule grader with the (optional) AI grader.
// Final verdict = the stricter of the two. A critical item is never marked
// "understood" on a guess: unusable AI output is already forced to "wrong".
import { gradeRule, stricter } from './ruleGrader';
import type { AiResult, GradeResult, Instruction } from './types';

export function combineGrades(
  rule: ReturnType<typeof gradeRule>,
  ai: AiResult | null,
  aiStatus: GradeResult['aiStatus'],
): GradeResult {
  const verdict = ai ? stricter(rule.verdict, ai.verdict) : rule.verdict;
  const missing = [...rule.missing];
  if (ai && ai.verdict !== 'understood' && ai.missing && !missing.includes(ai.missing)) missing.push(`AI: ${ai.missing}`);
  const parts = [`rule=${rule.verdict}${rule.danger ? ` (danger phrase "${rule.danger}")` : ''}`];
  if (ai) parts.push(`ai=${ai.verdict} conf=${ai.confidence}${ai.forced ? ` [${ai.note}]` : ''}`);
  else parts.push(aiStatus === 'off' ? 'ai=off (key not set)' : 'ai=unavailable (rule verdict used)');
  parts.push(`final=${verdict}`);
  return { verdict, missing, rule, ai, aiStatus, detail: parts.join('; ') };
}

/** Offline fallback used by the browser if /api/grade can't be reached. */
export function gradeLocally(item: Instruction, transcript: string): GradeResult {
  return combineGrades(gradeRule(item, transcript), null, 'unavailable');
}
