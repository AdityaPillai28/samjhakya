// The bedside check as a hands-on, simulated app: pick a sample patient and a language, start, then answer as the caregiver.
// Wrong answers are caught against the sample signed plan, explained again, and escalated to the nurse desk if still unclear.
// Everything here is sample data and simulated. Lines come from src/shared/seed.ts.
import { useEffect, useRef, useState } from 'react';
import { Check, Mic, RotateCcw, ShieldAlert, Volume2, BellRing, Play } from 'lucide-react';

type Lang = 'hi' | 'kn' | 'en';
const PATIENTS = [
  { id: 'ramesh', name: 'Ramesh Kumar', age: 62, carer: 'Savitri', rel: 'wife', lang: 'hi' as Lang },
  { id: 'manjunath', name: 'Manjunath Gowda', age: 58, carer: 'Kavya', rel: 'daughter', lang: 'kn' as Lang },
  { id: 'joseph', name: 'Joseph D’Souza', age: 70, carer: 'Maria', rel: 'wife', lang: 'en' as Lang },
];
const LANGS: { id: Lang; label: string; voice: string }[] = [
  { id: 'hi', label: 'हिन्दी', voice: 'hi-IN' },
  { id: 'kn', label: 'ಕನ್ನಡ', voice: 'kn-IN' },
  { id: 'en', label: 'English', voice: 'en-IN' },
];
const PLAN = 'Clopidogrel 75 mg (blood thinner): once daily after breakfast for 12 months. Never stop unless the doctor says.';
const KEYS = ['After breakfast', '12 months', 'Only doctor stops'];
const T: Record<Lang, { q: string; re: string; right: string; wrong: string; unsure: string; gloss: { q: string; re: string } }> = {
  hi: {
    q: 'Yeh khoon patla karne wali goli din mein kab deni hai, aur kitne mahine tak?',
    re: 'Yeh goli roz nashte ke baad leni hai, poore 12 mahine. Dard na ho tab bhi. Doctor bolein tabhi band karna.',
    right: 'Roz nashte ke baad, poore 12 mahine. Doctor bolein tabhi band karenge.',
    wrong: 'Jab tak dard hai, tab tak dena hai.',
    unsure: 'Subah dena hai… ek mahine tak?',
    gloss: { q: 'When in the day is this blood thinner given, and for how many months?', re: 'Every day after breakfast, a full 12 months. Even without pain. Stop only when the doctor says.' },
  },
  kn: {
    q: 'ಈ ಮಾತ್ರೆಯನ್ನು ದಿನದಲ್ಲಿ ಯಾವಾಗ, ಎಷ್ಟು ತಿಂಗಳು ಕೊಡಬೇಕು?',
    re: 'ಈ ಮಾತ್ರೆಯನ್ನು ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ, ಪೂರ್ತಿ ಹನ್ನೆರಡು ತಿಂಗಳು ಕೊಡಿ. ನೋವು ಇಲ್ಲದಿದ್ದರೂ ಕೊಡಿ. ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸಿ.',
    right: 'ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ, ಹನ್ನೆರಡು ತಿಂಗಳು. ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸುತ್ತೇವೆ.',
    wrong: 'ನೋವು ಇರುವವರೆಗೆ ಕೊಡುತ್ತೇನೆ.',
    unsure: 'ಬೆಳಿಗ್ಗೆ… ಒಂದು ತಿಂಗಳು?',
    gloss: { q: 'When in the day is this tablet given, and for how many months?', re: 'Every day after breakfast, a full 12 months. Even without pain. Stop only when the doctor says.' },
  },
  en: {
    q: 'Tell me when in the day this blood thinner is given, and for how many months.',
    re: 'Give it every day after breakfast, for a full 12 months. Give it even when there is no pain. Stop it only when the doctor says.',
    right: 'Every day after breakfast, for 12 months. Only the doctor can stop it.',
    wrong: 'Until the pain goes away.',
    unsure: 'In the morning… for one month?',
    gloss: { q: '', re: '' },
  },
};
const GLOSS_ANS: Record<string, string> = { right: 'Every day after breakfast, 12 months. Only the doctor stops it.', wrong: 'As long as there is pain.', unsure: 'In the morning… for one month?' };

type Msg = { id: number; who: 'app' | 'fam' | 'sys'; text?: string; gloss?: string; kind?: 'right' | 'wrong' | 'unsure' | 'nurse' | 'done' };
type Phase = 'setup' | 'typing' | 'answer' | 'listening' | 'checking' | 'done' | 'nurse';
const STAGE: Record<Phase, number> = { setup: -1, typing: 0, answer: 1, listening: 1, checking: 2, done: 3, nurse: 3 };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function ExplainBack() {
  const [pid, setPid] = useState(PATIENTS[0].id);
  const [lang, setLang] = useState<Lang>('hi');
  const [phase, setPhase] = useState<Phase>('setup');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [tries, setTries] = useState(0);
  const [keys, setKeys] = useState<boolean[]>([false, false, false]);
  const run = useRef(0);
  const thread = useRef<HTMLOListElement>(null);
  const p = PATIENTS.find((x) => x.id === pid)!;
  const t = T[lang];
  const add = (m: Omit<Msg, 'id'>) => setMsgs((ms) => [...ms, { ...m, id: Date.now() + Math.random() }]);

  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, phase]);
  useEffect(() => () => { run.current++; window.speechSynthesis?.cancel(); }, []);

  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANGS.find((l) => l.id === lang)!.voice;
    u.rate = 0.95;
    window.speechSynthesis.speak(u);
  };

  const appSays = async (text: string, gloss?: string) => {
    const r = run.current;
    setPhase('typing');
    await wait(1100);
    if (r !== run.current) return false;
    add({ who: 'app', text, gloss });
    await wait(450);
    return r === run.current;
  };

  const start = async () => {
    run.current++;
    setMsgs([]);
    setTries(0);
    setKeys([false, false, false]);
    if (await appSays(t.q, t.gloss.q || undefined)) setPhase('answer');
  };

  const answer = async (kind: 'right' | 'wrong' | 'unsure') => {
    const r = run.current;
    setPhase('listening');
    await wait(1500);
    if (r !== run.current) return;
    add({ who: 'fam', text: t[kind], gloss: lang === 'en' ? undefined : GLOSS_ANS[kind], kind });
    setPhase('checking');
    await wait(1300);
    if (r !== run.current) return;
    if (kind === 'right') {
      setKeys([true, true, true]);
      add({ who: 'sys', kind: 'right', text: 'Matches the signed plan' });
      await wait(900);
      if (r !== run.current) return;
      add({ who: 'sys', kind: 'done' });
      setPhase('done');
      return;
    }
    setKeys(kind === 'unsure' ? [true, false, false] : [false, false, false]);
    add({ who: 'sys', kind: 'wrong', text: kind === 'wrong' ? 'Contradicts the plan: “once daily”, “never stop”' : 'Missing: “12 months”, “only the doctor stops it”' });
    const n = tries + 1;
    setTries(n);
    await wait(900);
    if (r !== run.current) return;
    if (n >= 2) {
      add({ who: 'sys', kind: 'nurse' });
      setPhase('nurse');
      return;
    }
    if (await appSays(t.re, t.gloss.re || undefined)) setPhase('answer');
  };

  const reset = () => {
    run.current++;
    window.speechSynthesis?.cancel();
    setPhase('setup');
    setMsgs([]);
    setTries(0);
    setKeys([false, false, false]);
  };
  const status: Record<Phase, string> = { setup: 'Ready', typing: 'Speaking', answer: 'Your turn', listening: 'Listening', checking: 'Checking', done: 'Understood', nurse: 'Sent to nurse' };

  return (
    <section id="demo" className="eb2" aria-labelledby="demo-h">
      <div className="eb2-bg" aria-hidden />
      <div className="wrap relative grid gap-10 lg:gap-16 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-start">
        <div className="lg:sticky lg:top-28">
          <p className="label">[ 2 ] Try the bedside check · simulated</p>
          <h2 id="demo-h" className="h2 mt-5">You be the family.</h2>
          <p className="lede mt-6">Pick a sample patient and a language, start the check, and answer the way a tired relative might. Then try answering wrongly.</p>
          <ol className="eb2-legend">
            {['It asks, out loud', 'You answer', 'Checked against the signed plan', 'Explained again, or sent to the nurse'].map((s, i) => (
              <li key={s} className={i <= STAGE[phase] ? 'is-on' : ''}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                {s}
              </li>
            ))}
          </ol>
          <p className="mt-8 text-[13px] text-ink-500 max-w-[420px]">Sample patients and plan. The signed plan is the source of truth: SamjhaKya checks answers against it and never decides what is medically correct.</p>
        </div>

        <figure className="eb2-app" aria-label="Simulated bedside check">
          <div className="eb2-top">
            <div className="flex items-center gap-3 min-w-0">
              <span className="eb2-avatar" aria-hidden>{p.name[0]}</span>
              <div className="min-w-0">
                <p className="font-medium leading-tight truncate">{p.name}, {p.age}</p>
                <p className="text-[12.5px] text-ink-500">With {p.carer}, {p.rel} · Bed 12</p>
              </div>
            </div>
            <span className={`eb2-status s-${phase}`}>
              <i aria-hidden />
              {status[phase]}
            </span>
          </div>

          <div className="eb2-plan">
            <div className="min-w-0">
              <p className="label !text-[10.5px]">Signed plan · sample · item 1 of 6</p>
              <p className="mt-1 text-[13.5px] leading-snug">{PLAN}</p>
            </div>
            <ul className="eb2-keys" aria-label="Key parts the answer must include">
              {KEYS.map((k, i) => (
                <li key={k} className={keys[i] ? 'is-hit' : ''}>
                  {keys[i] ? <Check size={11} aria-hidden /> : <span aria-hidden>○</span>}
                  {k}
                </li>
              ))}
            </ul>
          </div>

          {phase === 'setup' ? (
            <div className="eb2-setup">
              <fieldset>
                <legend className="label !text-[10.5px]">1 · Sample patient</legend>
                <div className="eb2-choices">
                  {PATIENTS.map((x) => (
                    <button key={x.id} type="button" aria-pressed={pid === x.id} onClick={() => { setPid(x.id); setLang(x.lang); }} className="eb2-choice">
                      <span className="font-medium">{x.name}</span>
                      <span className="text-[12.5px] text-ink-500">{x.carer}, {x.rel}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="mt-5">
                <legend className="label !text-[10.5px]">2 · Language</legend>
                <div className="eb2-seg" role="radiogroup" aria-label="Language">
                  <span className="eb2-seg-thumb" style={{ transform: `translateX(${LANGS.findIndex((l) => l.id === lang) * 100}%)` }} aria-hidden />
                  {LANGS.map((l) => (
                    <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} onClick={() => setLang(l.id)}>{l.label}</button>
                  ))}
                </div>
              </fieldset>
              <button type="button" onClick={start} className="eb2-start">
                <span className="eb2-start-icon"><Play size={15} aria-hidden /></span>
                Start the check
              </button>
            </div>
          ) : (
            <ol ref={thread} className="eb2-thread" aria-live="polite">
              {msgs.map((m) =>
                m.who === 'sys' ? (
                  <li key={m.id} className="eb2-in">
                    {m.kind === 'done' ? (
                      <div className="eb2-done">
                        <span className="eb-done-mark" aria-hidden><Check size={20} /></span>
                        <div>
                          <p className="font-display font-medium text-[22px] leading-none tracking-[-0.03em]">Understood</p>
                          <p className="mt-1 text-[12.5px] text-ink-500">Saved to the discharge record · exact words · {tries ? 'explained twice' : 'first try'} · no nurse needed</p>
                        </div>
                      </div>
                    ) : m.kind === 'nurse' ? (
                      <div className="eb2-nurse">
                        <BellRing size={18} aria-hidden className="shrink-0" />
                        <div>
                          <p className="font-medium">Sent to the nurse desk · Important</p>
                          <p className="text-[12.5px] opacity-80">{p.name}: clopidogrel stop rule still unclear after two explanations. A nurse comes to the bed before discharge.</p>
                        </div>
                      </div>
                    ) : (
                      <p className={`eb-flag ${m.kind === 'right' ? 'ok' : 'bad'} !mt-0`}>
                        {m.kind === 'right' ? <Check size={13} aria-hidden /> : <ShieldAlert size={13} aria-hidden />} {m.text}
                      </p>
                    )}
                  </li>
                ) : (
                  <li key={m.id} className={`eb2-in ${m.who === 'fam' ? 'self-end text-right' : ''}`}>
                    <p className={`eb-who ${m.who === 'fam' ? '!justify-end' : ''}`}>{m.who === 'app' ? 'SamjhaKya' : <><Mic size={12} aria-hidden /> {p.carer}</>}</p>
                    <div lang={lang} className={`${m.who === 'app' ? 'bubble-app' : 'bubble-family'} eb2-bubble`}>
                      {m.text}
                      {m.who === 'app' && (
                        <button type="button" className="eb2-listen" onClick={() => speak(m.text!)} aria-label="Hear it spoken">
                          <Volume2 size={14} aria-hidden />
                        </button>
                      )}
                    </div>
                    {m.gloss && <p className="eb2-gloss">{m.gloss}</p>}
                  </li>
                ),
              )}
              {phase === 'typing' && (
                <li className="eb2-in"><div className="bubble-app eb2-dots" aria-label="SamjhaKya is speaking"><i /><i /><i /></div></li>
              )}
              {phase === 'listening' && (
                <li className="eb2-in self-end"><div className="bubble-family eb2-mic"><span className="eb2-bars" aria-hidden><i /><i /><i /><i /><i /><i /><i /></span>Listening…</div></li>
              )}
              {phase === 'checking' && (
                <li className="eb2-in"><p className="eb2-checking"><span aria-hidden />Comparing with the signed plan…</p></li>
              )}
            </ol>
          )}

          <div className="eb2-dock">
            {phase === 'answer' ? (
              <>
                <p className="label !text-[10.5px] w-full">Answer as {p.carer} · tap to speak</p>
                <button type="button" onClick={() => answer('right')} className="eb2-ans"><Mic size={14} aria-hidden className="shrink-0" /><span lang={lang}>{t.right}</span></button>
                <button type="button" onClick={() => answer(tries ? 'unsure' : 'wrong')} className="eb2-ans"><Mic size={14} aria-hidden className="shrink-0" /><span lang={lang}>{tries ? t.unsure : t.wrong}</span></button>
              </>
            ) : phase === 'done' || phase === 'nurse' ? (
              <button type="button" onClick={reset} className="eb2-replay"><RotateCcw size={14} aria-hidden /> {phase === 'done' ? 'Replay, and answer wrongly this time' : 'Replay'}</button>
            ) : phase !== 'setup' ? (
              <p className="text-[13px] text-ink-500">{phase === 'listening' ? 'Microphone on (simulated)' : phase === 'checking' ? 'Matching key parts of the plan' : 'Speaking in ' + LANGS.find((l) => l.id === lang)!.label}</p>
            ) : (
              <p className="text-[13px] text-ink-500">Simulated · no microphone used · sample data</p>
            )}
          </div>
        </figure>
      </div>
    </section>
  );
}
