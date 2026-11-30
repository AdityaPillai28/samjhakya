import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Alert, Attempt, DbState, GradeResult, Instruction, Lang, OutOfPlanQuestion, SessionKind } from './shared/types';
import { gradeLocally } from './shared/grade';

async function post<T = unknown>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  health: async (): Promise<{ ok: boolean; aiGrader: 'on' | 'off' }> => (await fetch('/api/health')).json(),
  state: async (): Promise<DbState> => (await fetch('/api/state')).json(),
  setSession: (patientId: string, kind: SessionKind | null) => post(`/api/patients/${patientId}/session`, { kind }),
  attempt: (a: Omit<Attempt, 'id' | 'created_at'>) => post<Attempt>('/api/attempts', a),
  alert: (a: Omit<Alert, 'id' | 'created_at' | 'resolved'>) => post<Alert>('/api/alerts', a),
  resolveAlert: (id: string) => post(`/api/alerts/${id}/resolve`),
  question: (q: Omit<OutOfPlanQuestion, 'id' | 'created_at'>) => post('/api/questions', q),
  clearPatient: (id: string) => post(`/api/patients/${id}/clear`),
  reset: () => post('/api/reset'),
  checkPin: async (pin: string) => (await post<{ ok: boolean }>('/api/pin', { pin })).ok,
  /** Server grade (rule + AI). Falls back to the local rule grader if the server can't be reached. */
  grade: async (item: Instruction, transcript: string, lang: Lang): Promise<GradeResult> => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch('/api/grade', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ instructionId: item.id, transcript, lang }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as GradeResult;
    } catch {
      console.warn('[grade] server unreachable — local rule grader used');
      return gradeLocally(item, transcript);
    } finally {
      clearTimeout(t);
    }
  },
};

// ---------- live store via Server-Sent Events ----------
interface StoreValue {
  state: DbState | null;
  connected: boolean;
  aiGrader: 'on' | 'off' | 'unknown';
}
const StoreCtx = createContext<StoreValue>({ state: null, connected: false, aiGrader: 'unknown' });

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DbState | null>(null);
  const [connected, setConnected] = useState(false);
  const [aiGrader, setAi] = useState<'on' | 'off' | 'unknown'>('unknown');

  useEffect(() => {
    let es: EventSource | null = null;
    let cancelled = false;
    api.state().then((s) => !cancelled && setState(s)).catch(() => {});
    api.health().then((h) => !cancelled && setAi(h.aiGrader)).catch(() => {});
    try {
      es = new EventSource('/api/events');
      es.addEventListener('state', (ev) => {
        setConnected(true);
        setState(JSON.parse((ev as MessageEvent).data));
      });
      es.onerror = () => setConnected(false);
    } catch {
      /* SSE unsupported — initial fetch still works */
    }
    return () => {
      cancelled = true;
      es?.close();
    };
  }, []);

  return <StoreCtx.Provider value={{ state, connected, aiGrader }}>{children}</StoreCtx.Provider>;
}

export const useStore = () => useContext(StoreCtx);
