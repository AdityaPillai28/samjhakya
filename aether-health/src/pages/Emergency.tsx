import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { differenceInMinutes } from 'date-fns';
import { Ambulance, ChevronRight, Footprints, MoreHorizontal, Plus, Siren } from 'lucide-react';
import type { EmergencyCase } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { ForecastChart, ForecastLegend } from '@/components/analytics/ForecastChart';
import { Button } from '@/components/ui/button';
import { Badge, type Tone } from '@/components/ui/badge';
import { Panel, PanelHeader, SimTag, Skeleton, EmptyState } from '@/components/ui/misc';
import { Segmented } from '@/components/ui/tabs';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { useHospital } from '@/store/hospital';
import { useUi } from '@/store/ui';
import { useLoad } from '@/hooks/useLoad';
import { useNow } from '@/hooks/useNow';
import { arrivalsForecast } from '@/data/analytics';
import { fmtTime } from '@/utils/format';
import { cn } from '@/utils/cn';

export const ESI: Record<EmergencyCase['esi'], { label: string; tone: Tone; target: number }> = {
  1: { label: 'ESI 1 · Resuscitation', tone: 'crit', target: 0 },
  2: { label: 'ESI 2 · Emergent', tone: 'crit', target: 10 },
  3: { label: 'ESI 3 · Urgent', tone: 'warn', target: 30 },
  4: { label: 'ESI 4 · Less urgent', tone: 'info', target: 60 },
  5: { label: 'ESI 5 · Non-urgent', tone: 'neutral', target: 120 },
};
const STATUS: Record<EmergencyCase['status'], string> = { waiting: 'Waiting', 'in-triage': 'In triage', treatment: 'In treatment', admitted: 'Admitted', discharged: 'Discharged' };
const NEXT: Partial<Record<EmergencyCase['status'], EmergencyCase['status']>> = { waiting: 'in-triage', 'in-triage': 'treatment', treatment: 'admitted' };

export default function Emergency() {
  const cases = useHospital((s) => s.emergency);
  const setStatus = useHospital((s) => s.setEmergencyStatus);
  const setUi = useUi((s) => s.set);
  const now = useNow(30_000);
  const { loading } = useLoad('er');
  const [scope, setScope] = useState<'active' | 'all'>('active');

  const active = cases.filter((c) => c.status !== 'admitted' && c.status !== 'discharged');
  const list = useMemo(
    () => (scope === 'active' ? active : cases).slice().sort((a, b) => a.esi - b.esi || a.arrivedAt.localeCompare(b.arrivedAt)),
    [cases, active, scope],
  );
  const waiting = active.filter((c) => c.status === 'waiting');
  const breaches = active.filter((c) => c.status === 'waiting' && differenceInMinutes(now, new Date(c.arrivedAt)) > ESI[c.esi].target);
  const medianWait = (() => {
    const w = waiting.map((c) => differenceInMinutes(now, new Date(c.arrivedAt))).sort((a, b) => a - b);
    return w.length ? w[Math.floor(w.length / 2)] : 0;
  })();
  const forecast = useMemo(() => arrivalsForecast(now), [now.toDateString()]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (c: EmergencyCase, to: EmergencyCase['status']) => {
    const prev = c.status;
    setStatus(c.id, to);
    toast.success(`${c.name}: ${STATUS[to].toLowerCase()}`, { action: { label: 'Undo', onClick: () => setStatus(c.id, prev) } });
  };

  return (
    <>
      <PageHeader
        title="Emergency"
        description="Triage queue by Emergency Severity Index (ESI), then arrival time"
        actions={
          <Button variant="primary" onClick={() => setUi({ dialog: 'er' })}>
            <Plus /> Register arrival
          </Button>
        }
      />
      {loading ? (
        <Skeleton className="h-[600px] rounded-xl" />
      ) : (
        <div className="space-y-10">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-6 md:grid-cols-4">
            {(
              [
                ['In department', String(active.length), 'waiting, triage or treatment', 'text-ink'],
                ['Waiting', String(waiting.length), `median ${medianWait} min since arrival`, 'text-ink'],
                ['Over target', String(breaches.length), 'waiting longer than the ESI target', breaches.length ? 'text-crit' : 'text-ink'],
                ['ESI 1–2', String(active.filter((c) => c.esi <= 2).length), 'resuscitation or emergent', 'text-ink'],
              ] as const
            ).map(([k, v, sub, tone]) => (
              <div key={k}>
                <dt className="text-xs text-ink-3">{k}</dt>
                <dd className={cn('num mt-1 text-[28px] font-semibold leading-none tracking-[-0.02em]', tone)}>{v}</dd>
                <dd className="mt-1.5 text-xs text-ink-3">{sub}</dd>
              </div>
            ))}
          </dl>

          <section className="panel">
            <PanelHeader
              title="Triage queue"
              subtitle={`${list.length} cases`}
              actions={
                <Segmented
                  ariaLabel="Scope"
                  size="xs"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: 'active', label: 'Active' },
                    { value: 'all', label: 'All today' },
                  ]}
                />
              }
            />
            {list.length === 0 ? (
              <EmptyState icon={<Siren />} title="No active cases" body="New arrivals appear here as soon as they are registered." />
            ) : (
              <ol className="mt-3 divide-y divide-line">
                {list.map((c) => {
                  const wait = differenceInMinutes(now, new Date(c.arrivedAt));
                  const over = c.status === 'waiting' && wait > ESI[c.esi].target;
                  const next = NEXT[c.status];
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                      <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg text-sm font-semibold', c.esi <= 2 ? 'bg-crit-soft text-crit' : c.esi === 3 ? 'bg-warn-soft text-warn' : 'bg-sunken text-ink-2')} aria-label={ESI[c.esi].label}>
                        {c.esi}
                      </span>
                      <div className="min-w-0 flex-1 basis-[200px]">
                        <p className="truncate text-sm font-medium text-ink">
                          {c.name} <span className="font-normal text-ink-3">· {c.age} {c.gender[0]}</span>
                        </p>
                        <p className="truncate text-xs text-ink-3">
                          {c.complaint} · {c.mode === 'Ambulance' ? <Ambulance className="inline size-3" /> : <Footprints className="inline size-3" />} {c.mode}
                        </p>
                      </div>
                      <div className="w-[120px] text-xs">
                        <p className="mono text-ink">{fmtTime(c.arrivedAt)}</p>
                        <p className={cn('num', over ? 'font-medium text-crit' : 'text-ink-3')}>
                          {wait} min{over ? ` · target ${ESI[c.esi].target}` : ''}
                        </p>
                      </div>
                      <Badge tone={c.status === 'waiting' ? (over ? 'crit' : 'warn') : c.status === 'admitted' || c.status === 'discharged' ? 'neutral' : 'brand'} dot className="w-[104px] justify-start">
                        {STATUS[c.status]}
                      </Badge>
                      <div className="flex w-[180px] justify-end gap-1">
                        {next && (
                          <Button size="sm" variant="secondary" onClick={() => move(c, next)}>
                            {next === 'in-triage' ? 'Start triage' : next === 'treatment' ? 'To treatment' : 'Admit'} <ChevronRight />
                          </Button>
                        )}
                        {c.status !== 'admitted' && c.status !== 'discharged' && (
                          <Menu>
                            <MenuTrigger asChild>
                              <Button size="icon-sm" variant="ghost" aria-label={`More for ${c.name}`}>
                                <MoreHorizontal />
                              </Button>
                            </MenuTrigger>
                            <MenuContent>
                              <MenuItem onSelect={() => move(c, 'admitted')}>Admit to ward</MenuItem>
                              <MenuItem onSelect={() => move(c, 'discharged')}>Discharge home</MenuItem>
                            </MenuContent>
                          </Menu>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <Panel>
            <PanelHeader title="Arrivals per day" subtitle="Last 21 days and next 7 days" actions={<SimTag>Simulated forecast</SimTag>} />
            <div className="p-4">
              <ForecastChart data={forecast} unit="arrivals" height={220} nowLabel={forecast.find((f) => f.forecast !== null && f.actual !== null)?.label} />
              <div className="mt-3 px-2">
                <ForecastLegend />
              </div>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
