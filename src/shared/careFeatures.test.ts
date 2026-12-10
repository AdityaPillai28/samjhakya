import { describe, expect, it } from 'vitest';
import { answerFamilyQuestion, extractKeywords, matchApprovedAnswer } from './careLine';
import { adherence, doseNeedsCallback, dosePrompt, doseSchedule, parseYesNo } from './doses';
import { ACK_MINUTES, callbackQueue, initialEscalations, overdueEscalation } from './escalation';
import { buildInstructions, seedState } from './seed';
import type { Alert, ApprovedAnswer, DoseLog } from './types';

const plan = buildInstructions('ramesh');
const tea: ApprovedAnswer = {
  id: 'a1', patient_id: 'ramesh', keywords: ['chai'], question: 'Kya papa chai pee sakte hain?',
  answer: 'Din mein ek ya do cup chai theek hai.', lang: 'hi', approved_by: 'Nurse', created_at: '2026-12-01T00:00:00Z', uses: 0,
};
const ctx = (answers: ApprovedAnswer[] = []) => ({ patientId: 'ramesh', lang: 'hi' as const, instructions: plan, answers });

describe('family voice line: answers only from approved content', () => {
  it('an unknown question goes to the nurse, never a made-up answer', () => {
    const r = answerFamilyQuestion('Kya papa chai pee sakte hain?', ctx());
    expect(r.kind).toBe('nurse');
  });

  it('once a nurse answers, a reworded question gets that answer by voice', () => {
    const r = answerFamilyQuestion('Papa ko chai de sakte hain kya?', ctx([tea]));
    expect(r.kind).toBe('approved');
    expect(r.reply).toContain(tea.answer);
  });

  it('an answer for one patient is never used for another', () => {
    expect(matchApprovedAnswer('chai pee sakte hain', [tea], 'sunita')).toBeNull();
    expect(matchApprovedAnswer('chai pee sakte hain', [{ ...tea, patient_id: null }], 'sunita')?.id).toBe('a1');
  });

  it('a "when / how long" question about a plan medicine is answered from the plan wording', () => {
    const r = answerFamilyQuestion('Aspirin kab deni hai?', ctx());
    expect(r.kind).toBe('plan');
    expect(r.reply).toContain('Aspirin ki goli roz dopahar ke khane ke baad');
    expect(answerFamilyQuestion('Khoon patla karne wali goli kab tak deni hai?', ctx()).kind).toBe('plan');
  });

  it('a danger sign inside a question beats everything: 108', () => {
    const r = answerFamilyQuestion('Papa ki saans phool rahi hai, kya chai de sakte hain?', ctx([tea]));
    expect(r.kind).toBe('red_flag');
  });

  it('keywords drop question words, fillers and relations', () => {
    expect(extractKeywords('Kya papa chai pee sakte hain?')).toEqual(['chai', 'pee']);
    expect(extractKeywords('Can he climb stairs after the angioplasty?')).toEqual(['climb', 'stairs', 'after', 'angioplasty']);
  });
});

describe('dose reminders', () => {
  const sched = doseSchedule(plan);
  it('reads the schedule from the plan wording', () => {
    const view = sched.map((d) => `${d.name}@${d.slot}`);
    expect(view).toEqual(['Clopidogrel@morning', 'Metoprolol@morning', 'Aspirin@afternoon', 'Atorvastatin@night', 'Metoprolol@night']);
    expect(sched.find((d) => d.name === 'Clopidogrel')!.critical).toBe(true);
    expect(dosePrompt(sched[2], 'hi')).toBe('Dawai ka samay ho gaya hai. Aspirin ki goli de di? Haan ya nahi boliye.');
  });

  it('understands yes / no in Hindi, English and Kannada; any "no" wins', () => {
    expect(parseYesNo('Haan de di')).toBe('taken');
    expect(parseYesNo('हाँ, दे दी है')).toBe('taken');
    expect(parseYesNo('yes given')).toBe('taken');
    expect(parseYesNo('ಹೌದು ಕೊಟ್ಟೆ')).toBe('taken');
    expect(parseYesNo('Nahi, bhool gaye')).toBe('missed');
    expect(parseYesNo('haan... nahi di abhi')).toBe('missed');
    expect(parseYesNo('ಇಲ್ಲ')).toBe('missed');
    expect(parseYesNo('pata nahin kaun si')).toBe('missed');
    expect(parseYesNo('hello?')).toBe('unclear');
  });

  const log = (id: string, status: DoseLog['status'], t: string, ins = 'ramesh-i2'): DoseLog => ({
    id, patient_id: 'ramesh', instruction_id: ins, medicine: 'Aspirin 75 mg', slot: 'afternoon', date: t.slice(0, 10), status, transcript: '', created_at: t,
  });

  it('escalates a missed critical dose at once, other medicines after two misses in a row', () => {
    const crit = { ...log('c', 'missed', '2026-12-02T08:30:00Z', 'ramesh-i1'), medicine: 'Clopidogrel 75 mg', slot: 'morning' as const };
    expect(doseNeedsCallback(crit, [crit], true)).toMatch(/Critical medicine missed/);
    const m1 = log('m1', 'missed', '2026-12-01T13:30:00Z');
    const m2 = log('m2', 'missed', '2026-12-02T13:30:00Z');
    expect(doseNeedsCallback(m1, [m1], false)).toBeNull();
    expect(doseNeedsCallback(m2, [m1, m2], false)).toMatch(/twice in a row/);
    expect(doseNeedsCallback(log('t', 'taken', '2026-12-03T13:30:00Z'), [m1, m2], false)).toBeNull();
  });

  it('adherence counts the latest answer per dose', () => {
    const a = adherence([log('1', 'missed', '2026-12-01T13:30:00Z'), log('2', 'taken', '2026-12-01T13:40:00Z'), log('3', 'missed', '2026-12-02T13:30:00Z')]);
    expect(a).toEqual({ taken: 1, missed: 1, unclear: 0, pct: 50 });
  });
});

describe('escalation ladder', () => {
  const patient = { ...seedState().patients.find((p) => p.id === 'ramesh')! };
  const T = Date.parse('2026-12-03T10:00:00Z');
  const alert = (over: Partial<Alert> = {}): Alert => ({
    id: 'x', patient_id: 'ramesh', instruction_id: null, kind: 'red_flag', reason: 'r', transcript: '', resolved: false,
    created_at: new Date(T).toISOString(), level: 'urgent', escalations: [], ...over,
  });

  it('a home red flag goes to family (108), ward, on-call doctor and the ASHA worker', () => {
    const steps = initialEscalations({ kind: 'red_flag' }, patient, new Date(T).toISOString());
    expect(steps.map((s) => s.to)).toEqual(['family', 'ward', 'doctor', 'asha']);
    expect(steps.find((s) => s.to === 'doctor')!.simulated).toBe(true);
    expect(initialEscalations({ kind: 'dose_missed' }, patient, new Date(T).toISOString()).map((s) => s.to)).toEqual(['ward']);
  });

  it('auto-calls the doctor if no nurse acknowledges an urgent alert in time, exactly once', () => {
    expect(overdueEscalation(alert(), T + (ACK_MINUTES - 1) * 60_000)).toBeNull();
    const e = overdueEscalation(alert(), T + ACK_MINUTES * 60_000)!;
    expect(e.to).toBe('doctor');
    expect(overdueEscalation(alert({ escalations: [e] }), T + 60 * 60_000)).toBeNull();
    expect(overdueEscalation(alert({ acknowledged_at: new Date(T + 60_000).toISOString() }), T + 60 * 60_000)).toBeNull();
    expect(overdueEscalation(alert({ kind: 'dose_missed', level: 'callback' }), T + 60 * 60_000)).toBeNull();
  });

  it('call-back queue: urgent first, then oldest', () => {
    const q = callbackQueue([
      alert({ id: 'cb-new', kind: 'dose_missed', level: 'callback', created_at: '2026-12-03T09:00:00Z' }),
      alert({ id: 'cb-old', kind: 'question', level: 'callback', created_at: '2026-12-03T08:00:00Z' }),
      alert({ id: 'urgent', created_at: '2026-12-03T09:30:00Z' }),
      alert({ id: 'done', resolved: true }),
    ]);
    expect(q.map((a) => a.id)).toEqual(['urgent', 'cb-old', 'cb-new']);
  });
});
