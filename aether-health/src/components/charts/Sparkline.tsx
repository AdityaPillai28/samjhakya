import { useId, useMemo } from 'react';

/** Pure-SVG sparkline: crisp at any size, no chart library cost. */
export function Sparkline({
  data,
  width = 120,
  height = 36,
  color = 'rgb(var(--brand))',
  fill = true,
  strokeWidth = 1.5,
  endDot = true,
  className,
}: {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  fill?: boolean;
  strokeWidth?: number;
  endDot?: boolean;
  className?: string;
}) {
  const id = useId();
  const { d, area, last } = useMemo(() => {
    const vals = data.filter((v) => Number.isFinite(v));
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = 3;
    const sx = (i: number) => (i / Math.max(1, data.length - 1)) * (width - pad * 2) + pad;
    const sy = (v: number) => height - pad - ((v - min) / (max - min || 1)) * (height - pad * 2);
    const pts = data.map((v, i) => [sx(i), sy(v)] as const);
    // Smooth with a light Catmull-Rom → Bézier conversion.
    let path = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] ?? p2;
      const t = 0.18;
      path += ` C${p1[0] + (p2[0] - p0[0]) * t},${p1[1] + (p2[1] - p0[1]) * t} ${p2[0] - (p3[0] - p1[0]) * t},${p2[1] - (p3[1] - p1[1]) * t} ${p2[0]},${p2[1]}`;
    }
    return { d: path, area: `${path} L${pts[pts.length - 1][0]},${height} L${pts[0][0]},${height} Z`, last: pts[pts.length - 1] };
  }, [data, width, height]);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      {fill && (
        <>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.16} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${id})`} />
        </>
      )}
      <path d={d} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {endDot && <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} stroke="rgb(var(--surface))" strokeWidth={1.5} />}
    </svg>
  );
}
