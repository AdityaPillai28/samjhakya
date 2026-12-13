import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { IvrManager } from './ivr';
import { Store } from './store';

const tmpDirs: string[] = [];
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-hear-'));
  tmpDirs.push(dir);
  return new Store(dir);
}
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});
const BASE = 'https://example.test';
const ivrAttempts = (store: Store) => store.snapshot.attempts.filter((a) => a.patient_id === 'ramesh' && a.grader_detail.startsWith('ivr'));

describe('Gemini hearing: record the answer, Gemini transcribes it, the engine grades it', () => {
  it('asks, beeps and records instead of using phone speech recognition', async () => {
    const ivr = new IvrManager(makeStore(), { ack: null, coach: null, hear: async () => '' });
    const session = ivr.createSession('ramesh', 'discharge');
    const xml = await ivr.handleStart(session.id, BASE);
    expect(xml).toContain('<Record playBeep="true"');
    expect(xml).toContain(`action="${BASE}/api/ivr/record?callId=${session.id}"`);
    expect(xml).not.toContain('<Gather');
    expect(xml.indexOf('<Record')).toBeGreaterThan(xml.indexOf('नमस्ते')); // the question is said first
  });

  it('grades what Gemini heard, with the question and medicine names as context', async () => {
    const store = makeStore();
    const fetched: string[] = [];
    const heardWith: { question: string; hints: string[] }[] = [];
    const ivr = new IvrManager(store, {
      ack: null,
      coach: null,
      fetchRecording: async (url) => (fetched.push(url), Buffer.from('RIFF')),
      hear: async (_wav, lang, ctx) => (heardWith.push(ctx), lang === 'hi' ? 'रोज़ नाश्ते के बाद देना है, पूरे एक साल, डॉक्टर बोलेंगे तभी बंद करेंगे' : ''),
    });
    const session = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(session.id, BASE);
    const xml = await ivr.handleRecording(session.id, 'https://api.twilio.com/rec/RE1', BASE);
    expect(fetched).toEqual(['https://api.twilio.com/rec/RE1']);
    expect(heardWith[0].question).toBeTruthy();
    expect(heardWith[0].hints.map((h) => h.toLowerCase())).toContain('clopidogrel');
    expect(ivrAttempts(store)[0]).toMatchObject({ verdict: 'understood', transcript: 'रोज़ नाश्ते के बाद देना है, पूरे एक साल, डॉक्टर बोलेंगे तभी बंद करेंगे' });
    expect(xml).toContain('<Record'); // next question, recorded again
  });

  it('nothing heard (silence, or the recording could not be fetched) asks again without grading', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store, { ack: null, coach: null, fetchRecording: async () => null, hear: async () => 'never called' });
    const session = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(session.id, BASE);
    const xml = await ivr.handleRecording(session.id, 'https://api.twilio.com/rec/RE2', BASE);
    expect(xml).toContain('फिर से बोलिए।');
    expect(ivrAttempts(store)).toHaveLength(0);
  });

  it('a danger sign heard by Gemini still ends the call with 108 at once', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store, { ack: null, coach: null, fetchRecording: async () => Buffer.from('x'), hear: async () => 'पापा की सांस फूल रही है' });
    const session = ivr.createSession('ramesh');
    await ivr.handleStart(session.id, BASE);
    const xml = await ivr.handleRecording(session.id, 'https://api.twilio.com/rec/RE3', BASE);
    expect(xml).toContain('<Hangup/>');
    expect(ivr.getCall(session.id)?.status).toBe('red_flag');
  });
});
