// Shared contract for the resolution engine. Do not change without telling the other two sessions.
import type { Lang, Verdict } from '../types';

export type CaseKind =
  | 'emergency'        // call 108 now
  | 'symptom'          // needs a doctor today
  | 'stop_medicine'    // someone outside the hospital said to stop a medicine
  | 'medicine_supply'  // ran out, not in stock, too expensive
  | 'medicine_mixup'   // different brand, old strips at home, duplicate
  | 'dose_problem'     // double dose, missed dose
  | 'appointment'      // OPD visit, transport, nobody to go along
  | 'papers'           // lost summary, insurance papers
  | 'wellbeing'        // low mood, not eating, caregiver exhausted
  | 'question';        // anything else

export type CaseUrgency = 'now' | 'today' | 'soon';
export type CaseOwner = 'nurse' | 'doctor' | 'pharmacist' | 'opd_desk' | 'asha' | 'family';
/**
 * open -> taken -> answered -> solved. "answered" = the hospital replied.
 * "solved" = the FAMILY explained the answer back correctly, or confirmed a practical fix.
 */
export type CaseStatus = 'open' | 'taken' | 'answered' | 'solved' | 'reopened';

export interface CaseEvent {
  at: string;
  who: CaseOwner | 'app';
  text: string;
  /** Set when this event is the family explaining the answer back. */
  verdict?: Verdict;
}

/** What the family must be able to say before a case can close. */
export interface CaseCheck {
  /** Open question in the family's language, never yes/no. */
  question: string;
  key_elements: { name: string; phrases: string[] }[];
  danger_phrases: string[];
}

export interface CareCase {
  id: string;
  patient_id: string;
  kind: CaseKind;
  urgency: CaseUrgency;
  owner: CaseOwner;
  status: CaseStatus;
  /** Short English title for the ward, e.g. "Dentist asked to stop the blood thinner". */
  title: string;
  /** The family's exact words. */
  said: string;
  lang: Lang;
  /** What the family was told straight away (approved wording). */
  promise: string;
  /** The next concrete action, for the owner. */
  next_step: string;
  /** The hospital's reply, spoken to the family. */
  answer?: string;
  /** Present when closing needs understanding; absent when a plain yes is enough (e.g. papers resent). */
  check?: CaseCheck;
  check_attempts: number;
  facts: Record<string, string>;
  opened_at: string;
  due_at: string;
  solved_at?: string;
  instruction_id?: string;
  alert_id?: string;
  events: CaseEvent[];
}

export interface OpenCaseInput {
  patient_id: string;
  said: string;
  lang: Lang;
  /** Set when the caller already knows (e.g. a refill running out); otherwise worked out from `said`. */
  kind?: CaseKind;
  title?: string;
  facts?: Record<string, string>;
  instruction_id?: string;
}

/** Reply to POST /api/cases/:id/confirm */
export interface ConfirmResult {
  case: CareCase;
  /** solved | try_again (explained once more) | human (wrong twice, someone will call) | unclear (not heard) */
  result: 'solved' | 'try_again' | 'human' | 'unclear';
  /** What to speak back to the family. */
  reply: string;
  verdict?: Verdict;
  missing?: string[];
}
