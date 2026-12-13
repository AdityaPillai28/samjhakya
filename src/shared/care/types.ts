// What the family has at home, who helps them, and what an outside doctor may see.
import type { Lang } from '../types';

/** One strip in the house, as read from its photo. */
export interface StripEntry {
  id: string;
  /** name printed on the strip, e.g. "Deplatt" */
  brand: string;
  /** medicines inside: one, or several for a combination tablet; empty = could not be read */
  generics: string[];
  /** mg values printed on the strip */
  strengths: number[];
  tablets: number;
  added_at: string;
  image_ref?: string;
  source: 'vision' | 'ocr';
}

export type StripStatus = 'on_plan' | 'duplicate' | 'wrong_strength' | 'not_on_plan' | 'unreadable';

export interface StripView extends StripEntry {
  status: StripStatus;
  /** plan instructions this strip serves */
  instruction_ids: string[];
  /** other strip(s) it doubles up with */
  with?: string[];
  /** the medicine given twice, for a duplicate */
  overlap?: string[];
  /** plain explanation, in the ward's English */
  note: string;
}

export interface RunsOut {
  instruction_id: string;
  medicine: string;
  critical: boolean;
  tablets_left: number;
  per_day: number;
  days_left: number;
  /** YYYY-MM-DD: first day without a full dose */
  date: string;
}

export interface CabinetView {
  strips: StripView[];
  /** plan medicines with no strip in the house; only meaningful once a strip has been added */
  missing: { instruction_id: string; medicine: string; critical: boolean }[];
  runs_out: RunsOut[];
}

export interface CircleMember {
  name: string;
  relation: string;
  /** gives = gives the medicines; decides = decides and pays; nearby = can go along */
  role: 'gives' | 'decides' | 'nearby';
  place: string;
}

/** Facts the patient record does not hold; a nurse fills them in. null = not recorded (never guessed). */
export interface CardFacts {
  event: string | null;
  event_date: string | null;
  allergies: string | null;
  hospital_contact: string | null;
  treating_doctor: string | null;
}

export interface CareView {
  cabinet: CabinetView;
  circle: CircleMember[];
  card_token: string | null;
  card_enabled: boolean;
  card_facts: CardFacts;
}

export type CardReason = 'tooth' | 'surgery' | 'bleeding' | 'other';

/** What anyone holding the QR code sees. No phone number of the family, no id, no full record. */
export interface PublicCard {
  name: string;
  age: number;
  language: Lang;
  caregiver: string;
  condition: string;
  facts: CardFacts;
  thinners: { instruction_id: string; medicine: string; rule: string }[];
  others: string[];
  /** the outside doctor's last request from this card */
  request: { medicine: string; reason: CardReason; at: string; status: 'sent' | 'seen' | 'answered'; answer?: string } | null;
}
