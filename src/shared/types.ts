// Shared data model — used by the Express server, the session engine and the React UI.

export type Lang = 'hi' | 'kn' | 'en';
export type Localized = Record<Lang, string>;
export type Verdict = 'understood' | 'partly' | 'wrong';
export type SessionKind = 'discharge' | 'day3';
export type PatientStatus = 'not_started' | 'in_progress' | 'all_clear' | 'alert';

export interface KeyElement {
  name: string;
  phrases: string[];
  /**
   * Optional open question about just this element (approved wording, never yes/no).
   * Asked after a "partly" answer that missed this element; the reply is graded
   * together with the previous answer.
   */
  followup?: Localized;
}

export interface Patient {
  id: string;
  name: string;
  age: number;
  condition: string;
  caregiver: string;
  caregiver_relation: string;
  phone: string;
  language: Lang;
  status: PatientStatus;
  /** Set while a family check / day-3 call is running. */
  active_session: SessionKind | null;
  discharge_date: string;
  ehr_mrn?: string;
  plan_source?: 'template' | 'nurse' | 'ehr';
}

export interface Instruction {
  id: string;
  patient_id: string;
  position: number;
  /** discharge = bedside plan, day3 = extra questions asked only on the home call */
  stage: SessionKind;
  /** The doctor's wording (shown to the nurse). */
  text: string;
  /** Plain-language explanation — the ONLY content ever spoken as a re-explanation. */
  simple_text: Localized;
  /** 3 open-ended wordings per language (never yes/no). */
  questions: Record<Lang, string[]>;
  critical: boolean;
  key_elements: KeyElement[];
  danger_phrases: string[];
  source?: 'template' | 'nurse' | 'ehr';
}

export interface ClinicianReview {
  nurse_verdict: Verdict;
  agrees: boolean;
  note: string;
  reviewed_at: string;
}

export interface Attempt {
  id: string;
  patient_id: string;
  instruction_id: string;
  session_kind: SessionKind;
  attempt_no: number;
  transcript: string;
  verdict: Verdict;
  missing: string[];
  grader_detail: string;
  demo: boolean;
  created_at: string;
  /** Rule and AI graders disagreed on whether this was understood: a nurse should look at it. */
  needs_review?: boolean;
  clinician_review?: ClinicianReview;
}

export interface Alert {
  id: string;
  patient_id: string;
  instruction_id: string | null;
  kind: 'not_understood' | 'red_flag';
  reason: string;
  transcript: string;
  resolved: boolean;
  created_at: string;
}

export interface OutOfPlanQuestion {
  id: string;
  patient_id: string;
  instruction_id: string;
  session_kind: SessionKind;
  transcript: string;
  created_at: string;
}

export interface DbState {
  patients: Patient[];
  instructions: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
  questions: OutOfPlanQuestion[];
}

export interface RuleResult {
  verdict: Verdict;
  matched: string[];
  missing: string[];
  danger: string | null;
}

export type AiElementStatus = 'correct' | 'missing' | 'contradicted';

export interface AiElement {
  name: string;
  status: AiElementStatus;
  /** Words the model quoted from the transcript as proof. */
  evidence: string;
  /** false when a "correct" claim's evidence was not found in the transcript (it is then counted as missing). */
  verified: boolean;
}

export interface AiResult {
  verdict: Verdict;
  /** Per-key-element judgement; absent when the model replied in the legacy single-verdict format. */
  elements?: AiElement[];
  missing: string;
  confidence: number;
  /** true when the reply was unusable (bad JSON / low confidence) and was forced to "wrong" */
  forced: boolean;
  note: string;
}

export interface GradeResult {
  verdict: Verdict;
  missing: string[];
  rule: RuleResult;
  ai: AiResult | null;
  aiStatus: 'on' | 'off' | 'unavailable';
  /** Rule and AI disagree about "understood" — the stricter verdict is still used, and the attempt is flagged for nurse review. */
  needsReview: boolean;
  detail: string;
}
