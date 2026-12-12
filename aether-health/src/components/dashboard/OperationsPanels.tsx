import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isSameDay } from 'date-fns';
import { toast } from 'sonner';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, BellOff, Check, CalendarDays } from 'lucide-react';
import type { DoctorStatus } from '@/types';
import { useHospital } from '@/store/hospital';
import { useDeptOccupancy, usePatientMap } from '@/store/selectors';
import { ROLE_PROFILE, useUi } from '@/store/ui';
import { DEPARTMENTS, DEPT, DOCTORS } from '@/data/reference';
import { fmtRelative } from '@/utils/format';
import { cn } from '@/utils/cn';
import { Badge, SEVERITY } from '../ui/badge';
import { Button } from '../ui/button';
import { Avatar, EmptyState } from '../ui/misc';
import { Segmented } from '../ui/tabs';
import { Tooltip } from '../ui/tooltip';

const DOC_STATUS: Record<DoctorStatus, { label: string; tone: 'ok' | 'warn' | 'neutral'; dot: string }> = {
  available: { label: 'Available', tone: 'ok', dot: 'bg-ok' },
  busy: { label: 'With patient', tone: 'warn', dot: 'bg-warn' },
  off: { label: 'Off duty', tone: 'neutral', dot: 'bg-ink-3' },
};

export function DoctorAvailability({ className }: { className?: string }) {
  const appts = useHospital((s) => s.appointments);
  const [filter, setFilter] = useState<'all' | DoctorStatus>('all');
  const navigate = useNavigate();
  const counts = useMemo(() => {
    const now = new Date();
    const m = new Map<string, number>();
    appts.forEach((a) => isSameDay(new Date(a.start), now) && a.status !== 'cancelled' && m.set(a.doctorId, (m.get(a.doctorId) ?? 0) + 1));
    return m;
  }, [appts]);
  const list = DOCTORS.filter((d) => filter === 'all' || d.status === filter).sort((a, b) => ['available', 'busy', 'off'].indexOf(a.status) - ['available', 'busy', 'off'].indexOf(b.status));
  const n = (s: DoctorStatus) => DOCTORS.filter((d) => d.status === s).length;

  return (
    <section className={cn('panel flex flex-col', className)} aria-label="Doctor availability">
      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <h2 className="flex-1 text-md font-semibold tracking-[-0.01em] text-ink">Doctor availability</h2>
        <Segmented
          ariaLabel="doctor-filter"
          size="xs"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'available', label: <><span className="size-1.5 rounded-full bg-ok" />{n('available')}</>, title: 'Available' },
            { value: 'busy', label: <><span className="size-1.5 rounded-full bg-warn" />{n('busy')}</>, title: 'With patient' },
            { value: 'off', label: <><span className="size-1.5 rounded-full bg-ink-3" />{n('off')}</>, title: 'Off duty' },
          ]}
        />
      </div>
      <ul className="mt-2 h-[340px] overflow-y-auto px-2 pb-2">
        {list.map((d) => {
          const st = DOC_STATUS[d.status];
          return (
            <li key={d.id} className="group flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-subtle">
              <span className="relative">
                <Avatar name={d.name} size={34} />
                <span className={cn('absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-surface', st.dot)} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{d.name}</p>
                <p className="truncate text-xs text-ink-2">{d.specialization}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-medium text-ink-2">{st.label}</p>
                <p className="num text-2xs text-ink-3">{counts.get(d.id) ?? 0} patients today</p>
              </div>
              <Tooltip content="View schedule">
                <Button size="icon-sm" variant="ghost" aria-label={`View ${d.name}'s schedule`} onClick={() => navigate(`/appointments?doctor=${d.id}`)} className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100">
                  <CalendarDays />
                </Button>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function CriticalAlerts({ className }: { className?: string }) {
  const alerts = useHospital((s) => s.alerts);
  const beds = useHospital((s) => s.beds);
  const ack = useHospital((s) => s.acknowledgeAlert);
  const role = useUi((s) => s.role);
  const byId = usePatientMap();
  const [showAll, setShowAll] = useState(false);
  const rank = { critical: 0, high: 1, moderate: 2 };
  const list = useMemo(
    () =>
      alerts
        .filter((a) => showAll || !a.acknowledgedAt)
        .sort((a, b) => Number(!!a.acknowledgedAt) - Number(!!b.acknowledgedAt) || rank[a.severity] - rank[b.severity] || b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alerts, showAll],
  );
  const open = alerts.filter((a) => !a.acknowledgedAt).length;

  return (
    <section className={cn('panel flex flex-col', className)} aria-label="Emergency and critical alerts">
      <div className="flex items-center gap-3 px-5 pt-4">
        <div className="flex-1">
          <h2 className="text-md font-semibold tracking-[-0.01em] text-ink">Critical alerts</h2>
          <p className="mt-0.5 text-sm text-ink-2">
            <span className={cn('num font-semibold', open ? 'text-crit' : 'text-ink')}>{open}</span> awaiting acknowledgement
          </p>
        </div>
        <Segmented ariaLabel="alert-filter" size="xs" value={showAll ? 'all' : 'open'} onChange={(v) => setShowAll(v === 'all')} options={[{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }]} />
      </div>
      <ul className="mt-2 h-[340px] overflow-y-auto px-2 pb-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {list.map((a) => {
            const p = byId.get(a.patientId);
            const bed = beds.find((b) => b.id === p?.bedId);
            const sev = SEVERITY[a.severity];
            return (
              <motion.li key={a.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.2 }} className={cn('rounded-lg px-3 py-2.5', a.acknowledgedAt ? 'opacity-55' : 'hover:bg-subtle')}>
                <div className="flex items-start gap-2.5">
                  <Badge tone={sev.tone} icon={sev.icon} className="mt-px">
                    {sev.label}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-ink">{a.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-ink-2">{a.description}</p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-2xs text-ink-3">
                      <span className="font-medium text-ink-2">{p?.name}</span>
                      <span className="mono">{p?.id}</span>
                      <span>·</span>
                      <span>
                        {p && DEPT[p.departmentId].short} {bed?.label}
                      </span>
                      <span>·</span>
                      <time dateTime={a.createdAt}>{fmtRelative(a.createdAt)}</time>
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      {a.acknowledgedAt ? (
                        <span className="flex items-center gap-1 text-2xs text-ink-3">
                          <Check className="size-3" /> Acknowledged by {a.acknowledgedBy} · {fmtRelative(a.acknowledgedAt)}
                        </span>
                      ) : (
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => {
                            ack(a.id, ROLE_PROFILE[role].name);
                            toast.success('Alert acknowledged', { description: `${a.title} · ${p?.name}` });
                          }}
                        >
                          <Check /> Acknowledge
                        </Button>
                      )}
                      <Button asChild size="xs" variant="ghost">
                        <Link to={`/patients/${a.patientId}`}>View patient</Link>
                      </Button>
                    </div>
                  </div>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
        {list.length === 0 && <EmptyState icon={<BellOff />} title="No open alerts" body="Every alert has been acknowledged." />}
      </ul>
    </section>
  );
}

type Metric = 'volume' | 'wait' | 'occupancy';

export function DepartmentPerformance({ className }: { className?: string }) {
  const occ = useDeptOccupancy();
  const patients = useHospital((s) => s.patients);
  const appts = useHospital((s) => s.appointments);
  const [metric, setMetric] = useState<Metric>('occupancy');

  const rows = useMemo(() => {
    const today = new Date();
    return DEPARTMENTS.map((d) => {
      const o = occ.find((x) => x.id === d.id)!;
      const volume = patients.filter((p) => p.departmentId === d.id && p.status !== 'discharged').length + appts.filter((a) => a.departmentId === d.id && isSameDay(new Date(a.start), today)).length;
      return { d, volume, wait: d.avgWaitMin, occupancy: Math.round(o.pct) };
    });
  }, [occ, patients, appts]);

  const max = Math.max(...rows.map((r) => r[metric]));
  const sorted = [...rows].sort((a, b) => b[metric] - a[metric]);
  const unit = metric === 'wait' ? ' min' : metric === 'occupancy' ? '%' : '';
  const tone = (r: (typeof rows)[number]) =>
    metric === 'occupancy' ? (r.occupancy >= 90 ? 'bg-crit' : r.occupancy >= 85 ? 'bg-warn' : 'bg-brand') : metric === 'wait' ? (r.wait >= 30 ? 'bg-warn' : 'bg-blue') : 'bg-brand';

  return (
    <section className={cn('panel flex flex-col', className)} aria-label="Department performance">
      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <h2 className="flex-1 text-md font-semibold tracking-[-0.01em] text-ink">Department performance</h2>
        <Segmented
          ariaLabel="dept-metric"
          size="xs"
          value={metric}
          onChange={setMetric}
          options={[
            { value: 'occupancy', label: 'Occupancy' },
            { value: 'volume', label: 'Volume' },
            { value: 'wait', label: 'Wait' },
          ]}
        />
      </div>
      <p className="px-5 pt-1 text-xs text-ink-3">
        {metric === 'occupancy' ? 'Share of beds occupied now' : metric === 'volume' ? 'Inpatients plus today’s appointments' : 'Average outpatient wait today'}
      </p>
      <ul className="flex-1 space-y-3.5 px-5 py-4">
        {sorted.map((r) => (
          <li key={r.d.id}>
            <Link to={`/departments?d=${r.d.id}`} className="group block">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-ink group-hover:underline">{r.d.name}</span>
                <span className="num font-medium text-ink">
                  {r[metric]}
                  <span className="text-xs font-normal text-ink-3">{unit}</span>
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
                <motion.div className={cn('h-full rounded-full', tone(r))} initial={false} animate={{ width: `${(r[metric] / (metric === 'occupancy' ? 100 : max)) * 100}%` }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-5 py-2.5">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/departments">
            All departments <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}
