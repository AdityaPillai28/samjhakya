import { Activity, Droplets, HeartPulse, Thermometer, Wind, Gauge, Clock } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { VitalKey, VitalSeries } from '@/types';
import { isStale, latest, minutesSince } from '@/data/clinical';
import { useTokens } from '@/hooks/useTheme';
import { fmtDateTime, fmtRelative, fmtTime } from '@/utils/format';
import { cn } from '@/utils/cn';
import { Sparkline } from '../charts/Sparkline';
import { ChartTooltipCard } from '../charts/ChartTooltip';

export const VITAL_ICON: Record<VitalKey, React.ReactNode> = {
  hr: <HeartPulse />,
  bp: <Gauge />,
  spo2: <Droplets />,
  temp: <Thermometer />,
  rr: <Wind />,
  glucose: <Activity />,
};

const fmt = (s: VitalSeries, v: number, v2?: number) => (s.key === 'bp' ? `${v}/${v2}` : s.key === 'temp' ? v.toFixed(1) : String(v));

export function VitalCard({ s, onClick, active }: { s: VitalSeries; onClick?: () => void; active?: boolean }) {
  const l = latest(s);
  const stale = isStale(s);
  const high = l && l.value > s.normal[1];
  const low = l && l.value < s.normal[0];
  const abnormal = high || low;
  const prev = s.readings[s.readings.length - 5];
  const delta = l && prev ? l.value - prev.value : 0;
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'panel flex flex-col p-4 text-left transition-shadow hover:shadow-[0_4px_16px_-6px_rgb(16_24_40/0.12),0_0_0_1px_rgb(var(--line-strong))]',
        active && 'shadow-[0_0_0_1.5px_rgb(var(--brand))] hover:shadow-[0_0_0_1.5px_rgb(var(--brand))]',
      )}
    >
      <div className="flex items-center gap-2 text-sm text-ink-2 [&_svg]:size-4">
        <span className={cn(abnormal ? 'text-crit' : 'text-ink-3')}>{VITAL_ICON[s.key]}</span>
        {s.label}
        {s.missing ? (
          <span className="ml-auto rounded bg-sunken px-1.5 py-0.5 text-2xs font-medium text-ink-3">Not measured</span>
        ) : stale ? (
          <span className="ml-auto inline-flex items-center gap-1 rounded bg-warn-soft px-1.5 py-0.5 text-2xs font-medium text-warn">
            <Clock className="!size-3" /> Stale
          </span>
        ) : abnormal ? (
          <span className="ml-auto rounded bg-crit-soft px-1.5 py-0.5 text-2xs font-semibold text-crit">{high ? 'High' : 'Low'}</span>
        ) : null}
      </div>
      {l ? (
        <>
          <div className="mt-3 flex items-end justify-between gap-2">
            <p className={cn('mono text-[26px] font-medium leading-none tracking-[-0.02em]', abnormal ? 'text-crit' : 'text-ink', stale && 'opacity-55')}>
              {fmt(s, l.value, l.value2)}
              <span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-ink-3">{s.unit}</span>
            </p>
            <Sparkline data={s.readings.slice(-24).map((r) => r.value)} width={72} height={28} color={abnormal ? 'rgb(var(--crit))' : 'rgb(var(--brand))'} />
          </div>
          <p className="mt-2.5 text-2xs text-ink-3">
            <time dateTime={l.at} title={fmtDateTime(l.at)}>
              <span className="mono">{fmtTime(l.at)}</span> · {fmtRelative(l.at)}
            </time>
          </p>
          <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-2xs text-ink-3">
            <span>
              Normal {s.normal[0]}–{s.normal[1]} {s.unit}
            </span>
            {prev && (
              <span className="num">
                · {delta === 0 ? 'steady' : `${delta > 0 ? '+' : '−'}${Math.abs(s.key === 'temp' ? Math.round(delta * 10) / 10 : delta)} in ${Math.max(1, Math.round((minutesSince(prev.at) - minutesSince(l.at)) / 60))} h`}
              </span>
            )}
          </p>
        </>
      ) : (
        <div className="mt-3">
          <p className="mono text-[26px] leading-none text-ink-3">—</p>
          <p className="mt-2.5 text-2xs text-ink-3">No reading recorded. Not part of this patient’s routine observations.</p>
        </div>
      )}
    </button>
  );
}

export function VitalChart({ s, height = 260 }: { s: VitalSeries; height?: number }) {
  const t = useTokens();
  if (!s.readings.length) return <p className="py-16 text-center text-sm text-ink-2">No {s.label.toLowerCase()} readings recorded.</p>;
  const data = s.readings.map((r) => ({ at: r.at, label: fmtTime(r.at), value: r.value, value2: r.value2 }));
  const vals = data.flatMap((d) => [d.value, d.value2 ?? d.value]);
  const lo = Math.min(...vals, s.normal[0]);
  const hi = Math.max(...vals, s.normal[1]);
  const pad = (hi - lo) * 0.12 || 1;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="2 4" />
          <ReferenceArea y1={s.normal[0]} y2={s.normal[1]} fill={t.ok} fillOpacity={0.06} stroke="none" ifOverflow="hidden" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} minTickGap={32} dy={6} />
          <YAxis domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]} tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} width={40} />
          <Tooltip
            cursor={{ stroke: t.ink3, strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof data)[number];
              return (
                <ChartTooltipCard
                  title={fmtDateTime(d.at)}
                  rows={s.key === 'bp' ? [{ label: 'Systolic', value: `${d.value} mmHg`, color: t.brand }, { label: 'Diastolic', value: `${d.value2} mmHg`, color: t.blue }] : [{ label: s.label, value: `${fmt(s, d.value)} ${s.unit}`, color: t.brand }]}
                  footer={`Normal ${s.normal[0]}–${s.normal[1]} ${s.unit} · measured`}
                />
              );
            }}
          />
          <Line type="monotone" dataKey="value" stroke={t.brand} strokeWidth={2} dot={false} activeDot={{ r: 3.5, stroke: t.surface, strokeWidth: 2 }} animationDuration={400} />
          {s.key === 'bp' && <Line type="monotone" dataKey="value2" stroke={t.blue} strokeWidth={2} dot={false} activeDot={{ r: 3.5, stroke: t.surface, strokeWidth: 2 }} animationDuration={400} />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
