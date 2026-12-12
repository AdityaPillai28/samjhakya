import type { Gender } from '@/types';

/**
 * Cardiac patients due home today. They are seeded in SamjhaKya (src/shared/seed.ts) under these ids,
 * so the two systems describe the same people. All fictional.
 */
export const SAMJHAKYA_COHORT: { id: string; name: string; age: number; gender: Gender; diagnosis: string }[] = [
  { id: 'ramesh', name: 'Ramesh Kumar', age: 62, gender: 'Male', diagnosis: 'STEMI, primary angioplasty' },
  { id: 'manjunath', name: 'Manjunath Gowda', age: 58, gender: 'Male', diagnosis: 'NSTEMI' },
  { id: 'joseph', name: 'Joseph D’Souza', age: 70, gender: 'Male', diagnosis: 'Myocardial infarction, medically managed' },
  { id: 'sunita', name: 'Sunita Verma', age: 54, gender: 'Female', diagnosis: 'Post-CABG, dual antiplatelet therapy' },
  { id: 'lakshmi', name: 'Lakshmi Narayanan', age: 66, gender: 'Female', diagnosis: 'Heart failure (HFrEF)' },
  { id: 'arvind', name: 'Arvind Deshmukh', age: 64, gender: 'Male', diagnosis: 'Unstable angina, single-vessel stent' },
  { id: 'fatima', name: 'Fatima Begum', age: 61, gender: 'Female', diagnosis: 'Atrial fibrillation with CAD' },
  { id: 'venkatesh', name: 'Venkatesh Murthy', age: 72, gender: 'Male', diagnosis: 'Post-MI with hypertension and diabetes' },
];
