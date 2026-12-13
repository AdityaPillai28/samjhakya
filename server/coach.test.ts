import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanAck, groundedCoach, type CoachInput } from './agentVoice';
import { IvrManager } from './ivr';
import { Store } from './store';
import { toSpokenHindi } from '../src/shared/hindiSpeech';

const tmpDirs: string[] = [];
function makeStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-coach-'));
  tmpDirs.push(dir);
  return new Store(dir);
}
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});
const BASE = 'https://example.test';

describe('Coach: replies to what the family said, only with facts from the plan', () => {
  const plan = { doctorText: 'Clopidogrel 75 mg once daily after breakfast for 12 months.', planText: 'Roz nashte ke baad, poore 12 mahine.' };

  it('keeps a reply whose numbers are all in the plan, in any script', () => {
    expect(groundedCoach('Sahi kaha, nashte ke baad. Bas yeh poore 12 mahine deni hai.', plan)).toBe('Sahi kaha, nashte ke baad. Bas yeh poore 12 mahine deni hai.');
    expect(groundedCoach('यह पूरे १२ महीने देनी है।', plan)).toBe('यह पूरे १२ महीने देनी है।');
  });

  it('drops masculine first-person Hindi (the voice is a woman), keeps the neutral "hum" form', () => {
    expect(groundedCoach('मैं फिर से समझाता हूँ, रोज़ नाश्ते के बाद।', { ...plan, lang: 'hi' })).toBeNull();
    expect(groundedCoach('Main nurse ko bata dunga.', plan)).toBeNull();
    expect(groundedCoach('हम फिर से समझाते हैं, रोज़ नाश्ते के बाद।', { ...plan, lang: 'hi' })).toBe('हम फिर से समझाते हैं, रोज़ नाश्ते के बाद।');
  });

  it('drops a reply that adds a number, asks a question, or rambles', () => {
    expect(groundedCoach('Yeh 6 mahine deni hai.', plan)).toBeNull(); // wrong duration
    expect(groundedCoach('Isse 150 mg kar dijiye.', plan)).toBeNull(); // new dose
    expect(groundedCoach('Aapne nashta kiya?', plan)).toBeNull();
    expect(groundedCoach('a'.repeat(400), plan)).toBeNull();
    expect(groundedCoach('بہت اچھے! آپ نے بالکل صحیح سمجھا', { ...plan, lang: 'hi' })).toBeNull(); // Urdu script: the Hindi voice cannot read it
    expect(groundedCoach('बहुत अच्छा! aapne sahi samjha.', { ...plan, lang: 'hi' })).toBe('बहुत अच्छा! aapne sahi samjha.');
    expect(groundedCoach('ಸರಿಯಾಗಿದೆ.', { ...plan, lang: 'en' })).toBeNull();
  });

  it('on a call: corrects a wrong answer in the signed words only, praises a right one, recaps, hangs up', async () => {
    const store = makeStore();
    const seen: CoachInput[] = [];
    const ivr = new IvrManager(store, {
      ack: null,
      coach: async (input) => {
        seen.push(input);
        return input.verdict === 'understood' ? 'COACH-PRAISE' : 'COACH-CORRECTION';
      },
    });
    const session = ivr.createSession('ramesh', 'discharge');
    const [first, second] = session.items;
    await ivr.handleStart(session.id, BASE);

    const wrong = await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE);
    expect(wrong).toContain(toSpokenHindi(first.simple_text.hi)); // the sentence the doctor signed, word for word
    expect(seen).toHaveLength(0); // the AI is not even asked to write a correction
    expect(wrong).toContain('<Gather'); // asks again

    const right = await ivr.handleGather(session.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', BASE);
    expect(right).toContain('COACH-PRAISE');
    expect(right).not.toContain('बिल्कुल सही।');

    // Finish the call: every remaining instruction answered wrong until the engine moves on.
    let xml = '';
    for (let i = 0; i < 30 && !xml.includes('<Hangup/>'); i++) xml = await ivr.handleGather(session.id, 'pata nahi', BASE);
    expect(xml).toContain('<Hangup/>');
    expect(xml).toContain('108'); // spoken danger reminder before goodbye
    const results = ivr.getCall(session.id)!.results!;
    const wrongOnes = results.filter((r) => r.verdict !== 'understood').map((r) => r.item);
    if (wrongOnes.length > 1) expect(xml).toContain(toSpokenHindi(wrongOnes[0].simple_text.hi)); // recap: the plan's words
    expect(xml.split(toSpokenHindi(results.at(-1)!.item.simple_text.hi))).toHaveLength(2); // the one just corrected is said once, not again in the recap
    expect(second).toBeTruthy();
  });

  it('praise that carries advice is dropped', () => {
    for (const t of ['Bahut accha, goli band kar dijiye.', 'बहुत अच्छा, दवाई जारी रखिए।', 'Well done, stop it now.', 'Bahut accha, 12 mahine.']) expect(cleanAck(t), t).toBeNull();
    expect(cleanAck('बहुत अच्छा, आपने ध्यान से सुना।')).not.toBeNull();
  });

  it('after explaining twice, it sums up and hangs up instead of asking again', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store, { ack: null, coach: async (i) => (i.verdict === 'understood' ? 'COACH-PRAISE' : 'COACH-CORRECTION') });
    const session = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(session.id, BASE);

    const first = await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE);
    expect(first).toContain('<Gather'); // first correction: asks again
    const second = await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE);
    expect(second).not.toContain('COACH');
    expect(second).toContain(toSpokenHindi(session.items[0].simple_text.hi)); // second correction is said…
    expect(second).toContain('108'); // …then the summary…
    expect(second).toContain('<Hangup/>'); // …and the call ends
    expect(second).not.toContain('<Gather');
    expect(ivr.getCall(session.id)?.status).toBe('completed');
    expect(store.snapshot.alerts.filter((a) => a.patient_id === 'ramesh').map((a) => a.kind)).toContain('not_understood');
  });

  it('silence never counts as a wrong answer toward the two explanations', async () => {
    const ivr = new IvrManager(makeStore(), { ack: null, coach: async (i) => (i.verdict === 'understood' ? 'COACH-PRAISE' : 'COACH-CORRECTION') });
    const session = ivr.createSession('ramesh', 'discharge');
    const start = await ivr.handleStart(session.id, BASE);
    expect(start).toContain('bargeIn="false"'); // the voice always finishes: noise or echo never cuts it off
    await ivr.handleGather(session.id, '', BASE); // silence: free re-listen
    await ivr.handleGather(session.id, '', BASE); // silence again
    const afterSilence = await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE); // first real wrong answer
    expect(afterSilence).toContain('<Gather'); // still asking: silences did not end the call
  });

  it('a doubted one-word fragment is asked again, not graded', async () => {
    const store = makeStore();
    const ivr = new IvrManager(store, { ack: null, coach: async () => 'COACH-CORRECTION' });
    const session = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(session.id, BASE);
    await ivr.handleGather(session.id, 'अपनी।', BASE, 0);
    expect(store.snapshot.attempts.filter((a) => a.patient_id === 'ramesh' && a.grader_detail.startsWith('ivr'))).toHaveLength(0);
    await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE, 0); // a real sentence is graded even at low confidence
    expect(store.snapshot.attempts.filter((a) => a.patient_id === 'ramesh' && a.grader_detail.startsWith('ivr'))).toHaveLength(1);
  });

  it('two corrections on different instructions also end the call', async () => {
    const ivr = new IvrManager(makeStore(), { ack: null, coach: async (i) => (i.verdict === 'understood' ? 'COACH-PRAISE' : 'COACH-CORRECTION') });
    const session = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(session.id, BASE);
    await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE); // correction 1
    await ivr.handleGather(session.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', BASE); // right: next question
    const xml = await ivr.handleGather(session.id, 'pata nahi', BASE); // correction 2
    expect(xml).toContain('<Hangup/>');
  });

  it('when the AI is down, the call falls back to the plan wording', async () => {
    const ivr = new IvrManager(makeStore(), { ack: null, coach: async () => null });
    const session = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(session.id, BASE);
    const xml = await ivr.handleGather(session.id, 'Jab dard ho tab denge', BASE);
    expect(xml).toContain(toSpokenHindi(session.items[0].simple_text.hi));
  });

  it('a danger sign skips the coach: 108 at once', async () => {
    let called = 0;
    const ivr = new IvrManager(makeStore(), { ack: null, coach: async () => (called++, 'COACH') });
    const session = ivr.createSession('ramesh');
    await ivr.handleStart(session.id, BASE);
    const xml = await ivr.handleGather(session.id, 'Papa ki saans phool rahi hai', BASE);
    expect(xml).toContain('<Hangup/>');
    expect(xml).not.toContain('COACH');
    expect(called).toBe(0);
  });
});
