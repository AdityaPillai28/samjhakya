// Tiny dependency-free SVG charts for the ward dashboard. All data passed in is real ward data.
import { useId } from 'react';

/** Smooth sparkline with a soft gradient fill underneath. */
export function Sparkline({
  values,
  color,
  height = 56,
  className = '',
}: {
  values: number[];
  color: string;
  height?: number;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const w = 240;
  const h = height;
  const pad = 4;
  const data = values.length > 1 ? values : [0, 0];
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const span = max - min || 1;
  const pts = data.map((v, i) => [
    (i / (data.length - 1)) * w,
    pad + (1 - (v - min) / span) * (h - pad * 2),
  ]);
  // Catmull-Rom → cubic Bézier for a smooth line
  let d = `M ${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  const area = `${d} L ${w},${h} L 0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={`w-full ${className}`} style={{ height }} aria-hidden>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#g${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

/** Donut chart with a centred label. */
export function Donut({
  slices,
  size = 148,
  thickness = 18,
  center,
  sub,
}: {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
  center?: string;
  sub?: string;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const total = slices.reduce((s, x) => s + x.value, 0);
  const gap = total > 0 && slices.filter((s) => s.value > 0).length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EEF2F7" strokeWidth={thickness} />
        {total > 0 &&
          slices.map((s) => {
            if (s.value <= 0) return null;
            const len = (s.value / total) * c;
            const el = (
              <circle
                key={s.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={thickness}
                strokeDasharray={`${Math.max(len - gap, 0.01)} ${c}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
                className="transition-all duration-700"
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      {(center || sub) && (
        <div className="absolute inset-0 grid place-content-center text-center">
          {center && <span className="text-2xl font-bold text-ink tabular-nums leading-none">{center}</span>}
          {sub && <span className="text-[11px] text-ink-400 mt-1">{sub}</span>}
        </div>
      )}
    </div>
  );
}

/** Horizontal stacked bar, e.g. patient statuses. */
export function SegmentBar({ slices, className = '' }: { slices: DonutSlice[]; className?: string }) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  return (
    <div className={`flex h-2.5 w-full gap-1 ${className}`} aria-hidden>
      {total === 0 ? (
        <div className="flex-1 rounded-full bg-white/70" />
      ) : (
        slices
          .filter((s) => s.value > 0)
          .map((s) => <div key={s.label} className="rounded-full transition-all duration-700" style={{ flexGrow: s.value, background: s.color }} />)
      )}
    </div>
  );
}

/** Bucket ISO timestamps into n equal time bins between `from` and `to`. */
export function bucketTimes(times: string[], n = 14, from?: number, to = Date.now()): number[] {
  const ts = times.map((t) => new Date(t).getTime()).filter((x) => !Number.isNaN(x));
  const start = from ?? (ts.length ? Math.min(...ts, to - 60 * 60 * 1000) : to - 60 * 60 * 1000);
  const span = Math.max(to - start, 1);
  const out = new Array(n).fill(0);
  for (const t of ts) {
    const i = Math.min(n - 1, Math.max(0, Math.floor(((t - start) / span) * n)));
    out[i] += 1;
  }
  return out;
}
