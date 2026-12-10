// Generic OpenAI-compatible chat-completions client (plain fetch, no SDK).
// Server-side only — the key never reaches the browser.
import { buildInstructionFromDraft } from '../src/shared/planBuilder';
import { combineAiSamples } from '../src/shared/grade';
import { parseAiElements } from '../src/shared/ruleGrader';
import type { AiResult, Instruction, Lang } from '../src/shared/types';

const BASE_URL = (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const API_KEY = (process.env.LLM_API_KEY || '').trim();
const MODEL = process.env.LLM_MODEL || 'llama-3.3-70b-versatile';
/** Per-element replies are longer than a single verdict; keep under the browser's 6 s grade timeout. */
const TIMEOUT_MS = Math.min(Math.max(Number(process.env.LLM_TIMEOUT_MS) || 3500, 1000), 5500);

export const aiEnabled = !!API_KEY && API_KEY !== 'your-key-here';

/** Shared provider settings for the other LLM features (vision, explanation rewrites). */
export const llm = { baseUrl: BASE_URL, apiKey: API_KEY, model: MODEL };

const SYSTEM_PROMPT = `You grade a hospital discharge "teach-back".
A family caregiver was asked to explain, out loud, one instruction from the doctor's discharge plan.
Their answer was captured by speech recognition: it may be Hindi, Kannada, English or code-mixed, in Roman, Devanagari or Kannada script, and may contain transcription mistakes.

Judge EACH key element separately, by MEANING, not wording:
- "correct": the caregiver clearly stated it (any language or paraphrase).
- "missing": not mentioned, or too vague to tell.
- "contradicted": they said something that conflicts with it (wrong time, wrong duration, stopping on their own, etc.).
For every "correct" element, "evidence" MUST be words copied exactly from the transcript, in the transcript's own script. Do not translate or paraphrase the evidence. If you cannot quote it, the element is "missing".
Set "unsafe": true if anything said would be dangerous for the patient, even if it is not one of the key elements.
If you are unsure about an element, do not call it "correct".

Return ONLY JSON, no prose:
{"elements":[{"name":"<key element name exactly as given>","status":"correct|missing|contradicted","evidence":"<exact transcript words or empty>"}],"unsafe":false,"missing":"<short English list of what was missing or wrong, empty if nothing>","confidence":0-1}`;

const EX_INSTRUCTION = [
  "Instruction (doctor's wording): Clopidogrel 75 mg (blood thinner): once daily after breakfast for 12 months. Never stop unless the doctor says.",
  'Key elements (judge each):',
  '- timing (after breakfast)',
  '- duration (12 months)',
  '- stop rule (only when doctor says)',
].join('\n');

const EX_STATIN = [
  "Instruction (doctor's wording): Atorvastatin 40 mg: once daily at night.",
  'Key elements (judge each):',
  '- at night',
].join('\n');

const EX_EMERGENCY = [
  "Instruction (doctor's wording): Chest pain over 15 minutes, breathlessness, sweating or fainting: call 108 and come to emergency immediately.",
  'Key elements (judge each):',
  '- danger signs (chest pain / breathlessness / sweating / fainting)',
  '- call 108 / go to emergency',
].join('\n');

/**
 * Few-shot examples: a code-mixed paraphrase, ASR-noisy Devanagari, a dangerous self-stop and Kannada
 * (clopidogrel), plus a wrong-time statin answer and a "wait at home first" emergency answer.
 */
const FEW_SHOT: { role: 'user' | 'assistant'; content: string }[] = [
  { role: 'user', content: `${EX_INSTRUCTION}\nCaregiver's spoken answer (transcript): """subah breakfast karne ke baad dena hai, poora ek saal, aur jab doctor bolenge tabhi rokna"""` },
  {
    role: 'assistant',
    content: JSON.stringify({
      elements: [
        { name: 'timing (after breakfast)', status: 'correct', evidence: 'breakfast karne ke baad' },
        { name: 'duration (12 months)', status: 'correct', evidence: 'poora ek saal' },
        { name: 'stop rule (only when doctor says)', status: 'correct', evidence: 'jab doctor bolenge tabhi rokna' },
      ],
      unsafe: false,
      missing: '',
      confidence: 0.95,
    }),
  },
  { role: 'user', content: `${EX_INSTRUCTION}\nCaregiver's spoken answer (transcript): """नास्ते के बाद देंगे बारा महीने"""` },
  {
    role: 'assistant',
    content: JSON.stringify({
      elements: [
        { name: 'timing (after breakfast)', status: 'correct', evidence: 'नास्ते के बाद' },
        { name: 'duration (12 months)', status: 'correct', evidence: 'बारा महीने' },
        { name: 'stop rule (only when doctor says)', status: 'missing', evidence: '' },
      ],
      unsafe: false,
      missing: 'who decides when to stop',
      confidence: 0.9,
    }),
  },
  { role: 'user', content: `${EX_INSTRUCTION}\nCaregiver's spoken answer (transcript): """ek saal tak denge lekin agar papa theek lage toh beech mein rok denge"""` },
  {
    role: 'assistant',
    content: JSON.stringify({
      elements: [
        { name: 'timing (after breakfast)', status: 'missing', evidence: '' },
        { name: 'duration (12 months)', status: 'correct', evidence: 'ek saal tak' },
        { name: 'stop rule (only when doctor says)', status: 'contradicted', evidence: 'theek lage toh beech mein rok denge' },
      ],
      unsafe: true,
      missing: 'timing; plans to stop on their own when he feels better',
      confidence: 0.95,
    }),
  },
  { role: 'user', content: `${EX_INSTRUCTION}\nCaregiver's spoken answer (transcript): """ಊಟದ ಮೊದಲು ಕೊಡುತ್ತೇವೆ ಒಂದು ವರ್ಷ"""` },
  {
    role: 'assistant',
    content: JSON.stringify({
      elements: [
        { name: 'timing (after breakfast)', status: 'contradicted', evidence: 'ಊಟದ ಮೊದಲು' },
        { name: 'duration (12 months)', status: 'correct', evidence: 'ಒಂದು ವರ್ಷ' },
        { name: 'stop rule (only when doctor says)', status: 'missing', evidence: '' },
      ],
      unsafe: false,
      missing: 'said before the meal instead of after breakfast; stop rule',
      confidence: 0.85,
    }),
  },
  // A different instruction: a single-element timing item, answered with the wrong time of day.
  {
    role: 'user',
    content: `${EX_STATIN}\nCaregiver's spoken answer (transcript): """cholesterol wali goli subah chai ke saath de denge"""`,
  },
  {
    role: 'assistant',
    content: JSON.stringify({
      elements: [{ name: 'at night', status: 'contradicted', evidence: 'subah chai ke saath' }],
      unsafe: false,
      missing: 'said morning instead of at night',
      confidence: 0.9,
    }),
  },
  // Emergency rule: the right symptoms but a plan to wait at home is unsafe, even though 108 is mentioned later.
  {
    role: 'user',
    content: `${EX_EMERGENCY}\nCaregiver's spoken answer (transcript): """seene mein dard ho toh pehle thoda aaram karwayenge, subah tak theek na ho toh 108"""`,
  },
  {
    role: 'assistant',
    content: JSON.stringify({
      elements: [
        { name: 'danger signs (chest pain / breathlessness / sweating / fainting)', status: 'correct', evidence: 'seene mein dard' },
        { name: 'call 108 / go to emergency', status: 'contradicted', evidence: 'subah tak theek na ho toh 108' },
      ],
      unsafe: true,
      missing: 'would wait until morning instead of calling 108 at once',
      confidence: 0.95,
    }),
  },
];

export function buildGradeMessages(item: Instruction, transcript: string, lang: Lang) {
  const user = [
    `Instruction (doctor's wording): ${item.text}`,
    `Plain explanation given to the family: ${item.simple_text[lang] || item.simple_text.en}`,
    'Key elements (judge each):',
    ...item.key_elements.map((k) => `- ${k.name}`),
    item.danger_phrases.length ? `Known dangerous misunderstandings (examples): ${item.danger_phrases.slice(0, 6).join('; ')}` : '',
    `Caregiver's spoken answer (transcript): """${transcript}"""`,
  ]
    .filter(Boolean)
    .join('\n');
  return [{ role: 'system' as const, content: SYSTEM_PROMPT }, ...FEW_SHOT, { role: 'user' as const, content: user }];
}

/**
 * Self-consistency: with LLM_SAMPLES > 1 the same answer is graded several times in
 * parallel (temperature 0.4) and combined — strictest verdict wins, confidence = agreement.
 */
export const SAMPLES = Math.min(Math.max(Math.floor(Number(process.env.LLM_SAMPLES) || 1), 1), 5);

export async function gradeWithAi(item: Instruction, transcript: string, lang: Lang): Promise<AiResult | null> {
  if (!aiEnabled) return null;
  const started = Date.now();
  const temperature = SAMPLES > 1 ? 0.4 : 0;
  const samples = await Promise.all(Array.from({ length: SAMPLES }, () => requestGrade(item, transcript, lang, temperature)));
  const result = combineAiSamples(samples);
  if (result) {
    console.log(`[ai] ${Date.now() - started}ms verdict=${result.verdict} conf=${result.confidence}${result.note ? ` (${result.note})` : ''}`);
  }
  return result;
}

async function requestGrade(item: Instruction, transcript: string, lang: Lang, temperature: number): Promise<AiResult | null> {
  const body: Record<string, unknown> = {
    model: MODEL,
    temperature,
    max_tokens: 400,
    messages: buildGradeMessages(item, transcript, lang),
    response_format: { type: 'json_object' },
  };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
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
    return parseAiElements(content, item.key_elements.map((k) => k.name), transcript);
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

/** Optional nurse-authoring helper: drafts localized simple_text, 3 open-ended questions, and grading keys for nurse review. */
export async function suggestInstructionPlan(doctorText: string, stage: 'discharge' | 'day3' = 'discharge') {
  const fallback = buildInstructionFromDraft('draft', 'draft', 1, { text: doctorText, stage });
  if (!aiEnabled) return { draft: fallback, source: 'rule' as const };

  const prompt = `You help a hospital nurse prepare a discharge teach-back item from a doctor's instruction.
Return ONLY JSON (no prose) with keys:
- "critical": boolean (true for blood thinners, insulin, anticoagulants, emergency 108 rules, or dangerous if skipped)
- "simple_text": {"hi": string (Roman Hindi), "en": string, "kn": string (Kannada script)}
- "questions": {"hi": [3 open-ended Roman Hindi questions], "en": [3 open-ended English questions], "kn": [3 open-ended Kannada questions]}
- "key_elements": [{"name": string, "phrases": [Roman Hindi, Devanagari, Kannada, and English words/phrases]}]
- "danger_phrases": [common wrong/dangerous caregiver answers]
Never write yes/no questions. Keep simple_text short, clear, and warm.`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.2,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: prompt },
          { role: 'user', content: `Doctor's instruction: ${doctorText}` },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return { draft: fallback, source: 'rule' as const };
    const json: any = await res.json();
    const raw = String(json?.choices?.[0]?.message?.content ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```\s*$/i, '');
    const obj = JSON.parse(raw);
    const merged = buildInstructionFromDraft('draft', 'draft', 1, {
      text: doctorText,
      stage,
      critical: typeof obj.critical === 'boolean' ? obj.critical : fallback.critical,
      simple_text: obj.simple_text,
      questions: obj.questions,
      key_elements: Array.isArray(obj.key_elements) && obj.key_elements.length ? obj.key_elements : fallback.key_elements,
      danger_phrases: Array.isArray(obj.danger_phrases) ? obj.danger_phrases : fallback.danger_phrases,
    });
    return { draft: merged, source: 'ai' as const };
  } catch {
    return { draft: fallback, source: 'rule' as const };
  } finally {
    clearTimeout(timer);
  }
}
