import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Activity, HeartPulse } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { ForecastChart, ForecastLegend } from '@/components/analytics/ForecastChart';
import { Button } from '@/components/ui/button';
import { Badge, StatusBadge, type Tone } from '@/components/ui/badge';
import { Panel, PanelHeader, SimTag, Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { bedDisplayState, usePatientMap } from '@/store/selectors';
import { useLoad } from '@/hooks/useLoad';
import { latest, RISK_LABEL, riskFor, vitalsFor } from '@/data/clinical';
import { icuDemandForecast } from '@/data/analytics';
import { BED_STATE } from './Beds';
import { cn } from '@/utils/cn';
import { fmtRelative } from '@/utils/format';

const TONE: Record<string, Tone> = { low: 'ok', moderate: 'info', high: 'warn', 'very-high': 'crit' };

export default function Icu() {
  const beds = useHospital((s) => s.beds);
  const alerts = useHospital((s) => s.alerts);
  const byId = usePatientMap();
  const { loading } = useLoad('icu');
  const icu = useMemo(() => beds.filter((b) => b.departmentId === 'icu'), [beds]);
  const occupied = icu.filter((b) => b.state === 'occupied');
  const rows = useMemo(
    () =>
      icu.map((b) => {
        const p = b.patientId ? byId.get(b.patientId) : undefined;
        const v = p ? Object.fromEntries(vitalsFor(p).map((s) => [s.key, latest(s)])) : {};
        return { b, p, r: p ? riskFor(p) : undefined, v, alerts: p ? alerts.filter((a) => a.patientId === p.id && !a.acknowledgedAt).length : 0 };
      }),
    [icu, byId, alerts],
  );
  const critical = rows.filter((x) => x.p?.status === 'critical').length;
  const free = icu.filter((b) => b.state === 'available').length;
  const forecast = useMemo(() => icuDemandForecast(occupied.length, icu.length), [occupied.length, icu.length]);
  const peak = Math.max(...forecast.filter((f) => f.forecast !== null).map((f) => f.band?.[1] ?? 0));

  return (
    <>
      <PageHeader
        title="ICU"
        description="Central Block, floor 4 · intensive care census, acuity and demand"
        actions={
          <Button asChild variant="primary">
            <Link to="/monitoring">
              <HeartPulse /> Monitoring wall
            </Link>
          </Button>
        }
      />
      {loading ? (
        <Skeleton className="h-[640px] rounded-xl" />
      ) : (
        <div className="space-y-10">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-6 md:grid-cols-4">
            {(
              [
                ['Occupied', `${occupied.length}/${icu.length}`, `${Math.round((occupied.length / icu.length) * 100)}% of ICU beds`, occupied.length / icu.length > 0.9 ? 'text-crit' : 'text-ink'],
                ['Critical', String(critical), 'patients flagged critical', critical ? 'text-crit' : 'text-ink'],
                ['Beds free', String(free), 'ready for admission', free <= 2 ? 'text-warn' : 'text-ink'],
                ['Peak forecast', `${Math.round(peak)}`, 'upper band, next 72 h (simulated)', peak > icu.length ? 'text-warn' : 'text-ink'],
              ] as const
            ).map(([k, v, sub, tone]) => (
              <div key={k}>
                <dt className="text-xs text-ink-3">{k}</dt>
                <dd className={cn('num mt-1 text-[28px] font-semibold leading-none tracking-[-0.02em]', tone)}>{v}</dd>
                <dd className="mt-1.5 text-xs text-ink-3">{sub}</dd>
              </div>
            ))}
          </dl>

          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-md font-semibold text-ink">Bed board</h2>
              <span className="text-xs text-ink-3">Sorted by bed · vitals are the latest charted values</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {rows.map(({ b, p, r, v, alerts: n }) => {
                const ds = bedDisplayState(b, byId);
                const s = BED_STATE[ds];
                if (!p)
                  return (
                    <div key={b.id} className="flex h-[148px] flex-col justify-between rounded-xl border border-dashed border-line-strong p-4">
                      <span className="mono text-sm font-medium text-ink-2">{b.label}</span>
                      <Badge tone={s.tone} icon={s.icon} className="self-start">
                        {s.label}
                      </Badge>
                    </div>
                  );
                return (
                  <Link key={b.id} to={`/patients/${p.id}`} className={cn('panel flex h-[148px] flex-col p-4 transition-shadow hover:shadow-[0_4px_16px_-6px_rgb(16_24_40/0.12),0_0_0_1px_rgb(var(--line-strong))]', p.status === 'critical' && 'shadow-[inset_3px_0_0_rgb(var(--crit)),0_0_0_1px_rgb(var(--line))]')}>
                    <div className="flex items-center gap-2">
                      <span className="mono text-sm font-medium text-ink">{b.label}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-2">{p.name}</span>
                      {n > 0 && <Badge tone="crit">{n} alert{n > 1 ? 's' : ''}</Badge>}
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <StatusBadge status={p.status} />
                      {r && <Badge tone={TONE[r.category]}>Risk {r.score} · {RISK_LABEL[r.category]}</Badge>}
                    </div>
                    <dl className="mt-auto grid grid-cols-3 gap-2 text-sm">
                      {(
                        [
                          ['HR', v.hr?.value, 'bpm'],
                          ['SpO₂', v.spo2?.value, '%'],
                          ['BP', v.bp ? `${v.bp.value}/${v.bp.value2}` : undefined, ''],
                        ] as const
                      ).map(([k, val, u]) => (
                        <div key={k}>
                          <dt className="text-2xs text-ink-3">{k}</dt>
                          <dd className="num font-medium text-ink">
                            {val ?? '—'}
                            <span className="ml-0.5 text-2xs font-normal text-ink-3">{u}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Link>
                );
              })}
            </div>
          </section>

          <Panel>
            <PanelHeader title="ICU bed demand" subtitle="Occupied beds, last 48 h and next 72 h. Dashed line is ICU capacity." actions={<SimTag>Simulated forecast</SimTag>} />
            <div className="p-4">
              <ForecastChart data={forecast} unit="beds" capacity={icu.length} height={240} />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-2">
                <ForecastLegend />
                <span className="flex items-center gap-1.5 text-xs text-ink-3">
                  <Activity className="size-3.5" /> Updated {fmtRelative(new Date())}
                </span>
              </div>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
