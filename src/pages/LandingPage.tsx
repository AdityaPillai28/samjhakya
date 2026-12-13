// "/" — the landing page (from samjhakya-landing, redesign/until-labs). The front door (Until Labs-style language; see DESIGN.md).
// First screen: what SamjhaKya is, for whom, and two ways in. Then the page's one authored moment,
// a Powers-of-Ten dive from the ward door to inside the stent (ZoomHero), and a second, smaller one:
// the pinned day 0 → day 30 journey. Everything else stays still: it is read, not performed.
// Every link goes into the real app.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import landingCss from '../landing.css?inline';
import { ArrowRight, ArrowUpRight, Check, Menu, Mic, ShieldAlert, X } from 'lucide-react';
import { HOSPITAL_URL } from '../components/common';
import { SAID } from '../components/story/script';
import ZoomHero from '../components/landing/ZoomHero';
import ExplainBack from '../components/landing/ExplainBack';
import LoopMap from '../components/landing/LoopMap';
import LiveDesk from '../components/landing/LiveDesk';
import { gsap, getLenis, pad2, prefersReducedMotion, ScrollTrigger, useSmoothScroll } from '../components/landing/motion';

// ---------- content ----------
const NAV = [
  { id: 'solution', label: 'What it does' },
  { id: 'demo', label: 'The bedside check' },
  { id: 'journey', label: 'After discharge' },
  { id: 'hospital', label: 'For hospitals' },
  { id: 'try', label: 'Try it' },
]

interface Stop {
  day: number;
  tick: string;
  title: string;
  body: string;
  quote?: string;
  verdict?: string;
  dark?: boolean;
  visual?: 'check' | 'doses' | 'call' | 'track' | 'answer' | 'line';
}
const JOURNEY: Stop[] = [
  { day: 0, tick: 'Leave', title: 'Leaving hospital, understood.', body: 'Every line of the signed plan said back at the bedside. Anything unclear went to the nurse first.', visual: 'check' },
  { day: 1, tick: 'Home', title: 'The first day at home.', body: 'Each dose on the family’s phone, with a picture of the strip. One tap: given.', visual: 'doses' },
  { day: 3, tick: 'Call', title: 'Day 3: a call to your own phone.', body: 'Which doses were given? Any warning signs? Danger signs are checked first.', quote: '“Aaj kaunsi goliyan di? Koi nayi takleef?”', visual: 'call' },
  { day: 4, tick: 'Track', title: 'Medicines and routine, tracked.', body: 'Missed doses and refills show up before they become a problem.', visual: 'track' },
  { day: 5, tick: 'Concern', title: 'A worry comes up. Press one button and say it.', body: '', quote: `“${SAID.problem}”`, dark: true },
  { day: 5, tick: 'Answer', title: 'The hospital answers. In the family’s language.', body: 'A named person owns it. The answer comes from the doctor, and the case closes only when the family says it back.', visual: 'answer' },
  { day: 30, tick: 'Line', title: 'The family line stays open for 30 days.', body: 'Answers come only from advice the care team has approved.', visual: 'line' },
];

const WAYS = [
  { to: '/home/ramesh', title: 'I’m family', body: 'Ask by voice. No typing.' },
  { to: '/session/ramesh', title: 'Try the bedside check', body: 'A few minutes, out loud, before you leave.' },
  { to: '/story', title: 'See one family’s story', body: 'Day 5 at home: a dentist visit.' },
];

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const y = el.getBoundingClientRect().top + window.scrollY - 64;
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { duration: 1.2, easing: (t: number) => 1 - Math.pow(1 - t, 4) });
  else window.scrollTo({ top: y, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

// ---------- its own stylesheet, only while it is on screen ----------
const STYLE_ID = 'landing-css';
/** Added before the first paint (the GSAP sections measure themselves), so it runs during render, not in an effect. */
function mountLandingCss() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = landingCss;
  document.head.appendChild(el);
}

// ---------- page ----------
export default function LandingPage() {
  mountLandingCss();
  useEffect(() => {
    mountLandingCss(); // again after a StrictMode remount
    return () => document.getElementById(STYLE_ID)?.remove(); // leaving: the app's own look only
  }, []);
  useSmoothScroll();
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      // the second authored moment: day 0 → day 30, pinned and scrubbed sideways on wide screens
      const stops = gsap.utils.toArray<HTMLElement>('.stop');
      const setStop = (i: number) => {
        const d = JOURNEY[Math.max(0, Math.min(JOURNEY.length - 1, i))].day;
        document.querySelectorAll<HTMLElement>('[data-journey-day]').forEach((el) => (el.textContent = pad2(d)));
        document.querySelectorAll<HTMLElement>('.tick').forEach((t, k) => t.classList.toggle('is-on', k <= i));
        stops.forEach((s, k) => s.classList.toggle('is-active', k === i));
      };
      gsap.utils.toArray<HTMLElement>('.section .h2, .section .lede, .reveal, .facts .fact, .way-row, .tool-row').forEach((el) => {
        gsap.fromTo(el, { y: 28, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 88%', toggleActions: 'play none none reverse' } });
      });
      const mm = gsap.matchMedia();
      mm.add('(min-width: 1024px)', () => {
        const track = document.querySelector<HTMLElement>('.journey-track');
        if (!track) return;
        const distance = () => track.scrollWidth - window.innerWidth + 96;
        gsap.to(track, {
          x: () => -distance(),
          ease: 'none',
          scrollTrigger: {
            trigger: '.journey',
            pin: '.journey-pin',
            start: 'top top',
            end: () => `+=${distance()}`,
            scrub: 0.6,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              gsap.set('.journey-bar', { scaleX: self.progress });
              setStop(Math.round(self.progress * (JOURNEY.length - 1)));
            },
          },
        });
      });
      mm.add('(max-width: 1023px)', () => {
        // swipeable row: the day follows the card in view
        const track = document.querySelector<HTMLElement>('.journey-track');
        if (!track) return;
        const onSwipe = () => {
          const w = stops[0]?.offsetWidth || 1;
          setStop(Math.round(track.scrollLeft / (w + 16)));
        };
        track.addEventListener('scroll', onSwipe, { passive: true });
        setStop(0);
        return () => track.removeEventListener('scroll', onSwipe);
      });
    }, root);
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className="landing bg-paper text-ink">
      <a href="#solution" className="skip-link">
        Skip to content
      </a>
      <LandingNav />
      <ZoomHero />
      <LoopMap />
      <ExplainBack />
      <Journey />
      <LiveDesk />
      <TryIt />
      <LandingFooter />
    </div>
  );
}

// ---------- navigation ----------
function LandingNav() {
  const [current, setCurrent] = useState<string | null>(null);
  const [light, setLight] = useState(false);
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setCurrent(e.target.id)),
      { rootMargin: '-45% 0px -50% 0px' },
    );
    ['top', ...NAV.map((n) => n.id)].forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const hero = document.getElementById('top');
      const heroEnd = hero ? hero.offsetTop + hero.offsetHeight - 80 : window.innerHeight;
      // dark glass over the dive and dark sections, ivory glass over ivory pages
      const under = document.elementFromPoint(window.innerWidth / 2, 96);
      const darkHere = (y < heroEnd && !under?.closest('.z-home')) || !!under?.closest('.bg-ink');
      setLight(!darkHere);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
      setCompact(y > lastY + 2 && y > 300 ? true : y < lastY - 2 ? false : (c => c));
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    getLenis()?.[open ? 'stop' : 'start']();
  }, [open]);

  const go = (e: ReactMouseEvent, id: string) => {
    e.preventDefault();
    setOpen(false);
    scrollToId(id);
  };

  return (
    <>
      <div className="scroll-progress" aria-hidden><span ref={bar} /></div>
      <header className={`pill-nav ${light ? 'is-light' : ''} ${compact && !open ? 'is-compact' : ''}`}>
        <a href="#top" onClick={(e) => go(e, 'top')} className="landing-mark" aria-label="SamjhaKya, back to the top">
          <MarkDot />
          <span className="wordmark">
            Samjha<span className="wordmark-kya">Kya</span>
          </span>
        </a>
        <nav aria-label="On this page" className="pn-links">
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`} onClick={(e) => go(e, n.id)} className="pn-link" aria-current={current === n.id ? 'location' : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link to="/nurse" className="pn-link pn-dash">
            Nurse dashboard <ArrowUpRight size={14} aria-hidden />
          </Link>
          <a href="#demo" onClick={(e) => go(e, 'demo')} className="pn-cta">
            <span className="pn-cta-dot" aria-hidden />Try the demo <ArrowRight size={14} aria-hidden />
          </a>
          <button type="button" className="pn-menu" aria-expanded={open} aria-controls="landing-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((o) => !o)}>
            {open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
          </button>
        </div>
      </header>
      {open && (
        <div id="landing-menu" className="pn-sheet lg:hidden">
          <nav aria-label="On this page" className="flex flex-col">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} onClick={(e) => go(e, n.id)} className="landing-menu-link">
                {n.label}
                <ArrowRight size={20} aria-hidden />
              </a>
            ))}
            <Link to="/nurse" className="landing-menu-link">
              Nurse dashboard <ArrowUpRight size={20} aria-hidden />
            </Link>
          </nav>
        </div>
      )}
    </>
  );
}

function MarkDot() {
  // a speech bubble with a tick: "said it, understood it"
  return (
    <span className="brand-glyph relative grid h-[28px] w-[28px] place-items-center rounded-[8px] bg-signal" aria-hidden>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="#F2F0EB" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7l-4 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z" />
        <path d="M8.5 11l2.3 2.3 4.7-4.6" />
      </svg>
    </span>
  );
}

// ---------- day 0 → day 30 ----------
function jumpStop(i: number) {
  const sec = document.querySelector<HTMLElement>('.journey');
  if (!sec || window.innerWidth < 1024) return;
  const st = ScrollTrigger.getAll().find((t) => t.trigger === sec);
  if (!st) return;
  const y = st.start + (st.end - st.start) * (i / (JOURNEY.length - 1));
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { duration: 1.1 }); else window.scrollTo({ top: y, behavior: 'smooth' });
}

function StopVisual({ kind }: { kind: NonNullable<Stop['visual']> }) {
  if (kind === 'doses' || kind === 'track') {
    const n = kind === 'doses' ? 4 : 28;
    return (
      <div className={`sv sv-${kind}`} aria-hidden>
        {Array.from({ length: n }, (_, k) => <i key={k} className={kind === 'track' && (k === 9 || k === 17) ? 'is-miss' : k < (kind === 'doses' ? 2 : 22) ? 'is-on' : ''} style={{ transitionDelay: `${k * 25}ms` }} />)}
        <span className="sv-cap">{kind === 'doses' ? '2 of 4 given today' : '2 missed doses · nurse sees them'}</span>
      </div>
    );
  }
  if (kind === 'call') return <div className="sv sv-call" aria-hidden><span className="eb2-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /></span><span className="sv-cap">Day-3 call · 02:14 · Hindi</span></div>;
  if (kind === 'check') return <div className="sv sv-check" aria-hidden>{['Clopidogrel', 'Aspirin', 'Atorvastatin', 'Warning signs', 'Next visit'].map((k) => <span key={k}><Check size={11} />{k}</span>)}</div>;
  if (kind === 'answer') return <div className="sv sv-check" aria-hidden><span className="!bg-ink !border-ink !text-paper">Owner: Dr. Rao</span><span>Spoken in Hindi</span><span><Check size={11} />Said back</span></div>;
  return <div className="sv sv-line" aria-hidden><span className="sv-big">30</span><span className="sv-cap">days of an open line</span></div>;
}
function Journey() {
  return (
    <section id="journey" className="journey relative" data-day="0" aria-labelledby="journey-h">
      <div className="journey-pin lg:h-[100svh] lg:overflow-hidden flex flex-col">
        <div className="wrap w-full pt-24 lg:pt-28 relative z-10 pb-6 lg:pb-0">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 id="journey-h" className="h2 max-w-[560px]">
              Discharge is the start, not the end.
            </h2>
            <p className="font-mono text-[56px] sm:text-[88px] lg:text-[104px] leading-[0.86] tracking-[-0.05em] tabular-nums" aria-hidden>
              Day <span className="text-signal-ink" data-journey-day>00</span>
            </p>
          </div>
          <div className="mt-8 hidden lg:block relative h-px bg-paper-300">
            <div className="journey-bar absolute inset-0 bg-signal origin-left scale-x-0" />
          </div>
          <ol className="mt-3 hidden lg:flex justify-between text-[13px] text-ink-400" aria-hidden>
            {JOURNEY.map((s, i) => (
              <li key={i} className="tick" onClick={() => jumpStop(i)}>
                <span className="tabular-nums font-medium">Day {s.day}</span> {s.tick}
              </li>
            ))}
          </ol>
        </div>
        <div className="flex-1 flex items-center lg:mt-4">
          <ol className="journey-track flex flex-col lg:flex-row gap-4 lg:gap-5 px-5 sm:px-10 lg:px-12 pb-24 lg:pb-0 w-full lg:w-auto">
            {JOURNEY.map((s, i) => (
              <li key={i} className={`stop ${s.dark ? 'stop-dark' : ''}`}>
                <div>
                  <p className={`text-[13px] font-medium tabular-nums ${s.dark ? 'text-signal-300' : 'text-ink-400'}`}>
                    Day {pad2(s.day)} · {i + 1} of {JOURNEY.length}
                  </p>
                  <h3 className="mt-3 font-display text-[26px] sm:text-[30px] leading-[1.08] tracking-[-0.03em]">{s.title}</h3>
                </div>
                {s.visual && <StopVisual kind={s.visual} />}
                <div className="mt-6">
                  {s.body && <p className={`text-[15px] leading-relaxed ${s.dark ? 'text-paper/80' : 'text-ink-700'}`}>{s.body}</p>}
                  {s.quote && (
                    <p lang="hi" className={`mt-3 ${s.dark ? 'text-lg leading-snug' : 'text-[15px] italic text-signal-ink'}`}>
                      {s.quote}
                      {s.verdict && (
                        <span className="chip chip-danger not-italic mt-2 !text-[13px]">
                          <ShieldAlert size={12} aria-hidden /> {s.verdict}
                        </span>
                      )}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

// ---------- three ways in ----------
function TryIt() {
  return (
    <section id="try" className="section" aria-labelledby="try-h">
      <div className="wrap">
        <Triad />
        <h2 id="try-h" className="h2 max-w-[760px] mt-16">
          See it from the family’s side.
        </h2>
        <p className="lede mt-6">
          Built for any family taking someone home from hospital. The demo follows a sample heart patient; each new condition needs its own clinically reviewed medicines, instructions and danger signs.
        </p>
        <nav aria-label="Choose how you came" className="mt-14 border-t border-paper-300">
          {WAYS.map((w) => (
            <Link key={w.to} to={w.to} className="way-row group">
              <span className="way-fill" aria-hidden />
              <span className="relative flex-1 font-display text-[30px] sm:text-[44px] tracking-[-0.035em] leading-none">{w.title}</span>
              <span className="relative hidden md:block w-[320px] way-sub">{w.body}</span>
              <ArrowRight className="way-arrow relative" size={28} strokeWidth={1.5} aria-hidden />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}

function Triad() {
  const ref = useRef<HTMLDivElement>(null);
  const [p, setP] = useState(prefersReducedMotion() ? 1 : 0);
  useLayoutEffect(() => {
    if (prefersReducedMotion() || !ref.current) return;
    const st = ScrollTrigger.create({ trigger: ref.current, start: 'top 85%', end: 'center 45%', scrub: true, onUpdate: (s) => setP(s.progress) });
    return () => st.kill();
  }, []);
  const seg = (i: number) => Math.max(0, Math.min(1, p * 3 - i));
  const nodes = [
    { x: 120, y: 300, t: 'Family', s: 'hears it, says it back' },
    { x: 400, y: 70, t: 'Patient', s: 'recovers at home' },
    { x: 680, y: 300, t: 'Hospital', s: 'stays in the loop' },
  ];
  const paths = ['M120 300 Q 220 120 400 70', 'M400 70 Q 580 120 680 300', 'M680 300 Q 400 420 120 300'];
  return (
    <div ref={ref} className="triad" aria-hidden>
      <svg viewBox="0 0 800 400" className="w-full h-auto overflow-visible">
        {paths.map((d, i) => (
          <g key={i}>
            <path d={d} className="lm-rail" />
            <path d={d} pathLength={1} className="lm-line" style={{ strokeDashoffset: 1 - seg(i), stroke: i === 2 ? '#CE5834' : undefined }} />
            {p >= 1 && <circle r="4" className="lm-spark"><animateMotion dur={`${3 + i}s`} repeatCount="indefinite" path={d} /></circle>}
          </g>
        ))}
        {nodes.map((n, i) => (
          <g key={n.t} transform={`translate(${n.x} ${n.y})`} className={`lm-node ${p > i * 0.3 ? 'is-on' : ''}`}>
            {p > i * 0.3 && <circle r="34" className="lm-halo" />}
            <circle r="16" className="lm-dot" />
            <text y="-30" textAnchor="middle" className="triad-t">{n.t}</text>
            <text y="42" textAnchor="middle" className="lm-label">{n.s}</text>
          </g>
        ))}
        <text x="400" y="255" textAnchor="middle" className="triad-q" style={{ opacity: p }}>Samjha kya?</text>
      </svg>
    </div>
  );
}

function LandingFooter() {
  const cols: { head: string; links: { to: string; label: string; external?: boolean }[] }[] = [
    { head: 'Family', links: [{ to: '/home/ramesh', label: 'Family’s phone' }, { to: '/session/ramesh', label: 'Bedside check' }, { to: '/call/ramesh', label: 'Day-3 call' }, { to: '/line/ramesh', label: 'Family line' }] },
    { head: 'Hospital', links: [{ to: '/nurse', label: 'Nurse dashboard' }, { to: '/desk', label: 'Desk' }, { to: '/patients', label: 'Patients' }, { to: '/outcomes', label: 'Outcomes' }, { to: HOSPITAL_URL, label: 'Hospital system', external: true }] },
    { head: 'About', links: [{ to: '/story', label: 'The story' }, { to: '/field', label: 'Field study' }, { to: '/jury', label: 'Jury board' }] },
  ];
  return (
    <footer className="bg-ink text-paper">
      <div className="wrap pt-20 sm:pt-28 pb-8">
        <div className="grid gap-14 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <h2 className="h2 max-w-[640px]">Discharge shouldn’t be the last conversation between a hospital and a family.</h2>
            <Link to="/nurse" className="btn mt-10 bg-paper text-ink hover:bg-signal hover:text-paper !min-h-[48px] !px-6">
              Open the nurse dashboard <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-6 text-[15px]">
            {cols.map((c) => (
              <div key={c.head}>
                <p className="text-paper/50 text-sm">{c.head}</p>
                <ul className="mt-4 space-y-3">
                  {c.links.map((l) => (
                    <li key={l.label}>
                      {l.external ? (
                        <a className="foot-link" href={l.to}>
                          {l.label}
                        </a>
                      ) : (
                        <Link className="foot-link" to={l.to}>
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-24 sm:mt-32 font-display text-[18vw] lg:text-[220px] leading-[0.8] tracking-[-0.06em] text-paper/[0.08] select-none" aria-hidden>
          Samjha kya?
        </p>
        <div className="mt-6 pt-6 border-t border-paper/15 flex flex-col sm:flex-row gap-3 justify-between text-sm text-paper/55">
          <span>Prototype. Sample patients and medicines, not clinician-approved and not medical advice. Phone calls are simulated.</span>
          <span>Samjha kya? Did you understand?</span>
        </div>
      </div>
    </footer>
  );
}
