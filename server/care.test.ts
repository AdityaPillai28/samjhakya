import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { NurseAuth } from './auth';
import { Store } from './store';

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((f) => f()));
async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-care-'));
  const store = new Store(dir);
  const auth = new NurseAuth('9999');
  const server = http.createServer(createApp(store, { auth }).app).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
    store.flush();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const call = async (method: string, url: string, body?: unknown, nurse = false) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(nurse ? { authorization: `Bearer ${auth.issue()}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  // no vision key in tests: the server uses the text the phone's own OCR sent
  const add = async (ocrText: string, tablets = 30) => {
    const d = await call('POST', '/api/pill/cabinet', { patient_id: 'ramesh', image: 'data:image/jpeg;base64,/9j/4AAQ', ocrText });
    return call('POST', '/api/care/ramesh/strips', { draft_id: d.body.draft_id, tablets });
  };
  const cases = (kind: string) => store.snapshot.cases.filter((c) => c.patient_id === 'ramesh' && c.kind === kind);
  return { store, call, add, cases };
}

describe('medicine cabinet over HTTP', () => {
  it('a different brand is fine; doubling up opens a pharmacist case', async () => {
    const { call, add, cases } = await boot();
    expect((await add('Deplatt 75 mg Clopidogrel')).body).toMatchObject({ strip: { status: 'on_plan' } });
    expect(cases('medicine_mixup')).toHaveLength(0);
    await add('Atorva 40 mg');
    const av = (await add('Ecosprin-AV 75')).body;
    expect(av.strip.status).toBe('duplicate');
    expect(av.case).toMatchObject({ kind: 'medicine_mixup', owner: 'pharmacist', title: 'Same medicine twice: Ecosprin AV + Atorva' });
    expect((await call('GET', '/api/care/ramesh')).body.cabinet.strips).toHaveLength(3);
  });
  it('running out opens one supply case, once, and a refill re-arms it', async () => {
    const { call, add, cases } = await boot();
    await add('Clopilet 75 mg', 3);
    expect(cases('medicine_supply')).toMatchObject([{ title: 'Clopidogrel runs out in 3 days', instruction_id: 'ramesh-i1' }]);
    const c = cases('medicine_supply')[0];
    await call('POST', `/api/cases/${c.id}/answer`, { text: 'Nayi strip ready hai' }, true);
    await call('POST', `/api/cases/${c.id}/confirm`, { transcript: 'haan' });
    await add('Ecosprin 75 mg', 30); // any later check must not reopen the same shortage
    expect(cases('medicine_supply')).toHaveLength(1);
    await add('Clopilet 75 mg', 30);
    expect((await call('GET', '/api/care/ramesh')).body.cabinet.runs_out[0].days_left).toBeGreaterThan(3);
  });
  it('refuses nonsense', async () => {
    const { call, add } = await boot();
    expect((await add('@@')).status).toBe(400);
    expect((await add('Clopilet 75', 0)).status).toBe(400);
    expect((await call('POST', '/api/care/ramesh/strips', { draft_id: 'nope', tablets: 5 })).status).toBe(404);
    expect((await call('GET', '/api/care/__proto__')).status).toBe(404);
  });
});

describe('doctor card', () => {
  it('shows what an outside doctor needs and nothing private', async () => {
    const { store, call } = await boot();
    const { card_token } = (await call('GET', '/api/care/ramesh')).body;
    expect(card_token.length).toBeGreaterThanOrEqual(32);
    const card = (await call('GET', `/api/card/${card_token}`)).body;
    expect(card.thinners.map((t: any) => t.medicine)).toEqual(['Clopidogrel 75 mg', 'Aspirin 75 mg']);
    expect(card).toMatchObject({ name: 'Ramesh Kumar', caregiver: 'Savitri', facts: { allergies: null }, request: null });
    expect(JSON.stringify(card)).not.toContain(store.snapshot.patients.find((p) => p.id === 'ramesh')!.phone);
  });
  it('two taps reach the cardiologist, and the answer comes back to the card', async () => {
    const { call, cases } = await boot();
    const t = (await call('GET', '/api/care/ramesh')).body.card_token;
    const sent = (await call('POST', `/api/card/${t}/request`, { instruction_id: 'ramesh-i1', reason: 'tooth' })).body;
    expect(sent.request).toMatchObject({ status: 'sent', medicine: 'Clopidogrel 75 mg' });
    const [c] = cases('stop_medicine');
    expect(c).toMatchObject({ owner: 'doctor', urgency: 'today', facts: { source: 'outside doctor' }, title: 'Outside doctor wants to stop Clopidogrel 75 mg' });
    // the family saying the same thing joins this case instead of opening another
    await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: 'Dentist bol raha hai khoon patla wali goli band karo' });
    expect(cases('stop_medicine')).toHaveLength(1);
    await call('POST', `/api/cases/${c.id}/answer`, { text: 'Please continue clopidogrel. Extraction can be done on it.' }, true);
    expect((await call('GET', `/api/card/${t}`)).body.request).toMatchObject({ status: 'answered', answer: 'Please continue clopidogrel. Extraction can be done on it.' });
  });
  it('bleeding is an emergency case, never "do not stop"', async () => {
    const { call, cases } = await boot();
    const t = (await call('GET', '/api/care/ramesh')).body.card_token;
    expect((await call('POST', `/api/card/${t}/request`, { reason: 'bleeding' })).body.request.reason).toBe('bleeding');
    expect(cases('emergency')).toHaveLength(1);
    expect(cases('stop_medicine')).toHaveLength(0);
  });
  it('can be switched off and reissued by a nurse only, and the button is rate-limited', async () => {
    const { call } = await boot();
    const t = (await call('GET', '/api/care/ramesh')).body.card_token;
    expect((await call('POST', '/api/care/ramesh/card', { enabled: false })).status).toBe(401);
    for (let i = 0; i < 4; i++) expect((await call('POST', `/api/card/${t}/request`, { instruction_id: 'ramesh-i1', reason: 'other' })).status).toBe(200);
    expect((await call('POST', `/api/card/${t}/request`, { instruction_id: 'ramesh-i1', reason: 'other' })).status).toBe(429);
    const next = (await call('POST', '/api/care/ramesh/card', { rotate: true, facts: { allergies: 'Penicillin' } }, true)).body;
    expect((await call('GET', `/api/card/${t}`)).status).toBe(404);
    expect((await call('GET', `/api/card/${next.card_token}`)).body.facts.allergies).toBe('Penicillin');
    await call('POST', '/api/care/ramesh/card', { enabled: false }, true);
    expect((await call('GET', `/api/card/${next.card_token}`)).status).toBe(404);
  });
});
