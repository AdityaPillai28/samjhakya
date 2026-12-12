// The dentist story (day 5), as performed on /story. Every word the family says, and the doctor's
// suggested answer, lives here. Each has a Devanagari twin in src/shared/hindiSpeech.ts (Daivik's block).
import type { Lang } from '../../shared/types';

export const STORY_PATIENT_ID = 'ramesh';
export const STORY_LANG: Lang = 'hi';

export const STORY_PEOPLE = {
  patient: 'Ramesh, 62, new stent',
  family: 'Savitri',
  familyRole: 'his wife, gives the pills',
  son: 'Suresh',
  sonRole: 'their son, in another city',
};

/** Savitri's words, as she would say them. */
export const SAID = {
  problem: 'Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo.',
  wrong: 'Theek hai, kal se goli band.',
  right: 'Goli roz deni hai, doctor bole bina band nahi karni.',
};

/**
 * SAMPLE: needs cardiologist sign-off.
 * Only a fallback for rehearsal: on stage the cardiologist dictates their own answer into the desk.
 */
export const SAMPLE_DOCTOR_ANSWER =
  'Goli band mat kijiye. Stent ke baad yeh goli zaroori hai. Dentist se kahiye ki daant nikalne se pehle mujhse baat karein.';

/** Plain English under the Hindi, for anyone in the room who does not read it. Display only: never spoken. */
export const ENGLISH: Record<string, string> = {
  [SAID.problem]: 'The dentist says to stop the blood-thinning tablet before he pulls a tooth.',
  [SAID.wrong]: 'Okay, no more tablet from tomorrow.',
  [SAID.right]: 'Give the tablet every day. Never stop it unless the doctor says so.',
  [SAMPLE_DOCTOR_ANSWER]: 'Do not stop it. After a stent this tablet is essential. Ask the dentist to call me before any extraction.',
};

export const CLOSING = 'Solved isn’t when we answer. It’s when the family understands.';

export interface Step {
  n: number;
  caption: string;
}

export const STEPS: Step[] = [
  { n: 1, caption: 'Day 5. Savitri says the problem in one sentence.' },
  { n: 2, caption: 'It lands on the hospital desk, with an owner and a deadline.' },
  { n: 3, caption: 'The cardiologist dictates the answer.' },
  { n: 4, caption: 'Her phone speaks it, then asks: what will you do now?' },
  { n: 5, caption: 'She gets it wrong. We catch it, and explain again.' },
  { n: 6, caption: 'She explains it back correctly. Only now is it solved.' },
  { n: 7, caption: 'Suresh sees it, from another city.' },
];
