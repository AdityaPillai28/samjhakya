import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { NurseAuth } from './auth';
import { toSpokenHindi } from '../src/shared/hindiSpeech';
import { LINE_CALL_PHRASES } from './lineCall';
import { Store } from './store';

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((f) => f()));

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-cases-'));
  const store = new Store(dir);
  const auth = new NurseAuth('9999');
  const { app } = createApp(store, { auth });
  const server = http.createServer(app).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cleanups.push(() => {
    server.closeAllConnections();
    server.close();
    store.flush();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const token = auth.issue();
  const call = async (method: string, url: string, body?: unknown, nurse = false) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...(nurse ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { store, base, token, call };
}
const DENTIST = 'Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo';
const KEEP = 'Goli band mat kijiye, roz deni hai. Sirf heart doctor bole tabhi band karna.';

describe('the dentist story over HTTP', () => {
  it('ask → answer → wrong → explained again → right → solved', async () => {
    const { store, call } = await boot();
    const ask = await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: DENTIST });
    const c = ask.body.case;
    expect(ask.body).toMatchObject({ kind: 'nurse', reply: c.promise }); // old screens still get today's fields
    expect(c).toMatchObject({ kind: 'stop_medicine', owner: 'doctor', urgency: 'today', status: 'open' });
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')!.status).toBe('alert');

    expect((await call('POST', `/api/cases/${c.id}/answer`, { text: KEEP })).status).toBe(401); // family cannot answer
    expect((await call('POST', `/api/cases/${c.id}/take`, {}, true)).body.status).toBe('taken');
    const answered = (await call('POST', `/api/cases/${c.id}/answer`, { text: KEEP, say_back: ['the tablet continues', 'only the heart doctor can stop it'] }, true)).body;
    expect(answered.status).toBe('answered');
    expect(store.snapshot.alerts.find((a) => a.id === c.alert_id)!.resolved).toBe(true);
    expect(store.snapshot.questions.filter((q) => q.patient_id === 'ramesh' && q.status === 'open')).toHaveLength(0);

    const wrong = (await call('POST', `/api/cases/${c.id}/confirm`, { transcript: 'Theek hai, kal se goli band' })).body;
    expect(wrong).toMatchObject({ result: 'try_again', verdict: 'wrong' });
    const right = (await call('POST', `/api/cases/${c.id}/confirm`, { transcript: 'Goli roz deni hai, doctor bole bina band nahi karni' })).body;
    expect(right).toMatchObject({ result: 'solved', case: { status: 'solved' } });
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')!.status).not.toBe('alert');
    expect((await call('POST', `/api/cases/${c.id}/answer`, { text: 'x' }, true)).status).toBe(409);
  });

  it('doctor says stop → the app never closes it; a person confirms by phone', async () => {
    const { call } = await boot();
    const c = (await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: DENTIST })).body.case;
    const a = (await call('POST', `/api/cases/${c.id}/answer`, { text: 'Stop clopidogrel for 5 days', say_back: ['the tablet continues'] }, true)).body;
    expect(a.check).toBeUndefined();
    expect((await call('POST', `/api/cases/${c.id}/confirm`, { transcript: 'haan' })).body).toMatchObject({ result: 'human', case: { status: 'answered' } });
    expect((await call('POST', `/api/cases/${c.id}/confirm-by-phone`, { transcript: '' }, true)).status).toBe(400);
    expect((await call('POST', `/api/cases/${c.id}/confirm-by-phone`, { transcript: 'Paanch din band, phir shuru' }, true)).body.status).toBe('solved');
  });

  it('an emergency from any channel is one urgent alert and one case, linked', async () => {
    const { store, call } = await boot();
    const r = (await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: 'Papa ke seene mein bahut dard ho raha hai' })).body;
    expect(r).toMatchObject({ kind: 'red_flag', case: { kind: 'emergency', urgency: 'now' } });
    expect(r.reply).toContain('108');
    const mine = () => store.snapshot.alerts.filter((a) => a.patient_id === 'ramesh');
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ kind: 'red_flag', level: 'urgent', id: r.case.alert_id });
    // a follow-up call that hears the danger sign raises the alert itself
    await call('POST', '/api/alerts', { patient_id: 'arvind', kind: 'red_flag', reason: 'Day-3 red flag', transcript: 'saans phool rahi hai' });
    expect(store.snapshot.cases.filter((c) => c.patient_id === 'arvind' && c.kind === 'emergency')).toHaveLength(1);
    expect(store.snapshot.alerts.filter((a) => a.patient_id === 'arvind' && a.kind === 'red_flag')).toHaveLength(1);
  });

  it('nobody answers → one owner up on the timer, once', async () => {
    const { store, call } = await boot();
    const c = (await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: 'Papa ne galti se goli do baar le li' })).body.case;
    const late = Date.parse(c.due_at) + 1000;
    store.escalateOverdue(late);
    expect(store.getCase(c.id)).toMatchObject({ owner: 'doctor', urgency: 'now' });
    const events = store.getCase(c.id)!.events.length;
    store.escalateOverdue(late + 1000);
    expect(store.getCase(c.id)!.events).toHaveLength(events);
  });

  it('clearing a patient removes their cases; a reset brings back only the samples', async () => {
    const { store, call } = await boot();
    await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: DENTIST });
    await call('POST', '/api/patients/ramesh/clear', {}, true);
    expect(store.snapshot.cases.some((c) => c.patient_id === 'ramesh')).toBe(false);
    await call('POST', '/api/reset', {}, true);
    expect(store.snapshot.cases.map((c) => c.patient_id).sort()).toEqual(['arvind', 'fatima', 'lakshmi']);
  });
});

describe('the family line on an ordinary phone', () => {
  it('every fixed Hindi sentence has a Devanagari twin', () => {
    for (const v of Object.values(LINE_CALL_PHRASES)) expect(toSpokenHindi(v.hi)).not.toMatch(/[A-Za-z]/);
  });
  const form = async (base: string, url: string, body: Record<string, string>) =>
    (await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })).text();
  const nextUrl = (xml: string) => new URL(xml.match(/action="([^"]+)"/)![1].replace(/&amp;/g, '&'));
  const go = (u: URL) => u.pathname + u.search;

  it('they call, say the problem, get the case sentence; they call again and close it by explaining', async () => {
    const { store, base, call } = await boot();
    const From = store.snapshot.patients.find((p) => p.id === 'sunita')!.phone;
    const hello = await form(base, '/api/ivr/inbound', { From });
    expect(hello).toContain('क्या परेशानी है');
    const promise = await form(base, go(nextUrl(hello)), { SpeechResult: DENTIST });
    expect(promise).toContain('बंद मत कीजिए');
    expect(promise).toContain('और कुछ बताना है');
    const c = store.snapshot.cases.find((x) => x.patient_id === 'sunita')!;
    expect(c.kind).toBe('stop_medicine');

    expect((await call('POST', `/api/cases/${c.id}/call`, {}, true)).status).toBe(409); // nothing to say yet
    await call('POST', `/api/cases/${c.id}/answer`, { text: KEEP }, true);
    const answer = await form(base, '/api/ivr/inbound', { From });
    expect(answer).toContain('जवाब आया है');
    expect(answer).toContain('तो अब आप क्या करेंगे');
    const again = await form(base, go(nextUrl(answer)), { SpeechResult: 'theek hai kal se goli band' });
    expect(again).toContain('एक बार फिर सुनिए');
    const done = await form(base, go(nextUrl(again)), { SpeechResult: 'गोली रोज देनी है डॉक्टर बोले बिना बंद नहीं करनी' });
    expect(done).toContain('सुलझ गई');
    expect(done).toContain('<Hangup/>');
    expect(store.getCase(c.id)!.status).toBe('solved');
  });

  it('an emergency on the phone: 108 twice, then off the line', async () => {
    const { base } = await boot();
    const xml = await form(base, '/api/ivr/line?patient=ramesh&turn=1', { SpeechResult: 'papa ke seene mein bahut dard ho raha hai' });
    expect(xml.match(/एक सौ आठ/g)).toHaveLength(2);
    expect(xml).toContain('<Hangup/>');
    expect(xml).not.toContain('<Gather');
  });

  it('an unknown number reaches the sample patient and never hears anyone else’s answer', async () => {
    const { store, base, call } = await boot();
    const c = (await call('POST', '/api/line/ask', { patient_id: 'ramesh', transcript: DENTIST })).body.case;
    await call('POST', `/api/cases/${c.id}/answer`, { text: KEEP }, true);
    const xml = await form(base, '/api/ivr/inbound', { From: '+44 7700 900123' });
    expect(xml).toContain('क्या परेशानी है');
    expect(xml).not.toContain('जवाब आया है');
    expect(store.getCase(c.id)!.status).toBe('answered');
  });
});

describe('privacy: no login, no phone numbers, no real names', () => {
  const firstEvent = async (url: string) => {
    const ctrl = new AbortController();
    const res = await fetch(url, { signal: ctrl.signal });
    const reader = res.body!.getReader();
    let text = '';
    while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
    ctrl.abort();
    return JSON.parse(text.split('data: ')[1].split('\n\n')[0]);
  };

  it('masks /api/state and /api/events unless a nurse is signed in', async () => {
    const { store, base, token, call } = await boot();
    const p = (await call('POST', '/api/patients', { name: 'Meena Kulkarni', caregiver: 'Anil Kulkarni', phone: '+91 98102 44110', language: 'hi', cohort: 'field' }, true)).body;
    expect(store.snapshot.patients.find((x) => x.id === p.id)?.cohort).toBe('field');
    const find = (s: any) => s.patients.find((x: any) => x.id === p.id);

    for (const s of [(await call('GET', '/api/state')).body, await firstEvent(`${base}/api/events`), await firstEvent(`${base}/api/events?token=wrong`)]) {
      expect(find(s)).toMatchObject({ name: 'M. K.', caregiver: 'A. K.', phone: '+91 ••••••••10' });
      expect(JSON.stringify(s.patients)).not.toMatch(/98102|90000 1000/);
      expect(s.patients.find((x: any) => x.id === 'ramesh').name).toBe('Ramesh Kumar'); // sample patients are fictional
    }
    for (const s of [(await call('GET', '/api/state', undefined, true)).body, await firstEvent(`${base}/api/events?token=${encodeURIComponent(token)}`)]) {
      expect(find(s)).toMatchObject({ name: 'Meena Kulkarni', phone: '+91 98102 44110' });
    }
  });

  it('a masked number sent back by a stale screen never overwrites the real one', async () => {
    const { store, call } = await boot();
    const before = store.snapshot.patients.find((p) => p.id === 'ramesh')!.phone;
    await call('PATCH', '/api/patients/ramesh', { phone: '+91 ••••••••01', age: 63 }, true);
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')).toMatchObject({ phone: before, age: 63 });
    await call('PATCH', '/api/patients/ramesh', { phone: '+91 91234 56789' }, true);
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')!.phone).toBe('+91 91234 56789');
  });
});
