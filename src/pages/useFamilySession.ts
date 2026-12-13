// Wires the UI-agnostic SessionEngine to speech, the server API and React state.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, useStore } from '../api';
import { followUpCallMs } from '../shared/memory';
import { itemsForSession, itemsToTeach, SessionEngine, type EngineIO, type EngineView } from '../shared/engine';
import type { Lang, Patient, SessionKind } from '../shared/types';
import { MicError, type SpeechProvider, type VoiceChoice } from '../speech/SpeechProvider';
import { WebSpeechProvider } from '../speech/webSpeech';
import { RemoteSpeechProvider } from '../speech/remoteSpeech';
import { DemoSpeechProvider, SCENARIOS, type ScenarioId } from '../speech/demoSpeech';

export const UI_TEXT: Record<string, Record<Lang, string>> = {
  hello: { hi: 'Namaste', en: 'Hello', kn: 'ನಮಸ್ಕಾರ' },
  intro: {
    hi: 'Main ghar ki dawaiyon ke baare mein kuch sawaal poochhunga. Jawab bolkar dijiye — apne shabdon mein.',
    en: 'I will ask a few questions about the medicines at home. Answer by speaking, in your own words.',
    kn: 'ಮನೆಯ ಔಷಧಿಗಳ ಬಗ್ಗೆ ಕೆಲವು ಪ್ರಶ್ನೆ ಕೇಳುತ್ತೇನೆ. ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.',
  },
  replay: { hi: 'Phir se suniye', en: 'Hear it again', kn: 'ಮತ್ತೆ ಕೇಳಿ' },
  youSaid: { hi: 'Aapne kaha', en: 'You said', kn: 'ನೀವು ಹೇಳಿದ್ದು' },
  done: { hi: 'Shukriya! Sawaal poore hue.', en: 'Thank you! All questions done.', kn: 'ಧನ್ಯವಾದ! ಪ್ರಶ್ನೆಗಳು ಮುಗಿದವು.' },
  callNurse: { hi: 'Ab nurse ko phone wapas dijiye.', en: 'Please hand the device back to the nurse.', kn: 'ಈಗ ನರ್ಸ್‌ಗೆ ಸಾಧನ ಕೊಡಿ.' },
  understood: { hi: 'Samajh aa gaya', en: 'Understood', kn: 'ಅರ್ಥವಾಯಿತು' },
  nurseWillTalk: { hi: 'Nurse aapse baat karengi', en: 'Nurse will talk to you', kn: 'ನರ್ಸ್ ಮಾತನಾಡುತ್ತಾರೆ' },
  call108: { hi: 'Abhi 108 par call kijiye', en: 'Call 108 right now', kn: 'ಈಗಲೇ 108 ಗೆ ಕರೆ ಮಾಡಿ' },
  nurseAlerted: { hi: 'Hospital ki nurse ko khabar de di gayi hai.', en: 'The hospital nurse has been alerted.', kn: 'ಆಸ್ಪತ್ರೆಯ ನರ್ಸ್‌ಗೆ ತಿಳಿಸಲಾಗಿದೆ.' },
};

export type RunStatus = 'ready' | 'running' | 'ended' | 'error';

export function useFamilySession(patientId: string, kind: SessionKind, demo: ScenarioId | null, autoStart: boolean) {
  const { state, speechProvider } = useStore();
  const navigate = useNavigate();
  const patient: Patient | undefined = state?.patients.find((p) => p.id === patientId);

  const [view, setView] = useState<EngineView | null>(null);
  const [status, setStatus] = useState<RunStatus>('ready');
  const [voice, setVoice] = useState<VoiceChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const providerRef = useRef<SpeechProvider | null>(null);
  const engineRef = useRef<SessionEngine | null>(null);
  const liveRef = useRef(false);
  const startingRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const makeBaseProvider = useCallback((): SpeechProvider => {
    const web = new WebSpeechProvider();
    if (speechProvider === 'sarvam' || speechProvider === 'bhashini') {
      return new RemoteSpeechProvider(speechProvider, web);
    }
    return web;
  }, [speechProvider]);

  // Unsupported browser → dedicated screen (demo mode only needs speech synthesis).
  useEffect(() => {
    if (speechProvider === 'unknown') return;
    const sup = makeBaseProvider().support();
    if (!sup.tts || (!sup.stt && !demo)) navigate(`/unsupported?back=${encodeURIComponent(location.pathname)}`, { replace: true });
  }, [demo, makeBaseProvider, navigate, speechProvider]);

  const cleanup = useCallback(() => {
    engineRef.current?.stop();
    providerRef.current?.abortListen('stop');
    providerRef.current?.cancelSpeech();
    if (liveRef.current) {
      liveRef.current = false;
      void api.setSession(patientId, null).catch(() => {});
    }
  }, [patientId]);

  useEffect(() => cleanup, [cleanup]);

  // Family mode locks the tab: the nurse PIN is needed again to get back to the dashboard.
  useEffect(() => api.signOut(), []);

  const start = useCallback(async () => {
    const s = stateRef.current;
    const p = s?.patients.find((x) => x.id === patientId);
    if (!s || !p || engineRef.current || startingRef.current) return;
    startingRef.current = true;
    const base = makeBaseProvider();
    const scenario = demo ? SCENARIOS[demo] : null;
    const provider: SpeechProvider = scenario ? new DemoSpeechProvider(base, scenario.script) : base;
    providerRef.current = provider;
    const vc = await provider.chooseVoice(p.language);
    setVoice(vc);
    const lang = vc.speakLang;
    const patientAttempts = s.attempts.filter((a) => a.patient_id === p.id);
    const mine = s.instructions.filter((i) => i.patient_id === p.id);
    const items = itemsForSession(
      kind === 'discharge' ? itemsToTeach(mine, p) : mine,
      kind,
      kind === 'day3' ? { attempts: patientAttempts, atMs: followUpCallMs(patientAttempts, p.discharge_date) } : undefined,
    );

    const io: EngineIO = {
      speak: (text) => provider.speak(text, lang),
      listen: (onInterim) => provider.listen(p.language, onInterim),
      grade: (item, transcript) => api.grade(item, transcript, lang, provider.lastAlternatives?.() ?? []),
      listenConfidence: () => provider.lastConfidence?.() ?? null,
      recordAttempt: async (a) => {
        await api.attempt({ ...a, patient_id: p.id, demo: !!demo }).catch(() => {});
      },
      raiseAlert: async (a) => {
        await api.alert({ ...a, patient_id: p.id }).catch(() => {});
      },
      logQuestion: async (q) => {
        // Same brain as the family line: approved answers are spoken back, the rest goes to the nurse.
        const r = await api.ask({ patient_id: p.id, transcript: q.transcript, lang, session_kind: kind, instruction_id: q.instruction_id }).catch(() => null);
        if (!r) await api.question({ ...q, patient_id: p.id, session_kind: kind }).catch(() => {});
        return r && (r.kind !== 'nurse' || (r.case && r.case.kind !== 'question')) ? r.reply : undefined;
      },
    };
    const engine = new SessionEngine({ kind, lang, items, maxItems: scenario?.maxItems }, io, setView);
    engineRef.current = engine;
    setView(engine.state);
    setStatus('running');
    liveRef.current = true;
    void api.setSession(p.id, kind).catch(() => {});
    try {
      await engine.run();
      setStatus('ended');
    } catch (e) {
      if (e instanceof MicError) {
        if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.code)) {
          cleanup();
          navigate(`/mic-denied?back=${encodeURIComponent(location.pathname)}&code=${e.code}`, { replace: true });
          return;
        }
        setError(
          e.code === 'network'
            ? 'Speech recognition service unreachable (Chrome needs internet for hi-IN / kn-IN). Use Demo mode from the Nurse menu.'
            : `Microphone error: ${e.code}`,
        );
      } else {
        setError((e as Error).message);
      }
      setStatus('error');
    } finally {
      if (liveRef.current) {
        liveRef.current = false;
        void api.setSession(p.id, null).catch(() => {});
      }
    }
  }, [cleanup, demo, kind, makeBaseProvider, navigate, patientId]);

  // Demo launched from the nurse menu already has a user gesture → start straight away.
  const ready = !!patient;
  useEffect(() => {
    if (autoStart && ready && status === 'ready') void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, ready]);

  const replay = useCallback(() => {
    if (engineRef.current?.state.phase === 'LISTEN') providerRef.current?.abortListen('replay');
  }, []);
  const finishAnswer = useCallback(() => providerRef.current?.finishListen(), []);

  return { patient, view, status, voice, error, start, replay, finishAnswer, cleanup, items: state?.instructions };
}
