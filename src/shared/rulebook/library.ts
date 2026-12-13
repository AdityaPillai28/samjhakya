// Layer 1 of the rulebook: what the hospital has agreed to say about each medicine.
//
// SAMPLE CONTENT. Nobody clinical has signed it yet (see RULEBOOK.approvals). Before a real patient, a cardiologist
// and a pharmacist check the medicines, and a native reader checks the Hindi and the Kannada. A change here is a new
// version number, reviewed and tested like any other change: there is no screen that edits it on the quiet.
import type { Localized } from '../types';

export const RULEBOOK = {
  version: 'sample-2026-12-13',
  approvals: [
    { role: 'Cardiologist', checks: 'medicines, strengths, usual timings, the stop rule', by: null as string | null },
    { role: 'Pharmacist', checks: 'brand names, combination tablets, sound-alike names', by: null as string | null },
    { role: 'Hindi reviewer', checks: 'every Hindi sentence, read aloud to a family', by: null as string | null },
    { role: 'Kannada reviewer', checks: 'every Kannada sentence, read aloud to a family', by: null as string | null },
  ],
};

export interface LibraryMedicine {
  generic: string;
  brands: string[];
  /** strengths a strip is sold in, in mg. Anything else is treated as a mishearing. */
  strengths: number[];
  /** how many times a day it is usually given; anything else is pointed out to the doctor, not blocked */
  usual: number[];
  critical: boolean;
  /** "khoon patla karne ki goli": what it is for, the way a family says it */
  purpose: Localized;
  /** its name in Kannada script, for the voice */
  kn: string;
}

const THINNER: Localized = { hi: 'khoon patla karne ki goli', en: 'a blood thinner', kn: 'ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆ' };
const CHOLESTEROL: Localized = { hi: 'cholesterol ki goli', en: 'for cholesterol', kn: 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಮಾತ್ರೆ' };
const HEARTBEAT: Localized = { hi: 'dhadkan ki goli', en: 'for the heartbeat', kn: 'ಹೃದಯ ಬಡಿತದ ಮಾತ್ರೆ' };
const BP: Localized = { hi: 'BP ki goli', en: 'for blood pressure', kn: 'ಬಿಪಿ ಮಾತ್ರೆ' };
const WATER: Localized = { hi: 'peshab ki goli', en: 'a water tablet', kn: 'ಮೂತ್ರದ ಮಾತ್ರೆ' };

export const MEDICINES: LibraryMedicine[] = [
  { generic: 'clopidogrel', brands: ['Clopilet', 'Deplatt', 'Clopitab', 'Plavix', 'Clavix', 'Noklot', 'Ceruvin'], strengths: [75, 150], usual: [1], critical: true, purpose: THINNER, kn: 'ಕ್ಲೋಪಿಡೋಗ್ರೆಲ್' },
  { generic: 'aspirin', brands: ['Ecosprin', 'Loprin', 'Delisprin'], strengths: [75, 150, 325], usual: [1], critical: true, purpose: THINNER, kn: 'ಆಸ್ಪಿರಿನ್' },
  { generic: 'ticagrelor', brands: ['Brilinta', 'Axcer', 'Ticaflo'], strengths: [60, 90], usual: [2], critical: true, purpose: THINNER, kn: 'ಟಿಕಾಗ್ರೆಲಾರ್' },
  { generic: 'prasugrel', brands: ['Prasita', 'Prax', 'Effient'], strengths: [5, 10], usual: [1], critical: true, purpose: THINNER, kn: 'ಪ್ರಾಸುಗ್ರೆಲ್' },
  { generic: 'warfarin', brands: ['Warf', 'Uniwarfin', 'Coumadin'], strengths: [1, 2, 3, 5], usual: [1], critical: true, purpose: THINNER, kn: 'ವಾರ್ಫರಿನ್' },
  { generic: 'apixaban', brands: ['Eliquis', 'Apigat'], strengths: [2.5, 5], usual: [2], critical: true, purpose: THINNER, kn: 'ಅಪಿಕ್ಸಬಾನ್' },
  { generic: 'atorvastatin', brands: ['Atorva', 'Lipitor', 'Storvas', 'Aztor'], strengths: [10, 20, 40, 80], usual: [1], critical: false, purpose: CHOLESTEROL, kn: 'ಅಟೋರ್ವಾಸ್ಟಾಟಿನ್' },
  { generic: 'rosuvastatin', brands: ['Rosuvas', 'Crestor', 'Rozavel'], strengths: [5, 10, 20, 40], usual: [1], critical: false, purpose: CHOLESTEROL, kn: 'ರೋಸುವಾಸ್ಟಾಟಿನ್' },
  { generic: 'metoprolol', brands: ['Metolar', 'Betaloc', 'Seloken', 'Starpress'], strengths: [12.5, 25, 50, 100], usual: [1, 2], critical: false, purpose: HEARTBEAT, kn: 'ಮೆಟೊಪ್ರೊಲಾಲ್' },
  { generic: 'bisoprolol', brands: ['Concor', 'Corbis'], strengths: [1.25, 2.5, 5, 10], usual: [1], critical: false, purpose: HEARTBEAT, kn: 'ಬಿಸೊಪ್ರೊಲಾಲ್' },
  { generic: 'carvedilol', brands: ['Carca', 'Cardivas'], strengths: [3.125, 6.25, 12.5, 25], usual: [2], critical: false, purpose: HEARTBEAT, kn: 'ಕಾರ್ವೆಡಿಲಾಲ್' },
  { generic: 'ramipril', brands: ['Cardace', 'Ramistar'], strengths: [1.25, 2.5, 5, 10], usual: [1, 2], critical: false, purpose: BP, kn: 'ರಾಮಿಪ್ರಿಲ್' },
  { generic: 'enalapril', brands: ['Envas', 'Enam'], strengths: [2.5, 5, 10, 20], usual: [1, 2], critical: false, purpose: BP, kn: 'ಎನಾಲಾಪ್ರಿಲ್' },
  { generic: 'telmisartan', brands: ['Telma', 'Telmikind', 'Telvas'], strengths: [20, 40, 80], usual: [1], critical: false, purpose: BP, kn: 'ಟೆಲ್ಮಿಸಾರ್ಟಾನ್' },
  { generic: 'losartan', brands: ['Losar', 'Repace'], strengths: [25, 50, 100], usual: [1, 2], critical: false, purpose: BP, kn: 'ಲೋಸಾರ್ಟಾನ್' },
  { generic: 'amlodipine', brands: ['Amlong', 'Amlokind', 'Stamlo'], strengths: [2.5, 5, 10], usual: [1], critical: false, purpose: BP, kn: 'ಅಮ್ಲೋಡಿಪಿನ್' },
  { generic: 'furosemide', brands: ['Lasix', 'Frusemide', 'Frusenex'], strengths: [20, 40], usual: [1, 2], critical: false, purpose: WATER, kn: 'ಫ್ಯೂರೋಸೆಮೈಡ್' },
  { generic: 'torsemide', brands: ['Dytor', 'Tide'], strengths: [5, 10, 20, 40], usual: [1, 2], critical: false, purpose: WATER, kn: 'ಟಾರ್ಸೆಮೈಡ್' },
  { generic: 'spironolactone', brands: ['Aldactone'], strengths: [25, 50, 100], usual: [1], critical: false, purpose: WATER, kn: 'ಸ್ಪೈರೋನೊಲ್ಯಾಕ್ಟೋನ್' },
  { generic: 'pantoprazole', brands: ['Pantocid', 'Pantop', 'Pan'], strengths: [20, 40], usual: [1, 2], critical: false, purpose: { hi: 'gas ki goli', en: 'for acidity', kn: 'ಗ್ಯಾಸ್ ಮಾತ್ರೆ' }, kn: 'ಪ್ಯಾಂಟೊಪ್ರಜೋಲ್' },
  { generic: 'metformin', brands: ['Glycomet', 'Gluconorm', 'Obimet'], strengths: [500, 850, 1000], usual: [1, 2, 3], critical: false, purpose: { hi: 'sugar ki goli', en: 'for diabetes', kn: 'ಸಕ್ಕರೆ ಕಾಯಿಲೆ ಮಾತ್ರೆ' }, kn: 'ಮೆಟ್‌ಫಾರ್ಮಿನ್' },
];

export const medicine = (generic: string | null | undefined) => MEDICINES.find((m) => m.generic === generic);
export const nameOf = (generic: string) => generic.charAt(0).toUpperCase() + generic.slice(1);

/** Order sets: a starting point a doctor edits, written in the same words anyone would dictate. Still needs a signature. */
export const ORDER_SETS: { id: string; label: string; lines: string[] }[] = [
  {
    id: 'post-stent',
    label: 'After a heart attack or stent',
    lines: [
      'Clopidogrel 75 mg once daily after breakfast for 12 months',
      'Aspirin 75 mg once daily after lunch, ongoing',
      'Atorvastatin 40 mg once daily at night, ongoing',
      'Metoprolol 25 mg twice daily, morning and night, ongoing',
      'Follow-up in Cardiology OPD after 7 days',
    ],
  },
  {
    id: 'heart-failure',
    label: 'Heart failure',
    lines: [
      'Furosemide 40 mg once daily after breakfast, ongoing',
      'Spironolactone 25 mg once daily after lunch, ongoing',
      'Ramipril 2.5 mg once daily at night, ongoing',
      'Check weight every day',
      'Low salt diet',
      'Follow-up in Cardiology OPD after 7 days',
    ],
  },
];

/** Advice with an approved sentence. Anything else is explained by the nurse in person, never improvised. */
export type AdviceKey = 'weight' | 'salt';
export const ADVICE: Record<AdviceKey, { text: string; say: Localized; ask: Record<'hi' | 'en' | 'kn', string[]>; phrases: { name: string; phrases: string[] }[] }> = {
  weight: {
    text: 'Check weight every morning.',
    say: { hi: 'Roz subah wazan dekhna hai aur likhna hai.', en: 'Check the weight every morning and write it down.', kn: 'ಪ್ರತಿದಿನ ಬೆಳಿಗ್ಗೆ ತೂಕ ನೋಡಿ ಬರೆದಿಡಿ.' },
    ask: {
      hi: ['Ghar par roz subah kya dekhna hai?', 'Wazan kab dekhna hai?', 'Wazan ke baare mein apne shabdon mein bataiye.'],
      en: ['What will you check at home every morning?', 'When will you check the weight?', 'Tell me about the weight check in your own words.'],
      kn: ['ಮನೆಯಲ್ಲಿ ಪ್ರತಿದಿನ ಬೆಳಿಗ್ಗೆ ಏನು ನೋಡಬೇಕು?', 'ತೂಕ ಯಾವಾಗ ನೋಡಬೇಕು?', 'ತೂಕದ ಬಗ್ಗೆ ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.'],
    },
    phrases: [{ name: 'check weight daily', phrases: ['weight', 'wazan', 'vajan', 'weigh', 'वजन', 'ತೂಕ'] }],
  },
  salt: {
    text: 'Low-salt food.',
    say: { hi: 'Khane mein namak kam rakhna hai.', en: 'Keep the salt in the food low.', kn: 'ಊಟದಲ್ಲಿ ಉಪ್ಪು ಕಡಿಮೆ ಇರಲಿ.' },
    ask: {
      hi: ['Khane mein kis cheez ka dhyaan rakhna hai?', 'Namak ke baare mein kya karna hai?', 'Khana kaisa banana hai, apne shabdon mein bataiye.'],
      en: ['What do you need to be careful about in the food?', 'What will you do about salt?', 'Tell me how the food should be made, in your own words.'],
      kn: ['ಊಟದಲ್ಲಿ ಯಾವುದರ ಬಗ್ಗೆ ಎಚ್ಚರ ಇರಬೇಕು?', 'ಉಪ್ಪಿನ ಬಗ್ಗೆ ಏನು ಮಾಡುತ್ತೀರಿ?', 'ಊಟ ಹೇಗೆ ಮಾಡಬೇಕು, ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.'],
    },
    phrases: [{ name: 'less salt', phrases: ['namak kam', 'kam namak', 'salt', 'नमक कम', 'कम नमक', 'ಉಪ್ಪು', 'namak nahi', 'bina namak'] }],
  },
};
