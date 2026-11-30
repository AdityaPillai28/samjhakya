import { describe, expect, it } from 'vitest';
import { buildInstructionFromDraft } from './planBuilder';
import { materializeImportedInstructions, parseEhrPayload, SAMPLE_DISCHARGE_TEXT, SAMPLE_FHIR_BUNDLE } from './ehrImport';
import { gradeRule } from './ruleGrader';
import { SessionEngine, itemsForSession, type EngineIO } from './engine';
import { gradeLocally } from './grade';

describe('planBuilder (nurse-authored instructions)', () => {
  it('infers multilingual key elements and 3 open-ended questions from doctor text', () => {
    const ins = buildInstructionFromDraft('p1', 'p1-1', 1, {
      text: 'Furosemide 40 mg: once daily after breakfast; check weight daily.',
    });
    expect(ins.simple_text.hi).toBeTruthy();
    expect(ins.questions.hi).toHaveLength(3);
    expect(ins.questions.kn).toHaveLength(3);
    expect(ins.questions.en).toHaveLength(3);
    expect(ins.key_elements.length).toBeGreaterThanOrEqual(3);
    expect(
      gradeRule(ins, 'Roz nashte ke baad deni hai aur roz weight check karna hai').verdict,
    ).toBe('understood');
  });

  it('infers critical=true for high-risk anticoagulants and emergency rules', () => {
    const ins = buildInstructionFromDraft('p1', 'p1-2', 2, {
      text: 'Warfarin 5 mg: once daily at night. Never stop unless doctor says.',
    });
    expect(ins.critical).toBe(true);
    expect(gradeRule(ins, 'Raat ko leni hai, sirf doctor bole tabhi band').verdict).toBe('partly');
    expect(gradeRule(ins, 'Roz raat ko leni hai, sirf doctor bole tabhi band').verdict).toBe('understood');
  });
});

describe('ehrImport', () => {
  it('parses an HL7 FHIR R4 Bundle with Patient, Condition, MedicationRequest, Flag, ServiceRequest', () => {
    const rec = parseEhrPayload(SAMPLE_FHIR_BUNDLE);
    expect(rec.format).toBe('fhir_r4');
    expect(rec.patient.name).toBe('Lakshmi Devi');
    expect(rec.patient.language).toBe('kn');
    expect(rec.patient.caregiver).toBe('Karthik');
    expect(rec.patient.ehr_mrn).toBe('MRN-2026-418');
    expect(rec.instructions.length).toBe(4);
    expect(rec.instructions[0].critical).toBe(true);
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
    expect(rec.instructions).toHaveLength(5);
    expect(rec.instructions.filter((i) => i.critical)).toHaveLength(3);
  });

  it('parses CSV discharge plans and runs cleanly through SessionEngine', async () => {
    const csv = [
      'patient,age,condition,caregiver,language,critical,instruction',
      'Meena Rao,65,Heart failure,Arun,en,true,Furosemide 40 mg once daily after breakfast; check weight daily',
      'Meena Rao,65,Heart failure,Arun,en,false,Follow-up in Cardiology OPD after 7 days',
    ].join('\n');
    const rec = parseEhrPayload(csv);
    expect(rec.format).toBe('csv');
    expect(rec.patient.name).toBe('Meena Rao');
    expect(rec.patient.language).toBe('en');
    const materialized = materializeImportedInstructions('meena', rec.instructions);
    // Adds default day-3 items when none are in CSV
    expect(materialized.some((i) => i.stage === 'day3')).toBe(true);

    const answers = ['Every day after breakfast and check weight daily', 'Cardiology OPD after 7 days'];
    let idx = 0;
    const io: EngineIO = {
      speak: async () => {},
      listen: async () => answers[idx++] ?? '',
      grade: async (item, t) => gradeLocally(item, t),
      recordAttempt: async () => {},
      raiseAlert: async () => {},
      logQuestion: async () => {},
    };
    const engine = new SessionEngine(
      { kind: 'discharge', lang: 'en', items: itemsForSession(materialized, 'discharge') },
      io,
    );
    const v = await engine.run();
    expect(v.phase).toBe('END');
    expect(v.outcomes.every((o) => o.outcome === 'understood')).toBe(true);
  });
});
