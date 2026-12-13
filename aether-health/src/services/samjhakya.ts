// Connection to SamjhaKya, the voice teach-back service for cardiac discharge.
// SamjhaKya's server is the source of truth for teach-back: this module streams its state
// (Server-Sent Events on /api/events) and calls its API for the few things Aether starts.
import { create } from 'zustand';
import type { Alert as SkAlert, Attempt, DbState, Instruction, Lang, LiveCallView, Patient as SkPatient, SessionKind, Verdict } from '@sk/types';
import { patientRisk, type RiskResult } from '@sk/risk';
import type { Patient } from '@/types';

const API = `${(import.meta.env.VITE_SAMJHAKYA_API_URL as string | undefined) ?? ''}/api`;
/** Where SamjhaKya's own screens live: same origin in production, its dev server in development. */
export const SK_APP_URL = (import.meta.env.VITE_SAMJHAKYA_APP_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://localhost:5173' : '');
export const skUrl = (path: string) => `${SK_APP_URL}${path}`;

const TOKEN_KEY = 'aether.samjhakyaToken';
const readToken = () => {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
const writeToken = (t: string | null) => {
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, t);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage blocked: the token lives until reload */
  }
};

export type SkConnection = 'connecting' | 'online' | 'offline';

interface SkStore {
  conn: SkConnection;
  state: DbState | null;
  calls: LiveCallView[];
  lastSync: string | null;
  token: string | null;
  /** Sign-in dialog; the action waiting for it runs after a successful sign-in. */
  signInOpen: boolean;
  pending: (() => void) | null;
}

export const useSk = create<SkStore>(() => ({
  conn: 'connecting',
  state: null,
  calls: [],
  lastSync: null,
  token: readToken(),
  signInOpen: false,
  pending: null,
}));

// ---------- live stream ----------
let source: EventSource | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;

export function connectSamjhaKya() {
  if (source || typeof EventSource === 'undefined') return;
  if (retry) clearTimeout(retry);
  retry = null;
  if (useSk.getState().conn !== 'online') useSk.setState({ conn: 'connecting' });
  // Signed-out screens get masked numbers; the token (headers are impossible here) unlocks full data.
  const token = useSk.getState().token;
  const es = new EventSource(`${API}/events${token ? `?token=${encodeURIComponent(token)}` : ''}`);
  source = es;
  es.addEventListener('state', (e) => {
    try {
      useSk.setState({ state: JSON.parse((e as MessageEvent).data), conn: 'online', lastSync: new Date().toISOString() });
    } catch {
      /* ignore a malformed frame */
    }
  });
  es.addEventListener('ivr', (e) => {
    try {
      useSk.setState({ calls: JSON.parse((e as MessageEvent).data) });
    } catch {
      /* ignore */
    }
  });
  es.onerror = () => {
    useSk.setState({ conn: 'offline' });
    // A refused connection closes the stream for good; reopen it ourselves.
    if (es.readyState === EventSource.CLOSED) {
      es.close();
      source = null;
      retry = setTimeout(connectSamjhaKya, 5000);
    }
  };
}

export function reconnectSamjhaKya() {
  source?.close();
  source = null;
  useSk.setState({ conn: 'connecting' });
  connectSamjhaKya();
}

// ---------- nurse sign-in ----------
export async function signIn(pin: string): Promise<void> {
  const res = await fetch(`${API}/pin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin }) }).catch(() => null);
  if (!res) throw new Error('SamjhaKya server is not reachable.');
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.ok) throw new Error(body.error || 'Wrong PIN.');
  writeToken(body.token);
  const pending = useSk.getState().pending;
  useSk.setState({ token: body.token, signInOpen: false, pending: null });
  reconnectSamjhaKya();
  pending?.();
}

export function signOut() {
  writeToken(null);
  useSk.setState({ token: null });
  reconnectSamjhaKya();
}

/** Runs fn now if signed in to SamjhaKya, otherwise after the nurse enters the PIN. */
export function withNurseSignIn(fn: () => void) {
  if (useSk.getState().token) fn();
  else useSk.setState({ signInOpen: true, pending: fn });
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const token = useSk.getState().token;
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body ?? {}),
  }).catch(() => null);
  if (!res) throw new Error('SamjhaKya server is not reachable.');
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    signOut();
    throw new Error('SamjhaKya sign-in expired. Enter the nurse PIN again.');
  }
  if (!res.ok) throw new Error(data.error || `SamjhaKya returned ${res.status}.`);
  return data as T;
}

// ---------- actions ----------
export interface EnrolInput {
  caregiver: string;
  caregiver_relation: string;
  phone: string;
  language: Lang;
}

/** Creates the patient in SamjhaKya with the standard cardiac plan; Aether's id becomes the MRN that links them. */
export function enrolPatient(p: Patient, input: EnrolInput) {
  return call<SkPatient>('/patients', {
    name: p.name,
    age: p.age,
    condition: p.primaryDiagnosis,
    ...input,
    discharge_date: new Date().toISOString().slice(0, 10),
    ehr_mrn: p.id,
    planMode: 'template',
  });
}

export type CallResult = { mode: 'simulated'; callUrl: string; message: string } | { mode?: 'twilio'; id?: string };

export function startCall(skId: string, kind: SessionKind) {
  return call<CallResult>('/ivr/call', { patientId: skId, kind });
}

export function acknowledgeAlert(id: string) {
  return call<{ ok: true }>(`/alerts/${encodeURIComponent(id)}/ack`);
}

/** Discharge handover summary, written by SamjhaKya's AI (Gemini) or, without one, by fixed rules. */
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

export function fetchHandover(skId: string, refresh = false) {
  return call<Handover>(`/patients/${encodeURIComponent(skId)}/handover`, { refresh });
}

// ---------- reading the state ----------
export function findSkPatient(state: DbState | null, p: Pick<Patient, 'id' | 'samjhakyaId'>): SkPatient | undefined {
  if (!state) return undefined;
  return state.patients.find((x) => (p.samjhakyaId && x.id === p.samjhakyaId) || x.ehr_mrn === p.id);
}

export interface InstructionResult {
  item: Instruction;
  latest?: Attempt;
  attempts: number;
}

export interface TeachBack {
  sk: SkPatient;
  items: InstructionResult[];
  understood: number;
  total: number;
  criticalTotal: number;
  criticalNotUnderstood: InstructionResult[];
  /** Critical items never asked yet. */
  criticalNotAsked: number;
  openAlerts: SkAlert[];
  risk: RiskResult;
  ready: boolean;
}

export function teachBackFor(state: DbState, sk: SkPatient, nowMs = Date.now()): TeachBack {
  const mine = <T extends { patient_id: string }>(xs: T[]) => xs.filter((x) => x.patient_id === sk.id);
  const instructions = mine(state.instructions);
  const attempts = mine(state.attempts);
  const alerts = mine(state.alerts);
  const items = instructions
    .filter((i) => i.stage === 'discharge')
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      const tries = attempts.filter((a) => a.instruction_id === item.id && a.session_kind === 'discharge').sort((a, b) => a.created_at.localeCompare(b.created_at));
      return { item, latest: tries[tries.length - 1], attempts: tries.length };
    });
  const critical = items.filter((x) => x.item.critical);
  const criticalNotUnderstood = critical.filter((x) => x.latest && x.latest.verdict !== 'understood');
  const criticalNotAsked = critical.filter((x) => !x.latest).length;
  const openAlerts = alerts.filter((a) => !a.resolved);
  const risk = patientRisk({ patient: sk, items: instructions, attempts, alerts, doses: mine(state.doses), questions: mine(state.questions), nowMs });
  return {
    sk,
    items,
    understood: items.filter((x) => x.latest?.verdict === 'understood').length,
    total: items.length,
    criticalTotal: critical.length,
    criticalNotUnderstood,
    criticalNotAsked,
    openAlerts,
    risk,
    ready: critical.length > 0 && criticalNotUnderstood.length === 0 && criticalNotAsked === 0 && !openAlerts.some((a) => a.kind === 'red_flag'),
  };
}

/** Teach-back for one Aether patient, live. undefined while offline or not enrolled. */
export function useTeachBack(p: Pick<Patient, 'id' | 'samjhakyaId'> | undefined): { conn: SkConnection; linked: boolean; tb?: TeachBack } {
  const conn = useSk((s) => s.conn);
  const state = useSk((s) => s.state);
  const sk = p ? findSkPatient(state, p) : undefined;
  return { conn, linked: !!sk, tb: state && sk ? teachBackFor(state, sk) : undefined };
}

/** One line for confirm dialogs: what teach-back says about sending this patient home. */
export function dischargeNote(conn: SkConnection, tb: TeachBack | undefined, enrolled: boolean): string {
  if (!tb) return enrolled || conn !== 'online' ? ' Teach-back status is unavailable: SamjhaKya is offline.' : ' This patient’s family has not done a SamjhaKya teach-back.';
  if (tb.ready) return ` SamjhaKya: the family explained all ${tb.criticalTotal} critical instructions back correctly.`;
  const gaps = tb.criticalNotUnderstood.length + tb.criticalNotAsked;
  return ` Warning: SamjhaKya teach-back is not complete. ${gaps} of ${tb.criticalTotal} critical instructions are not yet checked or understood by the family.`;
}

export const VERDICT_LABEL: Record<Verdict, string> = { understood: 'Understood', partly: 'Partly', wrong: 'Not understood' };
export const LANG_LABEL: Record<Lang, string> = { hi: 'Hindi', kn: 'Kannada', en: 'English' };
