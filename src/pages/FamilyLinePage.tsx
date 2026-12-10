// /line/:id — the family's voice line after discharge: ask anything, and answer dose-time reminders.
// Everything the family does here is by voice. Answers come only from clinician-approved content.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { MicButton } from '../components/MicButton';
import { PhoneIcon } from '../components/Icons';
import { Footer, Spinner, Wordmark } from '../components/common';
import { LINE_PHRASES } from '../shared/careLine';
import { CONSENT_PROMPT, CONSENT_REPLY } from '../shared/consent';
import { DOSE_PHRASES, SLOT_LABEL, dosePrompt, doseSchedule, latestDose, localDay, type ScheduledDose } from '../shared/doses';
import type { MicState } from '../shared/engine';
import type { Lang } from '../shared/types';
import { MicError, type SpeechProvider } from '../speech/SpeechProvider';
import { RemoteSpeechProvider } from '../speech/remoteSpeech';
import { WebSpeechProvider } from '../speech/webSpeech';

type AskKind = 'red_flag' | 'approved' | 'plan' | 'nurse';
const SOURCE: Record<AskKind, { label: string; cls: string }> = {
  approved: { label: 'Clinician-approved answer', cls: 'bg-emerald-400/15 text-emerald-200 border-emerald-300/30' },
  plan: { label: 'From the discharge plan', cls: 'bg-sky-400/15 text-sky-200 border-sky-300/30' },
  nurse: { label: 'Sent to the nurse · call-back queued', cls: 'bg-amber-400/15 text-amber-200 border-amber-300/30' },
  red_flag: { label: 'Emergency · 108 · hospital alerted', cls: 'bg-rose-500/25 text-rose-100 border-rose-300/40' },
};

/** Presenter shortcuts: simulate what the family says (speech output is still real). */
const DEMO_QUESTIONS: Record<Lang, string[]> = {
  hi: ['Kya papa chai pee sakte hain?', 'Aspirin kab deni hai?', 'Papa ki saans phool rahi hai'],
  en: ['Can he drink tea?', 'When should the aspirin be given?', 'He is breathless'],
  kn: ['ಅಪ್ಪ ಟೀ ಕುಡಿಯಬಹುದಾ?', 'Aspirin ಯಾವಾಗ ಕೊಡಬೇಕು?', 'ಉಸಿರಾಟದ ತೊಂದರೆ ಆಗುತ್ತಿದೆ'],
};
const DEMO_CONSENT: Record<Lang, [string, string]> = {
  hi: ['Haan, theek hai', 'Nahi'],
  en: ['Yes, that is fine', 'No'],
  kn: ['ಹೌದು, ಸರಿ', 'ಇಲ್ಲ'],
};
const DEMO_DOSE: Record<Lang, [string, string]> = {
  hi: ['Haan de di', 'Nahi, bhool gaye'],
  en: ['Yes, given', 'No, we forgot'],
  kn: ['ಹೌದು ಕೊಟ್ಟೆ', 'ಇಲ್ಲ, ಮರೆತೆ'],
};

export default function FamilyLinePage() {
  const { id = '' } = useParams();
  const { state, speechProvider } = useStore();
  const patient = state?.patients.find((p) => p.id === id);
  const lang: Lang = patient?.language ?? 'hi';

  const providerRef = useRef<SpeechProvider | null>(null);
  const provider = useCallback((): SpeechProvider => {
    if (!providerRef.current) {
      const web = new WebSpeechProvider();
      providerRef.current = speechProvider === 'sarvam' || speechProvider === 'bhashini' ? new RemoteSpeechProvider(speechProvider, web) : web;
    }
    return providerRef.current;
  }, [speechProvider]);
  useEffect(
    () => () => {
      providerRef.current?.abortListen('stop');
      providerRef.current?.cancelSpeech();
    },
    [],
  );

  const [mic, setMic] = useState<MicState>('idle');
  const [busy, setBusy] = useState(false);
  const [heard, setHeard] = useState('');
  const [answer, setAnswer] = useState<{ kind: AskKind; reply: string } | null>(null);
  const [activeDose, setActiveDose] = useState<ScheduledDose | null>(null);
  const [err, setErr] = useState('');
  const greeted = useRef(false);
  const sttOk = useMemo(() => provider().support().stt, [provider]);

  const say = async (text: string) => {
    setMic('speaking');
    try {
      await provider().speak(text, lang);
    } finally {
      setMic('idle');
    }
  };

  /** Listen for one answer, or use the presenter's simulated words. */
  const hear = async (simulated?: string): Promise<string> => {
    if (simulated) {
      setHeard(simulated);
      return simulated;
    }
    setMic('listening');
    setHeard('');
    try {
      const t = (await provider().listen(lang, setHeard)).trim();
      setHeard(t);
      return t;
    } finally {
      setMic('idle');
    }
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof MicError) setErr(e.code === 'not-allowed' ? 'Microphone blocked: allow it in the address bar.' : `Microphone problem (${e.code}). Use the demo buttons.`);
      else if ((e as Error)?.name !== 'StopRequest') setErr((e as Error).message);
      setMic('idle');
    } finally {
      setBusy(false);
      setActiveDose(null);
    }
  };

  const ask = (simulated?: string) =>
    run(async () => {
      setAnswer(null);
      if (!greeted.current && !simulated) {
        greeted.current = true;
        await say(LINE_PHRASES.intro[lang]);
      }
      const q = await hear(simulated);
      if (!q) return;
      setMic('thinking');
      const r = await api.ask({ patient_id: id, transcript: q, lang });
      setAnswer({ kind: r.kind, reply: r.reply });
      await say(r.reply);
      if (r.kind === 'red_flag') await say(r.reply);
    });

  /** DPDP Act 2023: the family hears what will happen with their data and says yes or no, by voice. */
  const consent = (simulated?: string) =>
    run(async () => {
      setAnswer(null);
      await say(CONSENT_PROMPT[lang]);
      let r = await api.consent(id, await hear(simulated));
      if (r.status === 'unclear' && !simulated) {
        await say(CONSENT_REPLY.unclear[lang]);
        r = await api.consent(id, await hear());
      }
      await say(CONSENT_REPLY[r.status === 'granted' ? 'yes' : r.status === 'refused' ? 'no' : 'unclear'][lang]);
    });

  const ring = (d: ScheduledDose, simulated?: string) =>
    run(async () => {
      setActiveDose(d);
      setAnswer(null);
      await say(dosePrompt(d, lang));
      let reply = await hear(simulated);
      let res = await api.dose({ patient_id: id, instruction_id: d.instruction_id, slot: d.slot, transcript: reply });
      if (res.log.status === 'unclear' && !simulated) {
        await say(DOSE_PHRASES.unclear[lang]);
        reply = await hear();
        res = await api.dose({ patient_id: id, instruction_id: d.instruction_id, slot: d.slot, transcript: reply });
      }
      await say(DOSE_PHRASES[res.log.status][lang]);
    });

  if (!state || !patient)
    return (
      <div className="night min-h-screen grid place-items-center">
        {state ? <p className="text-paper">Unknown patient.</p> : <Spinner label="Loading…" dark />}
      </div>
    );

  const schedule = doseSchedule(state.instructions.filter((i) => i.patient_id === id));
  const today = localDay();
  const doses = state.doses.filter((d) => d.patient_id === id);

  return (
    <div className="night min-h-screen flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-5 pt-5 flex items-center gap-3">
        <span className="mr-auto flex items-center gap-4">
          <Wordmark dark size="sm" />
          <span className="hidden sm:inline text-xs text-paper/50 border-l border-white/10 pl-4">Family voice line · works on any phone call</span>
        </span>
        <Link to={`/patient/${id}`} className="night-chip hover:bg-white/10 hover:text-paper transition">
          Nurse view
        </Link>
      </header>

      {!patient.consent?.granted && (
        <section className="w-full max-w-5xl mx-auto px-5 pt-6">
          <div className="rounded-3xl border border-amber-300/30 bg-amber-400/10 p-5 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-[260px]">
              <p className="eyebrow !text-amber-200/80">Step 1 · consent by voice · DPDP Act 2023</p>
              <p className="text-paper mt-1">
                {patient.consent
                  ? 'The family said no. No automated calls will be made; the nurse will follow up in person.'
                  : 'Before any home call, the family hears in their language what the hospital will do with their data, and says yes or no. The answer is kept word for word.'}
              </p>
              <p className="text-paper/50 text-sm mt-1 italic">“{CONSENT_PROMPT[lang]}”</p>
            </div>
            <div className="flex flex-col gap-2">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void consent()}>
                Ask for consent by voice
              </button>
              <div className="flex gap-3 justify-center">
                {DEMO_CONSENT[lang].map((t) => (
                  <button key={t} type="button" disabled={busy} onClick={() => void consent(t)} className="text-[11px] text-paper/60 hover:text-paper underline underline-offset-2">
                    demo: “{t}”
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      <main className="flex-1 w-full max-w-5xl mx-auto px-5 py-8 grid lg:grid-cols-[1.25fr_1fr] gap-8 items-start">
        {/* Ask anything */}
        <section className="flex flex-col items-center text-center gap-5">
          <div>
            <p className="eyebrow !text-paper/45">Parivaar line · {patient.caregiver} for {patient.name}</p>
            <h1 className="mt-2 font-display text-[30px] sm:text-[38px] font-light leading-tight text-paper">Ask anything, by voice</h1>
            <p className="text-paper/55 mt-1 text-sm max-w-md">
              Answers come only from what the doctor approved. Anything new goes to the nurse, whose answer is then reused for every family who asks.
            </p>
          </div>
          <MicButton state={mic} lang={lang} size={200} onClick={mic === 'listening' ? () => provider().finishListen() : busy ? undefined : () => void ask()} label="" />
          <p className="text-sm text-paper/60 min-h-[20px]">
            {mic === 'listening' ? 'Listening… tap to finish' : mic === 'speaking' ? 'Speaking…' : mic === 'thinking' ? 'Checking approved answers…' : sttOk ? 'Tap the mic and ask' : 'This browser cannot listen: use the demo buttons'}
          </p>
          {heard && (
            <div className="w-full max-w-xl text-left">
              <p className="eyebrow !text-paper/40">{activeDose ? 'Family replied' : 'Family asked'}</p>
              <p className="text-lg text-paper mt-1">“{heard}”</p>
            </div>
          )}
          {answer && (
            <div className="w-full max-w-xl text-left rounded-2xl border border-white/10 bg-white/[0.04] p-4 animate-rise">
              <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${SOURCE[answer.kind].cls}`}>{SOURCE[answer.kind].label}</span>
              <p className="text-paper text-lg mt-2 leading-snug">{answer.reply}</p>
            </div>
          )}
          {err && <p className="text-rose-300 text-sm">{err}</p>}
          <div className="w-full max-w-xl text-left">
            <p className="eyebrow !text-paper/35">Demo: simulate what the family says</p>
            <div className="flex flex-wrap gap-2 mt-2">
              {DEMO_QUESTIONS[lang].map((q) => (
                <button key={q} type="button" disabled={busy} onClick={() => void ask(q)} className="night-chip hover:bg-white/10 hover:text-paper transition disabled:opacity-40">
                  “{q}”
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Dose reminders */}
        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow !text-paper/45">Today · {today}</p>
              <h2 className="font-display text-2xl font-light text-paper mt-1">Medicine reminder calls</h2>
            </div>
            <PhoneIcon width={22} height={22} className="text-med-300" />
          </div>
          <p className="text-paper/50 text-xs mt-1">
            At each dose time the line calls: “Has the tablet been given? Say yes or no.” A missed critical medicine goes straight to the nurse.
          </p>
          <ul className="mt-4 space-y-2">
            {schedule.map((d) => {
              const log = latestDose(doses, today, d.instruction_id, d.slot);
              const ringing = activeDose === d;
              return (
                <li key={`${d.instruction_id}-${d.slot}`} className={`rounded-xl border px-3 py-2.5 ${ringing ? 'border-med-300/60 bg-med-500/10' : 'border-white/10'}`}>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums text-paper/60 text-sm w-12">{d.time}</span>
                    <span className="flex-1 min-w-0">
                      <span className="text-paper font-medium">{d.name}</span>
                      {d.critical && <span className="ml-2 text-[10px] font-bold text-rose-300">CRITICAL</span>}
                      <span className="block text-xs text-paper/45">{SLOT_LABEL[d.slot]}</span>
                    </span>
                    {log ? (
                      <span
                        className={`text-xs font-semibold rounded-full px-2 py-0.5 ${
                          log.status === 'taken' ? 'bg-emerald-400/15 text-emerald-200' : log.status === 'missed' ? 'bg-rose-400/20 text-rose-200' : 'bg-amber-400/15 text-amber-200'
                        }`}
                      >
                        {log.status === 'taken' ? 'Given' : log.status === 'missed' ? 'Missed' : 'Unclear'}
                      </span>
                    ) : (
                      <button type="button" disabled={busy || !patient.consent?.granted} title={patient.consent?.granted ? undefined : 'Needs the family’s consent first'} onClick={() => void ring(d)} className="night-chip hover:bg-white/10 hover:text-paper transition disabled:opacity-40">
                        Ring now
                      </button>
                    )}
                  </div>
                  {!log && (
                    <div className="flex gap-2 mt-2 pl-15 sm:pl-[3.75rem]">
                      {DEMO_DOSE[lang].map((t) => (
                        <button key={t} type="button" disabled={busy || !patient.consent?.granted} onClick={() => void ring(d, t)} className="text-[11px] text-paper/50 hover:text-paper underline underline-offset-2 disabled:opacity-40">
                          demo: “{t}”
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
            {schedule.length === 0 && <li className="text-paper/50 text-sm">No medicines with a dose in this plan.</li>}
          </ul>
        </section>
      </main>
      <Footer dark />
    </div>
  );
}
