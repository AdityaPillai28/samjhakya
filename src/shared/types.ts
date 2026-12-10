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
  /** Plan-template key (i1, i2 …): pools results for the same instruction across patients. */
  template_key?: string;
  /** Set for medicine instructions: enables the "show me the pill" strip check. */
  medication?: Medication;
}

export interface Medication {
  /** Generic name, as printed on Indian strips (e.g. clopidogrel). */
  generic: string;
  /** Common brand names printed on strips (e.g. Clopilet, Deplatt). */
  brand_aliases: string[];
  /** e.g. "75 mg" */
  strength?: string;
  /** How the family refers to it, spoken in the prompt ("the blood-thinner strip"). */
  label: Localized;
}

export type PillStatus = 'match' | 'mismatch' | 'combination' | 'unreadable';

export interface PillCheck {
  status: PillStatus;
  /** Text read off the strip (vision model or on-device OCR). */
  read_text: string;
  /** Name on the strip that matched the expected medicine. */
  matched?: string;
  /** For a mismatch / combination: the other medicine the strip appears to be. */
  other_drug?: string;
  /** Strength printed on the strip differs from the plan (needs a nurse look). */
  strength_mismatch?: boolean;
  /** Stored, cropped strip photo (served to signed-in nurses only). */
  image_ref?: string;
  source: 'vision' | 'ocr';
  note?: string;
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
  /** Present when this attempt was a "show me the pill" strip check rather than a spoken answer. */
  pill_check?: PillCheck;
  /** Which explanation wording the family heard ('base' = the plan's own simple_text). */
  variant_id?: string;
  /** Filled by the server: pools results across patients for the Insights view. */
  instruction_key?: string;
  lang?: Lang;
}

/** An alternative plain-language explanation of one template instruction, in one language. */
export interface ExplanationVariant {
  id: string;
  instruction_key: string;
  lang: Lang;
  simple_text: string;
  /** candidate: being A/B tested · live: promoted and now the plan's wording · retired: dropped or replaced */
  status: 'candidate' | 'live' | 'retired';
  origin: 'ai' | 'nurse';
  /** The wording this one was written to replace. */
  replaces_text: string;
  /** Why it was drafted: the most-missed elements at the time. */
  rationale: string;
  created_at: string;
  promoted_at?: string;
  retired_at?: string;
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
  /** Explanation wordings under test / promoted (see Insights). */
  variants: ExplanationVariant[];
  /** Earlier discharges from this ward (anonymised), used only for Insights. */
  history: Attempt[];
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
