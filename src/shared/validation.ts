// Clinical validation metrics and CSV export for nurse-vs-automated teach-back concordance.

import type { Attempt, DbState, Instruction, Verdict } from './types';

export interface ValidationStats {
  totalAttempts: number;
  reviewedCount: number;
  agreements: number;
  agreementRate: number | null;
  /** Safety metric: critical item graded "understood" automatically, but nurse marked "partly" or "wrong". */
  criticalFalsePasses: number;
  /** Conservative metric: automated grader marked "partly"/"wrong", nurse marked "understood". */
  overStrictCount: number;
  /** Attempts where the rule and AI graders disagreed. */
  disagreements: number;
  /** ...of which no nurse has reviewed yet. */
  disagreementsUnreviewed: number;
  matrix: Record<Verdict, Record<Verdict, number>>;
}

const emptyMatrix = (): Record<Verdict, Record<Verdict, number>> => ({
  understood: { understood: 0, partly: 0, wrong: 0 },
  partly: { understood: 0, partly: 0, wrong: 0 },
  wrong: { understood: 0, partly: 0, wrong: 0 },
});

export function computeValidationStats(attempts: Attempt[], instructions: Instruction[]): ValidationStats {
  const byId = new Map(instructions.map((i) => [i.id, i]));
  const matrix = emptyMatrix();
  let reviewedCount = 0;
  let agreements = 0;
  let criticalFalsePasses = 0;
  let overStrictCount = 0;
  let disagreements = 0;
  let disagreementsUnreviewed = 0;

  for (const a of attempts) {
    if (a.needs_review) {
      disagreements++;
      if (!a.clinician_review) disagreementsUnreviewed++;
    }
    const rev = a.clinician_review;
    if (!rev) continue;
    reviewedCount++;
    matrix[a.verdict][rev.nurse_verdict]++;
    if (a.verdict === rev.nurse_verdict) {
      agreements++;
    } else {
      const ins = byId.get(a.instruction_id);
      if (ins?.critical && a.verdict === 'understood' && rev.nurse_verdict !== 'understood') {
        criticalFalsePasses++;
      }
      if (a.verdict !== 'understood' && rev.nurse_verdict === 'understood') {
        overStrictCount++;
      }
    }
  }

  return {
    totalAttempts: attempts.length,
    reviewedCount,
    agreements,
    agreementRate: reviewedCount > 0 ? Math.round((agreements / reviewedCount) * 100) : null,
    criticalFalsePasses,
    overStrictCount,
    disagreements,
    disagreementsUnreviewed,
    matrix,
  };
}

function csvCell(v: unknown): string {
  const s = String(v ?? '').replace(/\r?\n/g, ' ');
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportValidationCsv(state: DbState, patientId?: string): string {
  const patients = new Map(state.patients.map((p) => [p.id, p]));
  const instructions = new Map(state.instructions.map((i) => [i.id, i]));
  const rows = state.attempts.filter((a) => !patientId || a.patient_id === patientId);

  const header = [
    'attempt_id',
    'created_at',
    'patient_id',
    'patient_name',
    'language',
    'session_kind',
    'instruction_id',
    'critical',
    'instruction_text',
    'attempt_no',
    'demo',
    'transcript',
    'auto_verdict',
    'missing',
    'grader_detail',
    'nurse_verdict',
    'agrees',
    'nurse_note',
    'reviewed_at',
    'graders_disagree',
  ];

  const lines = [header.join(',')];
  for (const a of rows) {
    const p = patients.get(a.patient_id);
    const ins = instructions.get(a.instruction_id);
    const r = a.clinician_review;
    lines.push(
      [
        a.id,
        a.created_at,
        a.patient_id,
        p?.name ?? '',
        p?.language ?? '',
        a.session_kind,
        a.instruction_id,
        ins?.critical ? 'true' : 'false',
        ins?.text ?? '',
        a.attempt_no,
        a.demo ? 'true' : 'false',
        a.transcript,
        a.verdict,
        a.missing.join('; '),
        a.grader_detail,
        r?.nurse_verdict ?? '',
        r ? String(r.agrees) : '',
        r?.note ?? '',
        r?.reviewed_at ?? '',
        a.needs_review ? 'true' : 'false',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}
