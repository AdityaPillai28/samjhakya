import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { escapeXml, IvrManager, maskPhone, normalizeE164 } from './ivr';
import type { LiveCallView } from '../src/shared/types';
import { Store } from './store';

const tmpDirs: string[] = [];
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-ivr-'));
  tmpDirs.push(dir);
  return new Store(dir);
}

afterEach(() => {
  while (tmpDirs.length) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Twilio IVR Day-3 call state machine', () => {
  it('escapes XML special characters in TwiML prompts', () => {
    expect(escapeXml(`A & B <10> "quote" 'apos'`)).toBe('A &amp; B &lt;10&gt; &quot;quote&quot; &apos;apos&apos;');
  });

  it('completes a full day-3 IVR call including silent retry, out-of-plan question, and negated symptom', async () => {
    const store = makeStore();
    // Bedside check first: blood thinner needed one re-explanation, everything else right first time.
    // The memory model should then re-check only the blood thinner on the home call.
    const bedside = (key: string, attempt_no: number, verdict: 'understood' | 'wrong') =>
      store.addAttempt({
        patient_id: 'ramesh', instruction_id: `ramesh-${key}`, session_kind: 'discharge', attempt_no,
        transcript: '', verdict, missing: [], grader_detail: 'test', demo: false,
      });
    bedside('i1', 1, 'wrong');
    bedside('i1', 2, 'understood');
    for (const k of ['i2', 'i5', 'i3', 'i4', 'i6']) bedside(k, 1, 'understood');
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh');
    expect(session.items.map((i) => i.id)).toEqual(['ramesh-i1', 'ramesh-d1', 'ramesh-d2']);

    const startXml = await ivr.handleStart(session.id, 'https://example.test');
    expect(startXml).toContain('<Gather');
    expect(startXml).toContain('language="hi-IN"');
    expect(startXml).toContain('voice="Google.hi-IN-Wavenet-A"'); // Indian neural voice, not Twilio's default
    expect(startXml).toContain('नमस्ते'); // Hindi spoken from Devanagari, not English-phonetic Roman
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.active_session).toBe('day3');

    // Silent caller -> 1 free re-listen without consuming attempt 1
    const silentXml = await ivr.handleGather(session.id, '', 'https://example.test');
    expect(silentXml).toContain('फिर से बोलिए।');

    // Out-of-plan question -> logged and re-asked
    const oopXml = await ivr.handleGather(session.id, 'Kya papa chai pee sakte hain?', 'https://example.test');
    expect(oopXml).toContain('यह मैं नर्स को बता देता हूँ।');
    expect(store.snapshot.questions.filter((q) => q.patient_id === 'ramesh')).toHaveLength(1);

    // Item 1 (clopidogrel) understood
    const q2Xml = await ivr.handleGather(
      session.id,
      'Roz nashte ke baad, ek saal, doctor bole tabhi band',
      'https://example.test',
    );
    expect(q2Xml).toContain('बिल्कुल सही।');

    // Item 2 (today's tablets) understood
    const q3Xml = await ivr.handleGather(session.id, 'Aaj clopidogrel aur aspirin dono di hai', 'https://example.test');
    expect(q3Xml).toContain('बिल्कुल सही।');

    // Item 3 (negated symptoms) -> NOT a false 108, completes call cleanly
    const endXml = await ivr.handleGather(
      session.id,
      'Nahi, saans bilkul theek hai, koi soojan nahi hai',
      'https://example.test',
    );
    expect(endXml).toContain('बिल्कुल सही।');
    expect(endXml).toContain('<Hangup/>');
    expect(ivr.getCall(session.id)?.status).toBe('completed');
    // No false emergency; the unanswered question waits in the nurse call-back queue.
    const alerts = store.snapshot.alerts.filter((a) => a.patient_id === 'ramesh');
    expect(alerts.filter((a) => a.kind !== 'question')).toHaveLength(0);
    expect(alerts.map((a) => [a.kind, a.level])).toEqual([['question', 'callback']]);
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.status).not.toBe('alert');
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.active_session).toBeNull();
  });

  it('triggers red-flag 108 alert and hangs up immediately on danger symptom', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh');

    await ivr.handleStart(session.id, 'https://example.test');
    await ivr.handleGather(session.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', 'https://example.test');
    const rfXml = await ivr.handleGather(session.id, 'Papa ki saans phool rahi hai', 'https://example.test');

    expect(rfXml).toContain('अभी एक सौ आठ पर कॉल कीजिए।');
    expect(rfXml).toContain('<Hangup/>');
    expect(ivr.getCall(session.id)?.status).toBe('red_flag');
    const rameshAlerts = store.snapshot.alerts.filter((a) => a.patient_id === 'ramesh');
    expect(rameshAlerts).toHaveLength(1);
    expect(rameshAlerts[0].kind).toBe('red_flag');
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.status).toBe('alert');
  });

  it('returns simulated fallback instructions when Twilio keys are unset', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const res = await ivr.placeOutboundCall('ramesh', 'http://localhost:3000');
    expect(res.mode).toBe('simulated');
    expect(res.callUrl).toBe('/call/ramesh');
  });
});

describe('Stage calls: any number, teach-back over the phone, live view', () => {
  it('normalises and masks phone numbers', () => {
    expect(normalizeE164('+91 98765-43210')).toBe('+919876543210');
    expect(normalizeE164('9876543210')).toBe('+919876543210');
    expect(normalizeE164('12345')).toBeNull();
    expect(normalizeE164('+91 98765 4321x')).toBeNull();
    const m = maskPhone('+919876543210');
    expect(m.startsWith('+91 ')).toBe(true);
    expect(m.endsWith('10')).toBe(true);
    expect(m).not.toContain('98765');
  });

  it('a teach-back call to another number streams every step, masked', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const seen: LiveCallView[][] = [];
    ivr.onChange((v) => seen.push(v));
    const session = ivr.createSession('ramesh', 'discharge', '+919876543210');
    expect(session.to).toBe('+919876543210');
    expect(session.items[0].id).toBe('ramesh-i1');

    const start = await ivr.handleStart(session.id, 'https://example.test');
    expect(start).toContain('नमस्ते'); // bedside intro, not the day-3 one
    expect(start).toContain('hints="'); // medicine names help the recogniser
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.active_session).toBe('discharge');

    await ivr.handleGather(session.id, 'Jab tak chest pain hai, tab tak', 'https://example.test');
    const attempt = store.snapshot.attempts.filter((a) => a.patient_id === 'ramesh').pop()!;
    expect(attempt.session_kind).toBe('discharge');
    expect(attempt.verdict).toBe('wrong');

    const view = ivr.liveView()[0];
    expect(view.status).toBe('in_progress');
    expect(view.to).not.toContain('98765');
    expect(view.log.some((e) => e.who === 'family' && e.text.includes('chest pain'))).toBe(true);
    expect(view.log.some((e) => e.verdict === 'wrong')).toBe(true);
    expect(view.question).toBeTruthy();
    expect(seen.length).toBeGreaterThan(2);

    ivr.handleStatus(session.id, 'ringing'); // late ringing callback must not rewind a live call
    expect(ivr.liveView()[0].status).toBe('in_progress');
    ivr.handleStatus(session.id, 'completed');
    expect(ivr.liveView()[0].status).toBe('completed');
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.active_session).toBeNull();
  });
});
