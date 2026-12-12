// "Now be Savitri": the visitor answers the closing question and the REAL engine grades it, in the browser.
// Nothing is faked and nothing is saved: the same openCase / answerCase / confirmCase the server runs.
import { useMemo, useState } from 'react';
import { useVoice } from '../../features/care/hooks';
import { answerCase, checkPoints, confirmCase, openCase } from '../../shared/cases/engine';
import type { ConfirmResult } from '../../shared/cases/types';
import { toSpokenHindi } from '../../shared/hindiSpeech';
import { CheckIcon, CloseIcon, MicSmallIcon } from '../Icons';
import { ENGLISH, SAID, SAMPLE_DOCTOR_ANSWER, STORY_LANG, STORY_PATIENT_ID, STORY_PEOPLE } from './script';

const NOD = 'Haan haan, samajh gayi.';
const LINES: { said: string; hindi: string; english: string }[] = [
  { said: SAID.wrong, hindi: toSpokenHindi(SAID.wrong), english: ENGLISH[SAID.wrong] },
  { said: NOD, hindi: 'हाँ हाँ, समझ गई।', english: 'Yes yes, understood.' },
  { said: SAID.right, hindi: toSpokenHindi(SAID.right), english: ENGLISH[SAID.right] },
];

function useStoryCase() {
  return useMemo(() => {
    const now = Date.now();
    const { case: c } = openCase(
      { patient_id: STORY_PATIENT_ID, said: SAID.problem, lang: STORY_LANG, source: 'line' } as Parameters<typeof openCase>[0],
      { id: 'front-page', nowMs: now, instructions: [], cases: [] },
    );
    return answerCase(c, SAMPLE_DOCTOR_ANSWER, now, { sayBack: checkPoints(c) });
  }, []);
}

export function TryIt() {
  const base = useStoryCase();
  const voice = useVoice(STORY_LANG);
  const [said, setSaid] = useState('');
  const [result, setResult] = useState<ConfirmResult | null>(null);
  const [notHeard, setNotHeard] = useState(false);

  const grade = (words: string) => {
    setSaid(words);
    setResult(confirmCase(base, words, Date.now()));
  };
  const speak = () =>
    voice.busy
      ? voice.finish()
      : void voice.run(async () => {
          setNotHeard(false);
          const words = await voice.hear();
          if (words) grade(words);
          else setNotHeard(true);
        });

  const known = LINES.find((l) => l.said === said);
  const solved = result?.result === 'solved';
  const danger = result?.case.kind === 'emergency';
  const points = base.check?.key_elements.map((k) => k.name) ?? [];
  const missing = new Set(result?.missing ?? []);

  return (
    <div className="grid content-start gap-2.5">
      <Line who={`${STORY_PEOPLE.family}, caring for her husband at home`} text={SAID.problem} voice={voice} cls="voice-family bg-white mr-6 sm:mr-16" />
      <Line who="His heart doctor" text={SAMPLE_DOCTOR_ANSWER} voice={voice} cls="voice-hospital ml-6 sm:ml-16" />

      {!result ? (
        <section className="animate-rise pt-1 [@media(min-height:860px)]:pt-3" aria-labelledby="try-it">
          <h2 id="try-it" className="font-display text-[26px] leading-tight sm:text-[30px]">
            Now be {STORY_PEOPLE.family}. What will you do?
          </h2>
          <div className="mt-3 grid gap-2">
            {LINES.map((l) => (
              <button
                key={l.said}
                type="button"
                disabled={voice.busy}
                onClick={() => grade(l.said)}
                className="group flex items-baseline justify-between gap-4 rounded-xl border-2 border-ink/85 px-4 py-2 text-left transition-[background-color,color,transform] hover:bg-ink hover:text-white active:scale-[0.99] disabled:opacity-50"
              >
                <span lang="hi" className="text-[19px] font-semibold">
                  {l.hindi}
                </span>
                <span className="hidden text-right text-[15px] sm:inline">{l.english}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={speak}
              className="inline-flex min-h-[52px] items-center justify-center gap-3 rounded-xl bg-ink px-5 text-[18px] font-semibold text-white transition-transform active:scale-[0.99]"
            >
              <MicSmallIcon width={20} height={20} />
              {voice.state === 'listening' ? voice.interim || 'Listening. Tap when done.' : voice.state === 'thinking' ? 'Checking' : 'Or say it in your own words'}
            </button>
          </div>
          {(voice.problem || notHeard) && (
            <p role="status" className="mt-2 text-[16px] font-semibold">
              {voice.problem === 'mic' ? 'The microphone is blocked. Pick a line above instead.' : 'We could not hear that. Pick a line above instead.'}
            </p>
          )}
        </section>
      ) : (
        <section aria-live="polite" className={`animate-rise ${solved ? 'voice-solved' : 'voice-wrong'} p-5 sm:p-6`}>
          <p lang="hi" className="text-[20px] font-medium opacity-90">
            “{known?.hindi ?? said}”
          </p>
          <p className="mt-2 font-display text-[38px] leading-none sm:text-[46px]">{solved ? 'Solved.' : danger ? 'Danger sign.' : 'Not solved.'}</p>
          {danger ? (
            <p className="mt-3 text-[18px]">This goes straight to 108 and the hospital, whatever the question was.</p>
          ) : (
            <ul className="mt-4 grid gap-1.5">
              {points.map((name) => {
                const ok = solved || !missing.has(name);
                return (
                  <li key={name} className="flex items-center gap-3 text-[18px] font-medium">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/20" aria-label={ok ? 'said' : 'missing'}>
                      {ok ? <CheckIcon width={15} height={15} /> : <CloseIcon width={15} height={15} />}
                    </span>
                    <span className="first-letter:uppercase">{name}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 text-[17px]">{solved ? 'The case closes, and the family can see it.' : danger ? '' : 'The app explains again, then asks once more. After two wrong answers a person phones.'}</p>
          <button type="button" onClick={() => setResult(null)} className="mt-4 min-h-[48px] rounded-xl bg-white px-5 text-[17px] font-semibold text-ink transition-transform active:scale-[0.98]">
            Try another answer
          </button>
        </section>
      )}
    </div>
  );
}

function Line({ who, text, voice, cls }: { who: string; text: string; voice: ReturnType<typeof useVoice>; cls: string }) {
  return (
    <button
      type="button"
      onClick={() => (voice.busy ? voice.finish() : void voice.run(() => voice.say(text)))}
      className={`${cls} group block px-5 py-3 [@media(min-height:860px)]:py-4 text-left transition-transform active:scale-[0.99]`}
      aria-label={`Hear it: ${who}`}
    >
      <span className="flex items-center justify-between gap-4 text-[15px] opacity-85">
        <span>{who}</span>
        <span className="font-semibold underline underline-offset-4">Listen</span>
      </span>
      <span lang="hi" className="mt-1 block text-[21px] font-semibold leading-[1.35] sm:text-[23px]">
        {toSpokenHindi(text)}
      </span>
      <span className="mt-1 block text-[16px] opacity-85">{ENGLISH[text]}</span>
    </button>
  );
}
