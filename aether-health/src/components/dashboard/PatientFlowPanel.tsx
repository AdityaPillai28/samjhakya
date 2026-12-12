import { useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { patientFlow, type FlowRange } from '@/data/analytics';
import { useUi, type DateRangeKey } from '@/store/ui';
import { useTokens } from '@/hooks/useTheme';
import { fmtNum } from '@/utils/format';
import { cn } from '@/utils/cn';
import { ChartTooltipCard } from '../charts/ChartTooltip';
import { Segmented } from '../ui/tabs';
import { Switch } from '../ui/controls';

type Series = 'admissions' | 'discharges' | 'outpatient';
const LABEL: Record<Series, string> = { admissions: 'Admissions', discharges: 'Discharges', outpatient: 'Outpatient visits' };
const PREV: Record<Series, 'prevAdmissions' | 'prevDischarges' | 'prevOutpatient'> = { admissions: 'prevAdmissions', discharges: 'prevDischarges', outpatient: 'prevOutpatient' };
const RANGE_OF: Record<DateRangeKey, FlowRange> = { today: 'day', '7d': 'week', '30d': 'month', '12m': 'year' };
const KEY_OF: Record<FlowRange, DateRangeKey> = { day: 'today', week: '7d', month: '30d', year: '12m' };
const PERIOD: Record<FlowRange, string> = { day: 'yesterday', week: 'previous week', month: 'previous 30 days', year: 'previous year' };

export function PatientFlowPanel({ className, height = 290 }: { className?: string; height?: number }) {
  const t = useTokens();
  // Shares the page's date-range selector: changing either updates both.
  const dateRange = useUi((s) => s.dateRange);
  const setUi = useUi((s) => s.set);
  const range = RANGE_OF[dateRange] ?? 'week';
  const setRange = (r: FlowRange) => setUi({ dateRange: KEY_OF[r] });
  const [compare, setCompare] = useState(false);
  const [hidden, setHidden] = useState<Record<Series, boolean>>({ admissions: false, discharges: false, outpatient: false });
  const data = useMemo(() => patientFlow(range), [range]);
  const color: Record<Series, string> = { admissions: t.brand, discharges: t.blue, outpatient: t.gray };

  const totals = useMemo(() => {
    const sum = (k: keyof (typeof data)[number]) => data.reduce((a, p) => a + (Number.isFinite(p[k] as number) ? (p[k] as number) : 0), 0);
    // For "day", compare with the same hours yesterday.
    const until = range === 'day' ? data.filter((p) => Number.isFinite(p.admissions)).length : data.length;
    const sumPrev = (k: keyof (typeof data)[number]) => data.slice(0, until).reduce((a, p) => a + (p[k] as number), 0);
    return (['admissions', 'discharges', 'outpatient'] as Series[]).map((s) => {
      const cur = sum(s);
      const prev = sumPrev(PREV[s]);
      return { s, cur, change: prev ? ((cur - prev) / prev) * 100 : 0 };
    });
  }, [data, range]);

  return (
    <section className={cn('panel flex flex-col', className)} aria-label="Patient flow analytics">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 pt-4">
        <div className="mr-auto">
          <h2 className="text-md font-semibold tracking-[-0.01em] text-ink">Patient flow</h2>
          <p className="mt-0.5 text-sm text-ink-2">Admissions, discharges and outpatient visits</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <Switch checked={compare} onCheckedChange={setCompare} ariaLabel="Compare with previous period" />
          Compare
        </label>
        <Segmented
          ariaLabel="flow-range"
          size="xs"
          value={range}
          onChange={setRange}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      </div>

      {/* Totals double as the legend: click to show/hide a series. */}
      <div className="mt-4 grid grid-cols-3 gap-px border-y border-line bg-line">
        {totals.map(({ s, cur, change }) => {
          const off = hidden[s];
          const good = s === 'admissions' ? null : change >= 0;
          return (
            <button
              key={s}
              onClick={() => setHidden((h) => ({ ...h, [s]: !h[s] }))}
              aria-pressed={!off}
              className={cn('bg-surface px-5 py-3 text-left transition-colors hover:bg-subtle', off && 'opacity-45')}
            >
              <span className="flex items-center gap-2 text-xs text-ink-2">
                <span className="h-[3px] w-3 rounded-full" style={{ background: color[s] }} />
                {LABEL[s]}
              </span>
              <span className="mt-1 flex items-baseline gap-2">
                <span className="num text-xl font-semibold text-ink">{fmtNum(cur)}</span>
                <span className={cn('num text-xs font-medium', good === null ? 'text-ink-2' : good ? 'text-ok' : 'text-crit')}>
                  {change >= 0 ? '+' : '−'}
                  {Math.abs(change).toFixed(1)}%
                </span>
              </span>
              <span className="hidden text-2xs text-ink-3 sm:block">vs {PERIOD[range]}</span>
            </button>
          );
        })}
      </div>

      <div className="px-2 pb-3 pt-4" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="fill-adm" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={t.brand} stopOpacity={0.18} />
                <stop offset="100%" stopColor={t.brand} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="fill-op" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={t.gray} stopOpacity={0.16} />
                <stop offset="100%" stopColor={t.gray} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="2 4" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} interval="preserveStartEnd" minTickGap={18} dy={6} />
            <YAxis yAxisId="ip" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} width={36} allowDecimals={false} />
            <YAxis yAxisId="op" orientation="right" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} width={40} hide={hidden.outpatient} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: t.ink3, strokeWidth: 1, strokeDasharray: '3 3' }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                const rows = (['admissions', 'discharges', 'outpatient'] as Series[])
                  .filter((s) => !hidden[s])
                  .flatMap((s) => [
                    { label: LABEL[s], value: Number.isFinite(p[s]) ? fmtNum(p[s]) : '—', color: color[s] },
                    ...(compare ? [{ label: `${LABEL[s]}, prior`, value: fmtNum(p[PREV[s]]), color: color[s], dashed: true, muted: true }] : []),
                  ]);
                return <ChartTooltipCard title={String(label)} rows={rows} />;
              }}
            />
            {!hidden.outpatient && <Area yAxisId="op" type="monotone" dataKey="outpatient" stroke={t.gray} strokeWidth={1.5} fill="url(#fill-op)" dot={false} activeDot={{ r: 3.5, strokeWidth: 2, stroke: t.surface }} animationDuration={450} />}
            {!hidden.outpatient && compare && <Line yAxisId="op" type="monotone" dataKey="prevOutpatient" stroke={t.gray} strokeWidth={1} strokeDasharray="3 4" dot={false} activeDot={false} animationDuration={450} />}
            {!hidden.discharges && <Line yAxisId="ip" type="monotone" dataKey="discharges" stroke={t.blue} strokeWidth={2} dot={false} activeDot={{ r: 3.5, strokeWidth: 2, stroke: t.surface }} animationDuration={450} />}
            {!hidden.discharges && compare && <Line yAxisId="ip" type="monotone" dataKey="prevDischarges" stroke={t.blue} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="3 4" dot={false} activeDot={false} animationDuration={450} />}
            {!hidden.admissions && <Area yAxisId="ip" type="monotone" dataKey="admissions" stroke={t.brand} strokeWidth={2.25} fill="url(#fill-adm)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: t.surface }} animationDuration={450} />}
            {!hidden.admissions && compare && <Line yAxisId="ip" type="monotone" dataKey="prevAdmissions" stroke={t.brand} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="3 4" dot={false} activeDot={false} animationDuration={450} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="px-5 pb-3 text-2xs text-ink-3">Left axis: inpatient movements · right axis: outpatient visits{compare ? ' · dashed: ' + PERIOD[range] : ''}</p>
    </section>
  );
}
