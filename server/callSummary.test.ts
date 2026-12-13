import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { IvrManager } from './ivr';
import { Store } from './store';

const tmpDirs: string[] = [];
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-sms-'));
  tmpDirs.push(dir);
  return new Store(dir);
}
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});
const settle = () => new Promise((r) => setTimeout(r, 5));
const BASE = 'https://example.test';

function withOutbox() {
  const sent: { to: string; body: string }[] = [];
  const store = makeStore();
  const ivr = new IvrManager(store, { ack: null, sms: async (to, body) => (sent.push({ to, body }), null) });
  return { store, ivr, sent };
}

describe('SMS summary after a phone call', () => {
  it('lists what was understood and repeats, word for word, what was not', async () => {
    const { store, ivr, sent } = withOutbox();
    const session = ivr.createSession('ramesh', 'discharge', '+919876543210');
    const firstTwo = session.items.slice(0, 2);
    await ivr.handleStart(session.id, BASE);
    await ivr.handleGather(session.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', BASE); // understood
    // Wrong until the engine stops re-explaining and moves on.
    for (let i = 0; i < 6 && (ivr.getCall(session.id)?.results?.length ?? 0) < 2; i++) await ivr.handleGather(session.id, 'pata nahi', BASE);
    expect(ivr.getCall(session.id)?.results?.map((r) => r.verdict)).toEqual(['understood', 'wrong']);
    ivr.handleStatus(session.id, 'completed');
    await settle();

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('+919876543210');
    const body = sent[0].body;
    expect(body).toContain('Ramesh');
    expect(body).toContain('2 mein se 1 baatein sahi');
    expect(body).toContain(firstTwo[1].simple_text.hi); // the plan's own words
    expect(body).not.toContain(firstTwo[0].simple_text.hi); // understood: not repeated
    expect(body).toContain('108');
    expect(ivr.liveView()[0].log.at(-1)?.text).toBe('Summary SMS sent to the family');

    ivr.handleStatus(session.id, 'completed'); // Twilio can repeat a callback: still one SMS
    await settle();
    expect(sent).toHaveLength(1);
    expect(store.snapshot.patients.length).toBeGreaterThan(0);
  });

  it('a danger sign gets a "call 108 now" SMS, nothing else', async () => {
    const { ivr, sent } = withOutbox();
    const session = ivr.createSession('ramesh');
    await ivr.handleStart(session.id, BASE);
    await ivr.handleGather(session.id, 'Papa ki saans phool rahi hai', BASE);
    ivr.handleStatus(session.id, 'completed');
    await settle();
    expect(sent.map((m) => m.body)).toEqual(['SamjhaKya: Abhi turant 108 par call karein. Hospital ko khabar kar di gayi hai.']);
  });

  it('no SMS when nothing was answered, or the call never connected', async () => {
    const { ivr, sent } = withOutbox();
    const unanswered = ivr.createSession('ramesh');
    ivr.handleStatus(unanswered.id, 'no-answer');
    const hungUpEarly = ivr.createSession('ramesh');
    await ivr.handleStart(hungUpEarly.id, BASE);
    ivr.handleStatus(hungUpEarly.id, 'completed');
    await settle();
    expect(sent).toHaveLength(0);
  });

  it('a failed SMS stays out of the call log on screen, and is not thrown', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store, { ack: null, sms: async () => 'Twilio HTTP 400: trial accounts can only text verified numbers' });
    const session = ivr.createSession('ramesh');
    await ivr.handleStart(session.id, BASE);
    await ivr.handleGather(session.id, 'Papa ki saans phool rahi hai', BASE);
    ivr.handleStatus(session.id, 'completed');
    await settle();
    expect(ivr.liveView()[0].log.some((e) => e.text.includes('SMS'))).toBe(false);
  });
});
