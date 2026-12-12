import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ForecastPoint } from '@/data/analytics';
import { useTokens } from '@/hooks/useTheme';
import { ChartTooltipCard } from '../charts/ChartTooltip';

/** Actual (solid) → forecast (dashed) with an uncertainty band. The split is marked "Now". */
export function ForecastChart({ data, unit, height = 220, capacity, nowLabel = 'Now', domain }: { data: ForecastPoint[]; unit: string; height?: number; capacity?: number; nowLabel?: string; domain?: [number | 'auto', number | 'auto'] }) {
  const t = useTokens();
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="2 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} minTickGap={28} dy={6} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} width={36} domain={domain ?? ['auto', 'auto']} />
          <Tooltip
            cursor={{ stroke: t.ink3, strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as ForecastPoint;
              return (
                <ChartTooltipCard
                  title={d.label}
                  rows={[
                    ...(d.actual !== null ? [{ label: 'Actual', value: `${d.actual} ${unit}`, color: t.brand }] : []),
                    ...(d.forecast !== null && d.actual === null ? [{ label: 'Forecast', value: `${d.forecast} ${unit}`, color: t.blue }] : []),
                    ...(d.band && d.actual === null ? [{ label: 'Likely range', value: `${d.band[0]}–${d.band[1]}`, color: t.gray }] : []),
                  ]}
                  footer={d.actual === null ? 'Simulated forecast · not validated' : 'Synthetic history'}
                />
              );
            }}
          />
          {capacity !== undefined && <ReferenceLine y={capacity} stroke={t.crit} strokeDasharray="4 4" strokeOpacity={0.6} label={{ value: `Capacity ${capacity}`, position: 'insideTopRight', fill: t.ink3, fontSize: 11 }} />}
          <ReferenceLine x={nowLabel} stroke={t.ink3} strokeOpacity={0.5} />
          <Area dataKey="band" stroke="none" fill={t.blue} fillOpacity={0.12} isAnimationActive={false} connectNulls />
          <Line dataKey="actual" stroke={t.brand} strokeWidth={2} dot={false} connectNulls={false} animationDuration={400} />
          <Line dataKey="forecast" stroke={t.blue} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls animationDuration={400} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ForecastLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0.5 w-4 rounded bg-brand" /> Actual
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0 w-4 border-t-2 border-dashed border-blue" /> Forecast
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-4 rounded-sm bg-blue/15" /> Likely range
      </span>
    </div>
  );
}
