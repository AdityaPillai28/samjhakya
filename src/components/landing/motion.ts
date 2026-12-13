// Motion plumbing for the editorial pages: Lenis smooth scroll driven by GSAP's ticker, so
// ScrollTrigger pins and scrubs stay in lockstep with the smoothed scroll position.
import { useEffect } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

export { gsap, ScrollTrigger };

export const EASE = 'power3.out';
export const EASE_IN_OUT = 'power4.inOut';

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

let active: Lenis | null = null;
/** The page's Lenis instance, if smooth scrolling is on (used for anchor jumps). */
export const getLenis = () => active;

/** Smooth scroll for the lifetime of the calling page. Off when the user prefers reduced motion. */
export function useSmoothScroll(enabled = true) {
  useEffect(() => {
    if (!enabled || prefersReducedMotion()) return;
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1 });
    active = lenis;
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    document.documentElement.classList.add('lenis-on');
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      active = null;
      document.documentElement.classList.remove('lenis-on');
    };
  }, [enabled]);
}

/** Two-digit day stamp: 0 → "00". */
export const pad2 = (n: number) => String(Math.max(0, Math.round(n))).padStart(2, '0');
