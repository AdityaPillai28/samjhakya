// SamjhaKya Express app factory: serves built React SPA + JSON API + SSE + Speech/IVR endpoints.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Store } from './store';
import { aiEnabled, gradeWithAi } from './aiGrader';
import { handoverFacts, writeHandover, type Handover } from './handover';
import { NurseAuth } from './auth';
import { registerCareRoutes } from './care';
import { registerCaseRoutes } from './cases';
import { registerLineCallRoutes } from './lineCall';
import { registerPlanRoutes } from './plans';
import { isOpenPatient, publicState } from './privacy';
import { mountWebAgent } from './webAgent';
import { ivrBaseUrl, ivrEnabled, IvrManager, liteAgentEnabled, liveAgentEnabled, normalizeE164, verifyTwilioSignature } from './ivr';
import { activeSpeechProvider, synthesizeSpeech, transcribeSpeech } from './speechProxy';
import { parseEhrPayload } from '../src/shared/ehrImport';
import { CONSENT_VERSION, consentFromAnswer, mayCall } from '../src/shared/consent';
import { gradeRule } from '../src/shared/ruleGrader';
import { combineGrades } from '../src/shared/grade';
import { matchStrip } from '../src/shared/pillMatch';
import { decodeImageDataUrl, isImageRef, pillImagePath, readStrip, savePillImage, visionEnabled } from './pillVision';
import type { DbState, Lang, LiveCallView, PillCheck, PillStatus, SessionKind, Verdict } from '../src/shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = [path.resolve(__dirname, '../dist'), path.resolve(process.cwd(), 'dist')].find((d) => fs.existsSync(d));

const isKind = (k: unknown): k is SessionKind => k === 'discharge' || k === 'day3';
const isVerdict = (v: unknown): v is Verdict => v === 'understood' || v === 'partly' || v === 'wrong';
const isLang = (l: unknown): l is Lang => l === 'hi' || l === 'kn' || l === 'en';
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
const PILL_STATUSES: PillStatus[] = ['match', 'mismatch', 'combination', 'unreadable'];

/** Accepts a client-sent pill check only in the exact shape the server itself produces. */
function cleanPillCheck(v: any): PillCheck | undefined {
  if (!v || typeof v !== 'object' || !PILL_STATUSES.includes(v.status)) return undefined;
  return {
    status: v.status,
    read_text: str(v.read_text, 1000),
    matched: v.matched ? str(v.matched, 120) : undefined,
    other_drug: v.other_drug ? str(v.other_drug, 160) : undefined,
    strength_mismatch: v.strength_mismatch === true || undefined,
    image_ref: typeof v.image_ref === 'string' && isImageRef(v.image_ref) ? v.image_ref : undefined,
    source: v.source === 'vision' ? 'vision' : 'ocr',
    note: v.note ? str(v.note, 300) : undefined,
  };
}

export function createApp(store: Store, opts: { distDir?: string; auth?: NurseAuth } = {}) {
  const dist = opts.distDir ?? DIST;
  const auth = opts.auth ?? new NurseAuth();
  const ivr = new IvrManager(store);
  const nurse = auth.require;
  // Urgent alerts nobody acknowledged in time climb the escalation ladder.
  const escalator = setInterval(() => store.escalateOverdue(), 30_000);
  escalator.unref?.();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api/speech/stt', express.json({ limit: '6mb' }));
  app.use('/api/agent/hear', express.json({ limit: '6mb' }));
  app.use('/api/ehr', express.json({ limit: '2mb' }));
  app.use('/api/pill', express.json({ limit: '2.5mb' }));
  app.use('/api/ivr', express.urlencoded({ extended: false }));
  // Twilio's webhooks, one line each: what to look at first when a phone call misbehaves.
  app.use(['/api/ivr/twiml', '/api/ivr/gather', '/api/ivr/continue', '/api/ivr/record', '/api/ivr/status', '/api/ivr/relay-done'], (req, res, next) => {
    const b = req.body ?? {};
    const t0 = Date.now();
    const route = req.originalUrl.split('?')[0];
    const heard =
      route === '/api/ivr/gather'
        ? req.query.empty === '1'
          ? 'heard nothing (timed out)'
          : `heard "${String(b.SpeechResult ?? '').slice(0, 80)}"${b.Confidence ? ` conf ${Number(b.Confidence).toFixed(2)}` : ''}`
        : '';
    const recorded = route === '/api/ivr/record' ? `recorded ${b.RecordingDuration ?? '?'}s` : '';
    const extra = [b.CallStatus, heard, recorded, b.SessionStatus, b.ErrorCode && `error ${b.ErrorCode}: ${b.ErrorMessage ?? ''}`].filter(Boolean).join(' · ');
    res.on('finish', () => console.log(`[twilio] ${req.method} ${route} → ${res.statusCode} in ${Date.now() - t0}ms${extra ? ` (${extra})` : ''}`));
    next();
  });
  app.use(express.json({ limit: '200kb' }));

  const reqBaseUrl = (req: express.Request) => `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

  // ---------- health / state ----------
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiGrader: aiEnabled ? 'on' : 'off', speechProvider: activeSpeechProvider(), ivrEnabled, signing: auth.canSign ? 'on' : 'off', liveAgent: liveAgentEnabled ? 'relay' : liteAgentEnabled ? 'lite' : false, pillReader: visionEnabled ? 'vision' : 'ocr' });
  });

  // Family screens have no sign-in, so every family request must be about an open patient or one this phone holds a link for.
  // One gate in front of all routes; an unknown patient and somebody else's look the same from outside.
  app.use('/api', (req, res, next) => {
    if (auth.isNurse(req)) return next();
    const [, kind, raw] = req.path.match(/^\/(patients|care|cases)\/([^/]+)/) ?? [];
    const b = req.body ?? {};
    const ids = new Set<string | undefined>();
    if (kind) ids.add(kind === 'cases' ? store.getCase(raw)?.patient_id : raw);
    for (const i of [b.patient_id, b.patientId]) if (typeof i === 'string') ids.add(i);
    for (const i of [b.instructionId, b.instruction_id]) {
      const ins = typeof i === 'string' && i ? store.snapshot.instructions.find((x) => x.id === i) : undefined;
      if (ins) ids.add(ins.patient_id);
    }
    const linked = auth.familyIds(req);
    for (const id of ids) {
      const p = store.snapshot.patients.find((x) => x.id === id);
      if (p && !isOpenPatient(p) && !linked.has(p.id)) return res.status(kind && req.method !== 'GET' ? 401 : 404).json({ error: 'unknown patient' });
    }
    next();
  });

  // Signed-in nurses get everything; anyone else gets masked numbers and initials for real people.
  app.get('/api/state', (req, res) => {
    res.set('cache-control', 'no-store').json(auth.isNurse(req) ? store.snapshot : publicState(store.snapshot, auth.familyIds(req)));
  });

  // ---------- Server-Sent Events: whole state on every change ----------
  app.get('/api/events', (req, res) => {
    res.set({
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.flushHeaders();
    // EventSource cannot send headers, so the token may come as ?token=. It is checked on every push
    // (a token that expires mid-shift stops showing full data) and never logged.
    const send = (s: DbState) => res.write(`event: state\ndata: ${JSON.stringify(auth.isNurse(req, { allowQuery: true }) ? s : publicState(s, auth.familyIds(req)))}\n\n`);
    const sendCalls = (c: LiveCallView[]) => {
      const seen = new Set(auth.isNurse(req, { allowQuery: true }) ? [] : publicState(store.snapshot, auth.familyIds(req)).patients.map((p) => p.id));
      res.write(`event: ivr\ndata: ${JSON.stringify(auth.isNurse(req, { allowQuery: true }) ? c : c.filter((x) => seen.has(x.patientId)))}\n\n`);
    };
    send(store.snapshot);
    sendCalls(ivr.liveView());
    const unsub = store.subscribe(send);
    const unsubCalls = ivr.onChange(sendCalls);
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
    req.on('close', () => {
      clearInterval(ping);
      unsub();
      unsubCalls();
    });
  });

  // ---------- grading (rule + optional AI, stricter wins) ----------
  app.post('/api/grade', async (req, res) => {
    const instructionId = str(req.body?.instructionId, 200);
    const transcript = str(req.body?.transcript);
    const lang = (['hi', 'kn', 'en'].includes(req.body?.lang) ? req.body.lang : 'hi') as Lang;
    const item = store.snapshot.instructions.find((i) => i.id === instructionId);
    if (!item) return res.status(404).json({ error: 'unknown instruction' });

    const alternatives = (Array.isArray(req.body?.alternatives) ? req.body.alternatives : [])
      .slice(0, 3)
      .map((a: unknown) => str(a))
      .filter(Boolean);
    const rule = gradeRule(item, transcript, alternatives);
    if (!aiEnabled) return res.json(combineGrades(rule, null, 'off'));
    if (!transcript.trim() || rule.danger) return res.json(combineGrades(rule, null, 'on'));
    const ai = await gradeWithAi(item, transcript, lang);
    res.json(combineGrades(rule, ai, ai ? 'on' : 'unavailable'));
  });

  // ---------- "show me the pill": read the strip, decide in code, keep the photo as evidence ----------
  app.post('/api/pill/check', async (req, res) => {
    const item = store.snapshot.instructions.find((i) => i.id === str(req.body?.instructionId, 200));
    if (!item?.medication) return res.status(404).json({ error: 'unknown medicine instruction' });
    const jpeg = decodeImageDataUrl(str(req.body?.image, 2_100_000));
    if (!jpeg) return res.status(400).json({ error: 'image must be a JPEG/PNG data URL under 1.5 MB' });
    const ocrText = str(req.body?.ocrText, 1000);

    let reading = await readStrip(str(req.body?.image, 2_100_000));
    let source: PillCheck['source'] = 'vision';
    if (!reading) {
      reading = { text: ocrText };
      source = 'ocr';
    }
    const planMeds = store.snapshot.instructions
      .filter((i) => i.patient_id === item.patient_id && i.medication)
      .map((i) => i.medication!);
    const m = matchStrip(reading, item.medication, planMeds);
    const read_text = [reading.text, ...(reading.drug_names ?? [])].filter(Boolean).join(' · ').slice(0, 1000);
    // Unreadable frames are retried many times a minute and prove nothing: only keep real evidence.
    const image_ref = m.status === 'unreadable' ? undefined : savePillImage(store.dir, jpeg);
    const out: PillCheck = { ...m, read_text, source, image_ref };
    res.json(out);
  });

  app.get('/api/pill/image/:ref', nurse, (req, res) => {
    const p = pillImagePath(store.dir, req.params.ref);
    if (!p) return res.status(404).end();
    res.set('cache-control', 'private, max-age=3600').type('jpeg').sendFile(p);
  });
  registerCareRoutes(app, { store, nurse, openCase: store.openCase });

  // ---------- session / attempts / alerts / questions ----------
  app.post('/api/patients/:id/session', (req, res) => {
    const kind = req.body?.kind ?? null;
    if (kind !== null && !isKind(kind)) return res.status(400).json({ error: 'bad kind' });
    if (!store.setSession(req.params.id, kind)) return res.status(404).json({ error: 'unknown patient' });
    res.json({ ok: true });
  });

  app.post('/api/attempts', (req, res) => {
    const b = req.body ?? {};
    if (!isKind(b.session_kind) || !isVerdict(b.verdict)) return res.status(400).json({ error: 'bad attempt' });
    const rec = store.addAttempt({
      patient_id: str(b.patient_id, 100),
      instruction_id: str(b.instruction_id, 200),
      session_kind: b.session_kind,
      attempt_no: Number(b.attempt_no) || 1,
      transcript: str(b.transcript),
      verdict: b.verdict,
      missing: Array.isArray(b.missing) ? b.missing.map((m: unknown) => str(m, 200)) : [],
      grader_detail: str(b.grader_detail, 1000),
      demo: !!b.demo,
      needs_review: b.needs_review === true,
      pill_check: cleanPillCheck(b.pill_check),
      variant_id: b.variant_id ? str(b.variant_id, 80) : undefined,
      lang: isLang(b.lang) ? b.lang : undefined,
    });
    res.json(rec);
  });

  app.post('/api/attempts/:id/review', nurse, (req, res) => {
    const v = req.body?.nurseVerdict;
    if (!isVerdict(v)) return res.status(400).json({ error: 'valid nurseVerdict required' });
    const updated = store.reviewAttempt(req.params.id, v, str(req.body?.note, 500));
    if (!updated) return res.status(404).json({ error: 'unknown attempt' });
    res.json(updated);
  });

  app.post('/api/alerts', (req, res) => {
    const b = req.body ?? {};
    const rec = store.addAlert({
      patient_id: str(b.patient_id, 100),
      instruction_id: b.instruction_id ? str(b.instruction_id, 200) : null,
      kind: b.kind === 'red_flag' ? 'red_flag' : 'not_understood',
      reason: str(b.reason, 300),
      transcript: str(b.transcript),
    });
    console.log(`[alert] ${rec.patient_id}: ${rec.reason}`);
    res.json(rec);
  });

  app.post('/api/alerts/:id/ack', nurse, (req, res) => {
    if (!store.acknowledgeAlert(req.params.id)) return res.status(404).json({ error: 'unknown alert' });
    res.json({ ok: true });
  });

  // ---------- voice consent (DPDP Act 2023) ----------
  app.post('/api/patients/:id/consent', (req, res) => {
    const transcript = str(req.body?.transcript, 400).trim();
    const rec = consentFromAnswer(transcript, new Date().toISOString());
    if (!rec) return res.json({ status: 'unclear' });
    const p = store.setConsent(req.params.id, rec);
    if (!p) return res.status(404).json({ error: 'unknown patient' });
    console.log(`[consent] ${p.id}: ${rec.granted ? 'granted' : 'refused'}`);
    res.json({ status: rec.granted ? 'granted' : 'refused', consent: rec });
  });

  // ---------- family voice line: "ask anything" ----------
  app.post('/api/line/ask', (req, res) => {
    const b = req.body ?? {};
    const patient = store.snapshot.patients.find((p) => p.id === b.patient_id);
    const transcript = str(b.transcript, 600).trim();
    if (!patient) return res.status(404).json({ error: 'unknown patient' });
    if (!transcript) return res.status(400).json({ error: 'empty question' });
    const lang: Lang = b.lang === 'en' || b.lang === 'kn' || b.lang === 'hi' ? b.lang : patient.language;
    const { result, question, case: opened } = store.askLine({
      patientId: patient.id,
      transcript,
      lang,
      sessionKind: isKind(b.session_kind) ? b.session_kind : 'line',
      instructionId: b.instruction_id ? str(b.instruction_id, 200) : undefined,
    });
    console.log(`[line] ${patient.id}: ${result.kind}`);
    res.json({
      kind: result.kind,
      reply: result.reply,
      questionId: question.id,
      answerId: result.kind === 'approved' ? result.answer.id : undefined,
      instructionId: result.kind === 'plan' ? result.instruction.id : undefined,
      case: opened,
    });
  });

  app.post('/api/questions/:id/answer', nurse, (req, res) => {
    const b = req.body ?? {};
    const keywords = (Array.isArray(b.keywords) ? b.keywords : str(b.keywords, 300).split(','))
      .map((k: unknown) => String(k).trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 8);
    const q = store.snapshot.questions.find((x) => x.id === req.params.id);
    const patient = q && store.snapshot.patients.find((p) => p.id === q.patient_id);
    const lang: Lang = b.lang === 'en' || b.lang === 'kn' || b.lang === 'hi' ? b.lang : patient?.language ?? 'hi';
    const rec = store.answerQuestion(req.params.id, {
      answer: str(b.answer, 1000),
      keywords,
      scope: b.scope === 'all' ? 'all' : 'patient',
      approvedBy: str(b.approved_by, 80) || 'Ward nurse',
      lang,
    });
    if (!rec) return res.status(400).json({ error: 'need an answer and at least one keyword' });
    res.json(rec);
  });

  // ---------- dose-time voice reminders ----------
  app.post('/api/doses', (req, res) => {
    const b = req.body ?? {};
    const slot = b.slot === 'morning' || b.slot === 'afternoon' || b.slot === 'night' ? b.slot : null;
    if (!slot) return res.status(400).json({ error: 'bad slot' });
    // Reminder calls are outbound: only with the family's recorded consent.
    const patient = store.snapshot.patients.find((p) => p.id === b.patient_id);
    // A dose the family ticks on its own phone (self) is not a call.
    if (patient && b.self !== true && !mayCall(patient.consent)) return res.status(409).json({ error: 'no consent to call this family' });
    const out = store.recordDose({
      patientId: str(b.patient_id, 100),
      instructionId: str(b.instruction_id, 200),
      slot,
      transcript: str(b.transcript, 400),
    });
    if (!out) return res.status(404).json({ error: 'no such dose in the plan' });
    res.json(out);
  });

  // ---------- problem cases: open -> taken -> answered -> solved by understanding ----------
  registerCaseRoutes(app, { store, nurse });

  app.post('/api/alerts/:id/resolve', nurse, (req, res) => {
    if (!store.resolveAlert(req.params.id)) return res.status(404).json({ error: 'unknown alert' });
    res.json({ ok: true });
  });

  app.post('/api/questions', (req, res) => {
    const b = req.body ?? {};
    if (!isKind(b.session_kind)) return res.status(400).json({ error: 'bad kind' });
    res.json(
      store.addQuestion({
        patient_id: str(b.patient_id, 100),
        instruction_id: str(b.instruction_id, 200),
        session_kind: b.session_kind,
        transcript: str(b.transcript),
      }),
    );
  });

  app.post('/api/patients/:id/clear', nurse, (req, res) => {
    store.clearPatientHistory(req.params.id);
    res.json({ ok: true });
  });

  // ---------- nurse-authored patients, per-patient plans & EHR import ----------
  app.post('/api/patients', nurse, (req, res) => {
    const b = req.body ?? {};
    const name = str(b.name, 120).trim();
    if (!name) return res.status(400).json({ error: 'patient name is required' });
    const mode = b.planMode === 'blank' ? 'blank' : 'template';
    const patient = store.addPatient(
      {
        name,
        age: Number(b.age) > 0 && Number(b.age) < 130 ? Number(b.age) : 60,
        condition: str(b.condition, 200).trim() || 'Post-discharge care',
        caregiver: str(b.caregiver, 120).trim() || 'Family caregiver',
        caregiver_relation: str(b.caregiver_relation, 60).trim() || 'family',
        phone: str(b.phone, 40).trim() || '+91 90000 00000',
        language: isLang(b.language) ? b.language : 'hi',
        discharge_date: str(b.discharge_date, 20).trim() || new Date().toISOString().slice(0, 10),
        ehr_mrn: b.ehr_mrn ? str(b.ehr_mrn, 60).trim() : undefined,
        cohort: b.cohort === 'field' ? 'field' : undefined,
      },
      mode,
    );
    res.json(patient);
  });

  app.patch('/api/patients/:id', nurse, (req, res) => {
    const b = req.body ?? {};
    const patch: Record<string, unknown> = {};
    if (typeof b.name === 'string' && b.name.trim()) patch.name = str(b.name, 120).trim();
    if (Number(b.age) > 0 && Number(b.age) < 130) patch.age = Number(b.age);
    if (typeof b.condition === 'string') patch.condition = str(b.condition, 200).trim();
    if (typeof b.caregiver === 'string') patch.caregiver = str(b.caregiver, 120).trim();
    if (typeof b.caregiver_relation === 'string') patch.caregiver_relation = str(b.caregiver_relation, 60).trim();
    // A masked number from a signed-out screen must never overwrite the real one.
    if (typeof b.phone === 'string' && !b.phone.includes('•')) patch.phone = str(b.phone, 40).trim();
    if (isLang(b.language)) patch.language = b.language;
    if (typeof b.discharge_date === 'string') patch.discharge_date = str(b.discharge_date, 20).trim();
    const updated = store.updatePatient(req.params.id, patch);
    if (!updated) return res.status(404).json({ error: 'unknown patient' });
    res.json(updated);
  });

  app.delete('/api/patients/:id', nurse, (req, res) => {
    if (!store.deletePatient(req.params.id)) return res.status(404).json({ error: 'unknown patient' });
    res.json({ ok: true });
  });

  registerPlanRoutes(app, { store, auth, nurse });

  app.post('/api/patients/:id/link', nurse, (req, res) => {
    const id = String(req.params.id);
    if (!store.snapshot.patients.some((p) => p.id === id)) return res.status(404).json({ error: 'unknown patient' });
    res.json({ path: `/home/${encodeURIComponent(id)}?k=${auth.issueFamily(id)}` });
  });

  // Handover summary for the hospital dashboard. Reused while the patient's teach-back facts are unchanged.
  const handovers = new Map<string, { key: string; summary: Handover }>();
  app.post('/api/patients/:id/handover', nurse, async (req, res) => {
    const facts = handoverFacts(store.snapshot, req.params.id);
    if (!facts) return res.status(404).json({ error: 'unknown patient' });
    const key = JSON.stringify(facts);
    const hit = handovers.get(req.params.id);
    if (hit && hit.key === key && req.body?.refresh !== true) return res.json(hit.summary);
    const summary = await writeHandover(facts);
    if (summary.source === 'ai') handovers.set(req.params.id, { key, summary });
    res.json(summary);
  });

  app.post('/api/ehr/preview', nurse, (req, res) => {
    try {
      const raw = typeof req.body?.payload === 'string' ? req.body.payload : JSON.stringify(req.body?.payload ?? '');
      res.json(parseEhrPayload(raw));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  app.post('/api/ehr/import', nurse, (req, res) => {
    try {
      const raw = typeof req.body?.payload === 'string' ? req.body.payload : JSON.stringify(req.body?.payload ?? '');
      const targetPatientId =
        typeof req.body?.targetPatientId === 'string' && req.body.targetPatientId.trim() ? req.body.targetPatientId.trim() : undefined;
      res.json(store.importEhr(raw, targetPatientId));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // ---------- Sarvam / Bhashini Speech Proxy ----------
  app.post('/api/speech/stt', async (req, res) => {
    if (activeSpeechProvider() === 'webspeech') return res.status(503).json({ error: 'server speech not configured' });
    const b64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType = str(req.body?.mimeType, 80) || 'audio/wav';
    const lang: Lang = isLang(req.body?.lang) ? req.body.lang : 'hi';
    if (!b64) return res.status(400).json({ error: 'audioBase64 is required' });
    const buf = Buffer.from(b64, 'base64');
    const out = await transcribeSpeech(buf, mimeType, lang);
    if (!out) return res.status(502).json({ error: 'speech transcription failed' });
    res.json(out);
  });

  app.post('/api/speech/tts', async (req, res) => {
    if (activeSpeechProvider() === 'webspeech') return res.status(503).json({ error: 'server speech not configured' });
    const text = str(req.body?.text, 2400).trim();
    const lang: Lang = isLang(req.body?.lang) ? req.body.lang : 'hi';
    if (!text) return res.status(400).json({ error: 'text is required' });
    const out = await synthesizeSpeech(text, lang);
    if (!out) return res.status(502).json({ error: 'speech synthesis failed' });
    res.json(out);
  });

  // ---------- Twilio Programmable Voice IVR (Day-3 calls) ----------
  app.post('/api/ivr/call', nurse, async (req, res) => {
    const patientId = str(req.body?.patientId, 100);
    if (!patientId) return res.status(400).json({ error: 'patientId is required' });
    const kind = isKind(req.body?.kind) ? req.body.kind : 'day3';
    // Optional: dial a different number (e.g. a judge's phone on stage) instead of the one on the chart.
    let to: string | undefined;
    if (req.body?.to) {
      const n = normalizeE164(str(req.body.to, 40));
      if (!n) return res.status(400).json({ error: 'Phone number must be in international format, e.g. +91 98765 43210' });
      to = n;
    }
    const patient = store.snapshot.patients.find((p) => p.id === patientId);
    // The nurse can record that the person being called agreed out loud, in front of her (DPDP Act 2023).
    if (patient && !mayCall(patient.consent) && req.body?.consentAttested === true) {
      store.setConsent(patientId, {
        granted: true,
        at: new Date().toISOString(),
        method: 'nurse',
        transcript: 'Spoken consent to calls confirmed by the nurse before placing the call.',
        version: CONSENT_VERSION,
      });
    }
    // A real outbound call needs the family's recorded consent. Simulated calls are allowed for demos.
    if (ivrEnabled && patient && !mayCall(store.snapshot.patients.find((p) => p.id === patientId)?.consent))
      return res.status(409).json({ error: 'No consent to calls yet. Tick "they agreed to this call", or capture consent on the family line.' });
    try {
      res.json(await ivr.placeOutboundCall(patientId, reqBaseUrl(req), { kind, to }));
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  app.get('/api/ivr/live', nurse, (_req, res) => res.json(ivr.liveView()));

  app.get('/api/ivr/calls', nurse, (req, res) => {
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
    res.json(ivr.listCalls(patientId));
  });

  app.post('/api/ivr/twiml', async (req, res) => {
    const baseUrl = ivrBaseUrl(reqBaseUrl(req));
    if (!verifyTwilioSignature(`${baseUrl}${req.originalUrl}`, req.body ?? {}, String(req.get('x-twilio-signature') ?? ''))) {
      return res.status(403).send('Invalid Twilio signature');
    }
    const callId = String(req.query.callId ?? '');
    const xml = await ivr.handleStart(callId, baseUrl);
    res.type('text/xml').send(xml);
  });

  // A reply was still being made when Twilio needed an answer: the call held for a moment and comes back here.
  app.post('/api/ivr/continue', async (req, res) => {
    const baseUrl = ivrBaseUrl(reqBaseUrl(req));
    if (!verifyTwilioSignature(`${baseUrl}${req.originalUrl}`, req.body ?? {}, String(req.get('x-twilio-signature') ?? ''))) {
      return res.status(403).send('Invalid Twilio signature');
    }
    res.type('text/xml').send(await ivr.handleContinue(String(req.query.callId ?? ''), baseUrl));
  });

  app.post('/api/ivr/gather', async (req, res) => {
    const baseUrl = ivrBaseUrl(reqBaseUrl(req));
    if (!verifyTwilioSignature(`${baseUrl}${req.originalUrl}`, req.body ?? {}, String(req.get('x-twilio-signature') ?? ''))) {
      return res.status(403).send('Invalid Twilio signature');
    }
    const callId = String(req.query.callId ?? '');
    const speechResult = req.query.empty === '1' ? '' : String(req.body?.SpeechResult ?? '');
    const conf = req.body?.Confidence !== undefined && req.body.Confidence !== '' ? Number(req.body.Confidence) : undefined;
    const xml = await ivr.handleGather(callId, speechResult, baseUrl, Number.isFinite(conf) ? conf : undefined);
    res.type('text/xml').send(xml);
  });

  // Families calling in, and the call back that closes a case on understanding.
  registerLineCallRoutes(app, { store, ivr, nurse, reqBaseUrl });
  // The live agent's WebSocket session ended (see liveRelay.ts): put the phone down.
  app.post('/api/ivr/relay-done', (req, res) => {
    const baseUrl = ivrBaseUrl(reqBaseUrl(req));
    if (!verifyTwilioSignature(`${baseUrl}${req.originalUrl}`, req.body ?? {}, String(req.get('x-twilio-signature') ?? ''))) {
      return res.status(403).send('Invalid Twilio signature');
    }
    if (req.body?.ErrorCode) console.warn(`[relay] session ended with Twilio error ${req.body.ErrorCode}: ${req.body.ErrorMessage ?? ''}`);
    res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<Response><Hangup/></Response>');
  });

  // Gemini hearing: Twilio recorded the answer; Gemini transcribes it, then the engine handles it.
  app.post('/api/ivr/record', async (req, res) => {
    const baseUrl = ivrBaseUrl(reqBaseUrl(req));
    if (!verifyTwilioSignature(`${baseUrl}${req.originalUrl}`, req.body ?? {}, String(req.get('x-twilio-signature') ?? ''))) {
      return res.status(403).send('Invalid Twilio signature');
    }
    const callId = String(req.query.callId ?? '');
    const xml = await ivr.handleRecording(callId, String(req.body?.RecordingUrl ?? ''), baseUrl);
    res.type('text/xml').send(xml);
  });

  mountWebAgent(app, store);

  app.post('/api/ivr/status', (req, res) => {
    const callId = String(req.query.callId ?? '');
    ivr.handleStatus(callId, String(req.body?.CallStatus ?? ''));
    res.status(204).end();
  });

  app.get('/api/ivr/audio/:token.wav', (req, res) => {
    const item = ivr.getAudio(req.params.token);
    if (!item) return res.status(404).end();
    res.type(item.mimeType).send(item.buf);
  });

  // ---------- Jury mode: judges scan a QR code and do a 30-second teach-back on their own phone ----------
  const jury = { open: false, until: 0, byIp: new Map<string, number>() };
  const juryOpen = () => jury.open && Date.now() < jury.until;
  const JURY_MAX = 60;

  app.get('/api/jury', (_req, res) => {
    res.json({ open: juryOpen(), until: juryOpen() ? new Date(jury.until).toISOString() : null });
  });

  app.post('/api/jury/open', nurse, (req, res) => {
    jury.open = req.body?.open !== false;
    // Closes itself after 45 minutes, so a QR code left on a slide can't fill the ward later.
    jury.until = jury.open ? Date.now() + 45 * 60_000 : 0;
    if (jury.open) jury.byIp.clear();
    res.json({ open: juryOpen(), until: juryOpen() ? new Date(jury.until).toISOString() : null });
  });

  app.post('/api/jury/join', (req, res) => {
    if (!juryOpen()) return res.status(403).json({ error: 'Jury mode is closed.' });
    const ip = req.ip || 'unknown';
    const used = jury.byIp.get(ip) ?? 0;
    // Venue Wi-Fi puts a whole hall behind one IP, so the cap is generous; it only stops a runaway loop.
    if (used >= 25) return res.status(429).json({ error: 'Too many joins from this network.' });
    const existing = store.snapshot.patients.filter((p) => p.cohort === 'jury').length;
    if (existing >= JURY_MAX) return res.status(429).json({ error: 'The jury ward is full.' });
    const lang: Lang = isLang(req.body?.lang) ? req.body.lang : 'hi';
    const rawName = str(req.body?.name, 40).replace(/[^\p{L}\p{N} .'-]/gu, '').trim();
    const name = rawName || `Judge ${existing + 1}`;
    const patient = store.addJuryPatient(name, lang);
    jury.byIp.set(ip, used + 1);
    res.json({ id: patient.id, name: patient.name });
  });

  app.post('/api/jury/clear', nurse, (_req, res) => {
    res.json({ removed: store.removeCohort('jury') });
  });

  app.post('/api/reset', nurse, (_req, res) => {
    store.reset();
    res.json({ ok: true });
  });

  // Direct entry to the nurse dashboard: no PIN. Set REQUIRE_NURSE_PIN=1 to turn the PIN gate back on.
  app.post('/api/nurse/enter', (_req, res) => {
    if (process.env.REQUIRE_NURSE_PIN === '1') return res.status(403).json({ ok: false, error: 'PIN required' });
    res.json({ ok: true, token: auth.issue() });
  });

  app.post('/api/pin', (req, res) => {
    const ip = req.ip || 'unknown';
    if (auth.isLockedOut(ip)) return res.status(429).json({ ok: false, error: 'too many wrong PINs — wait 5 minutes' });
    const ok = auth.checkPin(str(req.body?.pin, 32), ip);
    res.json(ok ? { ok, token: auth.issue() } : { ok });
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));
  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  // ---------- static app + SPA fallback ----------
  if (dist) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    // Aether Health, the hospital dashboard (aether-health/), is built into dist/hospital and shares this API.
    const hospitalIndex = path.join(dist, 'hospital', 'index.html');
    app.get(['/hospital', '/hospital/*'], (_req, res) =>
      fs.existsSync(hospitalIndex)
        ? res.sendFile(hospitalIndex)
        : res.status(503).send('<h1>Aether Health</h1><p>Hospital dashboard not built. Run <code>npm run build</code>.</p>'),
    );
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('*', (_req, res) =>
      res.status(503).send('<h1>SamjhaKya</h1><p>Frontend not built. Run <code>npm run build</code> (or use <code>npm run dev</code>).</p>'),
    );
  }

  return { app, ivr };
}
