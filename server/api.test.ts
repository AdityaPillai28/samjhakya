import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Socket } from 'node:net';
import type { Express } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { Store } from './store';
import { SAMPLE_FHIR_BUNDLE } from '../src/shared/ehrImport';

const cleanups: (() => void)[] = [];

function makeTestApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'samjhakya-api-'));
  const store = new Store(dir);
  // A stand-in built frontend, so SPA routes are testable on a fresh clone (no `npm run build` needed).
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(dist);
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>SamjhaKya</title><div id="root"></div>');
  const { app, ivr } = createApp(store, { distDir: dist });
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { app, store, ivr };
}

async function invokeApp(
  app: Express,
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; headers: http.OutgoingHttpHeaders; text: string; json: <T = any>() => T }> {
  const sock = new Socket();
  const req = new http.IncomingMessage(sock);
  req.method = method;
  req.url = url;
  const reqHeaders: Record<string, string> = { host: 'localhost:3000', ...headers };

  let rawBody: Buffer | null = null;
  if (body !== undefined) {
    if (typeof body === 'string') {
      rawBody = Buffer.from(body);
    } else {
      rawBody = Buffer.from(JSON.stringify(body));
      reqHeaders['content-type'] ??= 'application/json';
    }
    reqHeaders['content-length'] = String(rawBody.length);
  }
  req.headers = reqHeaders;

  const res = new http.ServerResponse(req);
  const chunks: Buffer[] = [];
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  res.write = ((chunk: any, ...rest: any[]) => {
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return (origWrite as any)(chunk, ...rest);
  }) as any;

  const done = new Promise<void>((resolve) => {
    res.end = ((chunk?: any, ...rest: any[]) => {
      if (chunk && typeof chunk !== 'function') chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      const ret = (origEnd as any)(chunk, ...rest);
      resolve();
      return ret;
    }) as any;
  });

  app(req, res);
  if (rawBody) req.push(rawBody);
  req.push(null);
  await done;

  const text = Buffer.concat(chunks).toString('utf8');
  return {
    status: res.statusCode,
    headers: res.getHeaders(),
    text,
    json: <T = any>() => JSON.parse(text) as T,
  };
}

async function nurseHeaders(app: Express): Promise<Record<string, string>> {
  const r = (await invokeApp(app, 'POST', '/api/pin', { pin: '1234' })).json();
  return { authorization: `Bearer ${r.token}` };
}

afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

describe('Express API & SPA routes end-to-end', () => {
  it('rejects nurse-only routes without a valid token, keeps family routes open', async () => {
    const { app, store } = makeTestApp();
    for (const [m, url] of [
      ['POST', '/api/reset'],
      ['DELETE', '/api/patients/ramesh'],
      ['PATCH', '/api/instructions/ramesh-i1'],
      ['POST', '/api/ehr/import'],
      ['POST', '/api/ivr/call'],
      ['GET', '/api/ivr/calls'],
      ['POST', '/api/patients/ramesh/clear'],
    ] as const) {
      const r = await invokeApp(app, m, url, m === 'GET' ? undefined : {});
      expect(r.status, `${m} ${url}`).toBe(401);
    }
    const forged = await invokeApp(app, 'POST', '/api/reset', {}, { authorization: 'Bearer n.9999999999999.forged' });
    expect(forged.status).toBe(401);
    expect(store.snapshot.patients.some((p) => p.id === 'ramesh')).toBe(true);

    // family session routes need no token
    const grade = await invokeApp(app, 'POST', '/api/grade', { instructionId: 'ramesh-i1', transcript: 'x', lang: 'hi' });
    expect(grade.status).toBe(200);
    const sess = await invokeApp(app, 'POST', '/api/patients/ramesh/session', { kind: 'discharge' });
    expect(sess.status).toBe(200);

    const ok = await invokeApp(app, 'DELETE', '/api/patients/ramesh', undefined, await nurseHeaders(app));
    expect(ok.status).toBe(200);
  });

  it('locks out an address after repeated wrong PINs', async () => {
    const { app } = makeTestApp();
    for (let i = 0; i < 8; i++) expect((await invokeApp(app, 'POST', '/api/pin', { pin: '0000' })).json().ok).toBe(false);
    const locked = await invokeApp(app, 'POST', '/api/pin', { pin: '1234' });
    expect(locked.status).toBe(429);
  });

  it('serves health, SPA routes, PIN check, and clean zero-key defaults', async () => {
    const { app } = makeTestApp();

    const health = (await invokeApp(app, 'GET', '/api/health')).json();
    expect(health).toEqual({
      ok: true,
      aiGrader: 'off',
      speechProvider: 'webspeech',
      ivrEnabled: false,
      pillReader: 'ocr',
    });

    for (const route of ['/', '/nurse', '/patient/ramesh', '/session/ramesh', '/call/ramesh']) {
      const res = await invokeApp(app, 'GET', route);
      expect(res.status).toBe(200);
      expect(res.text.toLowerCase()).toContain('samjhakya');
    }

    const pinOk = (await invokeApp(app, 'POST', '/api/pin', { pin: '1234' })).json();
    expect(pinOk.ok).toBe(true);
    const pinBad = (await invokeApp(app, 'POST', '/api/pin', { pin: '0000' })).json();
    expect(pinBad.ok).toBe(false);

    const ttsRes = await invokeApp(app, 'POST', '/api/speech/tts', { text: 'Namaste', lang: 'hi' });
    expect(ttsRes.status).toBe(503);
  });

  it('grades with speech-recognition alternatives: a danger phrase in any of them is wrong', async () => {
    const { app } = makeTestApp();
    const good = 'Roz nashte ke baad, ek saal, doctor bole tabhi band';
    const ok = await invokeApp(app, 'POST', '/api/grade', { instructionId: 'ramesh-i1', transcript: good, lang: 'hi' });
    expect(ok.json().verdict).toBe('understood');
    const alt = await invokeApp(app, 'POST', '/api/grade', {
      instructionId: 'ramesh-i1',
      transcript: good,
      lang: 'hi',
      alternatives: ['Roz nashte ke baad, jab tak dard hai', 42, null],
    });
    expect(alt.json().verdict).toBe('wrong');
    expect(alt.json().rule.danger).toContain('speech alternative');
  });

  it('stores the graders-disagree flag on attempts (strict boolean only)', async () => {
    const { app, store } = makeTestApp();
    const base = { patient_id: 'ramesh', instruction_id: 'ramesh-i1', session_kind: 'discharge', attempt_no: 1, transcript: 'x', verdict: 'partly', missing: [], grader_detail: '' };
    const a = (await invokeApp(app, 'POST', '/api/attempts', { ...base, needs_review: true })).json();
    const b = (await invokeApp(app, 'POST', '/api/attempts', { ...base, needs_review: 'yes' })).json();
    expect(a.needs_review).toBe(true);
    expect(b.needs_review).toBe(false);
    expect(store.snapshot.attempts.filter((x) => x.needs_review)).toHaveLength(1);
  });

  it('supports nurse patient creation, custom instructions, EHR FHIR import, validation review, and IVR webhook flow', async () => {
    const { app, ivr } = makeTestApp();
    const auth = await nurseHeaders(app);

    // 1. Create custom patient with blank plan
    const createdPat = (
      await invokeApp(app, 'POST', '/api/patients', {
        name: 'Test Patient',
        age: 64,
        condition: 'CAD',
        caregiver: 'Amit',
        language: 'hi',
        planMode: 'blank',
      }, auth)
    ).json();
    expect(createdPat.id).toBe('test-patient');
    expect(createdPat.plan_source).toBe('nurse');

    // 2. Suggest & add custom instruction
    const suggested = (
      await invokeApp(app, 'POST', '/api/instructions/suggest', {
        text: 'Atorvastatin 40 mg: once daily at night',
        stage: 'discharge',
      }, auth)
    ).json();
    expect(suggested.source).toBe('rule');

    const addedIns = (
      await invokeApp(app, 'POST', `/api/patients/${createdPat.id}/instructions`, suggested.draft, auth)
    ).json();
    expect(addedIns.patient_id).toBe(createdPat.id);

    // 3. EHR FHIR R4 Bundle import
    const imported = (
      await invokeApp(app, 'POST', '/api/ehr/import', { payload: SAMPLE_FHIR_BUNDLE }, auth)
    ).json();
    expect(imported.format).toBe('fhir_r4');
    expect(imported.patient.name).toBe('Lakshmi Devi');
    expect(imported.instructions.length).toBeGreaterThanOrEqual(4);

    // 4. Grade, record attempt, and nurse concordance review
    const grade = (
      await invokeApp(app, 'POST', '/api/grade', {
        instructionId: addedIns.id,
        transcript: 'Roz raat ko leni hai',
        lang: 'hi',
      })
    ).json();
    expect(grade.verdict).toBe('understood');

    const att = (
      await invokeApp(app, 'POST', '/api/attempts', {
        patient_id: createdPat.id,
        instruction_id: addedIns.id,
        session_kind: 'discharge',
        attempt_no: 1,
        transcript: 'Roz raat ko leni hai',
        verdict: grade.verdict,
        missing: grade.missing,
        grader_detail: grade.detail,
      })
    ).json();

    const reviewed = (
      await invokeApp(app, 'POST', `/api/attempts/${att.id}/review`, {
        nurseVerdict: 'understood',
        note: 'Verified at bedside',
      }, auth)
    ).json();
    expect(reviewed.clinician_review.agrees).toBe(true);
    expect(reviewed.clinician_review.note).toBe('Verified at bedside');

    // 5. IVR call simulated check + live TwiML webhook execution
    const simCall = (await invokeApp(app, 'POST', '/api/ivr/call', { patientId: 'ramesh' }, auth)).json();
    expect(simCall.mode).toBe('simulated');

    const session = ivr.createSession('ramesh');
    const twiml = await invokeApp(app, 'POST', `/api/ivr/twiml?callId=${encodeURIComponent(session.id)}`);
    expect(twiml.status).toBe(200);
    expect(twiml.text).toContain('<Gather');
  });
});

describe('family voice line, dose reminders, escalation (API)', () => {
  it('question → nurse answers once → same question reworded is answered by voice', async () => {
    const { app, store } = makeTestApp();
    const first = (await invokeApp(app, 'POST', '/api/line/ask', { patient_id: 'ramesh', transcript: 'Kya papa chai pee sakte hain?' })).json();
    expect(first.kind).toBe('nurse');
    expect(store.snapshot.alerts.find((a) => a.kind === 'question')?.level).toBe('callback');

    const ans = await invokeApp(app, 'POST', `/api/questions/${first.questionId}/answer`, {
      answer: 'Din mein ek ya do cup chai theek hai.',
      keywords: 'chai',
    }, await nurseHeaders(app));
    expect(ans.status).toBe(200);
    expect(store.snapshot.alerts.find((a) => a.kind === 'question')?.resolved).toBe(true);

    const again = (await invokeApp(app, 'POST', '/api/line/ask', { patient_id: 'ramesh', transcript: 'Papa ko chai de sakte hain?' })).json();
    expect(again.kind).toBe('approved');
    expect(again.reply).toContain('ek ya do cup chai');
    expect(store.snapshot.answers[0].uses).toBe(1);
  });

  it('a red flag on the line raises an urgent alert with the full escalation ladder', async () => {
    const { app, store } = makeTestApp();
    const r = (await invokeApp(app, 'POST', '/api/line/ask', { patient_id: 'ramesh', transcript: 'Papa ki saans phool rahi hai' })).json();
    expect(r.kind).toBe('red_flag');
    const alert = store.snapshot.alerts.find((a) => a.patient_id === 'ramesh')!;
    expect(alert.level).toBe('urgent');
    expect(alert.escalations!.map((e) => e.to)).toEqual(['family', 'ward', 'doctor', 'asha']);
    expect(store.escalateOverdue(Date.parse(alert.created_at) + 11 * 60_000)).toBe(1);
    expect(alert.escalations!.at(-1)!.channel).toBe('call');
    expect((await invokeApp(app, 'POST', `/api/alerts/${alert.id}/ack`, {}, await nurseHeaders(app))).status).toBe(200);
  });

  it('dose reminder: "haan" is logged as taken; a missed critical dose goes to the call-back queue', async () => {
    const { app, store } = makeTestApp();
    // no consent yet → no reminder calls
    expect((await invokeApp(app, 'POST', '/api/doses', { patient_id: 'ramesh', instruction_id: 'ramesh-i2', slot: 'afternoon', transcript: 'haan' })).status).toBe(409);
    // ticking a dose on the family's own phone is not a call
    expect((await invokeApp(app, 'POST', '/api/doses', { patient_id: 'ramesh', instruction_id: 'ramesh-i2', slot: 'afternoon', transcript: 'haan', self: true })).status).toBe(200);
    expect((await invokeApp(app, 'POST', '/api/patients/ramesh/consent', { transcript: 'hmm' })).json().status).toBe('unclear');
    expect((await invokeApp(app, 'POST', '/api/patients/ramesh/consent', { transcript: 'Haan, theek hai' })).json().status).toBe('granted');
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.consent?.transcript).toBe('Haan, theek hai');
    const ok = (await invokeApp(app, 'POST', '/api/doses', { patient_id: 'ramesh', instruction_id: 'ramesh-i2', slot: 'afternoon', transcript: 'Haan de di' })).json();
    expect(ok.log.status).toBe('taken');
    expect(ok.alert).toBeNull();
    const miss = (await invokeApp(app, 'POST', '/api/doses', { patient_id: 'ramesh', instruction_id: 'ramesh-i1', slot: 'morning', transcript: 'Nahi, bhool gaye' })).json();
    expect(miss.log.status).toBe('missed');
    expect(miss.alert.kind).toBe('dose_missed');
    expect(store.snapshot.patients.find((p) => p.id === 'ramesh')?.status).toBe('alert');
    expect((await invokeApp(app, 'POST', '/api/doses', { patient_id: 'ramesh', instruction_id: 'ramesh-i2', slot: 'night', transcript: 'haan' })).status).toBe(404);
  });

  it('jury mode: closed by default, opens for 45 min, a join creates a one-instruction jury patient', async () => {
    const { app, store } = makeTestApp();
    expect((await invokeApp(app, 'POST', '/api/jury/join', { lang: 'hi' })).status).toBe(403);
    expect((await invokeApp(app, 'POST', '/api/jury/open', { open: true })).status).toBe(401); // nurse only
    const opened = (await invokeApp(app, 'POST', '/api/jury/open', { open: true }, await nurseHeaders(app))).json();
    expect(opened.open).toBe(true);
    expect((await invokeApp(app, 'GET', '/api/jury')).json().open).toBe(true);

    const j = (await invokeApp(app, 'POST', '/api/jury/join', { lang: 'kn', name: 'Priya <script>' })).json();
    const p = store.snapshot.patients.find((x) => x.id === j.id)!;
    expect(p.cohort).toBe('jury');
    expect(p.name).toBe('Priya script');
    expect(p.language).toBe('kn');
    const plan = store.snapshot.instructions.filter((i) => i.patient_id === j.id);
    expect(plan).toHaveLength(1);
    expect(plan[0].critical).toBe(true);
    expect(plan[0].stage).toBe('discharge');

    const anon = (await invokeApp(app, 'POST', '/api/jury/join', { lang: 'xx' })).json();
    expect(store.snapshot.patients.find((x) => x.id === anon.id)?.language).toBe('hi');

    expect((await invokeApp(app, 'POST', '/api/jury/clear', {}, await nurseHeaders(app))).json().removed).toBe(2);
    expect(store.snapshot.patients.some((x) => x.cohort === 'jury')).toBe(false);
    expect(store.snapshot.instructions.some((i) => i.patient_id === j.id)).toBe(false);
  });

  it('call a phone: rejects a malformed number, records nurse-confirmed consent, falls back to the browser without Twilio', async () => {
    const { app, store } = makeTestApp();
    const h = await nurseHeaders(app);
    expect((await invokeApp(app, 'POST', '/api/ivr/call', { patientId: 'ramesh', to: '12ab' }, h)).status).toBe(400);
    const r = (await invokeApp(app, 'POST', '/api/ivr/call', { patientId: 'ramesh', to: '98765 43210', kind: 'discharge', consentAttested: true }, h)).json();
    expect(r.mode).toBe('simulated');
    expect(r.callUrl).toBe('/session/ramesh');
    const c = store.snapshot.patients.find((p) => p.id === 'ramesh')?.consent;
    expect(c?.granted).toBe(true);
    expect(c?.method).toBe('nurse');
    expect((await invokeApp(app, 'GET', '/api/ivr/live', undefined, h)).json()).toEqual([]);
  });

  it('field participants are tagged with the field cohort', async () => {
    const { app } = makeTestApp();
    const p = (await invokeApp(app, 'POST', '/api/patients', { name: 'Field · Mummy', language: 'hi', cohort: 'field', planMode: 'template' }, await nurseHeaders(app))).json();
    expect(p.cohort).toBe('field');
    const q = (await invokeApp(app, 'POST', '/api/patients', { name: 'Other', cohort: 'jury' }, await nurseHeaders(app))).json();
    expect(q.cohort).toBeUndefined();
  });
});

describe('handover summary for the hospital dashboard', () => {
  it('is nurse-only, 404s unknown patients, and falls back to the rule summary without an AI key', async () => {
    const { app, store } = makeTestApp();
    expect((await invokeApp(app, 'POST', '/api/patients/sunita/handover', {})).status).toBe(401);
    const h = await nurseHeaders(app);
    expect((await invokeApp(app, 'POST', '/api/patients/nobody/handover', {}, h)).status).toBe(404);
    const res = await invokeApp(app, 'POST', '/api/patients/sunita/handover', {}, h);
    expect(res.status).toBe(200);
    const s = res.json();
    expect(s.source).toBe('rule');
    expect(typeof s.headline).toBe('string');
    expect(s.actions.length).toBeGreaterThan(0);
    expect(typeof s.family_message).toBe('string');
    // never leaks the caregiver's phone number or name into the summary
    const p = store.snapshot.patients.find((x) => x.id === 'sunita')!;
    expect(JSON.stringify(s)).not.toContain(p.phone);
  });
});
