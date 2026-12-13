// /story — the dentist story, on stage at 1920×1080. Savitri's phone on the left, the doctor's desk on the
// right, and the case moving between them. Every step calls the real API and speaks with the real voice.
// Space (or →) goes forward, R restarts this story only (clears Ramesh's history), Esc stops speech.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api, useNurseSignedIn, useStore } from '../api';
import { Wordmark } from '../components/common';
import { CheckIcon, CloseIcon } from '../components/Icons';
import { PinPad } from '../components/PinPad';
import { checkPoints } from '../shared/cases/engine';
import { answerCase, nursePost, OWNER_LABEL, timeLeft, useNow } from '../components/desk/cases';
import { CLOSING, SAID, SAMPLE_DOCTOR_ANSWER, STEPS, STORY_LANG, STORY_PATIENT_ID, STORY_PEOPLE } from '../components/story/script';
import type { CareCase, ConfirmResult } from '../shared/cases/types';
import type { DbState } from '../shared/types';
import type { SpeechProvider } from '../speech/SpeechProvider';
import { RemoteSpeechProvider } from '../speech/remoteSpeech';
import { WebSpeechProvider } from '../speech/webSpeech';

type Bubble = { who: 'family' | 'app'; text: string; tone?: 'wrong' | 'right' };
const LAST = STEPS.length + 1; // closing frame

export default function StoryPage() {
  const signedIn = useNurseSignedIn();
  if (!signedIn) {
    return (
      <div className="min-h-full grid place-items-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-6 text-center">
            <Wordmark size="lg" />
            <p className="mt-3 text-sm text-ink-500">The story runs on the real desk. Enter the ward PIN once.</p>
          </div>
          <div className="liquid-modal p-5">
            <PinPad autoEnter hint="Ward PIN" onSuccess={() => {}} />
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
  const [log, setLog] = useState<Bubble[]>([]);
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

  const push = (b: Bubble) => setLog((l) => [...l, b]);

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
        push({ who: 'family', text: SAID.problem });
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
          push({ who: 'app', text: reply });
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
        push({ who: 'app', text: sent.answer ?? text });
        await say(sent.answer ?? text);
        const q = sent.check?.question;
        if (q) {
          push({ who: 'app', text: q });
          await say(q);
        }
      } else if (step === 4) {
        // 5. the wrong answer, caught
        if (!c) throw new Error('The case is missing.');
        setStep(5);
        push({ who: 'family', text: SAID.wrong, tone: 'wrong' });
        await say(SAID.wrong);
        const r = await nursePost<ConfirmResult>(`/api/cases/${encodeURIComponent(c.id)}/confirm`, { transcript: SAID.wrong });
        setWrong(r);
        push({ who: 'app', text: r.reply });
        await say(r.reply);
      } else if (step === 5) {
        // 6. the right answer: solved
        if (!c) throw new Error('The case is missing.');
        setStep(6);
        push({ who: 'family', text: SAID.right, tone: 'right' });
        await say(SAID.right);
        const r = await nursePost<ConfirmResult>(`/api/cases/${encodeURIComponent(c.id)}/confirm`, { transcript: SAID.right });
        setRight(r);
        push({ who: 'app', text: r.reply });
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
    setLog([]);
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
      <div className="relative h-[1080px] w-[1920px] overflow-hidden bg-paper text-ink">
        {step >= LAST ? (
          <Closing />
        ) : (
          <>
            <TopBar step={step} busy={busy} />
            {(!connected || error) && (
              <p role="alert" className="absolute left-1/2 top-[84px] z-20 -translate-x-1/2 rounded-xl bg-ember-600 px-6 py-3 text-[22px] font-semibold text-white shadow-lg">
                {!connected ? 'The SamjhaKya server is not reachable.' : error}
              </p>
            )}
            {step === 0 ? (
              <Intro />
            ) : (
              <div className="absolute inset-x-16 top-[112px] bottom-[176px] grid grid-cols-[500px_minmax(0,1fr)_720px] grid-rows-[minmax(0,1fr)] gap-12">
                <Phone log={log} />
                <Lane step={step} c={c} answer={answer || c?.answer || ''} wrong={wrong} right={right} />
                <DeskSide step={step} c={c} answer={answer} setAnswer={setAnswer} box={box} />
              </div>
            )}
            {step > 0 && <Caption step={step} />}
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
    <div className="fixed inset-0 overflow-hidden bg-paper">
      <div className="absolute left-1/2 top-1/2" style={{ width: 1920, height: 1080, transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function TopBar({ step, busy }: { step: number; busy: boolean }) {
  return (
    <div className="absolute inset-x-16 top-8 flex items-center justify-between">
      <Wordmark size="lg" />
      <div className="flex items-center gap-6 text-[18px] text-ink-500">
        {busy && <span className="inline-flex items-center gap-2 text-med-700">Speaking… Space to skip</span>}
        <ol className="flex gap-2" aria-label={`Step ${step} of ${STEPS.length}`}>
          {STEPS.map((s) => (
            <li key={s.n} className={`h-2.5 w-10 rounded-full ${s.n <= step ? 'bg-med-600' : 'bg-paper-300'}`} />
          ))}
        </ol>
        <span>Space: next · R: restart</span>
      </div>
    </div>
  );
}

function Caption({ step }: { step: number }) {
  const s = STEPS[step - 1];
  if (!s) return null;
  return (
    <div className="absolute inset-x-16 bottom-14 flex items-baseline gap-6">
      <span className="font-display text-[40px] text-med-600 tabular-nums">{s.n}</span>
      <p key={s.n} className="font-display text-[48px] leading-tight text-ink animate-rise">
        {s.caption}
      </p>
    </div>
  );
}

function Intro() {
  return (
    <div className="absolute inset-x-16 top-[200px]">
      <p className="text-[28px] text-ink-500">Day 5 at home</p>
      <h1 className="mt-4 font-display text-[88px] leading-[1.05] tracking-[-0.03em] max-w-[1400px]">The dentist.</h1>
      <ul className="mt-14 grid grid-cols-3 gap-10 max-w-[1500px] text-[28px] leading-snug">
        <li>
          <b className="font-semibold">{STORY_PEOPLE.patient.split(',')[0]}</b>
          <span className="block text-ink-500">{STORY_PEOPLE.patient.split(',').slice(1).join(',').trim()}</span>
        </li>
        <li>
          <b className="font-semibold">{STORY_PEOPLE.family}</b>
          <span className="block text-ink-500">{STORY_PEOPLE.familyRole}</span>
        </li>
        <li>
          <b className="font-semibold">{STORY_PEOPLE.son}</b>
          <span className="block text-ink-500">{STORY_PEOPLE.sonRole}</span>
        </li>
      </ul>
      <p className="mt-20 text-[24px] text-ink-500">Press Space to start.</p>
    </div>
  );
}

// ---------- Savitri's phone ----------
function Phone({ log }: { log: Bubble[] }) {
  const list = useRef<HTMLDivElement>(null);
  // scroll only the phone, never the stage around it
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [log.length]);
  return (
    <section aria-label={`${STORY_PEOPLE.family}'s phone`} className="h-full min-h-0 rounded-[56px] bg-ink p-3 shadow-lift">
      <div className="night flex h-full flex-col overflow-hidden rounded-[46px]">
        <header className="px-8 pt-8 pb-4 text-[20px] text-paper/70">
          <span className="font-semibold text-paper">{STORY_PEOPLE.family}</span> · family line
        </header>
        <div ref={list} className="flex-1 overflow-y-auto px-6 pb-6 space-y-4">
          {log.map((b, i) => (
            <div key={i} className={`flex ${b.who === 'family' ? 'justify-end' : 'justify-start'} animate-rise`}>
              <p
                lang={STORY_LANG}
                className={`max-w-[88%] rounded-[22px] px-5 py-3 text-[21px] leading-snug ${
                  b.who === 'family'
                    ? b.tone === 'wrong'
                      ? 'rounded-br-md bg-ember-600 text-white'
                      : b.tone === 'right'
                        ? 'rounded-br-md bg-sage text-white'
                        : 'rounded-br-md bg-white text-ink'
                    : 'rounded-bl-md bg-white/10 text-paper'
                }`}
              >
                {b.text}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------- the lane between them: the signature ----------
function Lane({ step, c, answer, wrong, right }: { step: number; c?: CareCase; answer: string; wrong: ConfirmResult | null; right: ConfirmResult | null }) {
  if (step === 5 && wrong) return <Caught wrong={wrong} c={c} />;
  if (step >= 6 && right?.result === 'solved') {
    return (
      <div className="grid h-full place-items-center">
        {step === 7 ? (
          <SonsPhone c={right.case} />
        ) : (
          <div className="text-center animate-rise">
            <span className="mx-auto grid h-36 w-36 place-items-center rounded-full bg-sage text-white" aria-hidden>
              <CheckIcon width={72} height={72} />
            </span>
            <p className="mt-8 font-display text-[56px] text-sage">Solved</p>
            <p className="mt-2 text-[26px] text-ink-500">because she explained it back</p>
          </div>
        )}
      </div>
    );
  }
  // the sentence travelling: family words go right, the answer comes back left
  const goingRight = step <= 2;
  const words = goingRight ? SAID.problem : answer.trim();
  const at = step === 1 ? 'left' : step === 2 ? 'right' : step === 3 ? 'right' : 'left';
  if (!words) return <div />;
  return (
    <div className="relative h-full" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-px border-t-2 border-dashed border-paper-300" />
      <div
        className="absolute top-1/2 w-[86%] -translate-y-1/2 rounded-2xl border border-paper-300 bg-white p-6 shadow-lift transition-[left] duration-[1100ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{ left: at === 'left' ? '0%' : '14%' }}
      >
        <p className="text-[18px] font-medium text-ink-500">{goingRight ? `${STORY_PEOPLE.family}’s words` : 'The doctor’s answer'}</p>
        <p lang={STORY_LANG} className="mt-2 text-[28px] leading-snug text-ink">
          “{words}”
        </p>
      </div>
    </div>
  );
}

function Caught({ wrong, c }: { wrong: ConfirmResult; c?: CareCase }) {
  const points = c?.check?.key_elements.map((k) => k.name) ?? [];
  const missing = new Set(wrong.missing ?? []);
  return (
    <div className="flex h-full flex-col justify-center gap-6 animate-rise">
      <div className="rounded-3xl border-[3px] border-ember-600 bg-white p-8">
        <p className="flex items-center gap-3 text-[22px] font-semibold text-ember-700">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-ember-600 text-white" aria-hidden>
            <CloseIcon width={20} height={20} />
          </span>
          She said
        </p>
        <p lang={STORY_LANG} className="mt-3 font-display text-[48px] leading-tight text-ink">
          “{SAID.wrong}”
        </p>
      </div>
      <div className="rounded-3xl border border-paper-300 bg-white p-8">
        <p className="text-[22px] font-semibold text-ink">She needed to say</p>
        {points.length ? (
          <ul className="mt-4 space-y-3">
            {points.map((name) => {
              const miss = missing.has(name) || (missing.size === 0 && wrong.verdict === 'wrong');
              return (
                <li key={name} className="flex items-center gap-4 text-[30px] leading-snug">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${miss ? 'bg-ember-50 text-ember-700' : 'bg-paper-200 text-ink-500'}`} aria-label={miss ? 'missed' : 'said'}>
                    {miss ? <CloseIcon width={20} height={20} /> : <CheckIcon width={20} height={20} />}
                  </span>
                  <span className={miss ? 'text-ink' : 'text-ink-500'}>{name}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p lang={STORY_LANG} className="mt-3 text-[30px] text-ink">
            “{SAID.right}”
          </p>
        )}
        <p className="mt-6 text-[22px] text-ink-500">
          {wrong.result === 'human' ? 'Wrong twice: a nurse will call her.' : 'Explained again. She will be asked once more.'}
        </p>
      </div>
    </div>
  );
}

function SonsPhone({ c }: { c: CareCase }) {
  return (
    <div className="w-[440px] rounded-[48px] bg-ink p-3 shadow-lift animate-rise">
      <div className="rounded-[38px] bg-paper px-6 pb-10 pt-8">
        <p className="text-center text-[18px] text-ink-500">{STORY_PEOPLE.son}’s phone</p>
        <div className="mt-6 rounded-2xl bg-white border border-paper-300 p-5">
          <p className="flex items-center gap-2 text-[16px] font-semibold text-ink-500">
            <span className="grid h-6 w-6 place-items-center rounded-md bg-med-600 text-white" aria-hidden>
              <CheckIcon width={14} height={14} />
            </span>
            SamjhaKya
          </p>
          <p className="mt-2 text-[22px] font-semibold text-ink">{c.title}</p>
          <p className="mt-1 text-[20px] leading-snug text-sage font-semibold">Solved: {STORY_PEOPLE.family} explained the doctor’s answer back correctly.</p>
          {c.solved_at && <p className="mt-2 text-[16px] text-ink-500">{new Date(c.solved_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
        </div>
      </div>
    </div>
  );
}

// ---------- the doctor's desk ----------
function DeskSide({
  step,
  c,
  answer,
  setAnswer,
  box,
}: {
  step: number;
  c?: CareCase;
  answer: string;
  setAnswer: (v: string) => void;
  box: React.RefObject<HTMLTextAreaElement>;
}) {
  const now = useNow(10_000);
  const show = step >= 2 && c;
  return (
    <section aria-label="The hospital desk" className="h-full min-h-0 overflow-y-auto rounded-[32px] border border-paper-300 bg-white shadow-soft">
      <header className="flex items-center justify-between border-b border-paper-300 px-8 py-5 text-[20px]">
        <span className="font-semibold text-ink">Hospital desk</span>
        <span className="text-ink-500">Cardiology</span>
      </header>
      {!show ? (
        <p className="px-8 py-10 text-[24px] text-ink-400">Nothing waiting.</p>
      ) : (
        <div className="px-8 py-6 animate-rise">
          <p className="flex flex-wrap items-center gap-x-4 text-[20px]">
            {c.urgency === 'now' && c.status !== 'solved' && c.status !== 'answered' && <span className="font-semibold text-ember-700">Urgent</span>}
            <span className="text-ink-500">For: {OWNER_LABEL[c.owner]}</span>
            {c.status !== 'solved' && c.status !== 'answered' && <span className="font-semibold tabular-nums text-ink">{timeLeft(c.due_at, now).text}</span>}
            <StatusTag c={c} />
          </p>
          <p lang={STORY_LANG} className="mt-4 font-display text-[34px] leading-tight text-ink">
            “{c.said}”
          </p>
          <p className="mt-2 text-[20px] text-ink-500">{c.title}</p>

          {step === 3 && c.status !== 'answered' && c.status !== 'solved' && (
            <div className="mt-6">
              <label htmlFor="story-reply" className="text-[20px] font-semibold text-ink">
                Doctor’s answer
              </label>
              <textarea
                id="story-reply"
                ref={box}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                rows={3}
                lang={STORY_LANG}
                placeholder="Click here and dictate with Wispr Flow, then press Enter."
                className="mt-2 block w-full rounded-2xl border-2 border-med-600 px-5 py-4 text-[24px] leading-snug text-ink placeholder:text-ink-400 focus:outline-none focus:ring-4 focus:ring-med-100"
              />
              {checkPoints(c).length > 0 && (
                <p className="mt-3 text-[18px] text-ink-700">
                  She must be able to say back: <b className="font-semibold">{checkPoints(c).join(' · ')}</b>
                </p>
              )}
            </div>
          )}

          {(c.status === 'answered' || c.status === 'solved') && c.answer && (
            <div className="mt-6 border-t border-paper-300 pt-5">
              <p className="text-[18px] font-semibold text-ink-500">Answered</p>
              <p lang={STORY_LANG} className="mt-1 text-[22px] leading-snug text-ink">
                “{c.answer}”
              </p>
            </div>
          )}

          {c.events.filter((e) => e.verdict).length > 0 && (
            <ol className="mt-5 space-y-2">
              {c.events
                .filter((e) => e.verdict)
                .map((e, i) => (
                  <li key={i} className="flex items-start gap-3 text-[20px]">
                    <span
                      className={`mt-1 shrink-0 rounded-md px-2 py-0.5 text-[16px] font-semibold ${
                        e.verdict === 'understood' ? 'bg-sage-50 text-sage' : e.verdict === 'partly' ? 'bg-amber-50 text-amber-900' : 'bg-ember-50 text-ember-700'
                      }`}
                    >
                      {e.verdict === 'understood' ? 'Explained back' : e.verdict === 'partly' ? 'Partly' : 'Wrong'}
                    </span>
                    <span lang={STORY_LANG} className="text-ink">
                      “{e.text}”
                    </span>
                  </li>
                ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

function StatusTag({ c }: { c: CareCase }) {
  if (c.status === 'solved') return <span className="rounded-lg bg-sage px-3 py-1 text-[18px] font-semibold text-white">Solved</span>;
  if (c.status === 'answered') return <span className="rounded-lg bg-med-50 px-3 py-1 text-[18px] font-semibold text-med-800">Answered, waiting for her</span>;
  return <span className="rounded-lg bg-paper-200 px-3 py-1 text-[18px] font-semibold text-ink-700">Open</span>;
}

function Closing() {
  return (
    <div className="grid h-full place-items-center bg-white">
      <div className="text-center animate-rise">
        <p className="font-display text-[80px] leading-[1.1] tracking-[-0.03em] text-ink max-w-[1500px]">{CLOSING}</p>
        <div className="mt-16 flex justify-center">
          <Wordmark size="lg" />
        </div>
      </div>
    </div>
  );
}
