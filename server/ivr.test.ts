import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { escapeXml, IvrManager } from './ivr';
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
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh');

    const startXml = await ivr.handleStart(session.id, 'https://example.test');
    expect(startXml).toContain('<Gather');
    expect(startXml).toContain('language="hi-IN"');
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.active_session).toBe('day3');

    // Silent caller -> 1 free re-listen without consuming attempt 1
    const silentXml = await ivr.handleGather(session.id, '', 'https://example.test');
    expect(silentXml).toContain('Phir se boliye.');

    // Out-of-plan question -> logged and re-asked
    const oopXml = await ivr.handleGather(session.id, 'Kya papa chai pee sakte hain?', 'https://example.test');
    expect(oopXml).toContain('Yeh main nurse ko bata deta hoon.');
    expect(store.snapshot.questions.filter((q) => q.patient_id === 'ramesh')).toHaveLength(1);

    // Item 1 (clopidogrel) understood
    const q2Xml = await ivr.handleGather(
      session.id,
      'Roz nashte ke baad, ek saal, doctor bole tabhi band',
      'https://example.test',
    );
    expect(q2Xml).toContain('Bilkul sahi.');

    // Item 2 (today's tablets) understood
    const q3Xml = await ivr.handleGather(session.id, 'Aaj clopidogrel aur aspirin dono di hai', 'https://example.test');
    expect(q3Xml).toContain('Bilkul sahi.');

    // Item 3 (negated symptoms) -> NOT a false 108, completes call cleanly
    const endXml = await ivr.handleGather(
      session.id,
      'Nahi, saans bilkul theek hai, koi soojan nahi hai',
      'https://example.test',
    );
    expect(endXml).toContain('Bilkul sahi.');
    expect(endXml).toContain('<Hangup/>');
    expect(ivr.getCall(session.id)?.status).toBe('completed');
    expect(store.snapshot.alerts.filter((a) => a.patient_id === 'ramesh')).toHaveLength(0);
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.active_session).toBeNull();
  });

  it('triggers red-flag 108 alert and hangs up immediately on danger symptom', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh');

    await ivr.handleStart(session.id, 'https://example.test');
    await ivr.handleGather(session.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', 'https://example.test');
    const rfXml = await ivr.handleGather(session.id, 'Papa ki saans phool rahi hai', 'https://example.test');

    expect(rfXml).toContain('Abhi 108 par call kijiye.');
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
