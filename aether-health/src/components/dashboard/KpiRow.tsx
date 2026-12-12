import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { isSameDay, differenceInMinutes, setHours, startOfDay } from 'date-fns';
import { AlertOctagon, ArrowUpRight, BedDouble, CalendarDays, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { useHospital } from '@/store/hospital';
import { useDeptOccupancy, useKpis } from '@/store/selectors';
import { DEPT } from '@/data/reference';
import { sparkline } from '@/data/analytics';
import { fmtNum } from '@/utils/format';
import { cn } from '@/utils/cn';
import { Sparkline } from '../charts/Sparkline';
import { Tooltip } from '../ui/tooltip';
import type { DepartmentId } from '@/types';

function KpiShell({ to, icon, iconCls, label, children, className, ariaLabel }: { to: string; icon: React.ReactNode; iconCls: string; label: string; children: React.ReactNode; className?: string; ariaLabel: string }) {
  return (
    <Link
      to={to}
      aria-label={ariaLabel}
      className={cn('group panel relative flex flex-col p-5 transition-shadow hover:shadow-[0_4px_16px_-6px_rgb(16_24_40/0.12),0_0_0_1px_rgb(var(--line-strong))] focus-visible:outline-offset-4', className)}
    >
      <div className="flex items-center gap-2.5">
        <span className={cn('grid size-7 place-items-center rounded-md [&_svg]:size-[15px]', iconCls)}>{icon}</span>
        <span className="text-sm font-medium text-ink-2">{label}</span>
        <ArrowUpRight className="ml-auto size-4 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      {children}
    </Link>
  );
}

function Trend({ value, suffix = 'vs last month' }: { value: number; suffix?: string }) {
  const up = value >= 0;
  return (
    <span className="flex items-center gap-1.5 text-xs">
      <span className={cn('num inline-flex items-center gap-0.5 font-semibold', up ? 'text-ok' : 'text-crit')}>
        {up ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
        {up ? '+' : '−'}
        {Math.abs(value).toFixed(1)}%
      </span>
      <span className="text-ink-3">{suffix}</span>
    </span>
  );
}

function PatientsKpi() {
  const k = useKpis();
  const spark = useMemo(() => {
    const s = sparkline('registrations', 18, k.totalPatients - 8, 7.6, 4);
    s[s.length - 1] = k.totalPatients;
    return s;
  }, [k.totalPatients]);
  return (
    <KpiShell to="/patients" icon={<Users />} iconCls="bg-brand-soft text-brand" label="Total patients" ariaLabel={`Total patients ${k.totalPatients}`}>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="num font-display text-kpi font-semibold text-ink">{fmtNum(k.totalPatients)}</p>
          <div className="mt-2">
            <Trend value={k.monthChangePct} />
          </div>
        </div>
        <Sparkline data={spark} width={112} height={44} className="mb-1" />
      </div>
    </KpiShell>
  );
}

/** Day progress: what's done, what's happening, what's left, with a now-marker. */
function AppointmentsKpi() {
  const k = useKpis();
  const appts = useHospital((s) => s.appointments);
  const now = new Date();
  const dayStart = setHours(startOfDay(now), 8);
  const pctNow = Math.min(100, Math.max(0, (differenceInMinutes(now, dayStart) / (12 * 60)) * 100));
  const today = appts.filter((a) => isSameDay(new Date(a.start), now));
  const inProgress = today.filter((a) => a.status === 'in-progress').length;
  const done = today.length - k.appointmentsRemaining - inProgress;
  return (
    <KpiShell to="/appointments" icon={<CalendarDays />} iconCls="bg-blue-soft text-blue" label="Appointments today" ariaLabel={`${k.appointmentsToday} appointments today, ${k.appointmentsRemaining} remaining`}>
      <div className="mt-4 flex items-baseline gap-2.5">
        <p className="num font-display text-kpi font-semibold text-ink">{k.appointmentsToday}</p>
        <p className="text-sm text-ink-2">
          <span className="num font-semibold text-ink">{k.appointmentsRemaining}</span> remaining
        </p>
      </div>
      <div className="mt-auto pt-4">
        <div className="relative flex h-1.5 gap-[2px] overflow-hidden rounded-full">
          <span className="h-full bg-blue/80" style={{ flex: done }} />
          <span className="h-full bg-brand" style={{ flex: inProgress }} />
          <span className="h-full bg-sunken" style={{ flex: k.appointmentsRemaining }} />
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 whitespace-nowrap text-2xs text-ink-3">
          <span>
            <span className="num font-medium text-ink-2">{done}</span> done
            {inProgress > 0 && (
              <>
                {' '}· <span className="num font-medium text-brand">{inProgress}</span> in progress
              </>
            )}
          </span>
          <span className="num" title="Clinic day 08:00–20:00">
            {Math.round(pctNow)}% of clinic day
          </span>
        </div>
      </div>
    </KpiShell>
  );
}

/** 40 ticks, each ~10 beds: an at-a-glance capacity strip. */
function OccupancyKpi() {
  const k = useKpis();
  const ticks = 40;
  const filled = Math.round((k.occupied / k.totalBeds) * ticks);
  const tone = k.occupancyPct >= 90 ? 'bg-crit' : k.occupancyPct >= 85 ? 'bg-warn' : 'bg-brand';
  return (
    <KpiShell to="/beds" icon={<BedDouble />} iconCls="bg-[rgb(var(--neutral-soft))] text-ink-2" label="Bed occupancy" ariaLabel={`Bed occupancy ${Math.round(k.occupancyPct)} percent`}>
      <div className="mt-4 flex items-baseline gap-2.5">
        <p className="num font-display text-kpi font-semibold text-ink">
          {Math.round(k.occupancyPct)}
          <span className="text-2xl text-ink-2">%</span>
        </p>
        <p className="num text-sm text-ink-2">
          {k.occupied} of {k.totalBeds} beds
        </p>
      </div>
      <div className="mt-auto pt-4">
        <div className="flex h-5 items-end gap-[3px]" aria-hidden>
          {Array.from({ length: ticks }, (_, i) => (
            <span key={i} className={cn('flex-1 rounded-[1.5px]', i < filled ? tone : 'bg-sunken', i < filled ? 'h-full' : 'h-3')} style={i < filled ? { opacity: 0.55 + (i / filled) * 0.45 } : undefined} />
          ))}
        </div>
        <p className="mt-1.5 text-2xs text-ink-3">
          <span className="num">{k.totalBeds - k.occupied}</span> beds free or turning over
        </p>
      </div>
    </KpiShell>
  );
}

function CriticalKpi() {
  const k = useKpis();
  const occ = useDeptOccupancy();
  const byDept = occ.filter((d) => d.critical > 0).sort((a, b) => b.critical - a.critical);
  return (
    <KpiShell
      to="/ai"
      icon={<AlertOctagon />}
      iconCls="bg-crit-soft text-crit"
      label="Critical patients"
      ariaLabel={`${k.critical} critical patients, ${k.newAlerts} new alerts`}
      className="ring-1 ring-inset ring-crit/0 hover:ring-crit/10"
    >
      <div className="mt-4 flex items-baseline gap-2.5">
        <p className="num font-display text-kpi font-semibold text-ink">{k.critical}</p>
        {k.newAlerts > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-crit-soft px-1.5 py-0.5 text-xs font-semibold text-crit">
            <span className="relative flex size-1.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-crit/60" />
              <span className="relative size-1.5 rounded-full bg-crit" />
            </span>
            {k.newAlerts} new alert{k.newAlerts === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="text-sm text-ink-2">no new alerts</span>
        )}
      </div>
      <div className="mt-auto pt-4">
        <div className="flex h-1.5 gap-[2px] overflow-hidden rounded-full">
          {byDept.map((d) => (
            <Tooltip key={d.id} content={`${d.name}: ${d.critical} critical`}>
              <span className="h-full bg-crit" style={{ flex: d.critical, opacity: 0.45 + (d.critical / Math.max(1, k.critical)) * 0.55 }} />
            </Tooltip>
          ))}
          {byDept.length === 0 && <span className="h-full flex-1 bg-sunken" />}
        </div>
        <p className="mt-1.5 flex flex-wrap gap-x-2.5 text-2xs text-ink-3">
          {byDept.map((d) => (
            <span key={d.id}>
              <span className="num font-medium text-ink-2">{d.critical}</span> {DEPT[d.id as DepartmentId].short}
            </span>
          ))}
        </p>
      </div>
    </KpiShell>
  );
}

export function KpiRow() {
  return (
    <section aria-label="Key indicators" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <PatientsKpi />
      <AppointmentsKpi />
      <OccupancyKpi />
      <CriticalKpi />
    </section>
  );
}
