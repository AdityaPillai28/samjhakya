// Twilio Programmable Voice IVR state machine for real Day-3 follow-up calls.
// Zero-key safe: when TWILIO_* env vars are absent, ivrEnabled is false and
// SamjhaKya falls back to the in-browser /call/:id simulator, while the TwiML
// state machine remains fully exercisable via tests or webhook simulation.

import { createHmac, randomUUID } from 'node:crypto';
import { aiEnabled, gradeWithAi } from './aiGrader';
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

  constructor(private store: Store) {}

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

  async renderPrompt(text: string, lang: Lang, baseUrl: string): Promise<string> {
    if (activeSpeechProvider() !== 'webspeech' && baseUrl.startsWith('http')) {
      const tts = await synthesizeSpeech(text, lang);
      if (tts) {
        const token = randomUUID();
        this.audioCache.set(token, {
          buf: Buffer.from(tts.audioBase64, 'base64'),
          mimeType: tts.mimeType,
          expiresAt: Date.now() + 5 * 60_000,
        });
        return `<Play>${escapeXml(`${baseUrl}/api/ivr/audio/${token}.wav`)}</Play>`;
      }
    }
    // Indian neural voices on Twilio (override with TWILIO_VOICE_HI / _KN / _EN). Hindi is spoken from Devanagari.
    const voice = TWILIO_VOICE[lang];
    const spoken = lang === 'hi' ? toSpokenHindi(text) : text;
    return `<Say language="${BCP47[lang]}"${voice ? ` voice="${escapeXml(voice)}"` : ''}>${escapeXml(spoken)}</Say>`;
  }

  private async askXml(session: IvrCallSession, prefixLines: string[], baseUrl: string): Promise<string> {
    const item = session.items[session.idx];
    const question = pickQuestion(item, session.lang, session.attemptNo);
    session.question = question;
    for (const line of prefixLines) this.touch(session, { who: 'app', text: line });
    this.touch(session, { who: 'app', text: question });
    const spokenParts = [...prefixLines, question];
    const prompts = await Promise.all(spokenParts.map((t) => this.renderPrompt(t, session.lang, baseUrl)));
    const action = escapeXml(`${baseUrl}/api/ivr/gather?callId=${encodeURIComponent(session.id)}`);
    const retryAction = escapeXml(`${baseUrl}/api/ivr/gather?callId=${encodeURIComponent(session.id)}&empty=1`);
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Response>',
      `  <Gather input="speech" speechTimeout="2" timeout="9" language="${BCP47[session.lang]}"${hintsAttr(item)} action="${action}" method="POST">`,
      ...prompts.map((p) => `    ${p}`),
      '  </Gather>',
      `  <Redirect method="POST">${retryAction}</Redirect>`,
      '</Response>',
    ].join('\n');
  }

  private async hangupXml(lines: string[], lang: Lang, baseUrl: string): Promise<string> {
    const prompts = await Promise.all(lines.map((t) => this.renderPrompt(t, lang, baseUrl)));
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<Response>', ...prompts.map((p) => `  ${p}`), '  <Hangup/>', '</Response>'].join(
      '\n',
    );
  }

  async handleStart(callId: string, baseUrl: string): Promise<string> {
    const session = this.sessions.get(callId);
    if (!session) return this.hangupXml(['Call session expired.'], 'en', baseUrl);
    session.status = 'in_progress';
    this.store.setSession(session.patientId, session.kind);
    this.touch(session, { who: 'system', text: 'Answered' });
    return this.askXml(session, [session.kind === 'day3' ? PHRASES.introDay3[session.lang] : PHRASES.intro[session.lang]], baseUrl);
  }

  async handleGather(callId: string, speechResult: string, baseUrl: string): Promise<string> {
    const session = this.sessions.get(callId);
    if (!session) return this.hangupXml(['Call session expired.'], 'en', baseUrl);
    const item = session.items[session.idx];
    if (!item) {
      session.status = 'completed';
      this.store.setSession(session.patientId, null);
      return this.hangupXml([PHRASES.bye[session.lang]], session.lang, baseUrl);
    }

    const transcript = speechResult.trim();
    session.lastTranscript = transcript;
    this.touch(session, { who: 'family', text: transcript || '(silence)' });

    // 1) First silent answer gets one free re-listen
    if (!transcript && session.freeRelistens > 0) {
      session.freeRelistens--;
      return this.askXml(session, [PHRASES.noAnswer[session.lang]], baseUrl);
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
      return this.hangupXml([PHRASES.redFlag[session.lang], PHRASES.redFlag[session.lang]], session.lang, baseUrl);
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
      return this.askXml(session, [reply], baseUrl);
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
    if (d === 'reexplain') {
      session.attemptNo++;
      return this.askXml(session, [PHRASES.reexplain[session.lang], item.simple_text[session.lang]], baseUrl);
    }

    const prefix: string[] = [];
    if (d === 'confirm') {
      prefix.push(PHRASES.confirm[session.lang]);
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

    session.idx++;
    session.attemptNo = 1;
    session.freeRelistens = 1;
    session.oopUsed = false;

    if (session.idx >= session.items.length) {
      session.status = 'completed';
      this.store.setSession(session.patientId, null);
      this.touch(session, { who: 'system', text: 'Call finished' });
      for (const line of [...prefix, PHRASES.bye[session.lang]]) this.touch(session, { who: 'app', text: line });
      return this.hangupXml([...prefix, PHRASES.bye[session.lang]], session.lang, baseUrl);
    }

    return this.askXml(session, prefix, baseUrl);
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
    }
  }
}

/** Speech hints help Twilio's recogniser with medicine names and Roman-Hindi plan words. */
function hintsAttr(item: Instruction): string {
  const words = new Set<string>();
  if (item.medication) [item.medication.generic, ...item.medication.brand_aliases].forEach((w) => words.add(w));
  for (const el of item.key_elements) for (const ph of el.phrases) if (/^[a-z0-9 ]{3,40}$/i.test(ph)) words.add(ph);
  const list = [...words].slice(0, 40);
  return list.length ? ` hints="${escapeXml(list.join(', '))}"` : '';
}

/** The Twilio errors teams hit the night before a demo, in plain words. */
function twilioHint(body: string): string {
  if (/21219|not.*verified|unverified/i.test(body)) return ' — trial accounts can only call verified numbers: verify this number in the Twilio console, or upgrade the account.';
  if (/21215|geo.?permission|international permissions/i.test(body)) return ' — enable India (or the destination country) under Voice → Settings → Geo permissions.';
  if (/21212|21210|from/i.test(body)) return ' — TWILIO_PHONE_NUMBER must be a voice-capable number on this account, in E.164 (+1…).';
  if (/20003|authenticate/i.test(body)) return ' — check TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN.';
  return '';
}
