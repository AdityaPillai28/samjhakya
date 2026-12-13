import { describe, expect, it } from 'vitest';
import { parseEhrPayload, SAMPLE_DISCHARGE_TEXT, SAMPLE_FHIR_BUNDLE } from './ehrImport';

describe('ehrImport', () => {
  it('parses an HL7 FHIR R4 Bundle with Patient, Condition, MedicationRequest, Flag, ServiceRequest', () => {
    const rec = parseEhrPayload(SAMPLE_FHIR_BUNDLE);
    expect(rec.format).toBe('fhir_r4');
    expect(rec.patient.name).toBe('Lakshmi Devi');
    expect(rec.patient.language).toBe('kn');
    expect(rec.patient.caregiver).toBe('Karthik');
    expect(rec.patient.ehr_mrn).toBe('MRN-2026-418');
    expect(rec.lines).toHaveLength(4);
  });

  it('parses plain-text discharge summary with [CRITICAL] tags and metadata header', () => {
    const rec = parseEhrPayload(SAMPLE_DISCHARGE_TEXT);
    expect(rec.format).toBe('text');
    expect(rec.patient.name).toBe('Anita Sharma');
    expect(rec.patient.age).toBe(58);
    expect(rec.patient.caregiver).toBe('Priya');
    expect(rec.patient.caregiver_relation).toBe('daughter');
    expect(rec.patient.language).toBe('hi');
    expect(rec.patient.ehr_mrn).toBe('MRN-8821');
    expect(rec.lines).toHaveLength(5);
    expect(rec.lines[0]).toBe('Clopidogrel 75 mg: once daily after breakfast for 12 months. Never stop unless doctor says.');
  });

  it('parses CSV and keeps every order line word for word', () => {
    const rec = parseEhrPayload('patient,age,language,critical,instruction\nMeena Rao,65,en,true,Stop Clopidogrel 75 mg due to bleeding\nMeena Rao,65,en,false,Aspirin 75 mg at night for 2 weeks');
    expect(rec.format).toBe('csv');
    expect(rec.patient.name).toBe('Meena Rao');
    expect(rec.lines).toEqual(['Stop Clopidogrel 75 mg due to bleeding', 'Aspirin 75 mg at night for 2 weeks']);
  });

  it('FHIR: a stopped prescription is a stop order, a mistaken one is nobody’s order', () => {
    const med = (text: string, status: string, dosage?: string) => ({ resource: { resourceType: 'MedicationRequest', status, medicationCodeableConcept: { text }, dosageInstruction: dosage ? [{ text: dosage }] : [] } });
    const rec = parseEhrPayload(JSON.stringify({ resourceType: 'Bundle', entry: [med('Clopidogrel 75 mg', 'stopped', 'once daily after breakfast'), med('Warfarin 5 mg', 'entered-in-error'), med('Aspirin 75 mg', 'active', 'at night for 2 weeks')] }));
    expect(rec.lines).toEqual(['Stop Clopidogrel 75 mg', 'Aspirin 75 mg: at night for 2 weeks']);
    expect(rec.warnings.join()).toContain('Warfarin');
  });
});
