import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { Area, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Brain, Info, Sparkles, TrendingUp } from 'lucide-react';
import type { Patient, RiskAssessment } from '@/types';
import { TeachBackWatch } from '@/components/teachback/TeachBack';
import { PageHeader } from '@/components/layout/PageHeader';
import { ForecastChart, ForecastLegend } from '@/components/analytics/ForecastChart';
import { ChartTooltipCard } from '@/components/charts/ChartTooltip';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Badge, type Tone } from '@/components/ui/badge';
import { Avatar, Panel, PanelHeader, SimTag, Skeleton } from '@/components/ui/misc';
import { Segmented } from '@/components/ui/tabs';
import { useHospital } from '@/store/hospital';
import { useKpis } from '@/store/selectors';
import { useUi } from '@/store/ui';
import { useLoad } from '@/hooks/useLoad';
import { useTokens } from '@/hooks/useTheme';
import { DEPT } from '@/data/reference';
import { latest, RISK_LABEL, riskFor, vitalsFor } from '@/data/clinical';
import { arrivalsForecast, icuDemandForecast, occupancyForecast } from '@/data/analytics';
import { fmtDateTime, fmtTime } from '@/utils/format';
import { cn } from '@/utils/cn';

const TONE: Record<RiskAssessment['category'], Tone> = { low: 'ok', moderate: 'info', high: 'warn', 'very-high': 'crit' };
type Row = { p: Patient; r: RiskAssessment; bed: string };

export default function AiInsights() {
  const patients = useHospital((s) => s.patients);
  const beds = useHospital((s) => s.beds);
  const kpis = useKpis();
  const setUi = useUi((s) => s.set);
  const { loading } = useLoad('ai');
  const [forecast, setForecast] = useState<'icu' | 'occ' | 'er'>('icu');

  const rows = useMemo<Row[]>(
    () =>
      patients
        .filter((p) => p.status !== 'discharged')
        .map((p) => ({ p, r: riskFor(p), bed: beds.find((b) => b.id === p.bedId)?.label ?? '—' }))
        .sort((a, b) => b.r.score - a.r.score),
    [patients, beds],
  );
  const [selId, setSelId] = useState<string | null>(null);
  const sel = rows.find((x) => x.p.id === selId) ?? rows[0];

  const icuBeds = beds.filter((b) => b.departmentId === 'icu');
  const icuOcc = icuBeds.filter((b) => b.state === 'occupied').length;
  const fc = useMemo(
    () =>
      forecast === 'icu'
        ? { data: icuDemandForecast(icuOcc, icuBeds.length), unit: 'beds', capacity: icuBeds.length, title: 'ICU bed demand', sub: 'Last 48 h and next 72 h' }
        : forecast === 'occ'
          ? { data: occupancyForecast(Math.round(kpis.occupancyPct * 10) / 10), unit: '%', capacity: 100, title: 'Hospital occupancy', sub: 'Last 14 days and next 14 days', nowLabel: 'Today' }
          : { data: arrivalsForecast(), unit: 'arrivals', capacity: undefined, title: 'Emergency arrivals per day', sub: 'Last 21 days and next 7 days', nowLabel: format0() },
    [forecast, icuOcc, icuBeds.length, kpis.occupancyPct],
  );

  const sepsis = rows.filter((x) => x.r.sepsis >= 40).sort((a, b) => b.r.sepsis - a.r.sepsis).slice(0, 5);
  const readmit = rows.filter((x) => x.r.readmission >= 30).sort((a, b) => b.r.readmission - a.r.readmission).slice(0, 5);
  const worsening = rows.filter((x) => x.r.trend >= 4).sort((a, b) => b.r.trend - a.r.trend).slice(0, 6);

  const columns = useMemo<ColumnDef<Row, any>[]>(
    () => [
      {
        id: 'patient',
        header: 'Patient',
        accessorFn: (x) => x.p.name,
        cell: ({ row }) => (
          <span className="flex items-center gap-2.5">
            <Avatar name={row.original.p.name} size={26} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink">{row.original.p.name}</span>
              <span className="mono block text-2xs text-ink-3">
                {row.original.bed} · {DEPT[row.original.p.departmentId].short}
              </span>
            </span>
          </span>
        ),
      },
      {
        id: 'score',
        header: 'Risk',
        accessorFn: (x) => x.r.score,
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <span className="num w-7 text-right font-semibold text-ink">{row.original.r.score}</span>
            <Badge tone={TONE[row.original.r.category]}>{RISK_LABEL[row.original.r.category]}</Badge>
          </span>
        ),
      },
      {
        id: 'trend',
        header: '24 h',
        accessorFn: (x) => x.r.trend,
        cell: ({ getValue }) => {
          const v = getValue() as number;
          return (
            <span className={cn('num inline-flex items-center gap-0.5 text-sm', v > 3 ? 'text-crit' : v < -3 ? 'text-ok' : 'text-ink-2')}>
              {v > 0 ? <ArrowUpRight className="size-3.5" /> : v < 0 ? <ArrowDownRight className="size-3.5" /> : null}
              {v > 0 ? '+' : v < 0 ? '−' : ''}
              {Math.abs(v)}
            </span>
          );
        },
      },
      { id: 'sepsis', header: 'Sepsis', accessorFn: (x) => x.r.sepsis, cell: ({ getValue }) => <span className="num text-ink-2">{getValue()}%</span> },
      { id: 'readmit', header: 'Readmit 30 d', accessorFn: (x) => x.r.readmission, cell: ({ getValue }) => <span className="num text-ink-2">{getValue()}%</span> },
      {
        id: 'complete',
        header: 'Data',
        accessorFn: (x) => x.r.completeness,
        cell: ({ getValue }) => {
          const v = Math.round((getValue() as number) * 100);
          return <span className={cn('num text-sm', v < 80 ? 'text-warn' : 'text-ink-3')}>{v}%</span>;
        },
      },
    ],
    [],
  );

  return (
    <>
      <PageHeader
        title="AI insights"
        description="Simulated risk models over synthetic data. Scores support, and never replace, clinical judgement. No accuracy is claimed: these models are illustrative and have not been validated."
        actions={
          <Button variant="primary" onClick={() => setUi({ assistantOpen: true })}>
            <Sparkles /> Ask the assistant
          </Button>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Skeleton className="h-[560px] rounded-xl" />
          <Skeleton className="h-[560px] rounded-xl" />
        </div>
      ) : (
        <div className="space-y-10">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
            <section className="panel min-w-0">
              <PanelHeader
                title="Deterioration risk"
                subtitle={`${rows.length} admitted patients, highest first. Select a row to see why.`}
                actions={<SimTag />}
              />
              <DataTable
                data={rows}
                columns={columns}
                getRowId={(x) => x.p.id}
                searchText={(x) => `${x.p.name} ${x.p.id} ${x.bed}`}
                searchPlaceholder="Search patient or bed"
                onRowClick={(x) => setSelId(x.p.id)}
                rowClassName={(x) => (x.p.id === sel?.p.id ? 'bg-brand-soft/50' : undefined)}
                pageSize={10}
                minWidth={640}
              />
            </section>
            {sel && <Explain row={sel} />}
          </div>

          <section>
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div className="flex-1">
                <h2 className="flex items-center gap-2 text-md font-semibold text-ink">
                  {fc.title} <SimTag>Simulated forecast</SimTag>
                </h2>
                <p className="mt-0.5 text-sm text-ink-2">{fc.sub}. The shaded band widens with distance from now.</p>
              </div>
              <Segmented
                ariaLabel="Forecast"
                value={forecast}
                onChange={setForecast}
                options={[
                  { value: 'icu', label: 'ICU demand' },
                  { value: 'occ', label: 'Occupancy' },
                  { value: 'er', label: 'ER arrivals' },
                ]}
              />
            </div>
            <Panel className="p-4 pt-5">
              <ForecastChart data={fc.data} unit={fc.unit} capacity={fc.capacity} nowLabel={'nowLabel' in fc ? fc.nowLabel : 'Now'} height={260} />
              <div className="mt-3 px-2">
                <ForecastLegend />
              </div>
            </Panel>
          </section>

          <div className="grid grid-cols-1 gap-x-10 gap-y-10 lg:grid-cols-3">
            <WatchList title="Sepsis screen" subtitle="Simulated probability ≥ 40%" rows={sepsis} value={(x) => `${x.r.sepsis}%`} empty="No patients above the screening threshold." />
            <div>
              <WatchList title="30-day readmission" subtitle="Simulated probability ≥ 30%" rows={readmit} value={(x) => `${x.r.readmission}%`} empty="No patients above the threshold." />
              <TeachBackWatch />
            </div>
            <WatchList title="Worsening trends" subtitle="Risk up ≥ 4 points in 24 h" rows={worsening} value={(x) => `+${x.r.trend}`} empty="No sharp rises in the last 24 h." icon={<TrendingUp className="size-4 text-crit" />} />
          </div>

          <aside className="flex gap-3 rounded-xl bg-subtle p-5 text-sm text-ink-2 shadow-[inset_0_0_0_1px_rgb(var(--line))]">
            <Info className="mt-0.5 size-4 shrink-0 text-ink-3" />
            <div className="space-y-1.5">
              <p className="font-medium text-ink">About these models</p>
              <p>
                Risk scores use a simplified early-warning point scale over the patient’s latest synthetic vitals, plus age and comorbidity. Sepsis, readmission and forecast figures are
                generated for demonstration. They have no clinical validation, no reported accuracy, and must not be used for care decisions.
              </p>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}

function format0() {
  return format(new Date(), 'd MMM');
}

function Explain({ row }: { row: Row }) {
  const { p, r, bed } = row;
  const t = useTokens();
  const max = Math.max(...r.factors.map((f) => f.weight), 1);
  const vit = vitalsFor(p);
  const data = r.history.map((h) => ({ ...h, label: fmtTime(h.at), band: [h.lower, h.upper] as [number, number] }));
  return (
    <section className="panel flex flex-col p-5" aria-label="Explanation">
      <div className="flex items-start gap-3">
        <Avatar name={p.name} size={36} />
        <div className="min-w-0 flex-1">
          <Link to={`/patients/${p.id}`} className="block truncate font-medium text-ink hover:underline">
            {p.name}
          </Link>
          <p className="truncate text-xs text-ink-3">
            <span className="mono">{bed}</span> · {p.age} {p.gender[0]} · {p.primaryDiagnosis}
          </p>
        </div>
        <SimTag />
      </div>
      <div className="mt-5 flex items-end gap-3">
        <span className="mono text-kpi font-medium leading-none text-ink">{r.score}</span>
        <Badge tone={TONE[r.category]} className="mb-0.5">
          {RISK_LABEL[r.category]}
        </Badge>
        <span className="mb-1 ml-auto text-xs text-ink-3">assessed {fmtDateTime(r.assessedAt)}</span>
      </div>

      <div className="mt-4 h-[120px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke={t.grid} strokeDasharray="2 4" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 10 }} minTickGap={40} />
            <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: t.ink3, fontSize: 10 }} ticks={[0, 50, 100]} />
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <ChartTooltipCard
                    title={fmtDateTime((payload[0].payload as (typeof data)[number]).at)}
                    rows={[
                      { label: 'Score', value: String((payload[0].payload as (typeof data)[number]).score), color: t.brand },
                      { label: 'Uncertainty', value: `${(payload[0].payload as (typeof data)[number]).lower}–${(payload[0].payload as (typeof data)[number]).upper}`, color: t.gray },
                    ]}
                  />
                ) : null
              }
            />
            <Area dataKey="band" stroke="none" fill={t.brand} fillOpacity={0.1} isAnimationActive={false} />
            <Line dataKey="score" stroke={t.brand} strokeWidth={2} dot={false} animationDuration={300} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="text-2xs text-ink-3">48 h trajectory with uncertainty band</p>

      <h3 className="mt-6 flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Brain className="size-4 text-ink-3" /> What drives this score
      </h3>
      <ul className="mt-3 space-y-3">
        {r.factors.map((f) => (
          <li key={f.name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-ink">{f.name}</span>
              <span className="num shrink-0 font-medium text-ink">+{f.weight}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-sunken">
              <div className="h-full rounded-full bg-brand" style={{ width: `${(f.weight / max) * 100}%` }} />
            </div>
            <p className="mt-1 text-xs text-ink-3">{f.detail}</p>
          </li>
        ))}
        {r.factors.length === 0 && <li className="text-sm text-ink-3">No contributing factors: all inputs within normal limits.</li>}
      </ul>

      <div className="mt-6 grid grid-cols-3 gap-2 text-center">
        {vit
          .filter((s) => ['hr', 'spo2', 'rr'].includes(s.key))
          .map((s) => {
            const l = latest(s);
            return (
              <div key={s.key} className="rounded-lg bg-subtle py-2">
                <p className="num text-md font-semibold text-ink">{l ? l.value : '—'}</p>
                <p className="text-2xs text-ink-3">
                  {s.label} {s.unit}
                </p>
              </div>
            );
          })}
      </div>
      <p className="mt-4 text-2xs leading-relaxed text-ink-3">
        Inputs {Math.round(r.completeness * 100)}% complete{r.completeness < 0.8 ? ': missing observations lower confidence' : ''}. Measured values are charted observations; the score itself is a simulated estimate.
      </p>
    </section>
  );
}

function WatchList({ title, subtitle, rows, value, empty, icon }: { title: string; subtitle: string; rows: Row[]; value: (x: Row) => string; empty: string; icon?: React.ReactNode }) {
  return (
    <section>
      <h2 className="flex items-center gap-2 text-md font-semibold text-ink">
        {icon}
        {title}
      </h2>
      <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-ink-3">{empty}</p>
      ) : (
        <ol className="mt-3 divide-y divide-line">
          {rows.map((x) => (
            <li key={x.p.id}>
              <Link to={`/patients/${x.p.id}`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-surface">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{x.p.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    <span className="mono">{x.bed}</span> · {DEPT[x.p.departmentId].name}
                  </span>
                </span>
                <span className="num text-sm font-semibold text-ink">{value(x)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
