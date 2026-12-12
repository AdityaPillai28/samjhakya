import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isSameDay } from 'date-fns';
import { AlertOctagon, ArrowUpRight, BedDouble, Clock, MapPin, UserRound } from 'lucide-react';
import type { DepartmentId } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Avatar, Panel, Progress, Skeleton } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';
import { useHospital } from '@/store/hospital';
import { useDeptOccupancy } from '@/store/selectors';
import { useLoad } from '@/hooks/useLoad';
import { DEPARTMENTS, DEPT, doctorsIn } from '@/data/reference';
import { DOCTOR_STATUS } from './Doctors';
import { cn } from '@/utils/cn';
import { fmtPct } from '@/utils/format';

export default function Departments() {
  const occ = useDeptOccupancy();
  const patients = useHospital((s) => s.patients);
  const beds = useHospital((s) => s.beds);
  const wards = useHospital((s) => s.wards);
  const appts = useHospital((s) => s.appointments);
  const [params, setParams] = useSearchParams();
  const sel = (params.get('d') as DepartmentId | null) ?? 'icu';
  const dept = DEPT[sel] ?? DEPT.icu;
  const o = occ.find((x) => x.id === dept.id)!;
  const { loading } = useLoad('departments');

  const detail = useMemo(() => {
    const inpatients = patients.filter((p) => p.departmentId === dept.id && p.status !== 'discharged');
    const now = new Date();
    return {
      inpatients: inpatients.length,
      observation: inpatients.filter((p) => p.status === 'observation').length,
      appts: appts.filter((a) => a.departmentId === dept.id && isSameDay(new Date(a.start), now) && a.status !== 'cancelled').length,
      wards: wards
        .filter((w) => w.departmentId === dept.id)
        .map((w) => {
          const wb = beds.filter((b) => b.wardId === w.id);
          return { ...w, total: wb.length, occupied: wb.filter((b) => b.state === 'occupied').length, cleaning: wb.filter((b) => b.state === 'cleaning').length };
        }),
    };
  }, [patients, appts, wards, beds, dept.id]);

  const pick = (id: DepartmentId) => setParams({ d: id }, { replace: true });

  return (
    <>
      <PageHeader title="Departments" description="Capacity, staffing and demand by department. Figures update with every admission, transfer and discharge." />
      {loading ? (
        <Skeleton className="h-[560px] rounded-xl" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <nav aria-label="Departments" className="panel h-fit divide-y divide-line overflow-hidden">
            {DEPARTMENTS.map((d) => {
              const x = occ.find((y) => y.id === d.id)!;
              const active = d.id === dept.id;
              return (
                <button key={d.id} onClick={() => pick(d.id)} aria-current={active ? 'true' : undefined} className={cn('flex w-full items-center gap-3 px-4 py-3 text-left transition-colors', active ? 'bg-brand-soft/60' : 'hover:bg-subtle')}>
                  <span className="h-8 w-1 rounded-full" style={{ background: `rgb(${d.hue})` }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{d.name}</span>
                    <span className="block text-xs text-ink-3">
                      <span className="num">{x.occupied}</span>/<span className="num">{x.total}</span> beds
                      {x.critical > 0 && <span className="text-crit"> · {x.critical} critical</span>}
                    </span>
                  </span>
                  <span className={cn('num text-sm font-semibold', x.pct >= 90 ? 'text-crit' : x.pct >= 80 ? 'text-warn' : 'text-ink')}>{fmtPct(x.pct)}</span>
                </button>
              );
            })}
          </nav>

          <div className="min-w-0 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">{dept.name}</h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-ink-3" /> {dept.building}, floor {dept.floor}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <UserRound className="size-3.5 text-ink-3" /> Head: {dept.head}
                  </span>
                </p>
              </div>
              <Button asChild>
                <Link to={`/beds?dept=${dept.id}`}>
                  <BedDouble /> Bed map <ArrowUpRight />
                </Link>
              </Button>
            </div>

            <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
              {(
                [
                  ['Occupancy', fmtPct(o.pct), `${o.occupied} of ${o.total} beds`, o.pct >= 90 ? 'text-crit' : o.pct >= 80 ? 'text-warn' : 'text-ink'],
                  ['Critical', String(o.critical), `${detail.observation} under observation`, o.critical ? 'text-crit' : 'text-ink'],
                  ['Appointments today', String(detail.appts), 'outpatient, excl. cancelled', 'text-ink'],
                  ['Avg. wait', `${dept.avgWaitMin} min`, 'outpatient, last 7 days', dept.avgWaitMin > 25 ? 'text-warn' : 'text-ink'],
                ] as const
              ).map(([k, v, sub, tone]) => (
                <div key={k}>
                  <dt className="text-xs text-ink-3">{k}</dt>
                  <dd className={cn('num mt-1 text-[26px] font-semibold leading-none tracking-[-0.02em]', tone)}>{v}</dd>
                  <dd className="mt-1.5 text-xs text-ink-3">{sub}</dd>
                </div>
              ))}
            </dl>

            <section>
              <h3 className="mb-3 text-sm font-semibold text-ink">Wards</h3>
              <Panel className="divide-y divide-line">
                {detail.wards.map((w) => {
                  const pct = w.total ? (w.occupied / w.total) * 100 : 0;
                  return (
                    <Link key={w.id} to={`/beds?dept=${dept.id}&ward=${w.id}`} className="grid grid-cols-[minmax(0,1fr)_120px] items-center gap-x-6 gap-y-2 px-5 py-3.5 hover:bg-subtle sm:grid-cols-[minmax(0,1fr)_minmax(0,240px)_90px]">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{w.name}</span>
                        <span className="mono block text-2xs text-ink-3">{w.id}</span>
                      </span>
                      <Progress value={pct} tone={pct >= 90 ? 'crit' : pct >= 80 ? 'warn' : 'brand'} label={`${w.name} occupancy`} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto" />
                      <span className="num text-right text-sm text-ink">
                        {w.occupied}/{w.total}
                        {w.cleaning > 0 && <span className="block text-2xs text-ink-3">{w.cleaning} cleaning</span>}
                      </span>
                    </Link>
                  );
                })}
              </Panel>
            </section>

            <section>
              <h3 className="mb-3 text-sm font-semibold text-ink">Doctors</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {doctorsIn(dept.id).map((d) => (
                  <Link key={d.id} to={`/appointments?doctor=${d.id}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-surface hover:shadow-card">
                    <Avatar name={d.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{d.name}</span>
                      <span className="block truncate text-xs text-ink-3">{d.specialization}</span>
                    </span>
                    <Badge tone={DOCTOR_STATUS[d.status].tone} dot>
                      {DOCTOR_STATUS[d.status].label}
                    </Badge>
                  </Link>
                ))}
              </div>
            </section>

            {o.critical > 0 && (
              <Link to="/patients" className="inline-flex items-center gap-2 text-sm font-medium text-crit hover:underline">
                <AlertOctagon className="size-4" /> {o.critical} critical patient{o.critical > 1 ? 's' : ''} in {dept.name}
              </Link>
            )}
            <p className="flex items-center gap-1.5 text-xs text-ink-3">
              <Clock className="size-3.5" /> Bed counts are live; wait times are a rolling 7-day operational average (synthetic).
            </p>
          </div>
        </div>
      )}
    </>
  );
}
