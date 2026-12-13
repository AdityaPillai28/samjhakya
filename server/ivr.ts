// Twilio Programmable Voice IVR state machine for real Day-3 follow-up calls.
// Zero-key safe: when TWILIO_* env vars are absent, ivrEnabled is false and
// SamjhaKya falls back to the in-browser /call/:id simulator, while the TwiML
// state machine remains fully exercisable via tests or webhook simulation.

import { createHmac, randomUUID } from 'node:crypto';
import { aiEnabled, gradeWithAi } from './aiGrader';
import { acknowledge, coach } from './agentVoice';
import { geminiHearingEnabled, hearAnswer } from './agentHearing';
import { buildCallSummary, sendTwilioSms, smsSummaryEnabled } from './callSummary';
import { activeSpeechProvider, synthesizeSpeech } from './speechProxy';
import type { Store } from './store';
import { decide, itemsForSession, itemsToTeach, MAX_RETRIES, PHRASES, pickQuestion } from '../src/shared/engine';
import { followUpCallMs } from '../src/shared/memory';
import { toSpokenHindi } from '../src/shared/hindiSpeech';

const TWILIO_VOICE: Record<Lang, string> = {
  hi: process.env.TWILIO_VOICE_HI ?? 'Google.hi-IN-Wavenet-A',
  kn: process.env.TWILIO_VOICE_KN ?? 'Google.kn-IN-Wavenet-A',
  en: process.env.TWILIO_VOICE_EN ?? 'Google.en-IN-Wavenet-A',
};
import { combineGrades } from '../src/shared/grade';
import { detectRedFlag, detectUrgentSymptom, gradeRule, isOutOfPlanQuestion } from '../src/shared/ruleGrader';
import type { Instruction, Lang, LiveCallView, SessionKind, Verdict } from '../src/shared/types';
import { BCP47 } from '../src/speech/SpeechProvider';

const TWILIO_SID = (process.env.TWILIO_ACCOUNT_SID || '').trim();
const TWILIO_TOKEN = (process.env.TWILIO_AUTH_TOKEN || '').trim();
const TWILIO_FROM = (process.env.TWILIO_PHONE_NUMBER || '').trim();
/**
 * Twilio waits 15 s for each reply. From a free Render box a new Sarvam line takes 3-6 s, after the grading
 * and coaching. So speech is cached (questions, plan lines and the goodbye repeat) and made ahead while the
 * phone rings; and a reply not ready in REPLY_BUDGET_MS is held, not dropped: the call says "ek pal rukiye"
 * in the same voice and comes back for it (/api/ivr/continue). Every line stays in the Sarvam voice; Twilio's
 * own voice speaks only if Sarvam actually fails.
 */
const REPLY_BUDGET_MS = Number(process.env.TWILIO_REPLY_BUDGET_MS) || 10_000;
const CONTINUE_WAIT_MS = 12_000;
const MAX_HOLDS = 3;
const HOLD: Record<Lang, string> = { hi: 'एक पल रुकिए।', en: 'One moment, please.', kn: 'ಒಂದು ಕ್ಷಣ ಕಾಯಿರಿ.' };
const sleep = (ms: number) => new Promise<null>((r) => setTimeout(() => r(null), ms));
const TTS_CACHE_MAX = 150;
type Speech = Awaited<ReturnType<typeof synthesizeSpeech>>;
const ttsCache = new Map<string, Promise<Speech>>();

function cachedSpeech(text: string, lang: Lang): Promise<Speech> {
  const key = `${lang}|${text}`;
  let p = ttsCache.get(key);
  if (!p) {
    p = synthesizeSpeech(text, lang).catch(() => null);
    ttsCache.set(key, p);
    void p.then((r) => {
      if (!r) ttsCache.delete(key); // a failure is retried next time
    });
    while (ttsCache.size > TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value as string);
  }
  return p;
}

/** Makes speech in the background, three lines at a time (Sarvam limits bursts). */
function warmSpeech(texts: string[], lang: Lang): void {
  const queue = [...new Set(texts.filter((t) => t && t.trim()))];
  const worker = async () => {
    for (let t = queue.shift(); t !== undefined; t = queue.shift()) await cachedSpeech(t, lang);
  };
  for (let i = 0; i < 3; i++) void worker();
}

const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
const VALIDATE_SIG = process.env.TWILIO_VALIDATE_SIGNATURE === 'true';

/** The URL Twilio reaches us on. Behind ngrok/Render the request's own host can differ, so PUBLIC_BASE_URL wins. */
export function ivrBaseUrl(requestBaseUrl: string): string {
  return PUBLIC_BASE_URL || requestBaseUrl.replace(/\/+$/, '');
}

/** Phone numbers are shown on a projector: keep only the country code and the last two digits. */
export function maskPhone(n: string): string {
  const d = n.replace(/[^\d+]/g, '');
  if (d.length < 6) return '••••';
  const cc = d.startsWith('+91') ? '+91 ' : d.startsWith('+') ? `${d.slice(0, 3)} ` : '';
  return `${cc}${'•'.repeat(Math.max(4, d.length - cc.trim().length - 2))}${d.slice(-2)}`;
}

/** E.164 only (+ and 8–15 digits): what Twilio accepts as a destination. */
export function normalizeE164(raw: string): string | null {
  const s = raw.replace(/[\s\-()]/g, '');
  if (/^\+\d{8,15}$/.test(s)) return s;
  if (/^[6-9]\d{9}$/.test(s)) return `+91${s}`; // a bare Indian mobile number
  return null;
}

export const ivrEnabled =
  !!TWILIO_SID &&
  TWILIO_SID !== 'your-sid-here' &&
  !!TWILIO_TOKEN &&
  TWILIO_TOKEN !== 'your-token-here' &&
  !!TWILIO_FROM;

/**
 * Live AI agent: the call is handed to Twilio ConversationRelay, which streams the family's words to
 * /api/ivr/relay over a WebSocket (see liveRelay.ts). Needs real Twilio calls and an https PUBLIC_BASE_URL.
 */
export const liveAgentEnabled = ivrEnabled && process.env.TWILIO_LIVE_AGENT === 'true';

/**
 * Lite agent: the ordinary speech-recognition call (<Gather>, works on Twilio trial accounts), with the
 * agent's one-line acknowledgement in front of each reply. TWILIO_LIVE_AGENT=lite.
 */
export const liteAgentEnabled = ivrEnabled && process.env.TWILIO_LIVE_AGENT === 'lite';

/**
 * Twilio speech model for <Gather>. experimental_conversations lists hi-IN and en-IN (not kn-IN), so it
 * applies to Hindi and English calls only; Kannada keeps Twilio's default. Empty: Twilio's default.
 */
const SPEECH_MODEL = (process.env.TWILIO_SPEECH_MODEL || '').trim();
export function speechModelAttr(lang: Lang): string {
  if (!SPEECH_MODEL) return '';
  if (SPEECH_MODEL.startsWith('experimental_') && lang === 'kn') return '';
  return ` speechModel="${escapeXml(SPEECH_MODEL)}"`;
}

/** Probe: does this account allow streaming call audio (<Start><Stream>)? Logs what arrives. */
export const streamProbeEnabled = ivrEnabled && process.env.TWILIO_STREAM_PROBE === 'true';

/** TwiML that connects an answered call to our ConversationRelay WebSocket. */
export function relayTwiml(session: Pick<IvrCallSession, 'id' | 'lang' | 'items' | 'idx'>, baseUrl: string): string {
  const id = encodeURIComponent(session.id);
  const wsUrl = `${baseUrl.replace(/^https:/, 'wss:')}/api/ivr/relay?callId=${id}`;
  const action = `${baseUrl}/api/ivr/relay-done?callId=${id}`;
  const key = session.lang.toUpperCase();
  const tts = (process.env[`TWILIO_RELAY_TTS_${key}`] || '').trim();
  const voice = (process.env[`TWILIO_RELAY_VOICE_${key}`] || '').trim();
  const item = session.items[session.idx];
  const attrs = [
    `url="${escapeXml(wsUrl)}"`,
    `language="${BCP47[session.lang]}"`,
    'interruptible="any"',
    'interruptSensitivity="medium"',
    tts ? `ttsProvider="${escapeXml(tts)}"` : '',
    voice ? `voice="${escapeXml(voice)}"` : '',
  ].filter(Boolean);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Connect action="${escapeXml(action)}">`,
    `    <ConversationRelay ${attrs.join(' ')}${item ? hintsAttr(item) : ''} />`,
    '  </Connect>',
    '</Response>',
  ].join('\n');
}

export interface IvrCallSession {
  id: string;
  patientId: string;
  lang: Lang;
  to: string;
  twilioSid?: string;
  status: LiveCallView['status'];
  kind: SessionKind;
  items: Instruction[];
  idx: number;
  attemptNo: number;
  freeRelistens: number;
  oopUsed: boolean;
  lastTranscript?: string;
  question?: string;
  /** Final verdict of each instruction finished on this call, for the summary SMS. */
  results?: { item: Instruction; verdict: Verdict }[];
  smsSent?: boolean;
  /** Corrections the agent has given on this call. After the second one it sums up and hangs up. */
  explained?: number;
  /** The reply still being made when Twilio had to be answered; /api/ivr/continue collects it. */
  pending?: Promise<string>;
  holds?: number;
  log: LiveCallView['log'];
  createdAt: string;
  updatedAt: string;
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function verifyTwilioSignature(url: string, params: Record<string, string>, signatureHeader: string): boolean {
  if (!VALIDATE_SIG || !TWILIO_TOKEN) return true;
  if (!signatureHeader) return false;
  const sortedKeys = Object.keys(params).sort();
  const data = url + sortedKeys.map((k) => `${k}${params[k]}`).join('');
  const expected = createHmac('sha1', TWILIO_TOKEN).update(data, 'utf8').digest('base64');
  return expected === signatureHeader;
}

export class IvrManager {
  private sessions = new Map<string, IvrCallSession>();
  private audioCache = new Map<string, { buf: Buffer; mimeType: string; expiresAt: number }>();

  private listeners = new Set<(calls: LiveCallView[]) => void>();

  private ack: typeof acknowledge | null;
  private sms: typeof sendTwilioSms | null;
  private coach: typeof coach | null;
  private hear: typeof hearAnswer | null;
  private fetchRecording: (url: string) => Promise<Buffer | null>;

  constructor(
    private store: Store,
    opts: {
      ack?: typeof acknowledge | null;
      sms?: typeof sendTwilioSms | null;
      coach?: typeof coach | null;
      hear?: typeof hearAnswer | null;
      fetchRecording?: (url: string) => Promise<Buffer | null>;
    } = {},
  ) {
    this.hear = opts.hear !== undefined ? opts.hear : geminiHearingEnabled ? hearAnswer : null;
    this.fetchRecording = opts.fetchRecording ?? fetchTwilioRecording;
    const agent = liteAgentEnabled || liveAgentEnabled;
    this.coach = opts.coach !== undefined ? opts.coach : agent ? coach : null;
    // The coach already answers what they said; a separate acknowledgement on top would be one line too many.
    this.ack = opts.ack !== undefined ? opts.ack : liteAgentEnabled && !this.coach ? acknowledge : null;
    this.sms = opts.sms !== undefined ? opts.sms : smsSummaryEnabled ? sendTwilioSms : null;
  }

  /** True when the agent replies to each answer itself (then no separate acknowledgement line). */
  get coaching() {
    return !!this.coach;
  }

  /** Once per call, after it ends: what they understood and what to remember, by SMS. */
  private async sendSummary(session: IvrCallSession) {
    if (!this.sms || session.smsSent) return;
    const patient = this.store.snapshot.patients.find((p) => p.id === session.patientId);
    const body = buildCallSummary({
      lang: session.lang,
      patientName: patient?.name ?? '',
      redFlag: session.status === 'red_flag',
      results: session.results ?? [],
    });
    if (!body) return;
    session.smsSent = true;
    const err = await this.sms(session.to, body);
    // A failure stays in the server log only: the nurse's call log is shown on screen.
    if (err) console.warn(`[sms] summary not sent: ${err}`);
    else this.touch(session, { who: 'system', text: 'Summary SMS sent to the family' });
  }

  /** Calls from the last hour, newest first, safe to put on a projector. */
  liveView(): LiveCallView[] {
    const cutoff = Date.now() - 60 * 60_000;
    return [...this.sessions.values()]
      .filter((c) => Date.parse(c.updatedAt) > cutoff)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 10)
      .map((c) => ({
        id: c.id,
        patientId: c.patientId,
        kind: c.kind,
        to: maskPhone(c.to),
        status: c.status,
        question: c.status === 'in_progress' ? c.question : undefined,
        log: c.log.slice(-30),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      }));
  }

  onChange(fn: (calls: LiveCallView[]) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private touch(session: IvrCallSession, entry?: { who: 'app' | 'family' | 'system'; text: string; verdict?: Verdict }) {
    session.updatedAt = new Date().toISOString();
    if (entry) session.log.push({ at: session.updatedAt, ...entry });
    if (session.log.length > 60) session.log.splice(0, session.log.length - 60);
    const view = this.liveView();
    for (const fn of this.listeners) fn(view);
  }

  listCalls(patientId?: string): IvrCallSession[] {
    const all = [...this.sessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return patientId ? all.filter((c) => c.patientId === patientId) : all;
  }

  getCall(callId: string): IvrCallSession | undefined {
    return this.sessions.get(callId);
  }

  getAudio(token: string): { buf: Buffer; mimeType: string } | null {
    const hit = this.audioCache.get(token);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      this.audioCache.delete(token);
      return null;
    }
    return { buf: hit.buf, mimeType: hit.mimeType };
  }

  createSession(patientId: string, kind: SessionKind = 'day3', to?: string): IvrCallSession {
    const snap = this.store.snapshot;
    const patient = snap.patients.find((p) => p.id === patientId);
    if (!patient) throw new Error('unknown patient');
    const attempts = snap.attempts.filter((a) => a.patient_id === patientId);
    const mine = snap.instructions.filter((i) => i.patient_id === patientId);
    const items = itemsForSession(kind === 'discharge' ? itemsToTeach(mine, patient) : mine, kind, {
      attempts,
      atMs: followUpCallMs(attempts, patient.discharge_date),
    });
    if (items.length === 0) throw new Error(`patient has no instructions for a ${kind === 'day3' ? 'follow-up' : 'teach-back'} call`);
    const now = new Date().toISOString();

    const session: IvrCallSession = {
      id: randomUUID(),
      patientId,
      lang: patient.language,
      to: to || patient.phone,
      status: 'queued',
      kind,
      items,
      idx: 0,
      attemptNo: 1,
      freeRelistens: 1,
      oopUsed: false,
      log: [],
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  async placeOutboundCall(patientId: string, requestBaseUrl: string, opts: { kind?: SessionKind; to?: string } = {}) {
    const baseUrl = ivrBaseUrl(requestBaseUrl);
    const kind = opts.kind ?? 'day3';
    const session = this.createSession(patientId, kind, opts.to);
    if (ivrEnabled) this.warmSpeechFor(session);

    if (!ivrEnabled) {
      this.sessions.delete(session.id);
      return {
        mode: 'simulated' as const,
        callUrl: kind === 'day3' ? `/call/${patientId}` : `/session/${patientId}`,
        message: 'Twilio credentials not set: use the in-browser call instead.',
      };
    }

    this.touch(session, { who: 'system', text: `Dialling ${maskPhone(session.to)}` });
    const id = encodeURIComponent(session.id);
    try {
      session.twilioSid = await this.dial(session.to, `${baseUrl}/api/ivr/twiml?callId=${id}`, [
        ['StatusCallback', `${baseUrl}/api/ivr/status?callId=${id}`],
        // Ringing / answered / completed all come back, so the dashboard can show the phone ringing live.
        ...['initiated', 'ringing', 'answered', 'completed'].map((ev): [string, string] => ['StatusCallbackEvent', ev]),
      ]);
    } catch (e) {
      session.status = 'failed';
      this.touch(session, { who: 'system', text: 'Twilio refused the call' });
      throw e;
    }
    this.store.setSession(patientId, kind);
    return { mode: 'twilio' as const, callId: session.id, sid: session.twilioSid, status: session.status };
  }

  /** Places one call that fetches its TwiML from `url`. Throws with a plain-language reason when Twilio refuses. */
  async dial(to: string, url: string, extra: [string, string][] = []): Promise<string | undefined> {
    const params = new URLSearchParams({ From: TWILIO_FROM, To: to.replace(/\s+/g, ''), Url: url });
    for (const [k, v] of extra) params.append(k, v);
    const auth = Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_SID)}/Calls.json`, {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Twilio API HTTP ${res.status}: ${errText.slice(0, 180)}${twilioHint(errText)}`);
    }
    return ((await res.json()) as { sid?: string }).sid;
  }

  /** While the phone rings: make the lines this call will almost surely say. */
  private warmSpeechFor(session: IvrCallSession): void {
    if (activeSpeechProvider() === 'webspeech') return;
    const l = session.lang;
    const texts = [session.kind === 'day3' ? PHRASES.introDay3[l] : PHRASES.intro[l]];
    session.items.forEach((item, i) => {
      texts.push(pickQuestion(item, l, 1));
      if (i === 0) texts.push(PHRASES.confirm[l]);
    });
    for (const item of session.items) texts.push(item.simple_text[l], pickQuestion(item, l, 2));
    texts.push(HOLD[l], PHRASES.reexplain[l], PHRASES.alert[l], PHRASES.noAnswer[l], RECAP.allClear[l], RECAP.remember[l], RECAP.danger[l], PHRASES.bye[l]);
    warmSpeech(texts, l);
  }

  async renderPrompt(text: string, lang: Lang, baseUrl: string): Promise<string> {
    if (activeSpeechProvider() !== 'webspeech' && baseUrl.startsWith('http')) {
      const tts = await cachedSpeech(text, lang);
      if (tts) return this.playXml(tts, baseUrl);
    }
    // Indian neural voices on Twilio (override with TWILIO_VOICE_HI / _KN / _EN). Hindi is spoken from Devanagari.
    const voice = TWILIO_VOICE[lang];
    const spoken = lang === 'hi' ? toSpokenHindi(text) : text;
    return `<Say language="${BCP47[lang]}"${voice ? ` voice="${escapeXml(voice)}"` : ''}>${escapeXml(spoken)}</Say>`;
  }

  /** Logs what is about to be said and returns it with the current question at the end. */
  private askLines(session: IvrCallSession, prefixLines: string[]): string[] {
    const item = session.items[session.idx];
    const question = pickQuestion(item, session.lang, session.attemptNo);
    session.question = question;
    for (const line of prefixLines) this.touch(session, { who: 'app', text: line });
    this.touch(session, { who: 'app', text: question });
    return [...prefixLines, question];
  }

  private async askXml(session: IvrCallSession, prefixLines: string[], baseUrl: string, startStream = false): Promise<string> {
    const item = session.items[session.idx];
    const spokenParts = this.askLines(session, prefixLines);
    const prompts = await Promise.all(spokenParts.map((t) => this.renderPrompt(t, session.lang, baseUrl)));
    const action = escapeXml(`${baseUrl}/api/ivr/gather?callId=${encodeURIComponent(session.id)}`);
    const retryAction = escapeXml(`${baseUrl}/api/ivr/gather?callId=${encodeURIComponent(session.id)}&empty=1`);
    if (this.hear) {
      // Gemini hearing: say everything, beep, record until 3 s of quiet. Nothing can cut the voice off.
      const recordAction = escapeXml(`${baseUrl}/api/ivr/record?callId=${encodeURIComponent(session.id)}`);
      return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<Response>',
        ...prompts.map((p) => `  ${p}`),
        `  <Record playBeep="true" maxLength="25" timeout="3" trim="trim-silence" action="${recordAction}" method="POST" />`,
        `  <Redirect method="POST">${retryAction}</Redirect>`,
        '</Response>',
      ].join('\n');
    }
    const stream =
      startStream && baseUrl.startsWith('https://')
        ? [
            '  <Start>',
            `    <Stream name="probe" url="${escapeXml(`${baseUrl.replace(/^https:/, 'wss:')}/api/ivr/stream`)}" track="inbound_track">`,
            `      <Parameter name="callId" value="${escapeXml(session.id)}" />`,
            '    </Stream>',
            '  </Start>',
          ]
        : [];
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Response>',
      ...stream,
      // bargeIn="false": Twilio's default stops the voice at any sound (noise, its own echo) and grades that fragment.
      `  <Gather input="speech" bargeIn="false" speechTimeout="2" timeout="9" language="${BCP47[session.lang]}"${speechModelAttr(session.lang)}${hintsAttr(item)} action="${action}" method="POST">`,
      ...prompts.map((p) => `    ${p}`),
      '  </Gather>',
      `  <Redirect method="POST">${retryAction}</Redirect>`,
      '</Response>',
    ].join('\n');
  }

  private playXml(tts: NonNullable<Speech>, baseUrl: string): string {
    const token = randomUUID();
    this.audioCache.set(token, { buf: Buffer.from(tts.audioBase64, 'base64'), mimeType: tts.mimeType, expiresAt: Date.now() + 5 * 60_000 });
    return `<Play>${escapeXml(`${baseUrl}/api/ivr/audio/${token}.wav`)}</Play>`;
  }

  /** Answers Twilio in time: the reply if it is ready within the budget, otherwise a short hold and a redirect. */
  private async within(session: IvrCallSession, work: Promise<string>, baseUrl: string, budgetMs = REPLY_BUDGET_MS): Promise<string> {
    const guarded = work.catch((e) => {
      console.warn('[ivr] reply failed:', (e as Error).message);
      return this.hangupXml([PHRASES.bye[session.lang]], session.lang, baseUrl);
    });
    session.pending = guarded;
    const ready = await Promise.race([guarded, sleep(budgetMs)]);
    if (ready !== null) {
      session.pending = undefined;
      session.holds = 0;
      return ready;
    }
    return this.holdXml(session, baseUrl);
  }

  private async holdXml(session: IvrCallSession, baseUrl: string): Promise<string> {
    session.holds = (session.holds ?? 0) + 1;
    console.warn(`[ivr] reply not ready in time: holding (${session.holds})`);
    // The hold line is made while the phone rings; if it is not there yet, a second of quiet instead.
    const tts = activeSpeechProvider() !== 'webspeech' ? await Promise.race([cachedSpeech(HOLD[session.lang], session.lang), sleep(300)]) : null;
    const next = escapeXml(`${baseUrl}/api/ivr/continue?callId=${encodeURIComponent(session.id)}`);
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<Response>', `  ${tts ? this.playXml(tts, baseUrl) : '<Pause length="1"/>'}`, `  <Redirect method="POST">${next}</Redirect>`, '</Response>'].join('\n');
  }

  /** Twilio came back after a hold: hand over the reply now (it has had another few seconds). */
  async handleContinue(callId: string, baseUrl: string): Promise<string> {
    const session = this.sessions.get(callId);
    if (!session) return this.hangupXml(['Call session expired.'], 'en', baseUrl);
    if (!session.pending) return this.askXml(session, [], baseUrl); // nothing owed: ask the current question again
    if ((session.holds ?? 0) >= MAX_HOLDS) {
      session.pending = undefined;
      session.holds = 0;
      return this.askXml(session, [PHRASES.noAnswer[session.lang]], baseUrl);
    }
    return this.within(session, session.pending, baseUrl, CONTINUE_WAIT_MS);
  }

  private async hangupXml(lines: string[], lang: Lang, baseUrl: string): Promise<string> {
    const prompts = await Promise.all(lines.map((t) => this.renderPrompt(t, lang, baseUrl)));
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<Response>', ...prompts.map((p) => `  ${p}`), '  <Hangup/>', '</Response>'].join(
      '\n',
    );
  }

  private answered(session: IvrCallSession): string[] {
    session.status = 'in_progress';
    this.store.setSession(session.patientId, session.kind);
    this.touch(session, { who: 'system', text: 'Answered' });
    return [session.kind === 'day3' ? PHRASES.introDay3[session.lang] : PHRASES.intro[session.lang]];
  }

  async handleStart(callId: string, baseUrl: string): Promise<string> {
    const session = this.sessions.get(callId);
    if (!session) return this.hangupXml(['Call session expired.'], 'en', baseUrl);
    if (liveAgentEnabled && baseUrl.startsWith('https://')) return relayTwiml(session, baseUrl);
    return this.within(session, this.askXml(session, this.answered(session), baseUrl, streamProbeEnabled), baseUrl);
  }

  /** Gemini hearing: the recorded answer is transcribed by Gemini, then handled like any spoken answer. */
  async handleRecording(callId: string, recordingUrl: string, baseUrl: string): Promise<string> {
    const session = this.sessions.get(callId);
    if (!session) return this.hangupXml(['Call session expired.'], 'en', baseUrl);
    const item = session.items[session.idx];
    let transcript = '';
    if (this.hear && recordingUrl) {
      const wav = await this.fetchRecording(recordingUrl);
      if (wav) transcript = await this.hear(wav, session.lang, { question: session.question ?? '', hints: item ? hintWords(item) : [] });
    }
    return this.handleGather(callId, transcript, baseUrl);
  }

  async handleGather(callId: string, speechResult: string, baseUrl: string, confidence?: number): Promise<string> {
    const session = this.sessions.get(callId);
    if (!session) return this.hangupXml(['Call session expired.'], 'en', baseUrl);
    return this.within(session, this.replyTo(session, speechResult, baseUrl, confidence), baseUrl);
  }

  /** Grades the answer, decides what to say, and makes the speech: everything one reply needs. */
  private async replyTo(session: IvrCallSession, speechResult: string, baseUrl: string, confidence?: number): Promise<string> {
    const callId = session.id;
    // A word or two the recogniser itself doubts is noise, not an answer: ask again instead of grading it.
    if (isNoise(speechResult, confidence)) {
      this.touch(session, { who: 'family', text: `(unclear: "${speechResult.trim()}")` });
      speechResult = '';
    }
    const ctx = this.ack && speechResult.trim() ? this.relayContext(callId) : null;
    // Written while the answer is graded, so it adds no waiting time.
    const ackP = ctx && this.ack ? this.ack({ ...ctx, said: speechResult.trim() }).catch(() => null) : Promise.resolve(null);
    const turn = await this.decideTurn(session, speechResult);
    // A danger sign is said at once, with nothing in front of it.
    const lead = (session.status as LiveCallView['status']) === 'red_flag' ? null : await ackP;
    if (lead) this.touch(session, { who: 'app', text: lead });
    if (turn.kind === 'ask') return this.askXml(session, lead ? [lead, ...turn.prefix] : turn.prefix, baseUrl);
    return this.hangupXml(lead ? [lead, ...turn.lines] : turn.lines, session.lang, baseUrl);
  }

  // ---------- Live AI agent (Twilio ConversationRelay): the same engine, spoken over a WebSocket ----------

  /** First words on a live call: the intro and the first question. */
  relayStart(callId: string): string[] | null {
    const session = this.sessions.get(callId);
    if (!session) return null;
    return this.askLines(session, this.answered(session));
  }

  /** One thing the family said on a live call: what to say back, and whether to hang up afterwards. */
  async relayTurn(callId: string, transcript: string): Promise<{ lines: string[]; end: boolean; urgent: boolean } | null> {
    const session = this.sessions.get(callId);
    if (!session || session.status === 'completed' || session.status === 'red_flag') return null;
    const turn = await this.decideTurn(session, transcript);
    const urgent = (session.status as LiveCallView['status']) === 'red_flag'; // decideTurn may have changed it
    if (turn.kind === 'hangup') return { lines: turn.lines, end: true, urgent };
    return { lines: this.askLines(session, turn.prefix), end: false, urgent };
  }

  /** Who is being spoken to and what they just said, for the agent's acknowledgement. */
  relayContext(callId: string) {
    const session = this.sessions.get(callId);
    if (!session) return null;
    const patient = this.store.snapshot.patients.find((p) => p.id === session.patientId);
    return { lang: session.lang, question: session.question ?? '', patientName: patient?.name ?? '', caregiver: patient?.caregiver ?? '' };
  }

  relayNote(callId: string, text: string, who: 'app' | 'system' = 'system') {
    const session = this.sessions.get(callId);
    if (session) this.touch(session, { who, text });
  }

  /** Everything the engine decides about one answer. Shared by the scripted call and the live agent. */
  private async decideTurn(session: IvrCallSession, speechResult: string): Promise<{ kind: 'ask'; prefix: string[] } | { kind: 'hangup'; lines: string[] }> {
    const item = session.items[session.idx];
    if (!item) {
      session.status = 'completed';
      this.store.setSession(session.patientId, null);
      return { kind: 'hangup', lines: [PHRASES.bye[session.lang]] };
    }

    const transcript = speechResult.trim();
    session.lastTranscript = transcript;
    this.touch(session, { who: 'family', text: transcript || '(silence)' });

    // 1) First silent answer gets one free re-listen
    if (!transcript && session.freeRelistens > 0) {
      session.freeRelistens--;
      return { kind: 'ask', prefix: [PHRASES.noAnswer[session.lang]] };
    }

    // 2) Day-3 red-flag check BEFORE grading (uses negation-aware detectRedFlag). Only on follow-up calls,
    //    as in the browser engine: at the bedside "jab tak chest pain hai" is a misunderstanding to correct, not an emergency.
    const flag = session.kind === 'day3' ? (detectRedFlag(transcript) ?? detectUrgentSymptom(transcript)) : null;
    if (flag) {
      session.status = 'red_flag';
      this.touch(session, { who: 'system', text: `RED FLAG "${flag}": told to call 108, nurse alerted` });
      this.store.addAttempt({
        patient_id: session.patientId,
        instruction_id: item.id,
        session_kind: session.kind,
        attempt_no: session.attemptNo,
        transcript,
        verdict: 'wrong',
        missing: [],
        grader_detail: `IVR RED FLAG keyword "${flag}" — call stopped before grading`,
        demo: false,
      });
      this.store.addAlert({
        patient_id: session.patientId,
        instruction_id: item.id,
        kind: 'red_flag',
        reason: `Phone call red flag: "${flag}" — family told to call 108`,
        transcript,
      });
      this.store.setSession(session.patientId, null);
      return { kind: 'hangup', lines: [PHRASES.redFlag[session.lang], PHRASES.redFlag[session.lang]] };
    }

    // 3) Out-of-plan question
    if (!session.oopUsed && isOutOfPlanQuestion(item, transcript)) {
      session.oopUsed = true;
      // Answered by voice if a clinician already approved an answer; otherwise it goes to the nurse.
      const { result, case: opened } = this.store.askLine({
        patientId: session.patientId,
        transcript,
        lang: session.lang,
        sessionKind: session.kind,
        instructionId: item.id,
      });
      // A real problem (a dentist says stop, a dose given twice) gets its own sentence; a plain question gets "I'll tell the nurse".
      const reply = result.kind === 'nurse' && (!opened || opened.kind === 'question') ? PHRASES.outOfPlan[session.lang] : result.reply;
      return { kind: 'ask', prefix: [reply] };
    }

    // 4) Two-layer grading (rule + optional AI, stricter wins)
    const rule = gradeRule(item, transcript);
    const ai = !aiEnabled || !transcript ? null : await gradeWithAi(item, transcript, session.lang);
    const aiStatus = !aiEnabled ? 'off' : !transcript ? 'on' : ai ? 'on' : 'unavailable';
    const g = combineGrades(rule, ai, aiStatus);

    this.touch(session, { who: 'system', text: g.missing.length ? `Graded ${g.verdict}; missing: ${g.missing.join(', ')}` : `Graded ${g.verdict}`, verdict: g.verdict });
    this.store.addAttempt({
      patient_id: session.patientId,
      instruction_id: item.id,
      session_kind: session.kind,
      attempt_no: session.attemptNo,
      transcript,
      verdict: g.verdict,
      missing: g.missing,
      grader_detail: `ivr; ${g.detail}`,
      demo: false,
      needs_review: g.needsReview,
    });

    const d = decide(item, session.attemptNo, g.verdict);
    // The AI may praise a right answer. A correction is always the sentence the doctor signed, word for word:
    // a generated one could turn "stop" into "continue" with every number still right.
    const coached = this.coach && g.verdict === 'understood'
      ? await this.coach({
          lang: session.lang,
          verdict: g.verdict,
          said: transcript,
          doctorText: item.text,
          planText: item.simple_text[session.lang],
          missing: g.missing,
        }).catch(() => null)
      : null;
    if (d === 'reexplain') {
      // Agent calls: after explaining twice, stop asking. Say the correction, then sum up and hang up.
      // Silence is not a wrong answer: it never uses up one of the two explanations.
      if (this.coach && transcript && (session.explained ?? 0) >= AGENT_MAX_EXPLANATIONS - 1) {
        session.explained = (session.explained ?? 0) + 1;
        if (item.critical) {
          this.store.addAlert({
            patient_id: session.patientId,
            instruction_id: item.id,
            kind: 'not_understood',
            reason: `Phone call: still "${g.verdict}" after ${AGENT_MAX_EXPLANATIONS} explanations; call summed up and ended`,
            transcript,
          });
          this.touch(session, { who: 'system', text: 'Explained twice: summed up, nurse alerted' });
        } else this.touch(session, { who: 'system', text: 'Explained twice: summed up' });
        (session.results ??= []).push({ item, verdict: g.verdict });
        return this.finishCall(session, [PHRASES.reexplain[session.lang], item.simple_text[session.lang], PHRASES.alert[session.lang]]);
      }
      if (transcript) session.explained = (session.explained ?? 0) + 1;
      session.attemptNo++;
      return { kind: 'ask', prefix: [PHRASES.reexplain[session.lang], item.simple_text[session.lang]] };
    }

    const prefix: string[] = [];
    if (d === 'confirm') {
      prefix.push(coached ?? PHRASES.confirm[session.lang]);
    } else if (d === 'alert') {
      this.store.addAlert({
        patient_id: session.patientId,
        instruction_id: item.id,
        kind: 'not_understood',
        reason: `Phone call: critical instruction still "${g.verdict}" after ${MAX_RETRIES} retries`,
        transcript,
      });
      prefix.push(PHRASES.alert[session.lang]);
      this.touch(session, { who: 'system', text: 'Not understood after re-explaining: nurse alerted' });
    } else {
      prefix.push(PHRASES.alert[session.lang]);
    }

    (session.results ??= []).push({ item, verdict: g.verdict });
    session.idx++;
    session.attemptNo = 1;
    session.freeRelistens = 1;
    session.oopUsed = false;

    if (session.idx >= session.items.length) return this.finishCall(session, prefix);

    return { kind: 'ask', prefix };
  }

  /** Last words: what was just said, the spoken summary (agent calls), goodbye, then hang up. */
  private finishCall(session: IvrCallSession, prefix: string[]): { kind: 'hangup'; lines: string[] } {
    session.status = 'completed';
    this.store.setSession(session.patientId, null);
    this.touch(session, { who: 'system', text: 'Call finished' });
    const closing = [...prefix, ...this.recap(session), PHRASES.bye[session.lang]];
    for (const line of closing) this.touch(session, { who: 'app', text: line });
    return { kind: 'hangup', lines: closing };
  }

  /**
   * Spoken summary before goodbye (agent calls only): the plan's own words for what was not understood,
   * except the instruction just answered (its correction was said a moment ago), then when to call 108.
   */
  private recap(session: IvrCallSession): string[] {
    if (!this.coach) return [];
    const results = session.results ?? [];
    const last = results.at(-1)?.item.id;
    const missed = results.filter((r) => r.verdict !== 'understood' && r.item.id !== last).slice(0, 2);
    const head = !results.some((r) => r.verdict !== 'understood') ? RECAP.allClear[session.lang] : missed.length ? RECAP.remember[session.lang] : null;
    return [...(head ? [head] : []), ...missed.map((r) => r.item.simple_text[session.lang]), RECAP.danger[session.lang]];
  }

  handleStatus(callId: string, twilioStatus: string) {
    const session = this.sessions.get(callId);
    if (!session) return;
    const s = twilioStatus.toLowerCase();
    if (s === 'ringing' && session.status === 'queued') {
      session.status = 'ringing';
      this.touch(session, { who: 'system', text: 'Ringing…' });
    } else if (['completed', 'busy', 'no-answer', 'failed', 'canceled'].includes(s)) {
      if (session.status !== 'red_flag') {
        session.status = s === 'completed' ? 'completed' : 'failed';
      }
      this.touch(session, { who: 'system', text: s === 'completed' ? 'Hung up' : `Call ${s}` });
      this.store.setSession(session.patientId, null);
      if (s === 'completed') void this.sendSummary(session);
    }
  }
}

/** On agent calls, the number of corrections after which the call sums up and ends. */
export const AGENT_MAX_EXPLANATIONS = 2;

const RECAP: Record<'allClear' | 'remember' | 'danger', Record<Lang, string>> = {
  allClear: {
    hi: 'Aapne sabhi baatein sahi samjhin. Bahut accha.',
    en: 'You understood everything. Well done.',
    kn: 'ನೀವು ಎಲ್ಲವನ್ನೂ ಸರಿಯಾಗಿ ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೀರಿ. ತುಂಬಾ ಒಳ್ಳೆಯದು.',
  },
  remember: {
    hi: 'Call khatam karne se pehle, yeh yaad rakhiye.',
    en: 'Before we finish, please remember this.',
    kn: 'ಕರೆ ಮುಗಿಸುವ ಮೊದಲು, ಇದನ್ನು ನೆನಪಿಡಿ.',
  },
  danger: {
    hi: 'Seene mein dard, saans phoolna ya behoshi ho, to turant 108 par call kijiye.',
    en: 'If there is chest pain, breathlessness or fainting, call 108 at once.',
    kn: 'ಎದೆ ನೋವು, ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ಮೂರ್ಛೆ ಬಂದರೆ ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡಿ.',
  },
};

export function isNoise(speech: string, confidence?: number): boolean {
  const words = speech.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  return words.length > 0 && words.length <= 2 && confidence !== undefined && confidence < 0.4;
}

/** Speech hints help Twilio's recogniser with medicine names and Roman-Hindi plan words. */
export function hintWords(item: Instruction): string[] {
  const words = new Set<string>();
  if (item.medication) [item.medication.generic, ...item.medication.brand_aliases].forEach((w) => words.add(w));
  for (const el of item.key_elements) for (const ph of el.phrases) if (/^[a-z0-9 ]{3,40}$/i.test(ph)) words.add(ph);
  return [...words].slice(0, 40);
}

function hintsAttr(item: Instruction): string {
  const list = hintWords(item);
  return list.length ? ` hints="${escapeXml(list.join(', '))}"` : '';
}

/**
 * Downloads a call recording as WAV (8 kHz mono), then deletes it from Twilio: the family's voice is
 * kept only as long as Gemini needs to hear it. Retries briefly: a fresh recording can take a moment.
 */
export async function fetchTwilioRecording(url: string): Promise<Buffer | null> {
  const auth = `Basic ${Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64')}`;
  const media = `${url.replace(/\.(wav|mp3|json)$/i, '')}.wav`;
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(media, { headers: { authorization: auth } });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        void fetch(media.replace(/\.wav$/, '.json'), { method: 'DELETE', headers: { authorization: auth } }).catch(() => {});
        return buf;
      }
      if (res.status !== 404) {
        console.warn(`[hear] recording download HTTP ${res.status}`);
        return null;
      }
    } catch (e) {
      console.warn(`[hear] recording download failed: ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}

/** The Twilio errors teams hit the night before a demo, in plain words. */
function twilioHint(body: string): string {
  if (/21219|not.*verified|unverified/i.test(body)) return ' — trial accounts can only call verified numbers: verify this number in the Twilio console, or upgrade the account.';
  if (/21215|geo.?permission|international permissions/i.test(body)) return ' — enable India (or the destination country) under Voice → Settings → Geo permissions.';
  if (/21212|21210|from/i.test(body)) return ' — TWILIO_PHONE_NUMBER must be a voice-capable number on this account, in E.164 (+1…).';
  if (/20003|authenticate/i.test(body)) return ' — check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.';
  return '';
}
