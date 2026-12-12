import { describe, expect, it } from 'vitest';
import { answerCase, confirmCase, openCase } from '../../shared/cases/engine';
import { assessCabinet } from '../../shared/care/cabinet';
import type { CareView, StripEntry } from '../../shared/care/types';
import { seedState } from '../../shared/seed';
import { digestFor } from './FamilyCircle';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const state = () => ({ ...seedState(new Date(NOW)), cases: [] as ReturnType<typeof seedState>['cases'] });
const care = (strips: StripEntry[], s = state()): CareView => ({
  cabinet: assessCabinet(strips, s.instructions.filter((i) => i.patient_id === 'ramesh'), NOW),
  circle: [{ name: 'Savitri', relation: 'wife', role: 'gives', place: 'home' }, { name: 'Imran', relation: 'neighbour', role: 'nearby', place: 'next door' }],
  card_token: null, card_enabled: true, card_facts: { event: null, event_date: null, allergies: null, hospital_contact: null, treating_doctor: null },
});
const open = (said: string) => openCase({ patient_id: 'ramesh', said, lang: 'hi' }, { id: said, nowMs: NOW, instructions: [], cases: [] }).case;
const act = (s: ReturnType<typeof state>, c = care([])) => digestFor(s, s.patients.find((p) => p.id === 'ramesh')!, c, NOW);
const clopi = (tablets: number): StripEntry => ({ id: 'x', brand: 'Clopilet', generics: ['clopidogrel'], strengths: [75], tablets, added_at: new Date(NOW).toISOString(), source: 'ocr' });

describe('the one thing a far-away son can do', () => {
  it('danger at home beats a refill, a refill beats everything else', () => {
    const s = state();
    expect(act(s).action.title).toBe('Call Savitri');
    expect(act(s, care([clopi(4)])).action).toEqual({ title: 'Order clopidogrel', why: '4 days left.' });
    s.cases = [open('papa ke seene mein bahut dard ho raha hai')];
    expect(act(s, care([clopi(4)])).action.title).toBe('Call Savitri now');
  });
  it('someone to go along to the OPD', () => {
    const s = state();
    s.cases = [open('OPD kaise aayein, koi saath aane wala nahi hai')];
    expect(act(s).action.title).toBe('Ask Imran to go along to the OPD');
  });
  it('counts only what was solved in the last day', () => {
    const s = state();
    const done = (at: number) => confirmCase(answerCase(open('Discharge ka kaagaz kho gaya'), 'Bhej diya', at), 'haan', at).case;
    s.cases = [done(NOW - 3_600_000), { ...done(NOW - 30 * 3_600_000), id: 'old' }];
    expect(act(s).solved).toHaveLength(1);
    expect(act(s).open).toHaveLength(0);
  });
});
