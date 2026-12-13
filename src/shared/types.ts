// Shared data model — used by the Express server, the session engine and the React UI.

import type { CareCase } from './cases/types';
import type { OrderAction, PlanVersion } from './rulebook/types';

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
  /** field = a real person in the team's field test (/field); jury = a judge who scanned the stage QR code (/jury). */
  cohort?: 'field' | 'jury';
  /** Fictional patient from the seed. Anyone may open their screens; everybody else needs a signed family link. */
  sample?: boolean;
  /** What the family may know about the plan itself: which version they follow and what changed in it. */
  plan?: { version: number; state: 'waiting' | 'published' | 'withdrawn'; signed_by?: string; signed_at?: string; taught: string[] };
}

/** A live phone call as the dashboard sees it (number masked). Streamed over SSE as `event: ivr`. */
export interface LiveCallView {
  id: string;
  patientId: string;
  kind: SessionKind;
  /** masked, e.g. +91 ••••••••21 */
  to: string;
  status: 'queued' | 'ringing' | 'in_progress' | 'completed' | 'red_flag' | 'failed';
  /** what the call is asking right now */
  question?: string;
  log: { at: string; who: 'app' | 'family' | 'system'; text: string; verdict?: Verdict }[];
  createdAt: string;
  updatedAt: string;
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
  /** Plan-template key (i1, i2 …): pools results for the same instruction across patients. */
  template_key?: string;
  /** Set for medicine instructions: enables the "show me the pill" strip check. */
  medication?: Medication;
  /** The signed order this was compiled from (src/shared/rulebook). `key` is what the family has to do: same key, same teaching. */
  order?: { key: string; action: OrderAction; slots: DoseSlot[] };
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
  /** Explanation wordings under test / promoted (see Insights). */
  variants: ExplanationVariant[];
  /** Earlier discharges from this ward (anonymised), used only for Insights. */
  history: Attempt[];
  answers: ApprovedAnswer[];
  doses: DoseLog[];
  /** Problems from home, open until the family explains the answer back (src/shared/cases). */
  cases: CareCase[];
  /** Every version of every plan, newest last. Staff only. */
  plans: PlanVersion[];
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
