// "What SamjhaKya does" as a living diagram: pinned while scroll draws the loop between doctor, nurse, plan, family and home.
// Each stage lights one connection and floats one real piece of product UI beside it.
import { useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion, ScrollTrigger } from './motion';

const STAGES = [
  { big: 'The doctor speaks the plan.', small: 'Voice orders, read back for confirmation. Nothing is typed twice.', chip: '“Clopidogrel 75, once daily after breakfast, 12 months.”', tag: 'Voice order' },
  { big: 'A nurse checks. The doctor signs.', small: 'Families only ever hear a plan a doctor has signed.', chip: 'Checked by nurse · Signed with PIN', tag: 'Plan v1' },
  { big: 'The family hears it in their language.', small: 'Hindi, Kannada or English, spoken, built from approved sentences.', chip: 'हिन्दी · ಕನ್ನಡ · English', tag: 'Bedside' },
  { big: 'They say it back.', small: 'Every answer is checked against the plan. Anything unclear is explained again.', chip: '“Roz nashte ke baad, 12 mahine.” ✓ Matches', tag: 'Teach-back' },
  { big: 'At home, every problem gets an owner.', small: 'Spoken, triaged for danger signs first, closed only when the family understands the answer.', chip: 'Today · Owner: ward nurse · Due 4 pm', tag: 'Day 5' },
];
// node positions in a 600 × 520 box
const N = { doc: [90, 110], nurse: [90, 400], plan: [300, 255], bed: [510, 110], home: [510, 400] } as const;
const SEGS = [
  'M90 110 C 180 110, 220 200, 300 255',
  'M90 400 C 180 400, 220 310, 300 255',
  'M300 255 C 380 200, 420 110, 510 110',
  'M510 110 C 560 180, 560 330, 510 400',
  'M510 400 C 400 480, 200 480, 90 400',
];
const NODES: { k: keyof typeof N; label: string; on: number }[] = [
  { k: 'doc', label: 'Doctor', on: 0 },
  { k: 'nurse', label: 'Nurse', on: 1 },
  { k: 'plan', label: 'Signed plan', on: 0 },
  { k: 'bed', label: 'Family, at the bedside', on: 2 },
  { k: 'home', label: 'Family, at home', on: 3 },
];
const CHIP_AT: [number, number][] = [[18, 3], [18, 92], [58, 8], [60, 52], [40, 92]]; // % positions of the floating UI

export default function LoopMap() {
  const root = useRef<HTMLElement>(null);
  const [reduced] = useState(() => typeof window !== 'undefined' && prefersReducedMotion());
  const [prog, setProg] = useState(reduced ? STAGES.length : 0);

  useLayoutEffect(() => {
    if (reduced || !root.current) return;
    const st = ScrollTrigger.create({ trigger: root.current, start: 'top top', end: 'bottom bottom', onUpdate: (s) => setProg(s.progress * STAGES.length * 1.08) });
    return () => st.kill();
  }, [reduced]);

  const active = Math.min(STAGES.length - 1, Math.floor(prog));
  const seg = (i: number) => Math.max(0, Math.min(1, prog - i));

  return (
    <section ref={root} id="solution" className="lm" style={reduced ? undefined : { height: '480vh' }} aria-labelledby="solution-h">
      <div className={reduced ? 'lm-pin is-static' : 'lm-pin'}>
        <div className="wrap h-full grid gap-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] items-center">
          <div>
            <p className="label">[ 1 ] What SamjhaKya does</p>
            <h2 id="solution-h" className="lm-h">Discharge, explained until it’s understood.</h2>
            <ol className="lm-list">
              {STAGES.map((s, i) => (
                <li key={s.big} className={i === active ? 'is-active' : i < active ? 'is-past' : ''}>
                  <span className="lm-num">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <p className="lm-big">{s.big}</p>
                    <p className="lm-small">{s.small}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <figure className="lm-fig" aria-hidden>
            <svg viewBox="0 0 600 520" className="lm-svg">
              {SEGS.map((d, i) => (
                <g key={i}>
                  <path d={d} className="lm-rail" />
                  <path d={d} pathLength={1} className={`lm-line ${i === 4 ? 'is-loop' : ''}`} style={{ strokeDashoffset: 1 - seg(i) }} />
                  {seg(i) > 0.02 && seg(i) < 1 && <circle r="5" className="lm-spark"><animateMotion dur="1.2s" repeatCount="indefinite" path={d} /></circle>}
                </g>
              ))}
              {NODES.map((n) => {
                const [x, y] = N[n.k];
                const on = prog > n.on;
                return (
                  <g key={n.k} className={`lm-node ${on ? 'is-on' : ''} ${n.k === 'plan' ? 'is-plan' : ''}`} transform={`translate(${x} ${y})`}>
                    {on && <circle r="30" className="lm-halo" />}
                    <circle r={n.k === 'plan' ? 22 : 14} className="lm-dot" />
                    <text y={n.k === 'plan' ? 46 : 36} textAnchor="middle" className="lm-label">{n.label}</text>
                  </g>
                );
              })}
            </svg>
            {STAGES.map((s, i) => (
              <div key={s.tag} className={`lm-chip ${i === active ? 'is-on' : ''}`} style={{ left: `${CHIP_AT[i][0]}%`, top: `${CHIP_AT[i][1]}%` }}>
                <span className="lm-chip-tag">{s.tag} · sample</span>
                <span className="lm-chip-text">{s.chip}</span>
              </div>
            ))}
          </figure>
        </div>
      </div>
    </section>
  );
}
