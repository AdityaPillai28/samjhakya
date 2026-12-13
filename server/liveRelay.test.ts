import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanAck } from './agentVoice';
import { IvrManager, relayTwiml } from './ivr';
import { runRelay, type RelaySocket } from './liveRelay';
import { Store } from './store';

const tmpDirs: string[] = [];
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-relay-'));
  tmpDirs.push(dir);
  return new Store(dir);
}
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});

/** Stands in for Twilio's end of the WebSocket. */
class FakeTwilio implements RelaySocket {
  sent: any[] = [];
  private handlers: Record<string, (d?: unknown) => void> = {};
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
  on(event: string, fn: (d?: unknown) => void) {
    this.handlers[event] = fn;
    return this;
  }
  say(msg: object) {
    this.handlers.message?.(JSON.stringify(msg));
  }
  spoken() {
    return this.sent.filter((m) => m.type === 'text').map((m) => m.token).join('');
  }
  take() {
    const out = this.sent;
    this.sent = [];
    return out;
  }
}

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe('Live AI agent over Twilio ConversationRelay', () => {
  it('connects an answered call to the relay WebSocket in the family language', () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh');
    const xml = relayTwiml(session, 'https://demo.example');
    expect(xml).toContain('<Connect action="https://demo.example/api/ivr/relay-done?callId=');
    expect(xml).toContain(`url="wss://demo.example/api/ivr/relay?callId=${session.id}"`);
    expect(xml).toContain('language="hi-IN"');
    expect(xml).toContain('interruptible="any"');
    expect(xml).toContain('hints="');
  });

  it('runs a call: greeting, then the agent line before each graded reply', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh', 'discharge');
    const twilio = new FakeTwilio();
    const acks: string[] = [];
    const relay = runRelay(twilio, ivr, session.id, {
      ack: async (input) => {
        acks.push(input.said);
        return 'समझ गया, धन्यवाद।';
      },
      endDelay: () => 0,
    });

    twilio.say({ type: 'setup', callSid: 'CA1', customParameters: {} });
    const greeting = twilio.take();
    expect(greeting.at(-1)).toMatchObject({ type: 'text', last: true });
    expect(greeting.map((m) => m.token).join('')).toContain('नमस्ते'); // Hindi spoken from Devanagari
    expect(ivr.getCall(session.id)?.status).toBe('in_progress');

    // Partial transcripts are ignored; only the final one is answered.
    twilio.say({ type: 'prompt', voicePrompt: 'Roz nashte', last: false });
    twilio.say({ type: 'prompt', voicePrompt: 'Roz nashte ke baad, ek saal, doctor bole tabhi band', last: true });
    await relay.done();
    const reply = twilio.take();
    const replyText = reply.map((m) => m.token).join('');
    expect(replyText.startsWith('समझ गया, धन्यवाद।')).toBe(true); // the agent's line comes first
    expect(replyText).toContain('बिल्कुल सही।'); // then the engine's verdict, word for word
    expect(reply.filter((m) => m.last)).toHaveLength(1);
    expect(acks).toEqual(['Roz nashte ke baad, ek saal, doctor bole tabhi band']);
    expect(store.snapshot.attempts.filter((a) => a.patient_id === 'ramesh').pop()?.verdict).toBe('understood');

    const log = ivr.liveView()[0].log;
    expect(log.some((e) => e.who === 'system' && e.text === 'Live AI agent connected')).toBe(true);
    expect(log.some((e) => e.who === 'app' && e.text === 'समझ गया, धन्यवाद।')).toBe(true);

    twilio.say({ type: 'interrupt', utteranceUntilInterrupt: 'Bilkul', durationUntilInterruptMs: 500 });
    expect(ivr.liveView()[0].log.at(-1)?.text).toBe('Family interrupted');
  });

  it('a danger sign is answered at once, without the agent line, and the call ends', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh');
    const twilio = new FakeTwilio();
    const relay = runRelay(twilio, ivr, session.id, { ack: async () => 'आप चिंता मत कीजिए।', endDelay: () => 0 });

    twilio.say({ type: 'setup' });
    twilio.take();
    twilio.say({ type: 'prompt', voicePrompt: 'Papa ki saans phool rahi hai', last: true });
    await relay.done();
    await wait();

    expect(twilio.spoken()).toContain('अभी एक सौ आठ पर कॉल कीजिए।');
    expect(twilio.spoken()).not.toContain('चिंता');
    expect(twilio.sent.at(-1)).toMatchObject({ type: 'end' });
    expect(ivr.getCall(session.id)?.status).toBe('red_flag');
    expect(store.snapshot.alerts.filter((a) => a.patient_id === 'ramesh').map((a) => a.kind)).toEqual(['red_flag']);

    // Anything said after the call ended is not acted on.
    twilio.say({ type: 'prompt', voicePrompt: 'Hello?', last: true });
    await relay.done();
    expect(twilio.sent.filter((m) => m.type === 'text' && m.token.includes('Hello'))).toHaveLength(0);
  });

  it('works without AI: the script alone is spoken', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store);
    const session = ivr.createSession('ramesh', 'discharge');
    const twilio = new FakeTwilio();
    const relay = runRelay(twilio, ivr, session.id, { ack: async () => null, endDelay: () => 0 });
    twilio.say({ type: 'setup' });
    twilio.take();
    twilio.say({ type: 'prompt', voicePrompt: 'Roz nashte ke baad, ek saal, doctor bole tabhi band', last: true });
    await relay.done();
    expect(twilio.spoken().startsWith('बिल्कुल सही।')).toBe(true);
  });

  it('an unknown call id says goodbye and ends instead of hanging', async () => {
    const ivr = new IvrManager(makeStore());
    const twilio = new FakeTwilio();
    runRelay(twilio, ivr, 'nope', { endDelay: () => 0 });
    twilio.say({ type: 'setup' });
    await wait();
    expect(twilio.spoken()).toContain('expired');
    expect(twilio.sent.at(-1)).toMatchObject({ type: 'end' });
  });

  it('lite agent (trial accounts): the speech call gets the agent line too, but never before a danger sign', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store, { ack: async () => 'समझ गया, धन्यवाद।' });
    const session = ivr.createSession('ramesh');
    await ivr.handleStart(session.id, 'https://example.test');
    const ok = await ivr.handleGather(session.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', 'https://example.test');
    expect(ok).toContain('<Gather');
    expect(ok.indexOf('समझ गया, धन्यवाद।')).toBeGreaterThan(-1);
    expect(ok.indexOf('समझ गया, धन्यवाद।')).toBeLessThan(ok.indexOf('बिल्कुल सही।'));
    const danger = await ivr.handleGather(session.id, 'Papa ki saans phool rahi hai', 'https://example.test');
    expect(danger).toContain('<Hangup/>');
    expect(danger).not.toContain('समझ गया');
  });

  it('drops agent lines that could carry medical content', () => {
    expect(cleanAck('“समझ गया, धन्यवाद।”')).toBe('समझ गया, धन्यवाद।');
    expect(cleanAck('Give 75 mg after breakfast.')).toBeNull();
    expect(cleanAck('रात को ९ बजे दीजिए')).toBeNull();
    expect(cleanAck('Did you give the tablet?')).toBeNull();
    expect(cleanAck('Please stop the medicine.')).toBeNull();
    expect(cleanAck('')).toBeNull();
  });
});
