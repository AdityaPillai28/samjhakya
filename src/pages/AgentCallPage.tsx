// /agent/:id — the AI agent in the browser: the same conversation as the phone call, without Twilio's
// trial limits. Gemini hears each recorded answer itself, replies to what was actually said (only with
// facts from the plan), stops after two explanations, sums up and ends. Danger signs: 108 at once.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { authHeaders, useStore } from '../api';
import { PhoneIcon } from '../components/Icons';
import { MicButton } from '../components/MicButton';
import { Footer, Spinner, Wordmark } from '../components/common';
import type { MicState } from '../shared/engine';
import type { Lang, Patient } from '../shared/types';
import { RemoteSpeechProvider } from '../speech/remoteSpeech';
import { WebSpeechProvider } from '../speech/webSpeech';

type Line = { who: 'agent' | 'family'; text: string };
type Status = 'ready' | 'running' | 'ended' | 'emergency' | 'error';

const TYPE_HINT: Record<Lang, string> = {
  hi: 'Ya yahan likhiye…',
  en: 'Or type here…',
  kn: 'ಅಥವಾ ಇಲ್ಲಿ ಬರೆಯಿರಿ…',
};

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error || `HTTP ${res.status}`);
  return json as T;
}

export default function AgentCallPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { state } = useStore();
  // Keep the patient once loaded: a live-update refresh mid-call must not drop the page back to "loading".
  const lastPatient = useRef<Patient | undefined>(undefined);
  const found = state?.patients?.find((p) => p.id === id);
  if (found) lastPatient.current = found;
  const patient = found ?? lastPatient.current;

  const [status, setStatus] = useState<Status>('ready');
  const [mic, setMic] = useState<MicState>('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const [heard, setHeard] = useState('');
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [lang, setLang] = useState<Lang>('hi');

  const callId = useRef('');
  const stopped = useRef(false);
  const listening = useRef(false);
  const typedAnswer = useRef<((t: string) => void) | null>(null);
  const voice = useRef<RemoteSpeechProvider | null>(null);
  const logEnd = useRef<HTMLDivElement | null>(null);

  if (!voice.current) {
    // Speaks with the server voice (Sarvam), falls back to the browser voice; answers go to Gemini.
    voice.current = new RemoteSpeechProvider('sarvam', new WebSpeechProvider(), {
      url: '/api/agent/hear',
      body: () => ({ callId: callId.current }),
    });
  }

  // Braces matter: newer Chrome returns a promise from scrollIntoView, and React would call it as a cleanup.
  useEffect(() => {
    logEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [lines, heard]);
  useEffect(
    () => () => {
      stopped.current = true;
      voice.current?.abortListen('stop');
      voice.current?.cancelSpeech();
    },
    [],
  );

  const say = useCallback(async (texts: string[], l: Lang) => {
    for (const t of texts) {
      if (stopped.current) return;
      setLines((x) => [...x, { who: 'agent', text: t }]);
      setMic('speaking');
      await voice.current!.speak(t, l);
    }
  }, []);

  /** One answer: spoken (Gemini hears it) or typed, whichever comes first. */
  const answer = useCallback(async (l: Lang): Promise<string> => {
    setMic('listening');
    setHeard('');
    listening.current = true;
    const typedP = new Promise<string>((resolve) => (typedAnswer.current = resolve));
    const spokenP = voice.current!.listen(l, (t) => setHeard(t)).catch(() => '');
    const text = await Promise.race([spokenP, typedP]);
    listening.current = false;
    typedAnswer.current = null;
    voice.current!.abortListen('stop');
    return text.trim();
  }, []);

  const start = useCallback(async () => {
    if (!patient) return;
    stopped.current = false;
    setStatus('running');
    setLines([]);
    setError('');
    try {
      const first = await post<{ callId: string; lang: Lang; lines: string[] }>('/api/agent/start', { patientId: patient.id, kind: 'discharge' });
      callId.current = first.callId;
      setLang(first.lang);
      await say(first.lines, first.lang);
      while (!stopped.current) {
        const said = await answer(first.lang);
        if (stopped.current) return;
        setHeard('');
        setLines((x) => [...x, { who: 'family', text: said || '…' }]);
        setMic('thinking');
        const turn = await post<{ lines: string[]; end: boolean; urgent: boolean }>('/api/agent/answer', { callId: callId.current, transcript: said });
        await say(turn.lines, first.lang);
        if (turn.end) {
          setMic('idle');
          setStatus(turn.urgent ? 'emergency' : 'ended');
          return;
        }
      }
    } catch (e) {
      if (stopped.current) return;
      setMic('error');
      setStatus('error');
      setError((e as Error).message);
    }
  }, [patient, say, answer]);

  const hangUp = () => {
    stopped.current = true;
    voice.current?.abortListen('stop');
    voice.current?.cancelSpeech();
    navigate(`/patient/${id}`);
  };

  const sendTyped = () => {
    const t = typed.trim();
    if (!t || !typedAnswer.current) return;
    setTyped('');
    typedAnswer.current(t);
  };

  if (!patient)
    return (
      <div className="night min-h-screen grid place-items-center">
        <Spinner label="Loading patient…" dark />
      </div>
    );

  return (
    <div className="night min-h-screen flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-5 pt-5 flex items-center gap-3">
        <span className="mr-auto flex items-center gap-4">
          <Wordmark dark size="sm" />
          <span className="hidden sm:inline text-xs text-paper/50 border-l border-white/10 pl-4">AI agent call · Gemini listens to every answer</span>
        </span>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto flex flex-col items-center gap-6 px-5 py-8 text-center">
        <div className="flex flex-col items-center animate-rise">
          <p className="eyebrow !text-paper/45">Hospital AI agent</p>
          <p className="mt-2 font-display text-[28px] sm:text-[36px] font-light leading-tight text-paper">Talking with {patient.caregiver}</p>
          <p className="text-paper/55 mt-1">about {patient.name}</p>
        </div>

        <MicButton
          state={status === 'running' ? mic : 'idle'}
          lang={lang}
          size={200}
          label=""
          onClick={status === 'running' && mic === 'listening' ? () => voice.current?.finishListen() : undefined}
        />
        {status === 'running' && (
          <p className="text-sm text-paper/60 min-h-[20px]" aria-live="polite">
            {mic === 'listening' ? heard || 'Listening… tap the circle when you have finished' : mic === 'thinking' ? 'Gemini is checking your answer…' : mic === 'speaking' ? 'Agent speaking…' : ''}
          </p>
        )}

        {lines.length > 0 && (
          <div className="w-full flex flex-col gap-2 text-left max-h-[38vh] overflow-y-auto pr-1">
            {lines.map((l, i) => (
              <div
                key={i}
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${
                  l.who === 'agent' ? 'self-start bg-white/10 text-paper' : 'self-end bg-med-500/30 text-paper'
                }`}
              >
                {l.text}
              </div>
            ))}
            <div ref={logEnd} />
          </div>
        )}

        {status === 'running' && mic === 'listening' && (
          <form
            className="w-full flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              sendTyped();
            }}
          >
            <input
              className="flex-1 rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-paper placeholder:text-paper/40"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={TYPE_HINT[lang]}
              aria-label="Type the answer instead"
            />
            <button className="btn-secondary !min-h-[44px] px-5" type="submit">
              Send
            </button>
          </form>
        )}

        {status === 'ended' && <p className="font-display text-2xl font-light text-paper">Call complete. The nurse sees every answer.</p>}
        {status === 'emergency' && (
          <p className="max-w-md rounded-2xl bg-rose-500/25 border border-rose-300/40 px-5 py-3 text-rose-100">
            Emergency: call 108 now. The hospital has been alerted.
          </p>
        )}
        {status === 'error' && <p className="max-w-md text-rose-300">{error}</p>}

        <div className="flex items-center gap-14 mt-auto">
          {status !== 'running' && (
            <button
              className="h-[72px] w-[72px] rounded-full bg-[#2F7D4F] grid place-items-center text-white shadow-[0_0_0_10px_rgba(47,125,79,0.15)] hover:scale-105 transition"
              onClick={() => void start()}
              aria-label={status === 'ready' ? 'Start the call' : 'Call again'}
            >
              <PhoneIcon width={26} height={26} />
            </button>
          )}
          <button
            className="h-[72px] w-[72px] rounded-full bg-[#B3261E] grid place-items-center text-white hover:scale-105 transition"
            onClick={hangUp}
            aria-label="End call"
          >
            <PhoneIcon width={26} height={26} className="rotate-[135deg]" />
          </button>
        </div>
      </main>
      <Footer dark />
    </div>
  );
}
