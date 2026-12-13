// A reply that is not ready in time must never be lost or spoken in another voice: the call holds for a
// moment ("ek pal rukiye") and /api/ivr/continue hands the reply over.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { IvrManager as IvrManagerType } from './ivr';
import { Store } from './store';

const tmpDirs: string[] = [];
afterEach(() => {
  while (tmpDirs.length) fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});
const BASE = 'https://example.test';

let IvrManager: typeof IvrManagerType;
beforeAll(async () => {
  process.env.TWILIO_REPLY_BUDGET_MS = '60'; // read when ivr.ts loads
  ({ IvrManager } = await import('./ivr'));
});

function makeIvr(coachMs: number) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-hold-'));
  tmpDirs.push(dir);
  const slowCoach = async () => {
    await new Promise((r) => setTimeout(r, coachMs));
    return 'SLOW-PRAISE';
  };
  return new IvrManager(new Store(dir), { ack: null, sms: null, hear: null, coach: slowCoach });
}

describe('Phone call: a slow reply is held, not dropped', () => {
  it('holds with a redirect to /continue, then the continue request gets the real reply', async () => {
    const ivr = makeIvr(200);
    const s = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(s.id, BASE);

    const held = await ivr.handleGather(s.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', BASE);
    expect(held).toContain('<Redirect method="POST">https://example.test/api/ivr/continue?callId=');
    expect(held).not.toContain('SLOW-PRAISE');
    expect(held).not.toContain('<Gather');

    const reply = await ivr.handleContinue(s.id, BASE);
    expect(reply).toContain('SLOW-PRAISE');
    expect(reply).toContain('<Gather');

    // Nothing owed any more: a stray continue asks the current question again instead of failing.
    expect(await ivr.handleContinue(s.id, BASE)).toContain('<Gather');
  });

  it('a fast reply is sent straight away, with no hold', async () => {
    const ivr = makeIvr(0);
    const s = ivr.createSession('ramesh', 'discharge');
    await ivr.handleStart(s.id, BASE);
    const xml = await ivr.handleGather(s.id, 'Roz nashte ke baad, ek saal, doctor bole tabhi band', BASE);
    expect(xml).toContain('SLOW-PRAISE');
    expect(xml).not.toContain('/api/ivr/continue');
  });

  it('an unknown call still ends politely', async () => {
    const ivr = makeIvr(0);
    expect(await ivr.handleContinue('nope', BASE)).toContain('<Hangup/>');
  });
});
