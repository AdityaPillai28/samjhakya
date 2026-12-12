// /story: the dentist story, on stage at 1920×1080. The screen is two colours: marigold is Savitri, indigo is the
// hospital, and her sentence crosses the seam between them. When she explains it back, both turn green. Every step calls the real API and speaks with the real voice.
// Space (or →) goes forward, R restarts this story only (clears Ramesh's history), Esc stops speech.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, useNurseSignedIn, useStore } from '../api';
import { Wordmark } from '../components/common';
import { CheckIcon, CloseIcon } from '../components/Icons';
import { PinPad } from '../components/PinPad';
import { checkPoints } from '../shared/cases/engine';
import { answerCase, nursePost, OWNER_LABEL, timeLeft, useNow } from '../components/desk/cases';
import { toSpokenHindi } from '../shared/hindiSpeech';
import { CLOSING, ENGLISH, SAID, SAMPLE_DOCTOR_ANSWER, STEPS, STORY_LANG, STORY_PATIENT_ID, STORY_PEOPLE } from '../components/story/script';
import type { CareCase, ConfirmResult } from '../shared/cases/types';
import type { DbState } from '../shared/types';
import type { SpeechProvider } from '../speech/SpeechProvider';
import { RemoteSpeechProvider } from '../speech/remoteSpeech';
import { WebSpeechProvider } from '../speech/webSpeech';

const LAST = STEPS.length + 1; // closing frame

export default function StoryPage() {
  const signedIn = useNurseSignedIn();
  if (!signedIn) {
    return (
      <div className="min-h-[100dvh] grid place-items-center bg-marigold p-6">
        <div className="w-full max-w-sm">
          <Wordmark onMarigold size="lg" />
          <p className="mt-4 mb-6 text-[18px] text-ink">The story runs on the real desk. Enter the ward PIN once.</p>
          <div className="rounded-[24px] bg-white p-5">
            <PinPad hint="Ward PIN" onSuccess={() => {}} />
          </div>
        </div>
      </div>
    );
  }
  return <Stage />;
}

function Stage() {
  const { state, connected, speechProvider } = useStore();
  const [step, setStep] = useState(0);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [answer, setAnswer] = useState('');
  const [wrong, setWrong] = useState<ConfirmResult | null>(null);
  const [right, setRight] = useState<ConfirmResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);

  const c = useMemo(() => findCase(state, caseId), [state, caseId]);

  // ---------- voice ----------
  const providerRef = useRef<SpeechProvider | null>(null);
  const voice = useCallback((): SpeechProvider => {
    if (!providerRef.current) {
      const web = new WebSpeechProvider();
      providerRef.current = speechProvider === 'sarvam' || speechProvider === 'bhashini' ? new RemoteSpeechProvider(speechProvider, web) : web;
    }
    return providerRef.current;
  }, [speechProvider]);
  // Every line can be skipped (Space), and none can hang the stage: it gives up after a generous cap.
  const skipRef = useRef<(() => void) | null>(null);
  const say = useCallback(
    async (text: string) => {
      const cap = 4000 + text.length * 110;
      await Promise.race([
        voice()
          .speak(text, STORY_LANG)
          .catch(() => undefined),
        new Promise<void>((resolve) => {
          skipRef.current = resolve;
          setTimeout(resolve, cap);
        }),
      ]);
      skipRef.current = null;
    },
    [voice],
  );
  useEffect(() => () => providerRef.current?.cancelSpeech(), []);

  // ---------- the seven steps ----------
  const advance = useCallback(async () => {
    if (busy) {
      providerRef.current?.cancelSpeech();
      skipRef.current?.();
      return;
    }
    if (step >= LAST) return;
    setError('');
    setBusy(true);
    try {
      if (step === 0) {
        // 1. Savitri says it
        setStep(1);
        const [res] = await Promise.all([
          api.ask({ patient_id: STORY_PATIENT_ID, transcript: SAID.problem, lang: STORY_LANG }) as Promise<{ reply: string; case?: CareCase }>,
          say(SAID.problem),
        ]);
        if (!res.case) throw new Error('No case came back from /api/line/ask. This story needs the case engine on this server.');
        setCaseId(res.case.id);
        setReply(res.reply);
      } else if (step === 1) {
        // 2. The app answers at once; the case lands on the desk
        setStep(2);
        if (reply) {
          await say(reply);
        }
      } else if (step === 2) {
        // 3. The cardiologist clicks the box and dictates (Wispr Flow types into the focused box)
        setStep(3);
      } else if (step === 3) {
        // send the answer, then 4. the phone speaks it and asks the question
        if (!c) throw new Error('The case is not on the desk yet.');
        const text = answer.trim() || SAMPLE_DOCTOR_ANSWER;
        if (!answer.trim()) setAnswer(text);
        const sent = await answerCase(c.id, text, checkPoints(c));
        if (!sent.check) throw new Error('This answer stops the medicine, so the app hands it to a person. Press R and dictate an answer that keeps it going.');
        setStep(4);
        await say(sent.answer ?? text);
        const q = sent.check?.question;
        if (q) {
          await say(q);
        }
      } else if (step === 4) {
        // 5. the wrong answer, caught
        if (!c) throw new Error('The case is missing.');
        setStep(5);
        await say(SAID.wrong);
        const r = await nursePost<ConfirmResult>(`/api/cases/${encodeURIComponent(c.id)}/confirm`, { transcript: SAID.wrong });
        setWrong(r);
        await say(r.reply);
      } else if (step === 5) {
        // 6. the right answer: solved
        if (!c) throw new Error('The case is missing.');
        setStep(6);
        await say(SAID.right);
        const r = await nursePost<ConfirmResult>(`/api/cases/${encodeURIComponent(c.id)}/confirm`, { transcript: SAID.right });
        setRight(r);
        await say(r.reply);
      } else {
        setStep(step + 1);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [busy, step, reply, c, answer, say]);

  const restart = useCallback(async () => {
    providerRef.current?.cancelSpeech();
    setBusy(true);
    setError('');
    try {
      await nursePost(`/api/patients/${STORY_PATIENT_ID}/clear`);
      await nursePost(`/api/care/${STORY_PATIENT_ID}/clear`);
    } catch (e) {
      setError(`Could not clear the story: ${(e as Error).message}`);
    }
    setStep(0);
    setCaseId(null);
    setReply('');
    setAnswer('');
    setWrong(null);
    setRight(null);
    setBusy(false);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (typing) {
        const empty = !(e.target as HTMLTextAreaElement).value.trim();
        if ((e.key === 'Enter' && !e.shiftKey) || (e.key === ' ' && empty)) {
          e.preventDefault();
          (e.target as HTMLElement).blur();
          advance();
        } else if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        advance();
      } else if (e.key === 'r' || e.key === 'R') restart();
      else if (e.key === 'Escape') {
        providerRef.current?.cancelSpeech();
        skipRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, restart]);

  return (
    <Scaled>
      <div className="relative h-[1080px] w-[1920px] overflow-hidden bg-white text-ink">
        {(!connected || error) && (
          <p role="alert" className="absolute left-1/2 top-[110px] z-30 -translate-x-1/2 rounded-xl bg-ink px-7 py-4 text-[24px] font-semibold text-white shadow-lg">
            {!connected ? 'The SamjhaKya server is not reachable.' : error}
          </p>
        )}
        {step >= LAST ? (
          <Closing />
        ) : step === 0 ? (
          <Intro />
        ) : (
          <>
            <TopBar step={step} busy={busy} />
            <div className="absolute inset-x-0 bottom-[172px] top-[92px] grid grid-cols-2 grid-rows-[minmax(0,1fr)] overflow-hidden">
              <FamilySide step={step} reply={reply} answer={c?.answer || answer} question={c?.check?.question ?? ''} />
              <HospitalSide step={step} c={c} answer={answer} setAnswer={setAnswer} box={box} wrong={wrong} />
              <Crossing step={step} answer={c?.answer || answer} />
              {step >= 6 && right?.result === 'solved' && <Agreed step={step} c={right.case} />}
            </div>
            <Caption step={step} />
          </>
        )}
      </div>
    </Scaled>
  );
}


function findCase(state: DbState | null, id: string | null): CareCase | undefined {
  if (!state || !id) return undefined;
  return state.cases.find((x) => x.id === id);
}

// ---------- frame ----------
function Scaled({ children }: { children: React.ReactNode }) {
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return (
    <div className="fixed inset-0 overflow-hidden bg-ink">
      <div className="absolute left-1/2 top-1/2" style={{ width: 1920, height: 1080, transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function TopBar({ step, busy }: { step: number; busy: boolean }) {
  return (
    <div className="absolute inset-x-0 top-0 flex h-[92px] items-center justify-between bg-white px-14">
      <Wordmark size="lg" />
      <div className="flex items-center gap-8 text-[20px] text-ink-500">
        {busy && <span className="font-semibold text-med-700">Speaking… Space to skip</span>}
        <span>Space: next, R: restart</span>
        <ol className="flex gap-1.5" aria-label={`Step ${step} of ${STEPS.length}`}>
          {STEPS.map((s) => (
            <li key={s.n} className={`h-4 w-9 rounded-[3px] transition-colors duration-500 ${s.n <= step ? (s.n === 5 ? 'bg-ember-600' : s.n >= 6 ? 'bg-sage' : s.n === 2 || s.n === 3 ? 'bg-med-600' : 'bg-marigold') : 'bg-paper-300'}`} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function Caption({ step }: { step: number }) {
  const s = STEPS[step - 1];
  if (!s) return null;
  return (
    <div className="absolute inset-x-0 bottom-0 flex h-[172px] items-center bg-white px-14">
      <p key={s.n} className="font-display text-[60px] leading-none text-ink animate-rise">
        {s.caption}
      </p>
    </div>
  );
}

function Intro() {
  return (
    <div className="grid h-full grid-cols-[1.45fr_1fr]">
      <div className="flex flex-col justify-between bg-marigold p-[72px]">
        <Wordmark onMarigold size="lg" />
        <div>
          <p className="text-[44px] font-semibold">Day 5 at home</p>
          <h1 className="mt-2 font-display text-[220px] leading-[0.86]">The dentist</h1>
        </div>
        <p className="text-[28px]">Press Space to start</p>
      </div>
      <dl className="flex flex-col justify-end gap-14 bg-med-600 p-[72px] text-white">
        {[
          [STORY_PEOPLE.patient.split(',')[0], STORY_PEOPLE.patient.split(',').slice(1).join(',').trim()],
          [STORY_PEOPLE.family, STORY_PEOPLE.familyRole],
          [STORY_PEOPLE.son, STORY_PEOPLE.sonRole],
        ].map(([name, role]) => (
          <div key={name}>
            <dt className="font-display text-[72px] leading-none">{name}</dt>
            <dd className="mt-3 text-[32px] text-white/80">{role}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Her language large, plain English under it for the rest of the room. */
function Words({ text, size, gloss = true, className = '' }: { text: string; size: number; gloss?: boolean; className?: string }) {
  const en = ENGLISH[text];
  return (
    <div className={className}>
      <p lang={STORY_LANG} className="font-display text-balance" style={{ fontSize: size, lineHeight: 1.18 }}>
        {toSpokenHindi(text)}
      </p>
      {gloss && en && <p className="mt-[0.55em] text-[30px] leading-snug opacity-85">{en}</p>}
    </div>
  );
}

// ---------- her side: marigold, red only when she has it wrong ----------
function FamilySide({ step, reply, answer, question }: { step: number; reply: string; answer: string; question: string }) {
  const wrong = step === 5;
  return (
    <section
      aria-label={`${STORY_PEOPLE.family}, at home`}
      className={`relative flex h-full min-h-0 flex-col px-14 pb-12 pt-10 transition-colors duration-500 ${wrong ? 'bg-ember-600 text-white' : 'bg-marigold text-ink'}`}
    >
      <p className="text-[28px] font-semibold">{STORY_PEOPLE.family}, at home</p>
      <div className="flex min-h-0 flex-1 flex-col justify-center" key={step >= 4 ? step : 'ask'}>
        {step <= 3 && <Words text={SAID.problem} size={step === 1 ? 84 : 52} className="transition-all duration-700" />}
        {(step === 2 || step === 3) && reply && (
          <div className="mt-10 animate-arrive rounded-[28px] rounded-tr-[4px] bg-white p-8">
            <p className="text-[22px] text-ink-500">Her phone says at once</p>
            <p lang={STORY_LANG} className="mt-2 text-[32px] font-semibold leading-snug">
              {toSpokenHindi(reply)}
            </p>
          </div>
        )}
        {step === 4 && (
          <>
            <div className="animate-arrive rounded-[28px] rounded-tr-[4px] bg-med-600 p-9 text-white">
              <p className="text-[22px] text-white/80">The doctor’s answer, spoken to her</p>
              <Words text={answer} size={40} className="mt-2" />
            </div>
            {question && (
              <div className="mt-10 animate-arrive">
                <p lang={STORY_LANG} className="font-display text-[68px] leading-[1.1]">
                  {toSpokenHindi(question)}
                </p>
                <p className="mt-3 text-[30px] opacity-85">So, what will you do now?</p>
              </div>
            )}
          </>
        )}
        {wrong && <Words text={SAID.wrong} size={112} className="animate-rise" />}
      </div>
    </section>
  );
}

// ---------- the hospital's side: indigo ----------
function HospitalSide({
  step,
  c,
  answer,
  setAnswer,
  box,
  wrong,
}: {
  step: number;
  c?: CareCase;
  answer: string;
  setAnswer: (v: string) => void;
  box: React.RefObject<HTMLTextAreaElement>;
  wrong: ConfirmResult | null;
}) {
  const now = useNow(10_000);
  const points = c?.check?.key_elements.map((k) => k.name) ?? [];
  const missing = new Set(wrong?.missing ?? []);
  return (
    <section aria-label="The hospital desk" className="flex h-full min-h-0 flex-col bg-med-600 px-14 pb-12 pt-10 text-white">
      <p className="text-[28px] font-semibold">Hospital desk, Cardiology</p>
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        {step === 1 && <p className="text-[36px] text-white/60">Nothing waiting</p>}

        {(step === 2 || step === 3) && c && (
          <div className={step === 2 ? 'animate-arrive' : ''}>
            <div className="flex items-end justify-between gap-8">
              <div>
                <p className="text-[24px] text-white/75">Owner</p>
                <p className="font-display text-[56px] leading-none">{OWNER_LABEL[c.owner]}</p>
              </div>
              <div className="text-right">
                <p className="text-[24px] text-white/75">{c.urgency === 'now' ? 'Urgent' : 'Deadline'}</p>
                <p className="font-display text-[56px] leading-none tabular-nums">{c.status === 'answered' || c.status === 'solved' ? 'Answered' : timeLeft(c.due_at, now).text}</p>
              </div>
            </div>
            <div className="mt-8 rounded-[28px] rounded-bl-[4px] bg-marigold p-8 text-ink">
              <Words text={c.said} size={step === 2 ? 46 : 34} gloss={step === 2} />
            </div>
            {step === 3 && c.status !== 'answered' && c.status !== 'solved' && (
              <div className="mt-8 animate-rise">
                <label htmlFor="story-reply" className="text-[26px] font-semibold">
                  The doctor’s answer
                </label>
                <textarea
                  id="story-reply"
                  ref={box}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  rows={3}
                  lang={STORY_LANG}
                  placeholder="Click here, dictate with Wispr Flow, press Enter."
                  className="mt-3 block w-full resize-none rounded-[20px] border-0 bg-white px-7 py-6 text-[32px] leading-snug text-ink placeholder:text-ink-400 focus:outline-none focus:ring-8 focus:ring-marigold"
                />
                {checkPoints(c).length > 0 && (
                  <p className="mt-5 text-balance text-[26px] leading-snug">
                    She must be able to say back: <b className="font-semibold">{checkPoints(c).join(', ')}</b>
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="animate-arrive">
            <p className="font-display text-[72px] leading-[1.04]">Answered is not solved.</p>
            <p className="mt-6 max-w-[22ch] text-[36px] leading-snug text-white/85">The case stays open until she says it back.</p>
          </div>
        )}

        {step === 5 && wrong && (
          <div className="animate-rise">
            <p className="font-display text-[60px] leading-none">She had to say</p>
            <ul className="mt-9 space-y-5">
              {points.map((name) => {
                const miss = missing.has(name) || (missing.size === 0 && wrong.verdict === 'wrong');
                return (
                  <li key={name} className="flex items-center gap-6 text-[40px] font-medium leading-tight">
                    <span className={`grid h-16 w-16 shrink-0 place-items-center rounded-full ${miss ? 'bg-ember-600' : 'bg-sage'}`} aria-label={miss ? 'missed' : 'said'}>
                      {miss ? <CloseIcon width={32} height={32} /> : <CheckIcon width={32} height={32} />}
                    </span>
                    <span className="first-letter:uppercase">{name}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-10 text-[32px] leading-snug text-white/85">
              {wrong.result === 'human' ? 'Wrong twice. A nurse will phone her.' : 'Still open. Her phone explains again, then asks once more.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** The sentence itself crossing the seam: hers to the hospital, the doctor's back to her. */
function Crossing({ step, answer }: { step: number; answer: string }) {
  if (step !== 2 && step !== 4) return null;
  const out = step === 2;
  return (
    <div key={step} aria-hidden className={`pointer-events-none absolute left-14 top-[250px] z-10 w-[848px] ${out ? 'animate-cross-right' : 'animate-cross-left'}`}>
      <div className={`rounded-[28px] p-9 shadow-lift ${out ? 'rounded-bl-[4px] bg-white text-ink' : 'rounded-tr-[4px] bg-white text-med-700'}`}>
        <p lang={STORY_LANG} className="font-display text-[44px] leading-[1.2]">
          {toSpokenHindi(out ? SAID.problem : answer)}
        </p>
      </div>
    </div>
  );
}

/** Both sides turn the same colour, because both sides now mean the same thing. */
function Agreed({ step, c }: { step: number; c: CareCase }) {
  return (
    <div className="animate-seam absolute inset-0 z-20 flex items-center gap-20 bg-sage px-14 text-white">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-8 font-display text-[150px] leading-none">
          <CheckIcon width={130} height={130} strokeWidth={3} /> Solved
        </p>
        <Words text={SAID.right} size={step === 7 ? 50 : 72} className="mt-12 max-w-[1500px]" />
      </div>
      {step === 7 && (
        <div className="w-[520px] shrink-0 animate-rise rounded-[56px] bg-ink p-4">
          <div className="rounded-[42px] bg-white px-8 pb-14 pt-9 text-ink">
            <p className="text-[22px] text-ink-500">{STORY_PEOPLE.son}’s phone</p>
            <div className="mt-7 rounded-[24px] rounded-tr-[4px] bg-sage-50 p-7">
              <Wordmark size="sm" />
              <p className="mt-5 text-[30px] font-semibold leading-tight text-sage">
                {STORY_PEOPLE.family} explained the doctor’s answer back correctly.
              </p>
              {c.solved_at && <p className="mt-4 text-[22px] text-ink-500">{new Date(c.solved_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Closing() {
  return (
    <div className="flex h-full flex-col justify-between bg-marigold p-[72px]">
      <Wordmark onMarigold size="lg" />
      <p className="font-display text-[148px] leading-[0.96] text-ink animate-rise">{CLOSING}</p>
    </div>
  );
}
