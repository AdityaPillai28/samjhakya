// Discharge handover summary: what the family still has not understood, what the nurse should do before
// the patient goes home, and a short message for the family in their language.
// Written by the LLM when one is configured, otherwise by fixed rules. Server-side only: the key never
// reaches the browser. The patient's and caregiver's names and phone numbers are never sent to the LLM.
import { patientRisk } from '../src/shared/risk';
import type { DbState, Lang } from '../src/shared/types';
import { aiEnabled, llm } from './aiGrader';

export interface Handover {
  headline: string;
  gaps: string[];
  actions: string[];
  family_message: string;
  ready: boolean;
  source: 'ai' | 'rule';
  model?: string;
  generated_at: string;
}

interface ItemFact {
  instruction: string;
  critical: boolean;
  result: 'understood' | 'partly' | 'wrong' | 'not asked';
  missing: string[];
  tries: number;
}

export interface HandoverFacts {
  condition: string;
  age: number;
  caregiver_relation: string;
  language: Lang;
  items: ItemFact[];
  open_alerts: { kind: string; reason: string }[];
  risk: { tier: string; score: number; factors: string[] };
  ready: boolean;
}

const LANG_NAME: Record<Lang, string> = { hi: 'Hindi written in Roman script', kn: 'Kannada in Kannada script', en: 'simple English' };
const TIMEOUT_MS = 8000;

export function handoverFacts(state: DbState, patientId: string, nowMs = Date.now()): HandoverFacts | null {
  const p = state.patients.find((x) => x.id === patientId);
  if (!p) return null;
  const mine = <T extends { patient_id: string }>(xs: T[]) => xs.filter((x) => x.patient_id === p.id);
  const instructions = mine(state.instructions);
  const attempts = mine(state.attempts);
  const alerts = mine(state.alerts);
  const items: ItemFact[] = instructions
    .filter((i) => i.stage === 'discharge')
    .sort((a, b) => a.position - b.position)
    .map((i) => {
      const tries = attempts.filter((a) => a.instruction_id === i.id && a.session_kind === 'discharge').sort((a, b) => a.created_at.localeCompare(b.created_at));
      const last = tries[tries.length - 1];
      return { instruction: i.text, critical: i.critical, result: last ? last.verdict : 'not asked', missing: last?.missing ?? [], tries: tries.length };
    });
  const open = alerts.filter((a) => !a.resolved);
  const risk = patientRisk({ patient: p, items: instructions, attempts, alerts, doses: mine(state.doses), questions: mine(state.questions), nowMs });
  const critical = items.filter((x) => x.critical);
  const ready = critical.length > 0 && critical.every((x) => x.result === 'understood') && !open.some((a) => a.kind === 'red_flag');
  return {
    condition: p.condition,
    age: p.age,
    caregiver_relation: p.caregiver_relation,
    language: p.language,
    items,
    open_alerts: open.map((a) => ({ kind: a.kind, reason: a.reason })),
    risk: { tier: risk.tier, score: risk.score, factors: risk.factors.map((f) => f.label) },
    ready,
  };
}

const FAMILY_MSG: Record<Lang, { ready: string; gaps: string }> = {
  hi: {
    ready: 'Aapne saari zaroori baatein sahi samjhi hain. Dawai roz samay par dein, aur seene mein dard ya saans phoolne par turant 108 par call karein.',
    gaps: 'Ghar jaane se pehle nurse kuch zaroori baatein aapko dobara samjhayengi. Koi bhi sawaal ho to zaroor poochhiye.',
  },
  kn: {
    ready: 'ನೀವು ಎಲ್ಲಾ ಮುಖ್ಯ ವಿಷಯಗಳನ್ನು ಸರಿಯಾಗಿ ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೀರಿ. ಔಷಧವನ್ನು ಪ್ರತಿದಿನ ಸಮಯಕ್ಕೆ ಕೊಡಿ, ಎದೆ ನೋವು ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಆದರೆ ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡಿ.',
    gaps: 'ಮನೆಗೆ ಹೋಗುವ ಮೊದಲು ನರ್ಸ್ ಕೆಲವು ಮುಖ್ಯ ವಿಷಯಗಳನ್ನು ಮತ್ತೆ ವಿವರಿಸುತ್ತಾರೆ. ಯಾವುದೇ ಪ್ರಶ್ನೆ ಇದ್ದರೆ ದಯವಿಟ್ಟು ಕೇಳಿ.',
  },
  en: {
    ready: 'You have understood all the important points. Give the medicines on time every day, and call 108 at once for chest pain or breathlessness.',
    gaps: 'Before you go home, the nurse will explain a few important points again. Please ask any question you have.',
  },
};

/** Deterministic summary: used when no LLM is configured or it fails. */
export function ruleHandover(f: HandoverFacts, nowIso = new Date().toISOString()): Handover {
  const notOk = f.items.filter((x) => x.result !== 'understood');
  const critGaps = notOk.filter((x) => x.critical);
  const gaps = [
    ...critGaps.map((x) => gapLine(x)),
    ...notOk.filter((x) => !x.critical).map((x) => gapLine(x)),
    ...f.open_alerts.map((a) => `Open ${a.kind.replace('_', ' ')} alert: ${a.reason}`),
  ].slice(0, 6);
  const actions: string[] = [];
  if (f.open_alerts.some((a) => a.kind === 'red_flag')) actions.push('Review the red-flag alert with the doctor before discharge.');
  if (critGaps.length) actions.push(`Re-explain ${critGaps.length} critical instruction${critGaps.length > 1 ? 's' : ''} and repeat the teach-back.`);
  if (notOk.some((x) => !x.critical)) actions.push('Go over the remaining instructions with the family.');
  if (f.risk.tier === 'high') actions.push('High readmission risk: book the day-3 follow-up call.');
  if (!actions.length) actions.push('Confirm the day-3 follow-up call and hand over the written plan.');
  const headline = f.ready
    ? `Family ready: all critical instructions explained back correctly. Readmission risk ${f.risk.tier}.`
    : `Not ready for discharge: ${critGaps.length} critical instruction${critGaps.length === 1 ? '' : 's'} not yet understood${f.open_alerts.length ? `, ${f.open_alerts.length} open alert${f.open_alerts.length > 1 ? 's' : ''}` : ''}.`;
  return { headline, gaps, actions: actions.slice(0, 4), family_message: FAMILY_MSG[f.language][f.ready ? 'ready' : 'gaps'], ready: f.ready, source: 'rule', generated_at: nowIso };
}

function gapLine(x: ItemFact): string {
  const what = x.instruction.length > 90 ? `${x.instruction.slice(0, 87)}…` : x.instruction;
  if (x.result === 'not asked') return `${x.critical ? 'Critical, not checked yet' : 'Not checked yet'}: ${what}`;
  return `${x.critical ? 'Critical, ' : ''}${x.result === 'wrong' ? 'misunderstood' : 'partly understood'}: ${what}${x.missing.length ? ` (missing: ${x.missing.join(', ')})` : ''}`;
}

const SYSTEM = `You write a short discharge handover note for a ward nurse in an Indian hospital.
You get the results of a "teach-back": the family caregiver explained each discharge instruction back, and each was graded.
Use ONLY the facts given. Do not invent medicines, doses, results or diagnoses. Do not give new medical advice.
Return ONLY JSON:
{"headline": "<one sentence: is the family ready for discharge, and the main reason>",
 "gaps": ["<what the family has not understood or not been asked, most dangerous first; at most 5; empty if none>"],
 "actions": ["<concrete things the nurse should do before discharge; at most 4>"],
 "family_message": "<2 short, warm sentences to read to the caregiver, in the language requested; mention only what to focus on, no new advice>"}`;

/** Handover via the LLM, falling back to the rule summary. */
export async function writeHandover(f: HandoverFacts): Promise<Handover> {
  const fallback = ruleHandover(f);
  if (!aiEnabled) return fallback;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
      body: JSON.stringify({
        model: llm.model,
        temperature: 0.2,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `Write family_message in ${LANG_NAME[f.language]}.\nFacts:\n${JSON.stringify({ ...f, language: undefined })}` },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.warn(`[ai] HTTP ${res.status} from handover — using rule summary`);
      return fallback;
    }
    const json: any = await res.json();
    const raw = String(json?.choices?.[0]?.message?.content ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
    const o = JSON.parse(raw);
    const list = (v: unknown, n: number) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.trim()).map((s: string) => s.trim().slice(0, 300)).slice(0, n) : null);
    const headline = typeof o.headline === 'string' && o.headline.trim() ? o.headline.trim().slice(0, 300) : null;
    const gaps = list(o.gaps, 5);
    const actions = list(o.actions, 4);
    const family = typeof o.family_message === 'string' && o.family_message.trim() ? o.family_message.trim().slice(0, 600) : null;
    if (!headline || !gaps || !actions?.length || !family) return fallback;
    return { headline, gaps, actions, family_message: family, ready: f.ready, source: 'ai', model: llm.model, generated_at: fallback.generated_at };
  } catch (e) {
    const msg = (e as Error).name === 'AbortError' ? `timeout after ${TIMEOUT_MS}ms` : (e as Error).message;
    console.warn(`[ai] handover unavailable (${msg}) — using rule summary`);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
