// Speech abstraction. WebSpeechProvider (browser) is the only implementation today;
// the interface is shaped so a Sarvam / Bhashini provider (server-side STT/TTS
// over WebSocket or REST) can be swapped in without touching the engine or UI.
import type { Lang } from '../shared/types';

export const BCP47: Record<Lang, string> = { hi: 'hi-IN', kn: 'kn-IN', en: 'en-IN' };

export interface VoiceChoice {
  /** language whose text will actually be spoken */
  speakLang: Lang;
  /** true when the requested language has no installed voice and we fell back (kn → hi) */
  fallback: boolean;
  voiceName: string | null;
}

export class MicError extends Error {
  constructor(public code: string) {
    super(`mic: ${code}`);
  }
}

export interface SpeechSupport {
  stt: boolean;
  tts: boolean;
}

export interface SpeechProvider {
  readonly name: string;
  support(): SpeechSupport;
  chooseVoice(lang: Lang): Promise<VoiceChoice>;
  speak(text: string, lang: Lang): Promise<void>;
  cancelSpeech(): void;
  /** Listen until ~2 s of silence; resolves the transcript. */
  listen(lang: Lang, onInterim: (text: string) => void): Promise<string>;
  /**
   * Other recognition hypotheses for the most recent listen() (best first, excluding the
   * transcript itself). Optional: providers without n-best output simply omit it.
   */
  lastAlternatives?(): string[];
  /** Mean recognition confidence (0–1) of the last listen(); null when the provider cannot tell. Optional. */
  lastConfidence?(): number | null;
  /** Resolve the current listen early with what was heard so far. */
  finishListen(): void;
  /** Abort the current listen: 'replay' → rejects ReplayRequest, 'stop' → StopRequest. */
  abortListen(reason: 'replay' | 'stop'): void;
}
