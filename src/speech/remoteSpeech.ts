// Server-backed SpeechProvider (Sarvam AI / Bhashini) via /api/speech/tts & /api/speech/stt.
// Captures 16 kHz mono WAV in the browser with a 2-second RMS silence timer,
// and falls back gracefully to WebSpeechProvider if the remote speech API errors.

import { ReplayRequest, StopRequest } from '../shared/engine';
import type { Lang } from '../shared/types';
import { MicError, type SpeechProvider, type SpeechSupport, type VoiceChoice } from './SpeechProvider';
import { bytesToBase64, encodeWav16k } from './wav';

const SILENCE_MS = 2000;
const NO_SPEECH_MS = 9000;
const HARD_LIMIT_MS = 28000;
const SPEECH_RMS_THRESHOLD = 0.015;

export class RemoteSpeechProvider implements SpeechProvider {
  readonly name: string;
  private audioEl: HTMLAudioElement | null = null;
  private speakResolve: (() => void) | null = null;
  private active: { finish: () => void; abort: (r: 'replay' | 'stop') => void } | null = null;

  constructor(
    private backend: 'sarvam' | 'bhashini',
    private fallback: SpeechProvider,
    /** Where recorded answers go (default: server speech-to-text). The browser agent sends them to Gemini. */
    private stt: { url: string; body?: () => Record<string, unknown> } = { url: '/api/speech/stt' },
  ) {
    this.name = backend === 'sarvam' ? 'Sarvam AI (Saaras + Bulbul)' : 'Bhashini (ULCA ASR + TTS)';
  }

  support(): SpeechSupport {
    const hasMic = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
    const hasAudioCtx =
      typeof window !== 'undefined' && !!((window as any).AudioContext || (window as any).webkitAudioContext);
    return {
      stt: (hasMic && hasAudioCtx) || this.fallback.support().stt,
      tts: typeof Audio !== 'undefined' || this.fallback.support().tts,
    };
  }

  async chooseVoice(lang: Lang): Promise<VoiceChoice> {
    return {
      speakLang: lang,
      fallback: false,
      voiceName: this.backend === 'sarvam' ? 'Sarvam Bulbul' : 'Bhashini Indic TTS',
    };
  }

  async speak(text: string, lang: Lang): Promise<void> {
    if (!text.trim()) return;
    this.cancelSpeech();
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch('/api/speech/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, lang }),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
      const json = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!json.audioBase64) throw new Error('empty TTS audio');

      await new Promise<void>((resolve) => {
        const audio = new Audio(`data:${json.mimeType || 'audio/wav'};base64,${json.audioBase64}`);
        this.audioEl = audio;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          this.audioEl = null;
          this.speakResolve = null;
          resolve();
        };
        this.speakResolve = finish;
        audio.onended = finish;
        audio.onerror = finish;
        audio.play().catch(finish);
      });
    } catch {
      // Seamless fallback to browser speech synthesis if server TTS fails
      await this.fallback.speak(text, lang);
    }
  }

  cancelSpeech(): void {
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.src = '';
      } catch {
        /* ignore */
      }
      this.audioEl = null;
    }
    this.speakResolve?.();
    this.speakResolve = null;
    this.fallback.cancelSpeech();
  }

  /** True when the last listen() went to the browser fallback, whose n-best and confidence are then meaningful. */
  private listenedViaFallback = false;

  lastAlternatives(): string[] {
    return this.listenedViaFallback ? (this.fallback.lastAlternatives?.() ?? []) : [];
  }

  lastConfidence(): number | null {
    return this.listenedViaFallback ? (this.fallback.lastConfidence?.() ?? null) : null;
  }

  async listen(lang: Lang, onInterim: (text: string) => void): Promise<string> {
    this.listenedViaFallback = false;
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AudioCtx) {
      this.listenedViaFallback = true;
      return this.fallback.listen(lang, onInterim);
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err: any) {
      const name = String(err?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') throw new MicError('not-allowed');
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') throw new MicError('audio-capture');
      throw new MicError('start-failed');
    }

    const ctx: AudioContext = new AudioCtx();
    const source = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    const chunks: Float32Array[] = [];

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let heardSpeech = false;
      let silenceTimer: ReturnType<typeof setTimeout> | undefined;
      const noSpeechTimer = setTimeout(() => finish(), NO_SPEECH_MS);
      const hardTimer = setTimeout(() => finish(), HARD_LIMIT_MS);

      const teardown = () => {
        clearTimeout(silenceTimer);
        clearTimeout(noSpeechTimer);
        clearTimeout(hardTimer);
        this.active = null;
        try {
          proc.disconnect();
          mute.disconnect();
          source.disconnect();
        } catch {
          /* ignore */
        }
        stream.getTracks().forEach((tr) => tr.stop());
        void ctx.close().catch(() => {});
      };

      const finish = async () => {
        if (settled) return;
        settled = true;
        teardown();
        if (!heardSpeech || chunks.length === 0) {
          resolve('');
          return;
        }
        onInterim('Transcribing…');
        try {
          const wav = encodeWav16k(chunks, ctx.sampleRate || 48000);
          const audioBase64 = bytesToBase64(wav);
          const res = await fetch(this.stt.url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType: 'audio/wav', lang, ...(this.stt.body?.() ?? {}) }),
          });
          if (!res.ok) throw new Error(`STT HTTP ${res.status}`);
          const data = (await res.json()) as { transcript?: string };
          const txt = (data.transcript ?? '').trim();
          onInterim(txt);
          resolve(txt);
        } catch {
          resolve('');
        }
      };

      const abort = (reason: 'replay' | 'stop') => {
        if (settled) return;
        settled = true;
        teardown();
        reject(reason === 'replay' ? new ReplayRequest() : new StopRequest());
      };

      this.active = { finish: () => void finish(), abort };

      proc.onaudioprocess = (ev) => {
        if (settled) return;
        const input = ev.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        const rms = Math.sqrt(sumSq / input.length);
        if (rms >= SPEECH_RMS_THRESHOLD) {
          if (!heardSpeech) {
            heardSpeech = true;
            clearTimeout(noSpeechTimer);
            onInterim('Listening…');
          }
          clearTimeout(silenceTimer);
          silenceTimer = setTimeout(() => void finish(), SILENCE_MS);
        }
      };

      source.connect(proc);
      proc.connect(mute);
      mute.connect(ctx.destination);
    });
  }

  finishListen(): void {
    this.active?.finish();
  }

  abortListen(reason: 'replay' | 'stop'): void {
    this.active?.abort(reason);
  }
}
