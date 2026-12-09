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
  /** Community health worker (ASHA) for the patient's village/ward: alerted on a home emergency. */
  asha?: { name: string; phone: string; area: string };
  /** Index admission, for the LACE readmission-risk baseline (from the EHR). */
  admission?: AdmissionInfo;
  /** Family's consent to calls and data use (DPDP Act 2023), captured by voice. */
  consent?: ConsentRecord;
}

export interface AdmissionInfo {
  /** length of stay in days */
  los_days: number;
  /** admitted through emergency */
  emergent: boolean;
  /** Charlson comorbidity index */
  charlson: number;
  /** emergency visits in the 6 months before admission */
  ed_visits_6m: number;
}

export interface ConsentRecord {
  granted: boolean;
  at: string;
  method: 'voice' | 'nurse';
  /** what the family said (voice consent is kept verbatim as evidence) */
  transcript: string;
  /** consent text version the family heard */
  version: string;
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

/** One step of an alert's escalation ladder. */
export interface Escalation {
  to: 'family' | 'ward' | 'doctor' | 'asha';
  channel: 'voice' | 'dashboard' | 'sms' | 'call';
  note: string;
  at: string;
  /** true when no real SMS/call provider is configured (shown as simulated in the UI) */
  simulated: boolean;
}

export type AlertKind = 'not_understood' | 'red_flag' | 'dose_missed' | 'question';

export interface Alert {
  id: string;
  patient_id: string;
  instruction_id: string | null;
  kind: AlertKind;
  reason: string;
  transcript: string;
  resolved: boolean;
  created_at: string;
  /** urgent = emergency ladder (108, doctor, ASHA); callback = nurse calls the family back today */
  level?: 'urgent' | 'callback';
  escalations?: Escalation[];
  /** when a nurse acknowledged it; urgent alerts not acknowledged in time escalate to the on-call doctor */
  acknowledged_at?: string;
}

export interface OutOfPlanQuestion {
  id: string;
  patient_id: string;
  instruction_id: string;
  /** 'line' = asked on the family voice line, outside any check */
  session_kind: SessionKind | 'line';
  transcript: string;
  created_at: string;
  /** open = waiting for the nurse; answered = nurse answered it; auto = answered by voice from approved content */
  status?: 'open' | 'answered' | 'auto';
  answer_id?: string;
  /** what the voice line said back (for auto answers) */
  reply?: string;
}

/** A clinician-approved answer: written once, then spoken by voice whenever a family asks the same thing. */
export interface ApprovedAnswer {
  id: string;
  /** null = applies to every patient */
  patient_id: string | null;
  /** words that must appear in a question for this answer to be used */
  keywords: string[];
  question: string;
  answer: string;
  lang: Lang;
  approved_by: string;
  created_at: string;
  uses: number;
}

export type DoseSlot = 'morning' | 'afternoon' | 'night';

export interface DoseLog {
  id: string;
  patient_id: string;
  instruction_id: string;
  medicine: string;
  slot: DoseSlot;
  /** YYYY-MM-DD (local day of the reminder) */
  date: string;
  status: 'taken' | 'missed' | 'unclear';
  transcript: string;
  created_at: string;
}

export interface DbState {
  patients: Patient[];
  instructions: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
  questions: OutOfPlanQuestion[];
  answers: ApprovedAnswer[];
  doses: DoseLog[];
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
