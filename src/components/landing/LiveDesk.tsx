// "For hospitals": one sample case plays through the desk when it scrolls into view.
// New concern → urgency → owner → doctor answers → family hears it and says it back → closed. Replayable; step chips jump.
import { useEffect, useRef, useState } from 'react';
import { BellRing, Check, Mic, RotateCcw, Stethoscope } from 'lucide-react';
import { SAID, SAMPLE_DOCTOR_ANSWER } from '../story/script';
import { prefersReducedMotion } from './motion';

const STEPS = ['Concern arrives', 'Urgency set', 'Owner assigned', 'Doctor answers', 'Family says it back', 'Closed'];
const LAST = STEPS.length - 1;

export default function LiveDesk() {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (prefersReducedMotion()) { setStep(LAST); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPlaying(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    if (step >= LAST) { setPlaying(false); return; }
    const id = setTimeout(() => setStep((s) => s + 1), step < 0 ? 400 : 2100);
    return () => clearTimeout(id);
  }, [playing, step]);

  const at = (i: number) => step >= i;
  const replay = () => { setStep(-1); setPlaying(true); };

  return (
    <section ref={root} id="hospital" className="section ld" aria-labelledby="hospital-h">
      <div className="wrap">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
          <div>
            <p className="label">[ 4 ] For hospitals</p>
            <h2 id="hospital-h" className="h2 mt-5 max-w-[640px]">The hospital stays in the loop.</h2>
          </div>
          <p className="lede">Problems from home reach the nurse desk with an urgency, an owner and a due time. Nothing closes until the family has understood the answer.</p>
        </div>

        <div className="ld-steps" role="group" aria-label="Play one sample case">
          {STEPS.map((s, i) => (
            <button key={s} type="button" onClick={() => { setPlaying(false); setStep(i); }} className={`ld-step ${at(i) ? 'is-done' : ''} ${step === i ? 'is-now' : ''}`}>
              <span className="ld-step-bar" aria-hidden><span style={{ animationPlayState: playing && step + 1 === i ? 'running' : 'paused' }} className={playing && step + 1 === i ? 'is-fill' : ''} /></span>
              {s}
            </button>
          ))}
          <button type="button" onClick={replay} className="eb-replay"><RotateCcw size={14} aria-hidden /> Replay</button>
        </div>

        <div className="ld-stage">
          {/* nurse desk */}
          <div className="panel ld-desk" aria-label="Sample nurse desk">
            <div className="panel-head">
              <span className="font-medium flex items-center gap-2">Nurse desk · Ward 4 <span className="ld-live"><i />Live</span></span>
              <span className="demo-tag bg-paper-200 text-ink-500">Sample</span>
            </div>
            <ul>
              <li className={`queue-row ld-new ${at(0) ? 'is-in' : ''} ${at(5) ? 'is-closed' : ''}`}>
                <span className={`urgency ${at(1) ? 'urgency-warn' : 'ld-pending'}`}>{at(5) ? 'Solved' : at(1) ? 'Today' : 'Triage…'}</span>
                <div className="min-w-0">
                  <p lang="hi" className="font-medium truncate">“{SAID.problem}”</p>
                  <p className="text-sm text-ink-500 truncate">Ramesh K. · Day 5 · Hindi · {at(1) ? 'No danger signs · medicine question' : 'checking for danger signs first'}</p>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-right text-sm shrink-0">
                  {at(2) ? (
                    <span className="ld-owner"><span className="ld-ava">R</span><span><span className="block font-medium">Dr. Rao</span><span className="text-ink-500">Due 4 pm</span></span></span>
                  ) : (
                    <span className="text-ink-400">Unassigned</span>
                  )}
                </div>
                {at(0) && !at(1) && <BellRing size={16} className="ld-bell" aria-hidden />}
              </li>
              <li className="queue-row">
                <span className="urgency urgency-bad">Urgent</span>
                <div className="min-w-0">
                  <p lang="hi" className="font-medium truncate">“Saans phool rahi hai, raat se.”</p>
                  <p className="text-sm text-ink-500 truncate">Day 4 · Hindi · Danger sign. Family told to call 108.</p>
                </div>
                <div className="hidden sm:block text-right text-sm shrink-0"><p className="font-medium">Ward nurse</p><p className="text-ink-500">Now</p></div>
              </li>
              <li className="queue-row">
                <span className="urgency urgency-calm">Routine</span>
                <div className="min-w-0">
                  <p className="font-medium truncate">“Tablets will finish on Friday.”</p>
                  <p className="text-sm text-ink-500 truncate">Day 9 · English · Refill before supply runs out.</p>
                </div>
                <div className="hidden sm:block text-right text-sm shrink-0"><p className="font-medium">Pharmacy</p><p className="text-ink-500">Tomorrow</p></div>
              </li>
            </ul>
          </div>

          {/* connector */}
          <svg className="ld-wire" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <path d="M0 30 C 50 30, 50 70, 100 70" pathLength={1} style={{ strokeDashoffset: at(3) ? 0 : 1 }} />
          </svg>

          <div className="ld-side">
            <div className={`panel ld-doc ${at(3) ? 'is-in' : ''}`} aria-label="Sample doctor answer">
              <div className="panel-head">
                <span className="font-medium flex items-center gap-2"><Stethoscope size={15} aria-hidden /> Dr. Rao · reply</span>
                <span className="demo-tag bg-paper-200 text-ink-500">Sample</span>
              </div>
              <div className="p-4">
                <p lang="hi" className="text-[15px] leading-snug">“{SAMPLE_DOCTOR_ANSWER}”</p>
                <p className="mt-2 text-[12.5px] text-ink-500">Approved by the doctor · sent in Hindi, spoken</p>
              </div>
            </div>
            <div className={`ld-phone ${at(4) ? 'is-in' : ''}`} aria-label="Sample family phone">
              <p className="text-[11px] text-ink-500">Savitri’s phone · Day 5</p>
              <p className="mt-2 bubble-app !text-[13.5px]">Doctor ka jawab aaya hai. Sunein?</p>
              <p className="mt-2 bubble-family !text-[13.5px] ml-auto w-fit max-w-[90%]"><Mic size={11} className="inline mr-1" aria-hidden />“{SAID.right}”</p>
              <p className={`mt-2 eb-flag ok ${at(5) ? '' : 'opacity-0'}`}><Check size={13} aria-hidden /> Understood · case closed</p>
            </div>
          </div>
        </div>

        <p className="mt-14 max-w-[760px] text-ink-500 leading-relaxed">
          <span className="font-medium text-ink">Where AI helps, and where it doesn’t.</span> AI turns speech into text, reads medicine strips, raises urgency and drafts staff notes.
          It never writes orders or medical advice, and never lowers urgency. When something is unclear, it stays silent and asks a person.
        </p>
      </div>
    </section>
  );
}
