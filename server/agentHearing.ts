// Gemini hears the family's answer itself: the call records it (<Record>), Gemini transcribes the audio,
// and the usual engine grades that transcript. Far better than phone speech recognition on Hinglish.
// Falls back to the server speech provider (Sarvam) and then to "please say that again".
import { aiEnabled, llm } from './aiGrader';
import { transcribeSpeech } from './speechProxy';
import type { Lang } from '../src/shared/types';

const HEAR_TIMEOUT_MS = 7000;
const SCRIPT: Record<Lang, string> = {
  hi: 'Hindi words in Devanagari script',
  kn: 'Kannada words in Kannada script',
  en: 'English',
};

/** Hearing mode for phone calls: 'gemini' (record + Gemini) or 'twilio' (Twilio speech recognition). */
export const geminiHearingEnabled = aiEnabled && process.env.TWILIO_HEARING === 'gemini';

export function hearMessages(b64: string, lang: Lang, ctx: { question: string; hints: string[] }) {
  return [
    {
      role: 'user' as const,
      content: [
        {
          type: 'text',
          text: `A family member in India is answering this question on a phone call: """${ctx.question}"""
Write down exactly what they say, word for word. Write ${SCRIPT[lang]}; keep English words as they are said.${ctx.hints.length ? ` Medicine names may include: ${ctx.hints.join(', ')}.` : ''}
Do not answer the question, correct them, translate or add anything.
If there is no clear speech (silence, noise, or only the phone line), return exactly: (silence)
Return only the words.`,
        },
        { type: 'input_audio', input_audio: { data: b64, format: 'wav' } },
      ],
    },
  ];
}

/** Gemini's transcript, '' for silence, or null if Gemini could not be reached. */
export async function hearWithGemini(wav: Buffer, lang: Lang, ctx: { question: string; hints: string[] }): Promise<string | null> {
  if (!aiEnabled) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HEAR_TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
      body: JSON.stringify({ model: llm.model, temperature: 0, max_tokens: 300, messages: hearMessages(wav.toString('base64'), lang, ctx) }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[hear] Gemini HTTP ${res.status}`);
      return null;
    }
    const json: any = await res.json();
    const text = String(json?.choices?.[0]?.message?.content ?? '').trim();
    console.log(`[hear] gemini ${Date.now() - started}ms: "${text.slice(0, 100)}"`);
    return /^\(?silence\)?\.?$/i.test(text) ? '' : text.replace(/^["'“”]+|["'“”]+$/g, '');
  } catch (e) {
    console.warn(`[hear] Gemini unavailable (${(e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message})`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Gemini first, then the server speech provider. '' means nothing usable was heard. */
export async function hearAnswer(wav: Buffer, lang: Lang, ctx: { question: string; hints: string[] }): Promise<string> {
  const heard = await hearWithGemini(wav, lang, ctx);
  if (heard !== null) return heard;
  const fallback = await transcribeSpeech(wav, 'audio/wav', lang).catch(() => null);
  if (fallback) console.log(`[hear] fallback ${fallback.provider}: "${fallback.transcript.slice(0, 100)}"`);
  return fallback?.transcript.trim() ?? '';
}
