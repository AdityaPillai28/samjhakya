// Browser AI agent: the full agent without a phone line, so no Twilio trial limits.
// The page records each answer; Gemini hears the audio itself; the same call engine as the phone
// (danger check, grading, coach, two-explanation limit, spoken summary, nurse alerts) decides the reply.
import type { Express } from 'express';
import { aiEnabled } from './aiGrader';
import { hearAnswer } from './agentHearing';
import { coach } from './agentVoice';
import { hintWords, IvrManager } from './ivr';
import type { Store } from './store';
import type { Lang, SessionKind } from '../src/shared/types';

const isKind = (k: unknown): k is SessionKind => k === 'discharge' || k === 'day3';

export function mountWebAgent(app: Express, store: Store) {
  const agent = new IvrManager(store, { ack: null, sms: null, hear: null, coach: aiEnabled ? coach : null });

  app.post('/api/agent/start', (req, res) => {
    const patientId = String(req.body?.patientId ?? '').slice(0, 100);
    const kind: SessionKind = isKind(req.body?.kind) ? req.body.kind : 'discharge';
    try {
      const session = agent.createSession(patientId, kind, 'browser');
      const lines = agent.relayStart(session.id) ?? [];
      res.json({ callId: session.id, lang: session.lang, lines, ai: aiEnabled });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });

  // The answer as audio (16 kHz WAV from the page): Gemini writes down what was said.
  app.post('/api/agent/hear', async (req, res) => {
    const callId = String(req.body?.callId ?? '');
    const ctx = agent.relayContext(callId);
    const audio = typeof req.body?.audioBase64 === 'string' ? Buffer.from(req.body.audioBase64, 'base64') : null;
    if (!ctx || !audio?.length) return res.status(400).json({ error: 'callId and audio are required' });
    const item = agent.getCall(callId)?.items[agent.getCall(callId)?.idx ?? 0];
    const transcript = await hearAnswer(audio, ctx.lang as Lang, { question: ctx.question, hints: item ? hintWords(item) : [] });
    res.json({ transcript });
  });

  // What the family said (heard, or typed in the demo box): the engine's reply.
  app.post('/api/agent/answer', async (req, res) => {
    const callId = String(req.body?.callId ?? '');
    const transcript = String(req.body?.transcript ?? '').slice(0, 1000);
    const turn = await agent.relayTurn(callId, transcript);
    if (!turn) return res.status(404).json({ error: 'call not found or already finished' });
    res.json(turn);
  });

  return agent;
}
