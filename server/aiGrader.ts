// Generic OpenAI-compatible chat-completions client (plain fetch, no SDK).
// Server-side only — the key never reaches the browser.
import { parseAiVerdict } from '../src/shared/ruleGrader';
import type { AiResult, Instruction, Lang } from '../src/shared/types';

const BASE_URL = (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const API_KEY = (process.env.LLM_API_KEY || '').trim();
const MODEL = process.env.LLM_MODEL || 'llama-3.3-70b-versatile';
const TIMEOUT_MS = 2500;

export const aiEnabled = !!API_KEY && API_KEY !== 'your-key-here';

const SYSTEM_PROMPT = `You grade a hospital discharge "teach-back".
A family caregiver was asked to explain, out loud, one instruction from the doctor's discharge plan.
Their answer was captured by speech recognition: it may be Hindi, Kannada, English or code-mixed, in Roman, Devanagari or Kannada script, and may contain transcription mistakes.
Compare the caregiver's answer with the instruction and its key elements.
Judge MEANING, not wording. Mark "understood" only if EVERY key element is correct. If some are right and some are missing, say "partly".
If anything they said is unsafe or contradicts the instruction, or if you are unsure, say "wrong".
Return ONLY JSON, no prose: {"verdict":"understood|partly|wrong","missing":string,"confidence":0-1}
"missing" = short English list of what was missing or wrong ("" if nothing).`;

export async function gradeWithAi(item: Instruction, transcript: string, lang: Lang): Promise<AiResult | null> {
  if (!aiEnabled) return null;
  const user = [
    `Instruction (doctor's wording): ${item.text}`,
    `Plain explanation given to the family: ${item.simple_text[lang] || item.simple_text.en}`,
    `Key elements that must all be correct: ${item.key_elements.map((k) => k.name).join('; ')}`,
    item.danger_phrases.length ? `Known dangerous misunderstandings (examples): ${item.danger_phrases.slice(0, 6).join('; ')}` : '',
    `Caregiver's spoken answer (transcript): """${transcript}"""`,
  ]
    .filter(Boolean)
    .join('\n');

  const body: Record<string, unknown> = {
    model: MODEL,
    temperature: 0,
    max_tokens: 150,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: user },
    ],
    response_format: { type: 'json_object' },
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[ai] HTTP ${res.status} from grader — using rule verdict alone`);
      return null;
    }
    const json: any = await res.json();
    const content: string = json?.choices?.[0]?.message?.content ?? '';
    const parsed = parseAiVerdict(content);
    console.log(`[ai] ${Date.now() - started}ms verdict=${parsed.verdict} conf=${parsed.confidence}${parsed.forced ? ` (${parsed.note})` : ''}`);
    return parsed;
  } catch (e) {
    const msg = (e as Error).name === 'AbortError' ? `timeout after ${TIMEOUT_MS}ms` : (e as Error).message;
    console.warn(`[ai] unavailable (${msg}) — using rule verdict alone`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** On start, check once that LLM_MODEL exists at the provider. */
export async function checkModelOnStartup() {
  if (!aiEnabled) {
    console.log('[ai] LLM_API_KEY not set — AI grader OFF, rule grader only');
    return;
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`${BASE_URL}/models`, { headers: { authorization: `Bearer ${API_KEY}` }, signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) {
      console.warn(`[ai] WARNING: GET ${BASE_URL}/models returned HTTP ${res.status} — check LLM_API_KEY / LLM_BASE_URL`);
      return;
    }
    const json: any = await res.json();
    const ids: string[] = (json?.data ?? []).map((m: any) => String(m.id).replace(/^models\//, ''));
    if (!ids.includes(MODEL.replace(/^models\//, ''))) {
      console.warn(`[ai] WARNING: LLM_MODEL "${MODEL}" not in provider's model list (${ids.slice(0, 8).join(', ')}…)`);
    } else {
      console.log(`[ai] AI grader ON — model ${MODEL}`);
    }
  } catch (e) {
    console.warn('[ai] WARNING: could not list models:', (e as Error).message);
  }
}
