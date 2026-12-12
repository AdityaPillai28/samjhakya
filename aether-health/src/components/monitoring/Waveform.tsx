import { useEffect, useRef } from 'react';

export type WaveKind = 'ecg' | 'pleth' | 'resp';

const g = (p: number, c: number, w: number) => Math.exp(-(((p - c) / w) ** 2) / 2);

/** Synthetic waveform shapes (illustrative, not physiological recordings). Output roughly 0..1. */
export function sample(kind: WaveKind, t: number, rate: number) {
  if (kind === 'resp') return 0.5 - 0.42 * Math.cos((2 * Math.PI * t * rate) / 60);
  const period = 60 / Math.max(20, rate);
  const p = (t % period) / period;
  if (kind === 'ecg') {
    return 0.42 + 0.08 * g(p, 0.16, 0.025) - 0.1 * g(p, 0.285, 0.008) + 0.55 * g(p, 0.3, 0.009) - 0.16 * g(p, 0.318, 0.01) + 0.14 * g(p, 0.52, 0.045);
  }
  // plethysmograph: systolic upstroke and dicrotic notch
  return 0.12 + 0.72 * g(p, 0.28, 0.075) + 0.22 * g(p, 0.5, 0.07);
}

/**
 * Sweep-style trace like a bedside monitor: a pen moves left to right and an erase bar clears ahead of it.
 * Parameters are read from a ref so the animation loop never restarts when numbers change.
 */
export function Waveform({
  kind,
  color,
  rate,
  paused,
  lost,
  speed = 90,
  height = 56,
  label,
}: {
  kind: WaveKind;
  color: string;
  rate: number;
  paused: boolean;
  lost?: boolean;
  /** px per second */
  speed?: number;
  height?: number;
  label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ rate, paused, lost, color });
  live.current = { rate, paused, lost, color };

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d')!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let x = 0;
    let t = 0;
    let lastY: number | null = null;
    let raf = 0;
    let prev = performance.now();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const bg = '#10212C';

    const yOf = (v: number) => h - 4 - v * (h - 8);

    const drawStatic = () => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = live.current.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < w; i++) {
        const v = live.current.lost ? 0.5 : sample(kind, i / speed, live.current.rate);
        i === 0 ? ctx.moveTo(i, yOf(v)) : ctx.lineTo(i, yOf(v));
      }
      ctx.stroke();
    };

    const resize = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.floor(r.width));
      h = Math.max(1, Math.floor(r.height));
      el.width = w * dpr;
      el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      x = 0;
      lastY = null;
      // Start with a full trace so the strip never looks empty (and a frozen strip keeps its last trace).
      drawStatic();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      const L = live.current;
      if (!L.paused && w > 1) {
        const steps = Math.max(1, Math.round(dt * speed));
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = L.color;
        for (let s = 0; s < steps; s++) {
          t += 1 / speed;
          const nx = x + 1;
          // erase bar
          ctx.fillStyle = bg;
          ctx.fillRect(nx, 0, 14, h);
          const v = L.lost ? 0.5 : sample(kind, t, L.rate) + (kind === 'ecg' ? (Math.random() - 0.5) * 0.012 : 0);
          const y = yOf(v);
          if (L.lost) ctx.setLineDash([3, 4]);
          if (lastY !== null) {
            ctx.beginPath();
            ctx.moveTo(x, lastY);
            ctx.lineTo(nx, y);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          lastY = y;
          x = nx;
          if (x >= w) {
            x = 0;
            lastY = null;
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    if (!reduced) raf = requestAnimationFrame(frame);
    const onReducedRedraw = () => reduced && drawStatic();
    const iv = reduced ? window.setInterval(onReducedRedraw, 4000) : 0;

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(iv);
      ro.disconnect();
    };
  }, [kind, speed]);

  return <canvas ref={canvas} role="img" aria-label={label} className="block w-full" style={{ height }} />;
}
