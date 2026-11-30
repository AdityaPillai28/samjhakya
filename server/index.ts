// SamjhaKya server: serves the built React app (SPA fallback) + JSON API + SSE.
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Store } from './store';
import { aiEnabled, checkModelOnStartup, gradeWithAi } from './aiGrader';
import { gradeRule } from '../src/shared/ruleGrader';
import { combineGrades } from '../src/shared/grade';
import type { Lang, SessionKind, Verdict } from '../src/shared/types';

const PORT = Number(process.env.PORT || 3000);
const NURSE_PIN = process.env.NURSE_PIN || '1234';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = [path.resolve(__dirname, '../dist'), path.resolve(process.cwd(), 'dist')].find((d) => fs.existsSync(d));

const store = new Store();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));

const isKind = (k: unknown): k is SessionKind => k === 'discharge' || k === 'day3';
const isVerdict = (v: unknown): v is Verdict => v === 'understood' || v === 'partly' || v === 'wrong';
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');

// ---------- health / state ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiGrader: aiEnabled ? 'on' : 'off' });
});

app.get('/api/state', (_req, res) => {
  res.json(store.snapshot);
});

// ---------- Server-Sent Events: whole state on every change (small dataset) ----------
app.get('/api/events', (req, res) => {
  res.set({
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();
  const send = (s: unknown) => res.write(`event: state\ndata: ${JSON.stringify(s)}\n\n`);
  send(store.snapshot);
  const unsub = store.subscribe(send);
  const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(ping);
    unsub();
  });
});

// ---------- grading (rule + optional AI, stricter wins) ----------
app.post('/api/grade', async (req, res) => {
  const instructionId = str(req.body?.instructionId, 200);
  const transcript = str(req.body?.transcript);
  const lang = (['hi', 'kn', 'en'].includes(req.body?.lang) ? req.body.lang : 'hi') as Lang;
  const item = store.snapshot.instructions.find((i) => i.id === instructionId);
  if (!item) return res.status(404).json({ error: 'unknown instruction' });

  const rule = gradeRule(item, transcript);
  if (!aiEnabled) return res.json(combineGrades(rule, null, 'off'));
  // Empty answer or a danger phrase is already "wrong" — no need to spend an AI call.
  if (!transcript.trim() || rule.danger) return res.json(combineGrades(rule, null, 'on'));
  const ai = await gradeWithAi(item, transcript, lang);
  res.json(combineGrades(rule, ai, ai ? 'on' : 'unavailable'));
});

// ---------- writes ----------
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
    grader_detail: str(b.grader_detail, 500),
    demo: !!b.demo,
  });
  res.json(rec);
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

app.post('/api/alerts/:id/resolve', (req, res) => {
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

app.post('/api/patients/:id/clear', (req, res) => {
  store.clearPatientHistory(req.params.id);
  res.json({ ok: true });
});

app.post('/api/reset', (_req, res) => {
  store.reset();
  res.json({ ok: true });
});

app.post('/api/pin', (req, res) => {
  res.json({ ok: String(req.body?.pin ?? '') === NURSE_PIN });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

// ---------- static app + SPA fallback ----------
if (DIST) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }));
  app.get('*', (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
} else {
  app.get('*', (_req, res) =>
    res.status(503).send('<h1>SamjhaKya</h1><p>Frontend not built. Run <code>npm run build</code> (or use <code>npm run dev</code>).</p>'),
  );
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`SamjhaKya running on http://localhost:${PORT}  (AI grader: ${aiEnabled ? 'on' : 'off — rule grader only'})`);
  void checkModelOnStartup();
});
