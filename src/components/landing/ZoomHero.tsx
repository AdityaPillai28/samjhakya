// The opening: a Powers-of-Ten dive, full bleed, from the ward to the bedside to the discharge sheet to one
// tablet. One WebGL canvas draws the dive (zoomGl.ts); the words are plain DOM on top, white on a tonal
// shade so they always read. A thin gauge on the left names the scene you are in and jumps between them.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, Check, Mic } from 'lucide-react';
import { gsap, getLenis, prefersReducedMotion, ScrollTrigger } from './motion';
import { arrival, createZoomGl, ZOOM_FACTOR, type ZoomGl } from './zoomGl';

interface Level {
  src: string;
  alt: string;
  /** where the next scene sits inside this picture (0..1, y down) */
  focus?: [number, number];
  name: string;
  big: string;
  small: string;
}

export const LEVELS: Level[] = [
  { src: '/zoom/01-ward.webp', alt: 'A sunlit hospital ward on discharge day; a family sits with a patient beside his bed', focus: [0.38, 0.415], name: 'The ward', big: 'Discharge day.', small: 'The plan is explained once, in a hurry. Recovery happens at home, for weeks.' },
  { src: '/zoom/02-bedside.webp', alt: 'The cabinet beside the bed: the discharge sheet, a strip of tablets, a phone and a glass of water', focus: [0.49, 0.5], name: 'The bedside', big: 'Everything that goes home', small: 'fits on one small cabinet: a sheet, a strip of tablets and a phone.' },
  { src: '/zoom/03-strip.webp', alt: 'A blister strip on the discharge sheet, next to a phone showing a SamjhaKya dose reminder', focus: [0.5, 0.61], name: 'The plan', big: 'Medicines, timings, warning signs,', small: 'the next visit. Often written in English shorthand.' },
  { src: '/zoom/04-pill.webp', alt: 'A round coral tablet with a score line, sealed in its blister', name: 'One tablet', big: 'Every line is a decision', small: 'someone has to get right at home, often alone.' },
];

const IMAGE_ASPECT = 1.6;
const HOLD = 2.7; // after the last scene: the question, the pull-back, and home
// phases after the dive (in scene units, measured from the last scene)
const Q_IN = 0.3, Q_OUT = 0.75, BACK_A = 0.8, BACK_B = 1.6, HOME_A = 1.45, HOME_B = 2.1;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function scrollToY(y: number) {
  const lenis = getLenis();
  if (lenis) lenis.scrollTo(y, { duration: 1.4, easing: (t: number) => 1 - Math.pow(1 - t, 4) });
  else window.scrollTo({ top: y, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

export default function ZoomHero() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [reduced] = useState(() => typeof window !== 'undefined' && prefersReducedMotion());
  const [glReady, setGlReady] = useState<boolean | null>(null);
  const glRef = useRef<ZoomGl | null>(null);
  const redraw = useRef<() => void>(() => {});
  const [active, setActive] = useState(0);
  const N = LEVELS.length;

  useEffect(() => {
    if (reduced || !canvas.current) return;
    let cancelled = false;
    createZoomGl(canvas.current, LEVELS.map((l) => l.src), IMAGE_ASPECT, LEVELS.map((l) => l.focus ?? [0.5, 0.5])).then((gl) => {
      if (cancelled) return gl?.destroy();
      glRef.current = gl;
      setGlReady(!!gl);
      redraw.current();
    });
    const onResize = () => {
      glRef.current?.resize();
      redraw.current();
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', onResize);
      glRef.current?.destroy();
      glRef.current = null;
    };
  }, [reduced]);

  useLayoutEffect(() => {
    if (reduced || glReady === null || !root.current) return;
    const el = root.current;
    const q = (s: string) => el.querySelector<HTMLElement>(s);
    const qa = (s: string) => Array.from(el.querySelectorAll<HTMLElement>(s));
    const layers = qa('.zl');
    const lines = qa('.zline');
    const offer = q('.z-offer');
    const close = q('.z-close');
    const knob = q('.z-gauge-knob');
    const shade = q('.z-shade');
    const hint = q('.z-hint');
    const home = q('.z-home');
    const back = q('.z-back');
    let lastActive = -1;
    let frame = 0;
    let pending = 0;

    const render = (progress: number) => {
      const raw = progress * (N - 1 + HOLD);
      const after = raw - (N - 1);
      // the dive in, then the camera pulls back out of the tablet to the sheet and the phone beside it
      const p = after <= 0 ? raw : N - 1 - smooth(BACK_A, BACK_B, after);
      if (glRef.current) glRef.current.draw(p, 0);
      else
        layers.forEach((layer, i) => {
          const a = arrival(i, p);
          const gone = i < N - 1 && p >= i + 1;
          layer.style.visibility = a <= 0 || gone ? 'hidden' : 'visible';
          layer.style.opacity = String(a);
          layer.style.transform = `scale(${Math.pow(ZOOM_FACTOR, p - i)})`;
        });

      // the opening words leave first, then each scene gets its own statement
      const offerOut = smooth(0.02, 0.22, raw);
      if (offer) {
        offer.style.opacity = String(1 - offerOut);
        offer.style.transform = `translate3d(0, ${-offerOut * 48}px, 0)`;
        offer.style.visibility = offerOut >= 1 ? 'hidden' : 'visible';
      }
      if (hint) hint.style.opacity = String(1 - smooth(0.0, 0.08, raw));
      lines.forEach((line, i) => {
        const inT = i === 0 ? smooth(0.26, 0.48, raw) : smooth(i - 0.36, i - 0.12, raw);
        const outT = i === N - 1 ? smooth(N - 1 + 0.12, N - 1 + 0.32, raw) : smooth(i + 0.3, i + 0.54, raw);
        line.style.opacity = String(inT * (1 - outT));
        line.style.transform = `translate3d(0, ${(1 - inT) * 40 - outT * 40}px, 0)`;
        line.style.visibility = inT * (1 - outT) <= 0.001 ? 'hidden' : 'visible';
      });
      const qIn = smooth(Q_IN - 0.18, Q_IN, after);
      const qOut = smooth(Q_OUT - 0.12, Q_OUT, after);
      if (close) {
        close.style.opacity = String(qIn * (1 - qOut));
        close.style.transform = `translate3d(0, ${(1 - qIn) * 40 - qOut * 40}px, 0)`;
        close.style.visibility = qIn * (1 - qOut) <= 0.001 ? 'hidden' : 'visible';
      }
      // the shade deepens for the question, then lifts as the camera pulls back
      if (shade) shade.style.setProperty('--deep', String(qIn * (1 - smooth(Q_OUT, BACK_A + 0.3, after))));
      const bIn = smooth(BACK_A + 0.05, BACK_A + 0.35, after);
      const bOut = smooth(HOME_A - 0.15, HOME_A + 0.1, after);
      if (back) {
        back.style.opacity = String(bIn * (1 - bOut));
        back.style.transform = `translate3d(0, ${(1 - bIn) * 40 - bOut * 40}px, 0)`;
        back.style.visibility = bIn * (1 - bOut) <= 0.001 ? 'hidden' : 'visible';
      }
      // home: the phone on the sheet lifts out of the picture into the evening at home
      const homeT = smooth(HOME_A, HOME_B, after);
      if (home) {
        home.style.opacity = String(smooth(HOME_A, HOME_A + 0.35, after));
        home.style.visibility = homeT <= 0.001 ? 'hidden' : 'visible';
        home.style.setProperty('--t', String(homeT));
      }
      if (knob) knob.style.transform = `translate3d(0, ${progress * 100}%, 0)`;

      const act = after > HOME_A ? N : Math.min(N - 1, Math.round(p));
      if (act !== lastActive) {
        lastActive = act;
        setActive(act);
      }
    };

    const st = ScrollTrigger.create({
      trigger: el,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (self) => {
        pending = self.progress;
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(pending); });
      },
    });
    render(st.progress);
    redraw.current = () => render(st.progress);

    const ctx = gsap.context(() => {
      gsap.from('.z-enter', { yPercent: 40, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.08, delay: 0.15, clearProps: 'transform,opacity' });
      gsap.from('.z-stage', { scale: 1.08, duration: 2.2, ease: 'expo.out', clearProps: 'transform' });
    }, el);
    return () => {
      cancelAnimationFrame(frame);
      st.kill();
      ctx.revert();
    };
  }, [reduced, glReady, N]);

  const levelY = (i: number) => {
    const el = root.current;
    if (!el) return 0;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const span = el.offsetHeight - window.innerHeight;
    const at = i === N ? N - 1 + HOME_B + 0.1 : i + (i === 0 ? 0.4 : 0.02);
    return top + span * (at / (N - 1 + HOLD));
  };
  const skip = () => {
    const el = root.current;
    if (el) scrollToY(el.getBoundingClientRect().top + window.scrollY + el.offsetHeight);
  };

  if (reduced) return <ReducedHero />;

  return (
    <section ref={root} id="top" className="zoom relative" style={{ height: `${(N + HOLD) * 115}vh` }} data-dark="true" aria-label="SamjhaKya: from the hospital ward to one tablet, and back home">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-ink">
        <div className="z-stage absolute inset-0 overflow-hidden will-change-transform" aria-hidden>
          <canvas ref={canvas} className={`absolute inset-0 h-full w-full ${glReady === false ? 'hidden' : ''}`} />
          {glReady === false &&
            LEVELS.map((l, i) => (
              <img
                key={l.src}
                src={l.src}
                alt=""
                className="zl absolute inset-0 h-full w-full object-cover"
                style={{ zIndex: i, visibility: i === 0 ? 'visible' : 'hidden', transformOrigin: `${(LEVELS[Math.max(0, i - 1)].focus?.[0] ?? 0.5) * 100}% ${(LEVELS[Math.max(0, i - 1)].focus?.[1] ?? 0.5) * 100}%` }}
              />
            ))}
          {glReady === null && <img src={LEVELS[0].src} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          <div className="z-shade absolute inset-0" />
        </div>
        <p className="sr-only">
          {LEVELS.map((l) => `${l.name}: ${l.alt}. ${l.big} ${l.small}`).join(' ')} So before anyone goes home, we ask one simple question: Samjha kya? Did you understand? Then, at home: SamjhaKya stays on the family’s phone for 30 days, with each day’s doses and one button to say what is wrong.
        </p>

        {/* the gauge: which scene you are in; each name jumps there */}
        <nav aria-label="Scenes in the story" className="z-gauge hidden md:flex">
          <div className="z-gauge-track" aria-hidden>
            <span className="z-gauge-knob" />
          </div>
          <ol>
            {[...LEVELS.map((l) => l.name), 'At home'].map((name, i) => (
              <li key={name}>
                <button type="button" onClick={() => scrollToY(levelY(i))} aria-current={active === i ? 'step' : undefined} className="z-gauge-item">
                  <span className="font-mono">[ {i + 1} ]</span> {name}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="z-ui relative z-10 h-full max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-12 md:pl-[220px] lg:pl-[240px] pt-24 pb-8 sm:pb-10 flex flex-col justify-end">
          <div className="relative min-h-[340px] sm:min-h-[320px] max-w-[980px]">
            <div className="z-offer absolute inset-x-0 bottom-0 max-w-[720px]">
              <h1 className="font-display font-medium text-[44px] sm:text-[68px] lg:text-[84px] leading-[0.94] tracking-[-0.035em] text-balance overflow-hidden">
                <span className="z-enter block">Leaving hospital</span>
                <span className="z-enter block">shouldn’t mean leaving confused.</span>
              </h1>
              <p className="z-enter mt-6 max-w-[540px] text-[17px] sm:text-[19px] leading-[1.5] text-paper/85">
                SamjhaKya explains the signed discharge plan out loud, in Hindi, Kannada or English, checks your family understood it, and stays with you at home.
              </p>
              <div className="z-enter mt-8 flex flex-wrap items-center gap-3">
                <Link to="/session/ramesh" className="pill-light">
                  Try the bedside check <ArrowRight size={16} aria-hidden />
                </Link>
                <Link to="/home/ramesh" className="pill-ghost">
                  Open the family app
                </Link>
              </div>
            </div>
            {LEVELS.map((l) => (
              <p key={l.src} aria-hidden className="zline absolute inset-x-0 bottom-0 opacity-0 font-display font-medium tracking-[-0.03em] text-balance">
                <span className="block text-[40px] sm:text-[64px] lg:text-[80px] leading-[0.95]">{l.big}</span>
                <span className="block mt-3 text-[24px] sm:text-[34px] lg:text-[40px] leading-[1.08] text-paper/80 max-w-[820px]">{l.small}</span>
              </p>
            ))}
            <p className="z-back absolute inset-x-0 bottom-0 opacity-0 font-display font-medium tracking-[-0.03em] text-balance" aria-hidden>
              <span className="block text-[40px] sm:text-[64px] lg:text-[80px] leading-[0.95]">Then everyone goes home.</span>
              <span className="block mt-3 text-[24px] sm:text-[34px] lg:text-[40px] leading-[1.08] text-paper/80 max-w-[820px]">With the strip, the sheet, and a phone that keeps listening.</span>
            </p>
            <p className="z-close absolute inset-x-0 bottom-0 opacity-0 font-display font-medium" aria-hidden>
              <span className="block text-[24px] sm:text-[34px] lg:text-[40px] leading-[1.1] tracking-[-0.03em] text-paper/80">So before anyone goes home, we ask one thing:</span>
              <span className="block mt-2 text-[72px] sm:text-[120px] lg:text-[164px] leading-[0.88] tracking-[-0.045em]">
                Samjha <span className="text-signal-300">kya?</span>
              </span>
              <span className="block mt-4 font-mono text-[13px] tracking-[0.08em] uppercase text-paper/70">Did you understand?</span>
            </p>
          </div>
          <div className="mt-8 flex items-center justify-between gap-4">
            <span className="z-hint font-mono text-[12px] tracking-[0.08em] uppercase text-paper/70 inline-flex items-center gap-2">
              <ArrowDown size={14} aria-hidden /> Scroll to follow one discharge
            </span>
            <button type="button" onClick={skip} className="z-skip">
              Skip the story <ArrowDown size={14} aria-hidden />
            </button>
          </div>
        </div>
        <HomeScene />
      </div>
    </section>
  );
}

/** The ending: evening at home, day 3. The phone from the sheet, now in the family's hand. Sample data. */
function HomeScene({ still = false }: { still?: boolean }) {
  return (
    <div className={still ? 'z-home is-still' : 'z-home'} style={still ? undefined : { visibility: 'hidden', opacity: 0 }}>
      <div className="z-home-glow" aria-hidden />
      <div className="z-home-inner max-w-[1440px] mx-auto h-full px-5 sm:px-10 lg:px-12 grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] items-center gap-8 lg:gap-16 pt-24 pb-10">
        <div className="z-home-words">
          <p className="label !text-ink-500">[ 5 ] At home · Day 3, evening</p>
          <h2 className="mt-5 font-display font-medium text-[40px] sm:text-[64px] lg:text-[84px] leading-[0.94] tracking-[-0.035em] text-balance">
            Back home, the questions begin.
          </h2>
          <p className="mt-5 max-w-[480px] text-[18px] sm:text-[20px] leading-[1.45] text-ink-700">
            SamjhaKya stays on the family’s phone for 30 days: each day’s doses, a call on day 3 and day 7, and one button to say what is wrong.
          </p>
          <a href="#solution" className="pill-dark mt-8">
            See how it works <ArrowDown size={16} aria-hidden />
          </a>
        </div>
        <div className="z-home-phone-wrap">
          <figure className="z-phone" aria-label="Sample family app on day 3: one dose given, one due tonight, and a voice button">
            <div className="z-phone-notch" aria-hidden />
            <div className="flex items-center justify-between">
              <p className="text-[13px] text-ink-500">Day 3 of 30 · Ramesh K.</p>
              <span className="demo-tag bg-paper-200 text-ink-500">Sample</span>
            </div>
            <p className="mt-4 font-display font-medium text-[26px] leading-[1.05] tracking-[-0.03em]">Tonight’s medicines</p>
            <ul className="mt-4 grid gap-2.5">
              <li className="z-dose">
                <span>
                  <span className="block font-medium">Clopidogrel 75 mg</span>
                  <span className="block text-[13px] text-ink-500">After breakfast · never stop unless the doctor says</span>
                </span>
                <span className="demo-tag ok"><Check size={12} aria-hidden /> Given</span>
              </li>
              <li className="z-dose">
                <span>
                  <span className="block font-medium">Atorvastatin 80 mg</span>
                  <span className="block text-[13px] text-ink-500">Once at night</span>
                </span>
                <span className="demo-tag bg-signal-50 text-signal-ink">Due 9 pm</span>
              </li>
            </ul>
            <div className="z-ask">
              <span className="z-ask-mic" aria-hidden><Mic size={20} /></span>
              <span>
                <span lang="hi" className="block font-medium text-[17px]">Kya pareshani hai?</span>
                <span className="block text-[13px] text-paper/70">Press and speak. Hindi, Kannada or English.</span>
              </span>
            </div>
            <p className="mt-3 text-[12.5px] text-ink-500">Next visit · Day 7, OPD 3</p>
          </figure>
        </div>
      </div>
    </div>
  );
}

/** Reduced motion: no dive. The opening, then the scenes as a plain sequence. */
function ReducedHero() {
  return (
    <section id="top" className="relative pt-28 sm:pt-32 pb-16" aria-label="SamjhaKya">
      <div className="max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-12">
        <h1 className="font-display font-medium text-[44px] sm:text-[72px] leading-[0.94] tracking-[-0.035em] max-w-[1000px]">Leaving hospital shouldn’t mean leaving confused.</h1>
        <p className="mt-6 max-w-[560px] text-lg leading-relaxed text-ink-700">
          SamjhaKya explains the signed discharge plan out loud, in Hindi, Kannada or English, checks your family understood it, and stays with you at home.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          <Link to="/session/ramesh" className="btn-primary !min-h-[48px] !px-6">
            Try the bedside check <ArrowRight size={16} aria-hidden />
          </Link>
          <Link to="/home/ramesh" className="btn-secondary !min-h-[48px] !px-6">
            Open the family app
          </Link>
        </div>
        <ol className="mt-16 grid gap-12">
          {LEVELS.map((l, i) => (
            <li key={l.src} className="grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-center">
              <img src={l.src} alt={l.alt} className="w-full aspect-[16/10] object-cover rounded-[20px]" />
              <div>
                <p className="font-mono text-[12px] tracking-[0.08em] uppercase text-ink-500">[ {i + 1} ] {l.name}</p>
                <p className="mt-3 font-display font-medium text-[36px] sm:text-[48px] leading-[0.98] tracking-[-0.03em]">{l.big}</p>
                <p className="mt-2 text-[22px] sm:text-[28px] leading-[1.15] text-ink-700">{l.small}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-16 font-display font-medium text-[56px] sm:text-[96px] leading-[0.9] tracking-[-0.045em]">
          Samjha <span className="text-signal-ink">kya?</span>
        </p>
      </div>
      <div className="relative mt-16"><HomeScene still /></div>
    </section>
  );
}
