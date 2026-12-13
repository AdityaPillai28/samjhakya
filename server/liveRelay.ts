// Twilio ConversationRelay WebSocket: the live AI agent's ears and mouth.
// Twilio does speech-to-text and text-to-speech; we get the family's words as text and send text back.
// What to say is decided by the same engine as the scripted call (IvrManager.relayTurn): danger check
// first, then grading, re-explaining and nurse alerts. The agent adds one acknowledging line in front.
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { acknowledge } from './agentVoice';
import { ivrBaseUrl, verifyTwilioSignature, type IvrManager } from './ivr';
import { toSpokenHindi } from '../src/shared/hindiSpeech';
import type { Lang } from '../src/shared/types';

export const RELAY_PATH = '/api/ivr/relay';
export const STREAM_PATH = '/api/ivr/stream';

/** Stream probe: logs whether Twilio sends the call's audio, and how much. Nothing else is done with it. */
export function runStreamProbe(ws: RelaySocket) {
  let frames = 0;
  let bytes = 0;
  let callId = '?';
  ws.on('message', (data) => {
    let msg: any;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (msg?.event === 'start') {
      callId = String(msg.start?.customParameters?.callId ?? '?').slice(0, 8);
      console.log(`[stream] ${callId} audio stream started (${msg.start?.mediaFormat?.encoding} ${msg.start?.mediaFormat?.sampleRate} Hz)`);
    } else if (msg?.event === 'media') {
      frames++;
      bytes += Math.floor((String(msg.media?.payload ?? '').length * 3) / 4);
      if (frames === 1) console.log(`[stream] ${callId} first audio frame received: streaming WORKS on this account`);
    } else if (msg?.event === 'stop') {
      console.log(`[stream] ${callId} stopped: ${frames} frames, ${(bytes / 8000).toFixed(1)} s of caller audio`);
    }
  });
  ws.on('close', () => {
    if (!frames) console.log(`[stream] ${callId} closed without audio`);
  });
}

/** The part of a WebSocket the relay uses, so tests can drive it without a network. */
export interface RelaySocket {
  send(data: string): void;
  close(): void;
  on(event: 'message', fn: (data: unknown) => void): unknown;
  on(event: 'close', fn: (code?: any) => void): unknown;
}

/** Rough speaking time, so "end" is not sent before the goodbye has been heard. */
export function speakingMs(lines: string[]): number {
  const chars = lines.join(' ').length;
  return Math.min(25_000, 1500 + chars * 80);
}

export function runRelay(
  ws: RelaySocket,
  ivr: IvrManager,
  callId: string,
  opts: { ack?: typeof acknowledge; endDelay?: (lines: string[]) => number } = {},
) {
  const ack = opts.ack ?? acknowledge;
  const endDelay = opts.endDelay ?? speakingMs;
  let lang: Lang = 'en';
  let ended = false;
  let queue: Promise<void> = Promise.resolve();
  let endTimer: ReturnType<typeof setTimeout> | undefined;

  const speak = (lines: string[]) => {
    const spoken = lines.filter(Boolean).map((l) => (lang === 'hi' ? toSpokenHindi(l) : l));
    spoken.forEach((token, i) => ws.send(JSON.stringify({ type: 'text', token: `${token} `, last: i === spoken.length - 1 })));
  };

  const finish = (lines: string[]) => {
    ended = true;
    endTimer = setTimeout(() => {
      ws.send(JSON.stringify({ type: 'end', handoffData: JSON.stringify({ callId, reason: 'done' }) }));
    }, endDelay(lines));
  };

  const onPrompt = async (said: string) => {
    if (ended) return;
    const ctx = ivr.relayContext(callId);
    if (!ctx) return;
    // The acknowledgement is written while the engine grades, so it adds no waiting time.
    const ackP = ivr.coaching ? Promise.resolve(null) : ack({ lang: ctx.lang, caregiver: ctx.caregiver, question: ctx.question, said }).catch(() => null);
    const turn = await ivr.relayTurn(callId, said);
    if (!turn) return;
    // A danger sign is said at once, with nothing in front of it.
    const lead = turn.urgent ? null : await ackP;
    if (lead) ivr.relayNote(callId, lead, 'app');
    const lines = lead ? [lead, ...turn.lines] : turn.lines;
    speak(lines);
    if (turn.end) finish(lines);
  };

  ws.on('message', (data) => {
    let msg: any;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (msg?.type !== 'prompt') console.log(`[relay] ${callId.slice(0, 8)} ← ${msg?.type}${msg?.description ? `: ${msg.description}` : ''}`);
    if (msg?.type === 'setup') {
      const ctx = ivr.relayContext(callId);
      const lines = ctx ? ivr.relayStart(callId) : null;
      if (!ctx || !lines) {
        speak(['Sorry, this call has expired. Goodbye.']);
        finish(['Sorry, this call has expired. Goodbye.']);
        return;
      }
      lang = ctx.lang;
      ivr.relayNote(callId, 'Live AI agent connected');
      speak(lines);
    } else if (msg?.type === 'prompt' && msg.last !== false) {
      const said = String(msg.voicePrompt ?? '').trim();
      console.log(`[relay] ${callId.slice(0, 8)} heard: "${said.slice(0, 80)}"`);
      queue = queue.then(() => onPrompt(said)).catch((e) => console.warn('[relay] turn failed:', (e as Error).message));
    } else if (msg?.type === 'interrupt') {
      ivr.relayNote(callId, 'Family interrupted');
    } else if (msg?.type === 'error') {
      console.warn('[relay] Twilio error:', msg.description);
    }
  });
  ws.on('close', (code?: number) => {
    console.log(`[relay] ${callId.slice(0, 8)} socket closed${code ? ` (${code})` : ''}`);
    if (endTimer) clearTimeout(endTimer);
  });
  return { done: () => queue };
}

/** Accepts Twilio's WebSocket on RELAY_PATH; other upgrade requests are left alone. */
export function attachLiveRelay(server: Server, ivr: IvrManager) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    if (url.pathname !== RELAY_PATH && url.pathname !== STREAM_PATH) return;
    const host = req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost';
    const base = ivrBaseUrl(`https://${host}`);
    const sig = String(req.headers['x-twilio-signature'] ?? '');
    const path = `${url.pathname}${url.search}`;
    const signed =
      verifyTwilioSignature(`${base.replace(/^https:/, 'wss:')}${path}`, {}, sig) || verifyTwilioSignature(`${base}${path}`, {}, sig);
    console.log(`[relay] WebSocket upgrade for ${url.searchParams.get('callId')?.slice(0, 8) ?? '?'}${signed ? '' : ' REFUSED (bad signature)'}`);
    if (!signed) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) =>
      url.pathname === STREAM_PATH
        ? runStreamProbe(ws as unknown as RelaySocket)
        : runRelay(ws as unknown as RelaySocket, ivr, url.searchParams.get('callId') ?? ''),
    );
  });
}
