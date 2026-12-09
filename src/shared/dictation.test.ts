import { describe, expect, it } from 'vitest';
import { tidyDictation } from './dictation';
import { parseEhrPayload } from './ehrImport';

// What Chrome's en-IN recognition returns, one final result per pause.
const SPOKEN = [
  'patient Ramesh Kumar 62',
  'diagnosis heart attack angioplasty done',
  'critical clopidogrel 75 milligrams once daily after breakfast for 12 months never stop unless the doctor says',
  'aspirin 75 milligram once daily after lunch',
  'atorvastatin 40 mg at night',
  'critical chest pain over 15 minutes breathlessness sweating or fainting call one oh eight and come to emergency',
];

describe('nurse dictation → plan', () => {
  it('shapes spoken orders into the importer format', () => {
    expect(tidyDictation(SPOKEN[0])).toBe('Patient: Ramesh Kumar, 62');
    expect(tidyDictation(SPOKEN[1])).toBe('Diagnosis: heart attack angioplasty done');
    expect(tidyDictation(SPOKEN[2])).toMatch(/^\[CRITICAL\] Clopidogrel 75 mg: once daily after breakfast/);
    expect(tidyDictation(SPOKEN[3])).toBe('Aspirin 75 mg: once daily after lunch');
    expect(tidyDictation(SPOKEN[5])).toContain('call 108');
    expect(tidyDictation('take it daily new line aspirin 75 mg after lunch')).toBe('Take it daily\nAspirin 75 mg: after lunch');
  });

  it('a fully dictated discharge becomes a patient with a graded plan', () => {
    const rec = parseEhrPayload(SPOKEN.map(tidyDictation).join('\n'));
    expect(rec.format).toBe('text');
    expect(rec.patient.name).toBe('Ramesh Kumar');
    expect(rec.patient.age).toBe(62);
    expect(rec.instructions).toHaveLength(4);
    const clopi = rec.instructions.find((i) => /clopidogrel/i.test(i.text))!;
    expect(clopi.critical).toBe(true);
    expect(rec.instructions.find((i) => /chest pain/i.test(i.text))!.critical).toBe(true);
  });
});
