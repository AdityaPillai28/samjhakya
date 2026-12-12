// Voice, care data and script choice for the family's screens.
import { useCallback, useEffect, useRef, useState } from 'react';
import { nurseToken, useStore } from '../../api';
import type { CardFacts, CareView, CardReason, PublicCard, StripView } from '../../shared/care/types';
import type { CareCase } from '../../shared/cases/types';
import { StopRequest } from '../../shared/engine';
import type { Lang } from '../../shared/types';
import { MicError, type SpeechProvider } from '../../speech/SpeechProvider';
import { RemoteSpeechProvider } from '../../speech/remoteSpeech';
import { WebSpeechProvider } from '../../speech/webSpeech';
import type { Script } from './text';

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const token = nurseToken.get();
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`);
  return data as T;
}

export const careApi = {
  get: (id: string) => call<CareView>('GET', `/api/care/${encodeURIComponent(id)}`),
  readStrip: (patient_id: string, image: string, ocrText: string) => call<{ draft_id: string; strip: StripView }>('POST', '/api/pill/cabinet', { patient_id, image, ocrText }),
  addStrip: (id: string, draft_id: string, tablets: number) => call<{ strip: StripView; case?: CareCase }>('POST', `/api/care/${encodeURIComponent(id)}/strips`, { draft_id, tablets }),
  removeStrip: (id: string, strip: string) => call('DELETE', `/api/care/${encodeURIComponent(id)}/strips/${strip}`),
  card: (token: string) => call<PublicCard>('GET', `/api/card/${encodeURIComponent(token)}`),
  requestChange: (token: string, reason: CardReason, instruction_id?: string) => call<PublicCard>('POST', `/api/card/${encodeURIComponent(token)}/request`, { reason, instruction_id }),
  updateCard: (id: string, b: { rotate?: boolean; enabled?: boolean; facts?: Partial<CardFacts> }) => call<Pick<CareView, 'card_token' | 'card_enabled' | 'card_facts'>>('POST', `/api/care/${encodeURIComponent(id)}/card`, b),
};

/** Cabinet, circle and card for one patient; refreshed whenever anything on the ward changes. */
export function useCare(patientId: string) {
  const { state } = useStore();
  const [care, setCare] = useState<CareView | null>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => {
    if (!patientId) return Promise.resolve();
    return careApi
      .get(patientId)
      .then((c) => {
        setCare(c);
        setError('');
      })
      .catch((e) => setError((e as Error).message));
  }, [patientId]);
  useEffect(() => void refresh(), [refresh, state]);
  return { care, error, refresh };
}

const SCRIPT_KEY = 'samjhakya.script';
export function useScript(): [Script, () => void] {
  const [script, set] = useState<Script>(() => {
    try {
      return localStorage.getItem(SCRIPT_KEY) === 'dev' ? 'dev' : 'roman';
    } catch {
      return 'roman';
    }
  });
  return [
    script,
    () => {
      const next = script === 'dev' ? 'roman' : 'dev';
      set(next);
      try {
        localStorage.setItem(SCRIPT_KEY, next);
      } catch {
        /* private window: the choice lasts until reload */
      }
    },
  ];
}

export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type VoiceProblem = 'mic' | 'network' | null;

/** One thing at a time: speak, listen, think. Leaving the screen stops everything. */
export function useVoice(lang: Lang) {
  const { speechProvider } = useStore();
  const [state, setState] = useState<VoiceState>('idle');
  const [interim, setInterim] = useState('');
  const [problem, setProblem] = useState<VoiceProblem>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const ref = useRef<{ kind: string; p: SpeechProvider } | null>(null);

  const provider = useCallback((): SpeechProvider => {
    if (ref.current?.kind !== speechProvider) {
      const web = new WebSpeechProvider();
      ref.current = { kind: speechProvider, p: speechProvider === 'sarvam' || speechProvider === 'bhashini' ? new RemoteSpeechProvider(speechProvider, web) : web };
    }
    return ref.current.p;
  }, [speechProvider]);

  useEffect(
    () => () => {
      ref.current?.p.abortListen('stop');
      ref.current?.p.cancelSpeech();
    },
    [],
  );

  const say = useCallback(
    async (text: string) => {
      setState('speaking');
      try {
        await provider().speak(text, lang);
      } finally {
        setState('idle');
      }
    },
    [lang, provider],
  );

  const hear = useCallback(async (): Promise<string> => {
    setInterim('');
    setState('listening');
    try {
      return (await provider().listen(lang, setInterim)).trim();
    } finally {
      setState('idle');
    }
  }, [lang, provider]);

  /** Runs one exchange. A second tap while busy does nothing, so two voices never overlap. */
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof StopRequest)) setProblem(e instanceof MicError && e.code !== 'network' ? 'mic' : 'network');
    } finally {
      busyRef.current = false;
      setBusy(false);
      setState('idle');
    }
  }, []);

  return {
    state, setState, interim, problem, busy, say, hear, run,
    /** tap while it listens = "I'm done"; tap while it speaks = skip */
    finish: () => (state === 'listening' ? provider().finishListen() : state === 'speaking' ? provider().cancelSpeech() : undefined),
    canListen: () => provider().support().stt,
  };
}
