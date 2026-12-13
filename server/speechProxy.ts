// Server-side STT/TTS proxy for Sarvam AI and Bhashini ULCA/Dhruva.
// Zero-key safe: when neither SARVAM_API_KEY nor BHASHINI_* is set, activeSpeechProvider() is 'webspeech'.
import { BCP47 } from '../src/speech/SpeechProvider';
import type { Lang } from '../src/shared/types';

export type ServerSpeechProvider = 'sarvam' | 'bhashini';
export type ActiveSpeechProvider = ServerSpeechProvider | 'webspeech';

const MODE = (process.env.SPEECH_PROVIDER || 'auto').trim().toLowerCase();

import { toSpokenHindi } from '../src/shared/hindiSpeech';

const SARVAM_KEY = (process.env.SARVAM_API_KEY || '').trim();
const SARVAM_BASE = (process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai').replace(/\/+$/, '');
const SARVAM_STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v3';
const SARVAM_TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
const SARVAM_TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'neha';

const BHASHINI_INFERENCE_KEY = (process.env.BHASHINI_INFERENCE_KEY || '').trim();
const BHASHINI_API_KEY = (process.env.BHASHINI_API_KEY || '').trim();
const BHASHINI_USER_ID = (process.env.BHASHINI_USER_ID || '').trim();
const BHASHINI_PIPELINE_ID = process.env.BHASHINI_PIPELINE_ID || '64392f96daac500b55c543cd';
const BHASHINI_COMPUTE_URL = (process.env.BHASHINI_COMPUTE_URL || 'https://dhruva-api.bhashini.gov.in/services/inference/pipeline').replace(/\/+$/, '');
const BHASHINI_CONFIG_URL = 'https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline';

const BHASHINI_ASR: Record<Lang, string> = {
  hi: process.env.BHASHINI_ASR_SERVICE_HI || 'ai4bharat/conformer-hi-gpu--t4',
  kn: process.env.BHASHINI_ASR_SERVICE_KN || 'ai4bharat/conformer-multilingual-dravidian-gpu--t4',
  en: process.env.BHASHINI_ASR_SERVICE_EN || 'ai4bharat/whisper-medium-en--gpu--t4',
};
const BHASHINI_TTS: Record<Lang, string> = {
  hi: process.env.BHASHINI_TTS_SERVICE_HI || 'ai4bharat/indic-tts-coqui-indo_aryan-gpu--t4',
  kn: process.env.BHASHINI_TTS_SERVICE_KN || 'ai4bharat/indic-tts-coqui-dravidian-gpu--t4',
  en: process.env.BHASHINI_TTS_SERVICE_EN || 'ai4bharat/indic-tts-coqui-misc-gpu--t4',
};

const hasSarvam = !!SARVAM_KEY && SARVAM_KEY !== 'your-key-here';
const hasBhashini =
  (!!BHASHINI_INFERENCE_KEY && BHASHINI_INFERENCE_KEY !== 'your-key-here') ||
  (!!BHASHINI_API_KEY && !!BHASHINI_USER_ID);

export function activeSpeechProvider(): ActiveSpeechProvider {
  if (MODE === 'webspeech') return 'webspeech';
  if (MODE === 'sarvam') return hasSarvam ? 'sarvam' : 'webspeech';
  if (MODE === 'bhashini') return hasBhashini ? 'bhashini' : 'webspeech';
  if (hasSarvam) return 'sarvam';
  if (hasBhashini) return 'bhashini';
  return 'webspeech';
}

interface BhashiniEndpointCache {
  callbackUrl: string;
  inferenceKey: string;
  asrServices: Partial<Record<Lang, string>>;
  ttsServices: Partial<Record<Lang, string>>;
  expiresAt: number;
}
let bhashiniCache: BhashiniEndpointCache | null = null;

async function getBhashiniAuth(): Promise<{ url: string; key: string; asr: Record<Lang, string>; tts: Record<Lang, string> } | null> {
  if (BHASHINI_INFERENCE_KEY && BHASHINI_INFERENCE_KEY !== 'your-key-here') {
    return { url: BHASHINI_COMPUTE_URL, key: BHASHINI_INFERENCE_KEY, asr: BHASHINI_ASR, tts: BHASHINI_TTS };
  }
  if (!BHASHINI_API_KEY || !BHASHINI_USER_ID) return null;
  if (bhashiniCache && Date.now() < bhashiniCache.expiresAt) {
    return {
      url: bhashiniCache.callbackUrl,
      key: bhashiniCache.inferenceKey,
      asr: { ...BHASHINI_ASR, ...bhashiniCache.asrServices },
      tts: { ...BHASHINI_TTS, ...bhashiniCache.ttsServices },
    };
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(BHASHINI_CONFIG_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', userID: BHASHINI_USER_ID, ulcaApiKey: BHASHINI_API_KEY },
      body: JSON.stringify({
        pipelineTasks: [{ taskType: 'asr' }, { taskType: 'tts' }],
        pipelineRequestConfig: { pipelineId: BHASHINI_PIPELINE_ID },
      }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const json: any = await res.json();
    const callbackUrl = json?.pipelineInferenceAPIEndPoint?.callbackUrl || BHASHINI_COMPUTE_URL;
    const inferenceKey = json?.pipelineInferenceAPIEndPoint?.inferenceApiKey?.value;
    if (!inferenceKey) return null;
    const asrServices: Partial<Record<Lang, string>> = {};
    const ttsServices: Partial<Record<Lang, string>> = {};
    for (const resp of json?.pipelineResponseConfig ?? []) {
      for (const cfg of resp?.config ?? []) {
        const lang = cfg?.language?.sourceLanguage as Lang | undefined;
        if (!lang || !['hi', 'kn', 'en'].includes(lang)) continue;
        if (resp.taskType === 'asr' && cfg.serviceId && !asrServices[lang]) asrServices[lang] = cfg.serviceId;
        if (resp.taskType === 'tts' && cfg.serviceId && !ttsServices[lang]) ttsServices[lang] = cfg.serviceId;
      }
    }
    bhashiniCache = { callbackUrl, inferenceKey, asrServices, ttsServices, expiresAt: Date.now() + 30 * 60_000 };
    return {
      url: callbackUrl,
      key: inferenceKey,
      asr: { ...BHASHINI_ASR, ...asrServices },
      tts: { ...BHASHINI_TTS, ...ttsServices },
    };
  } catch (e) {
    console.warn('[speech] Bhashini config lookup failed:', (e as Error).message);
    return null;
  }
}

export async function transcribeSpeech(
  audio: Buffer,
  mimeType: string,
  lang: Lang,
): Promise<{ transcript: string; provider: ServerSpeechProvider } | null> {
  const provider = activeSpeechProvider();
  if (provider === 'webspeech') return null;

  if (provider === 'sarvam') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const form = new FormData();
      const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType || 'audio/wav' }), `audio.${ext}`);
      form.append('model', SARVAM_STT_MODEL);
      form.append('language_code', BCP47[lang]);
      if (SARVAM_STT_MODEL.startsWith('saaras:v3') || SARVAM_STT_MODEL.startsWith('saaras:v4')) {
        form.append('mode', 'transcribe');
      }
      const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
        method: 'POST',
        headers: { 'api-subscription-key': SARVAM_KEY, accept: 'application/json' },
        body: form,
        signal: ctrl.signal,
      });
      if (!res.ok) {
        console.warn(`[speech] Sarvam STT HTTP ${res.status}`);
        return null;
      }
      const json: any = await res.json();
      return { transcript: String(json?.transcript ?? '').trim(), provider: 'sarvam' };
    } catch (e) {
      console.warn('[speech] Sarvam STT failed:', (e as Error).message);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Bhashini ASR
  const auth = await getBhashiniAuth();
  if (!auth) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(auth.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: auth.key },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'asr',
            config: {
              language: { sourceLanguage: lang },
              serviceId: auth.asr[lang],
              audioFormat: mimeType.includes('wav') ? 'wav' : 'flac',
              samplingRate: 16000,
            },
          },
        ],
        inputData: { audio: [{ audioContent: audio.toString('base64') }] },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[speech] Bhashini ASR HTTP ${res.status}`);
      return null;
    }
    const json: any = await res.json();
    const transcript = String(json?.pipelineResponse?.[0]?.output?.[0]?.source ?? '').trim();
    return { transcript, provider: 'bhashini' };
  } catch (e) {
    console.warn('[speech] Bhashini ASR failed:', (e as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

type Spoken = { audioBase64: string; mimeType: string; provider: ServerSpeechProvider };
const spoken = new Map<string, Spoken>();
const SPOKEN_MAX = 150;

/** Approved sentences repeat word for word, so the second family to hear one does not wait for it. */
export async function synthesizeSpeech(text: string, lang: Lang): Promise<Spoken | null> {
  const key = `${lang}|${text}`;
  const hit = spoken.get(key);
  if (hit) return hit;
  const out = await synthesizeNow(text, lang);
  if (out) {
    if (spoken.size >= SPOKEN_MAX) spoken.delete(spoken.keys().next().value!);
    spoken.set(key, out);
  }
  return out;
}

async function synthesizeNow(
  text: string,
  lang: Lang,
): Promise<{ audioBase64: string; mimeType: string; provider: ServerSpeechProvider } | null> {
  const provider = activeSpeechProvider();
  if (provider === 'webspeech' || !text.trim()) return null;

  if (provider === 'sarvam') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(`${SARVAM_BASE}/text-to-speech`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'api-subscription-key': SARVAM_KEY,
        },
        body: JSON.stringify({
          text: (lang === 'hi' ? toSpokenHindi(text) : text).slice(0, 2400),
          language_code: BCP47[lang],
          model: SARVAM_TTS_MODEL,
          speaker: SARVAM_TTS_SPEAKER,
          speech_sample_rate: 22050,
          enable_preprocessing: true,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        console.warn(`[speech] Sarvam TTS HTTP ${res.status}`);
        return null;
      }
      const json: any = await res.json();
      const audioBase64 = String(json?.audios?.[0] ?? '').trim();
      if (!audioBase64) return null;
      return { audioBase64, mimeType: 'audio/wav', provider: 'sarvam' };
    } catch (e) {
      console.warn('[speech] Sarvam TTS failed:', (e as Error).message);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Bhashini TTS
  const auth = await getBhashiniAuth();
  if (!auth) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(auth.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: auth.key },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'tts',
            config: {
              language: { sourceLanguage: lang },
              serviceId: auth.tts[lang],
              gender: 'female',
              samplingRate: 22050,
            },
          },
        ],
        inputData: { input: [{ source: text.slice(0, 2400) }] },
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[speech] Bhashini TTS HTTP ${res.status}`);
      return null;
    }
    const json: any = await res.json();
    const audioBase64 = String(json?.pipelineResponse?.[0]?.audio?.[0]?.audioContent ?? '').trim();
    if (!audioBase64) return null;
    return { audioBase64, mimeType: 'audio/wav', provider: 'bhashini' };
  } catch (e) {
    console.warn('[speech] Bhashini TTS failed:', (e as Error).message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
