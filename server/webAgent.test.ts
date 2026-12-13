import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { mountWebAgent } from './webAgent';
import { Store } from './store';

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

async function startApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-agent-'));
  const store = new Store(dir);
  const app = express();
  app.use(express.json({ limit: '6mb' }));
  mountWebAgent(app, store);
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  cleanup.push(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = async (url: string, body: unknown) => {
    const res = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, json: (await res.json()) as any };
  };
  return { store, post };
}

describe('Browser AI agent (no Twilio)', () => {
  it('runs a call in the browser: greeting, graded answers, and the same nurse records as the phone', async () => {
    const { store, post } = await startApp();
    const start = await post('/api/agent/start', { patientId: 'ramesh' });
    expect(start.status).toBe(200);
    expect(start.json.lang).toBe('hi');
    expect(start.json.lines.join(' ')).toContain('Namaste');

    const right = await post('/api/agent/answer', { callId: start.json.callId, transcript: 'Roz nashte ke baad, ek saal, doctor bole tabhi band' });
    expect(right.json.end).toBe(false);
    expect(right.json.lines.length).toBeGreaterThan(0);
    expect(store.snapshot.attempts.filter((a) => a.patient_id === 'ramesh').pop()?.verdict).toBe('understood');
  });

  it('a danger sign ends the browser call as urgent and alerts the nurse', async () => {
    const { store, post } = await startApp();
    const start = await post('/api/agent/start', { patientId: 'ramesh', kind: 'day3' });
    const turn = await post('/api/agent/answer', { callId: start.json.callId, transcript: 'Papa ki saans phool rahi hai' });
    expect(turn.json).toMatchObject({ end: true, urgent: true });
    expect(store.snapshot.alerts.some((a) => a.patient_id === 'ramesh' && a.kind === 'red_flag')).toBe(true);
    const after = await post('/api/agent/answer', { callId: start.json.callId, transcript: 'hello' });
    expect(after.status).toBe(404);
  });

  it('rejects unknown patients and empty audio', async () => {
    const { post } = await startApp();
    expect((await post('/api/agent/start', { patientId: 'nobody' })).status).toBe(400);
    expect((await post('/api/agent/hear', { callId: 'x', audioBase64: '' })).status).toBe(400);
  });
});
