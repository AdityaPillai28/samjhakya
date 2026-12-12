import { useMemo } from 'react';
import { addDays, format, isSameDay, startOfDay } from 'date-fns';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '@/components/layout/PageHeader';
import { PatientFlowPanel } from '@/components/dashboard/PatientFlowPanel';
import { ForecastChart, ForecastLegend } from '@/components/analytics/ForecastChart';
import { ChartTooltipCard } from '@/components/charts/ChartTooltip';
import { Panel, PanelHeader, SimTag, Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { useDeptOccupancy, useKpis } from '@/store/selectors';
import { useLoad } from '@/hooks/useLoad';
import { useTokens } from '@/hooks/useTheme';
import { DEPARTMENTS } from '@/data/reference';
import { occupancyForecast } from '@/data/analytics';
import { fmtPct } from '@/utils/format';

export default function Analytics() {
  const occ = useDeptOccupancy();
  const kpis = useKpis();
  const appts = useHospital((s) => s.appointments);
  const t = useTokens();
  const { loading } = useLoad('analytics');

  const outcomes = useMemo(() => {
    const today = startOfDay(new Date());
    return Array.from({ length: 14 }, (_, i) => {
      const d = addDays(today, i - 13);
      const day = appts.filter((a) => isSameDay(new Date(a.start), d));
      const c = { completed: 0, noShow: 0, cancelled: 0 };
      day.forEach((a) => {
        if (a.status === 'completed') c.completed++;
        else if (a.status === 'no-show') c.noShow++;
        else if (a.status === 'cancelled') c.cancelled++;
      });
      return { label: format(d, 'd MMM'), ...c, total: day.length };
    });
  }, [appts]);
  const totals = outcomes.reduce((a, o) => ({ total: a.total + o.total, noShow: a.noShow + o.noShow, cancelled: a.cancelled + o.cancelled }), { total: 0, noShow: 0, cancelled: 0 });
  const forecast = useMemo(() => occupancyForecast(Math.round(kpis.occupancyPct * 10) / 10), [kpis.occupancyPct]);
  const occData = occ.map((o) => ({ name: DEPARTMENTS.find((d) => d.id === o.id)!.short, full: o.name, pct: Math.round(o.pct * 10) / 10, occupied: o.occupied, total: o.total }));
  const waits = DEPARTMENTS.map((d) => ({ name: d.short, full: d.name, wait: d.avgWaitMin })).sort((a, b) => b.wait - a.wait);

  if (loading) return <Skeleton className="h-[720px] rounded-xl" />;
  return (
    <>
      <PageHeader title="Analytics" description="Throughput, capacity and access. Historical series are synthetic; forecasts are simulated." />
      <div className="space-y-6">
        <PatientFlowPanel height={300} />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Occupancy by department" subtitle={`Hospital ${fmtPct(kpis.occupancyPct)} · ${kpis.occupied} of ${kpis.totalBeds} beds`} />
            <div className="h-[260px] p-4 pt-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={occData} margin={{ top: 4, right: 8, bottom: 0, left: -12 }} barCategoryGap="28%">
                  <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="2 4" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} unit="%" />
                  <Tooltip
                    cursor={{ fill: t.sunken }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload as (typeof occData)[number];
                      return <ChartTooltipCard title={d.full} rows={[{ label: 'Occupancy', value: `${d.pct}%`, color: t.brand }, { label: 'Beds', value: `${d.occupied}/${d.total}`, color: t.gray }]} />;
                    }}
                  />
                  <Bar dataKey="pct" radius={[4, 4, 0, 0]} animationDuration={400}>
                    {occData.map((d) => (
                      <Cell key={d.name} fill={d.pct >= 90 ? t.crit : d.pct >= 80 ? t.warn : t.brand} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="px-5 pb-4 text-xs text-ink-3">Amber at 80% or more, red at 90% or more; exact values in the tooltip.</p>
          </Panel>

          <Panel>
            <PanelHeader
              title="Appointment outcomes"
              subtitle={`Last 14 days · ${totals.total ? fmtPct((totals.noShow / totals.total) * 100, 1) : '0%'} no-show · ${totals.total ? fmtPct((totals.cancelled / totals.total) * 100, 1) : '0%'} cancelled`}
            />
            <div className="h-[260px] p-4 pt-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={outcomes} margin={{ top: 4, right: 8, bottom: 0, left: -12 }} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="2 4" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 11 }} />
                  <Tooltip
                    cursor={{ fill: t.sunken }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload as (typeof outcomes)[number];
                      return (
                        <ChartTooltipCard
                          title={d.label}
                          rows={[
                            { label: 'Completed', value: String(d.completed), color: t.brand },
                            { label: 'No-show', value: String(d.noShow), color: t.warn },
                            { label: 'Cancelled', value: String(d.cancelled), color: t.gray },
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar dataKey="completed" stackId="a" fill={t.brand} animationDuration={400} />
                  <Bar dataKey="noShow" stackId="a" fill={t.warn} animationDuration={400} />
                  <Bar dataKey="cancelled" stackId="a" fill={t.gray} radius={[3, 3, 0, 0]} animationDuration={400} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex gap-4 px-5 pb-4 text-xs text-ink-2">
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-brand" /> Completed</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-warn" /> No-show</span>
              <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: t.gray }} /> Cancelled</span>
            </div>
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Panel>
            <PanelHeader title="Occupancy outlook" subtitle="Last 14 days and next 14 days" actions={<SimTag>Simulated forecast</SimTag>} />
            <div className="p-4">
              <ForecastChart data={forecast} unit="%" nowLabel="Today" height={240} />
              <div className="mt-3 px-2">
                <ForecastLegend />
              </div>
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Outpatient wait" subtitle="Median minutes from check-in to consultation, last 7 days" />
            <ul className="space-y-3 px-5 pb-5 pt-4">
              {waits.map((w) => (
                <li key={w.name} className="grid grid-cols-[110px_minmax(0,1fr)_52px] items-center gap-3 text-sm">
                  <span className="truncate text-ink-2">{w.full}</span>
                  <span className="h-2 rounded-full bg-sunken">
                    <span className="block h-full rounded-full" style={{ width: `${(w.wait / 40) * 100}%`, background: w.wait > 25 ? t.warn : t.brand }} />
                  </span>
                  <span className="num text-right font-medium text-ink">{w.wait} min</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
