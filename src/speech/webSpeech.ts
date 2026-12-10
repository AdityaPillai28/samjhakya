// Browser Web Speech API implementation of SpeechProvider.
import { ReplayRequest, StopRequest } from '../shared/engine';
import { toSpokenHindi } from '../shared/hindiSpeech';
import type { Lang } from '../shared/types';
import { BCP47, MicError, type SpeechProvider, type SpeechSupport, type VoiceChoice } from './SpeechProvider';

const SILENCE_MS = 2000; // our own end-of-answer timer
const NO_SPEECH_MS = 9000; // nothing heard at all → resolve ""
const HARD_LIMIT_MS = 30000;
/** Neural Indian voices sound most natural near normal speed; older voices need a little slower. */
const RATE_NEURAL = 0.97;
const RATE_BASIC = 0.9;
/** n-best hypotheses requested from Chrome; extra ones are only used to catch danger phrases. */
const MAX_ALTERNATIVES = 3;

const w = (typeof window !== 'undefined' ? window : {}) as any;
const SR: any = w.SpeechRecognition || w.webkitSpeechRecognition;

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!('speechSynthesis' in w)) return Promise.resolve([]);
  const now = speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(speechSynthesis.getVoices()), 1500);
    speechSynthesis.addEventListener(
      'voiceschanged',
      () => {
        clearTimeout(t);
        resolve(speechSynthesis.getVoices());
      },
      { once: true },
    );
  });
}

/** Known natural-sounding Indian voices (Edge/Windows neural, Chrome Google), best first. */
const INDIAN_VOICES = [/swara/i, /madhur/i, /kajal/i, /neerja/i, /prabhat/i, /sapna/i, /gagan/i, /google.*(हिन्दी|hindi|ಕನ್ನಡ|kannada|india)/i, /kalpana/i, /hemant/i, /heera/i, /ravi/i];

export function isNeural(v: SpeechSynthesisVoice): boolean {
  return /natural|online|neural/i.test(v.name);
}

function score(v: SpeechSynthesisVoice): number {
  const n = v.name.toLowerCase();
  const indian = INDIAN_VOICES.findIndex((r) => r.test(v.name));
  const indianScore = indian >= 0 ? 20 - indian : 0;
  // Indian-accented neural voices beat everything; a robotic default (e.g. "Microsoft Hemant" desktop) ranks last.
  return indianScore + (isNeural(v) ? 10 : 0) + (n.includes('google') ? 4 : 0) + (v.localService ? 0 : 1) + (/-in$/i.test(v.lang.replace('_', '-')) ? 3 : 0);
}

function bestVoice(voices: SpeechSynthesisVoice[], bcp: string): SpeechSynthesisVoice | null {
  const norm = (s: string) => s.replace('_', '-').toLowerCase();
  const exact = voices.filter((v) => norm(v.lang) === bcp.toLowerCase());
  const prefix = voices.filter((v) => norm(v.lang).startsWith(bcp.slice(0, 2).toLowerCase()));
  const pool = exact.length ? exact : prefix;
  return pool.sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** Split long text: Chrome silently cuts utterances longer than ~15 s. */
function chunks(text: string): string[] {
  return text
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export class WebSpeechProvider implements SpeechProvider {
  readonly name = 'Web Speech API (browser)';
  private voices: SpeechSynthesisVoice[] = [];
  private active: { finish: () => void; abort: (r: 'replay' | 'stop') => void } | null = null;
  private speakToken = 0;
  private alternatives: string[] = [];
  private confidence: number | null = null;

  lastAlternatives(): string[] {
    return this.alternatives;
  }

  lastConfidence(): number | null {
    return this.confidence;
  }

  support(): SpeechSupport {
    return { stt: !!SR, tts: 'speechSynthesis' in w && 'SpeechSynthesisUtterance' in w };
  }

  async chooseVoice(lang: Lang): Promise<VoiceChoice> {
    this.voices = await loadVoices();
    const v = bestVoice(this.voices, BCP47[lang]);
    if (v) return { speakLang: lang, fallback: false, voiceName: v.name };
    if (lang === 'kn') {
      const hi = bestVoice(this.voices, BCP47.hi);
      return { speakLang: 'hi', fallback: true, voiceName: hi?.name ?? null };
    }
    return { speakLang: lang, fallback: false, voiceName: null };
  }

  speak(text: string, lang: Lang): Promise<void> {
    if (!this.support().tts) return Promise.resolve();
    const token = ++this.speakToken;
    speechSynthesis.cancel();
    const voice = bestVoice(this.voices.length ? this.voices : speechSynthesis.getVoices(), BCP47[lang]);
    // Hindi voices read Roman letters with English phonetics; give them the Devanagari twin.
    const parts = chunks(lang === 'hi' || voice?.lang?.toLowerCase().startsWith('hi') ? toSpokenHindi(text) : text);
    return new Promise<void>((resolve) => {
      let i = 0;
      const next = () => {
        if (token !== this.speakToken || i >= parts.length) return resolve();
        const part = parts[i++];
        const u = new SpeechSynthesisUtterance(part);
        u.lang = voice?.lang ?? BCP47[lang];
        if (voice) u.voice = voice;
        u.rate = voice && isNeural(voice) ? RATE_NEURAL : RATE_BASIC;
        // Chrome occasionally never fires onend — guard with a length-based timeout.
        const guard = setTimeout(done, 2500 + part.length * 110);
        let finished = false;
        function done() {
          if (finished) return;
          finished = true;
          clearTimeout(guard);
          next();
        }
        u.onend = done;
        u.onerror = done;
        speechSynthesis.speak(u);
        if (speechSynthesis.paused) speechSynthesis.resume();
      };
      next();
    });
  }

  cancelSpeech() {
    this.speakToken++;
    if (this.support().tts) speechSynthesis.cancel();
  }

  listen(lang: Lang, onInterim: (text: string) => void): Promise<string> {
    if (!SR) return Promise.reject(new MicError('unsupported'));
    return new Promise<string>((resolve, reject) => {
      const rec = new SR();
      rec.lang = BCP47[lang];
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = MAX_ALTERNATIVES;
      this.alternatives = [];
      this.confidence = null;

      let text = '';
      let heard = false;
      let settled = false;
      let silence: ReturnType<typeof setTimeout> | undefined;
      const noSpeech = setTimeout(() => finish(), NO_SPEECH_MS);
      const hard = setTimeout(() => finish(), HARD_LIMIT_MS);
      const clear = () => {
        clearTimeout(silence);
        clearTimeout(noSpeech);
        clearTimeout(hard);
        this.active = null;
      };
      const finish = () => {
        if (settled) return;
        settled = true;
        clear();
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
        resolve(text.trim());
      };
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        clear();
        try {
          rec.abort();
        } catch {
          /* ignore */
        }
        reject(err);
      };

      rec.onresult = (e: any) => {
        // Rebuild from all results — robust against duplicate partials on Android.
        let finals = '';
        let interim = '';
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finals += ` ${r[0].transcript}`;
          else interim += ` ${r[0].transcript}`;
        }
        text = `${finals} ${interim}`.replace(/\s+/g, ' ').trim();
        // Alternative k = every segment's k-th hypothesis (or its best one if it has fewer).
        const alts: string[] = [];
        for (let k = 1; k < MAX_ALTERNATIVES; k++) {
          let alt = '';
          let differs = false;
          for (let i = 0; i < e.results.length; i++) {
            const r = e.results[i];
            const pick = r.length > k ? r[k] : r[0];
            if (r.length > k) differs = true;
            alt += ` ${pick?.transcript ?? ''}`;
          }
          alt = alt.replace(/\s+/g, ' ').trim();
          if (differs && alt && alt !== text) alts.push(alt);
        }
        this.alternatives = alts;
        // Chrome reports 0 when it has no estimate; only average real values from final segments.
        const confs: number[] = [];
        for (let i = 0; i < e.results.length; i++) {
          const c = Number(e.results[i].isFinal ? e.results[i][0]?.confidence : 0);
          if (c > 0) confs.push(c);
        }
        this.confidence = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
        if (text) {
          heard = true;
          clearTimeout(noSpeech);
        }
        onInterim(text);
        clearTimeout(silence);
        silence = setTimeout(finish, SILENCE_MS);
      };
      rec.onerror = (e: any) => {
        const code = e?.error;
        if (code === 'aborted') return;
        if (code === 'no-speech') return finish();
        if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') return fail(new MicError(code));
        if (code === 'network') return fail(new MicError('network'));
        finish();
      };
      rec.onend = () => {
        if (settled) return;
        if (!heard) {
          // Chrome sometimes ends early before anyone spoke — keep listening.
          try {
            rec.start();
            return;
          } catch {
            /* fall through */
          }
        }
        finish();
      };

      this.active = {
        finish,
        abort: (reason) => fail(reason === 'replay' ? new ReplayRequest() : new StopRequest()),
      };
      try {
        rec.start();
      } catch (err) {
        fail(new MicError('start-failed'));
      }
    });
  }

  finishListen() {
    this.active?.finish();
  }

  abortListen(reason: 'replay' | 'stop') {
    this.active?.abort(reason);
  }
}
