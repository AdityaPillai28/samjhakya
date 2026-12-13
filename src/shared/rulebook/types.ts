import type { AdviceKey } from './library';
import type { DoseSlot } from '../types';

export type OrderAction = 'new' | 'continue' | 'change' | 'stop';
export type OrderKind = 'medicine' | 'visit' | 'advice' | 'unknown';
/** ongoing = the doctor said there is no end date */
export type Duration = { n: number; unit: 'day' | 'week' | 'month' } | 'ongoing';

/** Layer 2: one line of the prescription as fields. null means "nobody has said it", and it is never guessed. */
export interface Order {
  id: string;
  kind: OrderKind;
  /** exactly what was said, typed or imported */
  source_line: string;
  source: 'voice' | 'typed' | 'import' | 'order set' | 'sample';

  drug: string | null;
  /** the name as it was heard, when it was close to a medicine but not exact: a person must confirm it */
  heard?: string;
  guesses?: string[];
  action: OrderAction;
  strength: number | null;
  /** tablets each time; 1 when the order gives the dose only as a strength */
  tablets: number;
  slots: DoseSlot[];
  food: 'before' | 'after' | null;
  duration: Duration | null;
  /** for the staff; never spoken */
  reason: string | null;

  visit_days?: number | null;
  advice?: AdviceKey;
  /** words in the line that no rule could place. They block the plan until a person deals with them. */
  leftover: string[];
  /** leftover words a person confirmed change nothing. Shown to the doctor before signing. */
  set_aside?: string[];
  /** a line with no approved sentence that the nurse will explain face to face; it is never spoken */
  in_person?: boolean;
}

export type BlockCode =
  | 'unknown_medicine' | 'confirm_name' | 'combination' | 'two_medicines' | 'no_strength' | 'odd_strength' | 'no_time' | 'no_duration'
  | 'leftover' | 'stop_conflict' | 'not_a_stop_line' | 'no_sentence' | 'no_visit_day' | 'duplicate' | 'home_undecided' | 'dropped' | 'empty';

export interface Block {
  code: BlockCode;
  order_id?: string;
  message: string;
}

export type PlanState = 'draft' | 'checked' | 'published' | 'superseded' | 'withdrawn';

/** Layer 3: one version of one patient's plan. Once published it is never edited; a change is a new version. */
export interface PlanVersion {
  id: string;
  patient_id: string;
  version: number;
  /** goes up with every edit; a signature counts only for the revision the doctor was looking at */
  rev: number;
  state: PlanState;
  orders: Order[];
  /** medicines the patient was already taking before admission: each needs a decision */
  home_meds: string[];
  rulebook: string;
  checked_by?: string;
  signed_by?: string;
  signed_at?: string;
  withdrawn_reason?: string;
  /** instruction ids the family still has to be taught in this version */
  taught: string[];
  events: { at: string; who: string; what: string }[];
}
