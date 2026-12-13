import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Alert, ApprovedAnswer, ConsentRecord, Attempt, DoseLog, DoseSlot, DbState, GradeResult, Instruction, Lang, LiveCallView, OutOfPlanQuestion, Patient, SessionKind, Verdict } from './shared/types';
import type { ImportedEhrRecord } from './shared/ehrImport';
import type { CareCase, CaseOwner, ConfirmResult } from './shared/cases/types';
import type { PlanVersion } from './shared/rulebook/types';
import { gradeLocally } from './shared/grade';

// ---------- nurse sign-in token (PIN → signed bearer token, kept for this browser tab) ----------
const TOKEN_KEY = 'samjhakya.nurseToken';
const AUTH_EVENT = 'samjhakya:nurse-auth';

export const nurseToken = {
  get: (): string | null => {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) sessionStorage.setItem(TOKEN_KEY, t);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage blocked: token lives only until reload */
    }
    window.dispatchEvent(new Event(AUTH_EVENT));
  },
};

/** true while this tab holds a nurse token; flips to false when the server rejects it. */
export function useNurseSignedIn(): boolean {
  const [signedIn, setSignedIn] = useState(() => !!nurseToken.get());
  useEffect(() => {
    const on = () => setSignedIn(!!nurseToken.get());
    window.addEventListener(AUTH_EVENT, on);
    return () => window.removeEventListener(AUTH_EVENT, on);
  }, []);
  return signedIn;
}

// ---------- a family's private link: /home/:id?k=… is remembered on the phone that opened it ----------
const LINK_KEY = 'samjhakya.familyLinks';
let linkNow = '';
export function familyLinks(): string {
  const k = new URLSearchParams(location.search).get('k');
  try {
    linkNow ||= localStorage.getItem(LINK_KEY) ?? '';
    if (k) linkNow = [k, ...linkNow.split(',').filter((x) => x && x.split('.')[1] !== k.split('.')[1])].slice(0, 5).join(',');
    if (k) localStorage.setItem(LINK_KEY, linkNow);
  } catch {
    linkNow ||= k ?? ''; // storage blocked: the link works until this tab closes
  }
  // keep the key out of the address bar, screenshots and shared URLs
  if (k) history.replaceState(history.state, '', location.pathname);
  return linkNow;
}

export function authHeaders(): Record<string, string> {
  const t = nurseToken.get();
  const f = familyLinks();
  return { ...(t ? { authorization: `Bearer ${t}` } : {}), ...(f ? { 'x-family-link': f } : {}) };
}

async function request<T = unknown>(url: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...authHeaders() },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) nurseToken.set(null);
  if (!res.ok) {
    let msg = `${url} → HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err?.error) msg = err.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

const post = <T = unknown>(url: string, body?: unknown) => request<T>(url, 'POST', body ?? {});
const patch = <T = unknown>(url: string, body: unknown) => request<T>(url, 'PATCH', body);
const del = <T = unknown>(url: string) => request<T>(url, 'DELETE');
const get = <T = unknown>(url: string) => request<T>(url, 'GET');

export const api = {
  health: async (): Promise<{
    ok: boolean;
    aiGrader: 'on' | 'off';
    speechProvider?: 'sarvam' | 'bhashini' | 'webspeech';
    ivrEnabled?: boolean;
    signing?: 'on' | 'off';
  }> => (await fetch('/api/health')).json(),
  state: () => get<DbState>('/api/state'),
  setSession: (patientId: string, kind: SessionKind | null) => post(`/api/patients/${patientId}/session`, { kind }),
  attempt: (a: Omit<Attempt, 'id' | 'created_at'>) => post<Attempt>('/api/attempts', a),
  alert: (a: Omit<Alert, 'id' | 'created_at' | 'resolved'>) => post<Alert>('/api/alerts', a),
  resolveAlert: (id: string) => post(`/api/alerts/${id}/resolve`),
  consent: (patientId: string, transcript: string) =>
    post<{ status: 'granted' | 'refused' | 'unclear'; consent?: ConsentRecord }>(`/api/patients/${patientId}/consent`, { transcript }),
  ackAlert: (id: string) => post(`/api/alerts/${id}/ack`),
  ask: (b: { patient_id: string; transcript: string; lang?: Lang; session_kind?: SessionKind; instruction_id?: string }) =>
    post<{ kind: 'red_flag' | 'approved' | 'plan' | 'nurse'; reply: string; questionId: string; answerId?: string; instructionId?: string; case?: CareCase }>(
      '/api/line/ask',
      b,
    ),
  // Problem cases: the hospital takes and answers (nurse sign-in), the family explains back.
  takeCase: (id: string, owner?: CaseOwner) => post<CareCase>(`/api/cases/${id}/take`, { owner }),
  /** sayBack: names of the points the family must explain back; leave out to ask only what the answer itself says */
  answerCase: (id: string, text: string, sayBack?: string[]) => post<CareCase>(`/api/cases/${id}/answer`, { text, say_back: sayBack }),
  confirmCase: (id: string, transcript: string) => post<ConfirmResult>(`/api/cases/${id}/confirm`, { transcript }),
  confirmCaseByPhone: (id: string, familyWords: string) => post<CareCase>(`/api/cases/${id}/confirm-by-phone`, { transcript: familyWords }),
  /** Phone the family with the answer; the call asks them to explain it back and can close the case. */
  callWithAnswer: (id: string) => post<{ mode: 'twilio' | 'simulated'; sid?: string; message?: string }>(`/api/cases/${id}/call`),
  /** Points that can be ticked for this case, and the question the family will be asked. */
  caseCheck: (id: string) => get<{ points: string[]; question: string }>(`/api/cases/${id}/check`),
  answerQuestion: (id: string, b: { answer: string; keywords: string[]; scope: 'patient' | 'all'; lang?: Lang }) =>
    post<ApprovedAnswer>(`/api/questions/${id}/answer`, b),
  dose: (b: { patient_id: string; instruction_id: string; slot: DoseSlot; transcript: string; self?: boolean }) =>
    post<{ log: DoseLog; alert: Alert | null }>('/api/doses', b),
  question: (q: Omit<OutOfPlanQuestion, 'id' | 'created_at'>) => post('/api/questions', q),
  clearPatient: (id: string) => post(`/api/patients/${id}/clear`),
  reset: () => post('/api/reset'),
  /** Checks the PIN; on success the tab is signed in as nurse. Throws on lock-out (HTTP 429). */
  checkPin: async (pin: string) => {
    const r = await post<{ ok: boolean; token?: string }>('/api/pin', { pin });
    if (r.ok && r.token) nurseToken.set(r.token);
    return r.ok;
  },
  /** Opens the nurse dashboard without a PIN (unless the server sets REQUIRE_NURSE_PIN=1). */
  enterNurse: async () => {
    const r = await post<{ ok: boolean; token?: string }>('/api/nurse/enter');
    if (r.ok && r.token) nurseToken.set(r.token);
    return r.ok;
  },
  signOut: () => nurseToken.set(null),
  // Patient & nurse-authored plan CRUD + EHR import
  createPatient: (
    p: Omit<Patient, 'id' | 'status' | 'active_session' | 'discharge_date'> & { discharge_date?: string; planMode: 'template' | 'blank'; cohort?: 'field' },
  ) => post<Patient>('/api/patients', p),
  updatePatient: (id: string, p: Partial<Patient>) => patch<Patient>(`/api/patients/${id}`, p),
  deletePatient: (id: string) => del(`/api/patients/${id}`),
  // Plan versions: drafted and checked by a nurse, signed with the doctor's own PIN (server/plans.ts)
  startPlan: (patientId: string) => post<PlanVersion>(`/api/patients/${patientId}/plan`),
  savePlan: (p: PlanVersion) => request<PlanVersion>(`/api/plans/${p.id}`, 'PUT', { rev: p.rev, orders: p.orders, home_meds: p.home_meds }),
  checkPlan: (p: PlanVersion, name: string) => post<PlanVersion>(`/api/plans/${p.id}/check`, { rev: p.rev, name }),
  signPlan: (p: PlanVersion, name: string, pin: string) => post<PlanVersion>(`/api/plans/${p.id}/sign`, { rev: p.rev, name, pin }),
  withdrawPlan: (id: string, b: { name: string; pin: string; reason: string }) => post<PlanVersion>(`/api/plans/${id}/withdraw`, b),
  discardPlan: (id: string) => del(`/api/plans/${id}`),
  familyLink: (patientId: string) => post<{ path: string }>(`/api/patients/${patientId}/link`),
  previewEhr: (payload: string) => post<ImportedEhrRecord>('/api/ehr/preview', { payload }),
  importEhr: (payload: string, targetPatientId?: string) =>
    post<{ patient: Patient; plan: PlanVersion; format: string; warnings: string[] }>('/api/ehr/import', {
      payload,
      targetPatientId,
    }),
  reviewAttempt: (attemptId: string, nurseVerdict: Verdict, note: string) =>
    post<Attempt>(`/api/attempts/${attemptId}/review`, { nurseVerdict, note }),
  startIvrCall: (patientId: string, opts: { to?: string; kind?: SessionKind; consentAttested?: boolean } = {}) =>
    post<{ mode: 'twilio' | 'simulated'; callId?: string; sid?: string; status?: string; callUrl?: string; message?: string }>(
      '/api/ivr/call',
      { patientId, ...opts },
    ),
  jury: async (): Promise<{ open: boolean; until: string | null }> => (await fetch('/api/jury')).json(),
  setJuryOpen: (open: boolean) => post<{ open: boolean; until: string | null }>('/api/jury/open', { open }),
  joinJury: (lang: Lang, name: string) => post<{ id: string; name: string }>('/api/jury/join', { lang, name }),
  clearJury: () => post<{ removed: number }>('/api/jury/clear'),
  listIvrCalls: (patientId?: string) =>
    get<{ id: string; patientId: string; status: string; to: string; createdAt: string; lastTranscript?: string }[]>(
      patientId ? `/api/ivr/calls?patientId=${encodeURIComponent(patientId)}` : '/api/ivr/calls',
    ),
  /** Server grade (rule + AI). Falls back to the local rule grader if the server can't be reached. */
  grade: async (item: Instruction, transcript: string, lang: Lang, alternatives: string[] = []): Promise<GradeResult> => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch('/api/grade', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ instructionId: item.id, transcript, lang, alternatives }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as GradeResult;
    } catch {
      console.warn('[grade] server unreachable — local rule grader used');
      return gradeLocally(item, transcript, alternatives);
    } finally {
      clearTimeout(t);
    }
  },
};

// ---------- live store via Server-Sent Events ----------
export type SpeechBackend = 'sarvam' | 'bhashini' | 'webspeech' | 'unknown';

interface StoreValue {
  state: DbState | null;
  connected: boolean;
  aiGrader: 'on' | 'off' | 'unknown';
  speechProvider: SpeechBackend;
  ivrEnabled: boolean;
  /** a doctor PIN is set on this server */
  signing: boolean;
  /** Real phone calls from the last hour, streamed live (numbers masked). */
  calls: LiveCallView[];
}
const StoreCtx = createContext<StoreValue>({
  state: null,
  connected: false,
  aiGrader: 'unknown',
  speechProvider: 'unknown',
  ivrEnabled: false,
  signing: false,
  calls: [],
});

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DbState | null>(null);
  const [connected, setConnected] = useState(false);
  const [aiGrader, setAi] = useState<'on' | 'off' | 'unknown'>('unknown');
  const [speechProvider, setSpeechProvider] = useState<SpeechBackend>('unknown');
  const [ivrEnabled, setIvrEnabled] = useState(false);
  const [signing, setSigning] = useState(false);
  const [calls, setCalls] = useState<LiveCallView[]>([]);

  // Signing in or out changes what the server sends (full data vs masked), so the stream is reopened.
  const [session, setSession] = useState(() => nurseToken.get() ?? '');
  useEffect(() => {
    const on = () => setSession(nurseToken.get() ?? '');
    window.addEventListener(AUTH_EVENT, on);
    return () => window.removeEventListener(AUTH_EVENT, on);
  }, []);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setAi(h.aiGrader);
        setSpeechProvider(h.speechProvider ?? 'webspeech');
        setIvrEnabled(!!h.ivrEnabled);
        setSigning(h.signing === 'on');
      })
      .catch(() => setSpeechProvider('webspeech'));
  }, []);

  useEffect(() => {
    let es: EventSource | null = null;
    let cancelled = false;
    // A page kept for the Back button would hold its stream open, and over HTTP/1.1 a browser allows six per site.
    const leave = () => es?.close();
    const back = (e: PageTransitionEvent) => e.persisted && location.reload();
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', back);
    api.state().then((s) => !cancelled && setState(s)).catch(() => {});
    try {
      const q = new URLSearchParams({ ...(session ? { token: session } : {}), ...(familyLinks() ? { family: familyLinks() } : {}) }).toString();
      es = new EventSource(`/api/events${q ? `?${q}` : ''}`);
      es.onopen = () => setConnected(true);
      es.addEventListener('state', (ev) => {
        setConnected(true);
        try {
          setState(JSON.parse((ev as MessageEvent).data));
        } catch {
          /* ignore malformed SSE frame */
        }
      });
      es.addEventListener('ivr', (ev) => {
        try {
          setCalls(JSON.parse((ev as MessageEvent).data));
        } catch {
          /* ignore malformed SSE frame */
        }
      });
      es.onerror = () => setConnected(false);
    } catch {
      /* SSE unsupported — initial fetch still works */
    }
    return () => {
      cancelled = true;
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', back);
      es?.close();
    };
  }, [session]);

  return <StoreCtx.Provider value={{ state, connected, aiGrader, speechProvider, ivrEnabled, signing, calls }}>{children}</StoreCtx.Provider>;
}

export const useStore = () => useContext(StoreCtx);
