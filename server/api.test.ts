import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Socket } from 'node:net';
import type { Express } from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { NurseAuth } from './auth';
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
      ['POST', '/api/patients/ramesh/plan'],
      ['PUT', '/api/plans/ramesh-v1'],
      ['POST', '/api/plans/ramesh-v1/withdraw'],
      ['POST', '/api/patients/ramesh/link'],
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
      liveAgent: false,
      pillReader: 'ocr',
      signing: 'on',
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

  it('supports nurse patient creation, EHR FHIR import, validation review, and IVR webhook flow', async () => {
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

    // 3. EHR FHIR R4 Bundle import
    const imported = (
      await invokeApp(app, 'POST', '/api/ehr/import', { payload: SAMPLE_FHIR_BUNDLE }, auth)
    ).json();
    expect(imported.format).toBe('fhir_r4');
    // same hospital number, different name: the chart is kept and the mismatch is pointed out
    expect(imported.patient.name).toBe('Lakshmi Narayanan');
    expect(imported.warnings.join()).toContain('Lakshmi Devi');
    expect(imported.plan.state).toBe('draft');

    // 4. Grade, record attempt, and nurse concordance review
    const grade = (
      await invokeApp(app, 'POST', '/api/grade', {
        instructionId: 'fatima-i1',
        transcript: 'Roz raat ko leni hai, doctor bole tabhi band',
        lang: 'hi',
      })
    ).json();
    expect(grade.verdict).toBe('understood');

    const att = (
      await invokeApp(app, 'POST', '/api/attempts', {
        patient_id: 'fatima',
        instruction_id: 'fatima-i1',
        session_kind: 'discharge',
        attempt_no: 1,
        transcript: 'Roz raat ko leni hai, doctor bole tabhi band',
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

describe('plan versions: only what a doctor signed reaches a family', () => {
  const PHONE = '+91 98765 01234';
  const setup = async () => {
    const t = makeTestApp();
    const h = await nurseHeaders(t.app);
    const call = async (m: string, url: string, body?: unknown, headers: Record<string, string> = h) => {
      const r = await invokeApp(t.app, m, url, body, headers);
      return { status: r.status, body: r.json() };
    };
    const imp = async (lines: string[]) => (await call('POST', '/api/ehr/import', { payload: ['Patient: Test Person, 60 | Phone: ' + PHONE + ' | MRN: T1', ...lines].join('\n') })).body;
    const live = (id: string) => t.store.snapshot.instructions.filter((i) => i.patient_id === id);
    const publish = async (plan: any) => {
      const c = await call('POST', `/api/plans/${plan.id}/check`, { rev: plan.rev, name: 'Nurse A' });
      return c.status === 200 ? call('POST', `/api/plans/${plan.id}/sign`, { rev: plan.rev, name: 'Dr B', pin: '4321' }) : c;
    };
    return { ...t, h, call, imp, live, publish };
  };

  it('an import is a draft: until signature the family is taught only danger signs', async () => {
    const { imp, live, publish, store } = await setup();
    const { patient, plan } = await imp(['Stop Clopidogrel 75 mg due to bleeding', 'Aspirin 75 mg at night for 2 weeks']);
    expect(live(patient.id).map((i) => i.template_key).sort()).toEqual(['d2', 'i5']);
    expect((await publish(plan)).status).toBe(200);
    const said = live(patient.id).map((i) => i.simple_text.hi).join(' ');
    expect(said).toContain('Clopidogrel, khoon patla karne ki goli, ab band hai');
    expect(said).toContain('Roz raat ko ek goli deni hai. Poore 2 hafte');
    expect(said).not.toMatch(/nashte ke baad|12 mahine|dopahar/);
    expect(store.snapshot.patients.find((p) => p.id === patient.id)!.plan).toMatchObject({ version: 1, state: 'published', signed_by: 'Dr B' });
  });

  it('an unsettled line cannot be checked or signed, whatever the browser sends', async () => {
    const { imp, publish, call } = await setup();
    const { plan } = await imp(['Warfarin 3 mg at night ongoing except Sunday']);
    expect((await publish(plan)).status).toBe(409);
    // a browser claiming a stop line is a daily order, with the awkward words quietly removed
    const forged = { ...plan.orders[0], source_line: 'Stop Warfarin 3 mg', leftover: [] };
    const saved = (await call('PUT', `/api/plans/${plan.id}`, { rev: plan.rev, orders: [forged], home_meds: [] })).body;
    const r = await publish(saved);
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/says stop/);
  });

  it('signing needs the doctor’s PIN, a second person, the same revision, and a nurse check', async () => {
    const { imp, call } = await setup();
    const { plan } = await imp(['Aspirin 75 mg at night for 2 weeks']);
    const url = `/api/plans/${plan.id}`;
    expect((await call('POST', `${url}/sign`, { rev: 1, name: 'Dr B', pin: '4321' })).status).toBe(409);
    await call('POST', `${url}/check`, { rev: 1, name: 'Nurse A' });
    expect((await call('POST', `${url}/sign`, { rev: 1, name: 'Dr B', pin: '1234' })).status).toBe(403);
    expect((await call('POST', `${url}/sign`, { rev: 1, name: 'nurse a', pin: '4321' })).status).toBe(400);
    const edited = (await call('PUT', url, { rev: 1, orders: plan.orders, home_meds: [] })).body;
    expect(edited.state).toBe('draft');
    await call('POST', `${url}/check`, { rev: edited.rev, name: 'Nurse A' });
    expect((await call('POST', `${url}/sign`, { rev: 1, name: 'Dr B', pin: '4321' })).status).toBe(409);
    expect((await call('POST', `${url}/sign`, { rev: edited.rev, name: 'Dr B', pin: '4321' })).status).toBe(200);
    expect((await call('PUT', url, { rev: edited.rev, orders: [], home_meds: [] })).status).toBe(409);
  });

  it('signing is off when the nurse PIN is real but no doctor PIN is set', () => {
    expect(new NurseAuth('9911', undefined).canSign).toBe(false);
    expect(new NurseAuth('9911', undefined, '9911').canSign).toBe(false);
    expect(new NurseAuth('9911', undefined, '7722').canSign).toBe(true);
  });

  it('changing one medicine re-teaches one item; withdrawing silences the plan', async () => {
    const { call, live, publish, store } = await setup();
    const d = (await call('POST', '/api/patients/joseph/plan')).body;
    const orders = d.orders.map((o: any) => (o.drug === 'clopidogrel' ? { source_line: 'Stop Clopidogrel 75 mg', kind: 'medicine', drug: 'clopidogrel', action: 'stop', source: 'typed' } : o));
    const saved = (await call('PUT', `/api/plans/${d.id}`, { rev: d.rev, orders, home_meds: [] })).body;
    expect(live('joseph').some((i) => i.id === 'joseph-i1')).toBe(true); // still following version 1
    expect((await publish(saved)).status).toBe(200);
    const p = store.snapshot.patients.find((x) => x.id === 'joseph')!;
    expect(p.plan!.taught.filter((id) => id.startsWith('joseph-v2'))).toHaveLength(1);
    expect(live('joseph').some((i) => i.id === 'joseph-i2')).toBe(true); // aspirin untouched
    expect((await call('POST', '/api/doses', { patient_id: 'joseph', instruction_id: 'joseph-i1', slot: 'morning', transcript: 'haan' })).status).toBe(404);
    expect((await call('POST', '/api/plans/joseph-v2/withdraw', { name: 'Dr B', pin: '4321', reason: 'bleeding' })).status).toBe(200);
    expect(live('joseph').map((i) => i.template_key).sort()).toEqual(['d2', 'i5']);
  });

  it('a real patient is invisible without the family link, and the link opens only that patient', async () => {
    const { app, imp, call } = await setup();
    const { patient } = await imp(['Aspirin 75 mg at night for 2 weeks']);
    const open = await invokeApp(app, 'GET', '/api/state');
    expect(open.text).not.toContain('Test Person');
    expect(open.text).not.toContain('98765');
    expect(open.json().plans).toEqual([]);
    expect((await call('POST', '/api/line/ask', { patient_id: patient.id, transcript: 'chai?' }, {})).status).toBe(404);
    expect((await call('GET', `/api/care/${patient.id}`, undefined, {})).status).toBe(404);
    expect((await call('POST', '/api/agent/start', { patientId: patient.id }, {})).status).toBe(404); // the AI call page too
    const { path: link } = (await call('POST', `/api/patients/${patient.id}/link`)).body;
    const fam = { 'x-family-link': link.split('k=')[1] };
    const seen = (await invokeApp(app, 'GET', '/api/state', undefined, fam)).json();
    expect(seen.patients.find((p: any) => p.id === patient.id).phone).not.toContain('98765');
    expect((await call('POST', '/api/line/ask', { patient_id: patient.id, transcript: 'chai?' }, fam)).status).toBe(200);
    expect((await call('GET', `/api/care/${patient.id}`, undefined, { 'x-family-link': fam['x-family-link'].slice(0, -2) + 'xx' })).status).toBe(404);
    expect((await call('POST', `/api/patients/${patient.id}/plan`, {}, fam)).status).toBe(401);
  });

  it('black stool and vomiting blood stop the day-3 call', async () => {
    const { detectUrgentSymptom } = await import('../src/shared/ruleGrader');
    for (const t of ['potty kaali aa rahi hai', 'ulti mein khoon aaya', 'काली पॉटी हो रही है']) expect(detectUrgentSymptom(t), t).not.toBeNull();
    expect(detectUrgentSymptom('potty theek hai')).toBeNull();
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
