import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  addDays,
  addMinutes,
  addMonths,
  differenceInMinutes,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { AlertTriangle, CalendarPlus, CalendarX2, ChevronLeft, ChevronRight, Clock, Download, Stethoscope, User } from 'lucide-react';
import type { Appointment, AppointmentStatus, DepartmentId } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { BookingDialog } from '@/components/appointments/BookingDialog';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Segmented } from '@/components/ui/tabs';
import { Sheet } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm';
import { APPT, ApptBadge, Badge } from '@/components/ui/badge';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { findConflicts, useHospital } from '@/store/hospital';
import { useLoad } from '@/hooks/useLoad';
import { useNow } from '@/hooks/useNow';
import { DEPARTMENTS, DEPT, DOCTOR, DOCTORS } from '@/data/reference';
import { downloadCsv, toCsv } from '@/utils/csv';
import { cn } from '@/utils/cn';

type View = 'day' | 'week' | 'month' | 'list';
const HOUR_PX = 96;

/** Colour by state, but every block also carries the status word or icon — never colour alone. */
const BLOCK: Record<AppointmentStatus, string> = {
  scheduled: 'border-blue bg-surface text-ink ring-1 ring-inset ring-line-strong',
  'checked-in': 'border-info bg-info-soft text-ink',
  'in-progress': 'border-brand bg-brand-soft text-ink',
  completed: 'border-ok/70 bg-sunken text-ink-2',
  cancelled: 'border-line-strong bg-sunken text-ink-3 line-through opacity-70',
  'no-show': 'border-warn bg-warn-soft text-ink-2',
};

/** Greedy lane packing so overlapping appointments sit side by side. */
function packLanes(items: Appointment[]) {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
  const laneEnds: number[] = [];
  const placed = sorted.map((a) => {
    const s = new Date(a.start).getTime();
    let lane = laneEnds.findIndex((e) => e <= s);
    if (lane === -1) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = s + a.durationMin * 60000;
    return { a, lane };
  });
  return { placed, lanes: Math.max(1, laneEnds.length) };
}

export default function Appointments() {
  const appts = useHospital((s) => s.appointments);
  const [params, setParams] = useSearchParams();
  const { loading } = useLoad('appointments');
  const now = useNow(30_000);
  const [view, setView] = useState<View>(() => (window.innerWidth < 768 ? 'list' : 'day'));
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [dep, setDep] = useState<DepartmentId | 'all'>('all');
  const [status, setStatus] = useState<AppointmentStatus | 'all'>('all');
  const doctor = params.get('doctor') ?? 'all';
  const setDoctor = (d: string) => {
    const next = new URLSearchParams(params);
    if (d === 'all') next.delete('doctor');
    else next.set('doctor', d);
    setParams(next, { replace: true });
  };
  const [openId, setOpenId] = useState<string | null>(null);
  const [booking, setBooking] = useState<{ open: boolean; editing?: Appointment | null; date?: Date }>({ open: false });

  const filtered = useMemo(
    () =>
      appts.filter(
        (a) =>
          (doctor === 'all' || a.doctorId === doctor) &&
          (dep === 'all' || a.departmentId === dep) &&
          (status === 'all' || a.status === status),
      ),
    [appts, doctor, dep, status],
  );

  const range = useMemo(() => {
    if (view === 'day' || view === 'list') return { from: startOfDay(cursor), to: addDays(startOfDay(cursor), 1) };
    if (view === 'week') return { from: startOfWeek(cursor, { weekStartsOn: 1 }), to: addDays(startOfWeek(cursor, { weekStartsOn: 1 }), 7) };
    return { from: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }), to: addDays(endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }), 1) };
  }, [view, cursor]);

  const inRange = useMemo(() => filtered.filter((a) => new Date(a.start) >= range.from && new Date(a.start) < range.to), [filtered, range]);

  const step = (dir: 1 | -1) => setCursor((c) => (view === 'month' ? addMonths(c, dir) : addDays(c, view === 'week' ? 7 * dir : dir)));
  const title =
    view === 'month'
      ? format(cursor, 'MMMM yyyy')
      : view === 'week'
        ? `${format(range.from, 'd MMM')} – ${format(addDays(range.to, -1), 'd MMM yyyy')}`
        : format(cursor, 'EEEE, d MMMM yyyy');

  const counts = useMemo(() => {
    const c: Partial<Record<AppointmentStatus, number>> = {};
    inRange.forEach((a) => (c[a.status] = (c[a.status] ?? 0) + 1));
    return c;
  }, [inRange]);

  const exportCsv = () => {
    downloadCsv(
      `aether-appointments-${format(range.from, 'yyyy-MM-dd')}-${view}.csv`,
      toCsv(
        inRange.map((a) => ({
          id: a.id,
          start: format(new Date(a.start), 'yyyy-MM-dd HH:mm'),
          duration: a.durationMin,
          patient: a.patientName,
          patientId: a.patientId ?? '',
          doctor: DOCTOR[a.doctorId]?.name ?? '',
          department: DEPT[a.departmentId].name,
          type: a.type,
          status: APPT[a.status].label,
        })),
        [
          { key: 'id', label: 'ID' },
          { key: 'start', label: 'Start' },
          { key: 'duration', label: 'Duration (min)' },
          { key: 'patient', label: 'Patient' },
          { key: 'patientId', label: 'Patient ID' },
          { key: 'doctor', label: 'Doctor' },
          { key: 'department', label: 'Department' },
          { key: 'type', label: 'Type' },
          { key: 'status', label: 'Status' },
        ],
      ),
    );
    toast.success(`Exported ${inRange.length} appointments`);
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        description={
          <>
            <span className="num">{inRange.length}</span> in view
            {counts.scheduled ? <> · <span className="num">{counts.scheduled}</span> scheduled</> : null}
            {counts['checked-in'] ? <> · <span className="num">{counts['checked-in']}</span> checked in</> : null}
            {counts.completed ? <> · <span className="num">{counts.completed}</span> completed</> : null}
          </>
        }
        actions={
          <>
            <Button onClick={exportCsv} disabled={!inRange.length}>
              <Download /> Export
            </Button>
            <Button variant="primary" onClick={() => setBooking({ open: true, date: cursor })}>
              <CalendarPlus /> New appointment
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" aria-label="Previous" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Next" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setCursor(startOfDay(new Date()))}>
            Today
          </Button>
        </div>
        <h2 className="min-w-0 px-1 font-display text-md font-semibold text-ink">{title}</h2>
        <div className="flex w-full flex-wrap items-center gap-2 lg:ml-auto lg:w-auto">
          <Select<DepartmentId | 'all'> size="sm" ariaLabel="Department" className="w-[150px]" value={dep} onChange={setDep} options={[{ value: 'all', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))]} />
          <Select
            size="sm"
            ariaLabel="Doctor"
            className="w-[170px]"
            value={doctor}
            onChange={setDoctor}
            options={[{ value: 'all', label: 'All doctors' }, ...DOCTORS.filter((d) => dep === 'all' || d.departmentId === dep).map((d) => ({ value: d.id, label: d.name }))]}
          />
          <Select<AppointmentStatus | 'all'> size="sm" ariaLabel="Status" className="w-[140px]" value={status} onChange={setStatus} options={[{ value: 'all', label: 'Any status' }, ...(Object.keys(APPT) as AppointmentStatus[]).map((s) => ({ value: s, label: APPT[s].label }))]} />
          <Segmented<View>
            ariaLabel="Calendar view"
            value={view}
            onChange={setView}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
              { value: 'list', label: 'List' },
            ]}
          />
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-[640px] rounded-xl" />
      ) : view === 'day' ? (
        <DayView day={cursor} appts={inRange} now={now} doctorFilter={doctor} dep={dep} onOpen={setOpenId} />
      ) : view === 'week' ? (
        <WeekView from={range.from} appts={inRange} now={now} onOpen={setOpenId} onDay={(d) => { setCursor(d); setView('day'); }} />
      ) : view === 'month' ? (
        <MonthView cursor={cursor} from={range.from} to={range.to} appts={inRange} onDay={(d) => { setCursor(d); setView('day'); }} />
      ) : (
        <ListView appts={inRange} now={now} onOpen={setOpenId} />
      )}

      <AppointmentSheet id={openId} onClose={() => setOpenId(null)} onReschedule={(a) => setBooking({ open: true, editing: a })} />
      <BookingDialog
        open={booking.open}
        onOpenChange={(o) => setBooking((b) => ({ ...b, open: o }))}
        editing={booking.editing}
        defaults={{ date: booking.date, doctorId: doctor !== 'all' ? doctor : undefined }}
      />
    </>
  );
}

function useHourBounds(appts: Appointment[]) {
  return useMemo(() => {
    let lo = 8;
    let hi = 20;
    appts.forEach((a) => {
      const s = new Date(a.start);
      lo = Math.min(lo, s.getHours());
      hi = Math.max(hi, Math.ceil((s.getHours() * 60 + s.getMinutes() + a.durationMin) / 60));
    });
    return [lo, Math.min(24, hi)] as const;
  }, [appts]);
}

function HourRail({ lo, hi }: { lo: number; hi: number }) {
  return (
    <div className="sticky left-0 z-[2] w-14 shrink-0 bg-surface">
      <div className="h-11 border-b border-line" />
      {Array.from({ length: hi - lo }, (_, i) => (
        <div key={i} className="relative border-b border-transparent" style={{ height: HOUR_PX }}>
          <span className="mono absolute -top-2 right-2 text-2xs text-ink-3">{String(lo + i).padStart(2, '0')}:00</span>
        </div>
      ))}
    </div>
  );
}

function Block({ a, top, height, left, width, onOpen, compact }: { a: Appointment; top: number; height: number; left: string; width: string; onOpen: (id: string) => void; compact?: boolean }) {
  const s = new Date(a.start);
  return (
    <button
      onClick={() => onOpen(a.id)}
      className={cn('absolute overflow-hidden rounded-[5px] border-l-[3px] px-1.5 py-0.5 text-left text-xs leading-[16px] transition-[filter,box-shadow] hover:z-[3] hover:brightness-[0.97] focus-visible:z-[3]', BLOCK[a.status])}
      style={{ top, height: Math.max(20, height - 2), left, width }}
      aria-label={`${format(s, 'HH:mm')} ${a.patientName}, ${a.type}, ${APPT[a.status].label}`}
    >
      <p className="truncate font-medium">{a.patientName}</p>
      {!compact && height >= 38 && (
        <p className="truncate text-2xs text-ink-3">
          <span className="mono">{format(s, 'HH:mm')}</span> · {a.type}
        </p>
      )}
      {!compact && height >= 60 && <p className="truncate text-2xs text-ink-3">{APPT[a.status].label}</p>}
    </button>
  );
}

function NowLine({ now, lo, hi }: { now: Date; lo: number; hi: number }) {
  const mins = now.getHours() * 60 + now.getMinutes() - lo * 60;
  if (mins < 0 || mins > (hi - lo) * 60) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 z-[4]" style={{ top: 44 + (mins / 60) * HOUR_PX }} aria-hidden>
      <div className="relative h-px bg-crit">
        <span className="absolute -left-1 -top-[3px] size-[7px] rounded-full bg-crit" />
      </div>
    </div>
  );
}

function DayView({ day, appts, now, doctorFilter, dep, onOpen }: { day: Date; appts: Appointment[]; now: Date; doctorFilter: string; dep: DepartmentId | 'all'; onOpen: (id: string) => void }) {
  const [lo, hi] = useHourBounds(appts);
  const scroller = useRef<HTMLDivElement>(null);
  const doctors = useMemo(() => {
    if (doctorFilter !== 'all') return [DOCTOR[doctorFilter]].filter(Boolean);
    const ids = new Set(appts.map((a) => a.doctorId));
    return DOCTORS.filter((d) => ids.has(d.id) || (dep !== 'all' && d.departmentId === dep && d.status !== 'off'));
  }, [appts, doctorFilter, dep]);
  const today = isSameDay(day, now);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const target = today ? (now.getHours() - lo - 1.5) * HOUR_PX : 0;
    el.scrollTop = Math.max(0, target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, lo]);

  if (!doctors.length)
    return (
      <div className="panel">
        <EmptyState icon={<CalendarX2 />} title="No appointments this day" body="Change the filters or book a new appointment." />
      </div>
    );

  return (
    <div className="panel overflow-hidden">
      <div ref={scroller} className="relative max-h-[calc(100vh-260px)] min-h-[480px] overflow-auto">
        <div className="relative flex" style={{ minWidth: 56 + doctors.length * 168 }}>
          <HourRail lo={lo} hi={hi} />
          {doctors.map((d) => {
            const mine = appts.filter((a) => a.doctorId === d.id);
            const { placed, lanes } = packLanes(mine);
            return (
              <div key={d.id} className="relative min-w-[168px] flex-1 border-l border-line">
                <div className="sticky top-0 z-[3] flex h-11 items-center gap-2 border-b border-line bg-surface/95 px-2.5 backdrop-blur">
                  <Avatar name={d.name} size={22} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-ink">{d.name.replace('Dr. ', 'Dr ')}</p>
                    <p className="truncate text-2xs text-ink-3">
                      {DEPT[d.departmentId].short} · <span className="num">{mine.length}</span>
                    </p>
                  </div>
                </div>
                <div className="relative" style={{ height: (hi - lo) * HOUR_PX }}>
                  {Array.from({ length: hi - lo }, (_, i) => (
                    <div key={i} className="border-b border-line/70" style={{ height: HOUR_PX }} />
                  ))}
                  {placed.map(({ a, lane }) => {
                    const s = new Date(a.start);
                    const top = ((s.getHours() - lo) * 60 + s.getMinutes()) * (HOUR_PX / 60);
                    return (
                      <Block key={a.id} a={a} onOpen={onOpen} top={top} height={a.durationMin * (HOUR_PX / 60)} left={`calc(${(lane / lanes) * 100}% + 3px)`} width={`calc(${100 / lanes}% - 6px)`} />
                    );
                  })}
                </div>
              </div>
            );
          })}
          {today && <NowLine now={now} lo={lo} hi={hi} />}
        </div>
      </div>
    </div>
  );
}

function WeekView({ from, appts, now, onOpen, onDay }: { from: Date; appts: Appointment[]; now: Date; onOpen: (id: string) => void; onDay: (d: Date) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const [lo, hi] = useHourBounds(appts);
  const dense = appts.length > 120;
  return (
    <div className="panel overflow-hidden">
      {dense && (
        <p className="border-b border-line bg-subtle px-4 py-2 text-xs text-ink-2">
          Showing hourly load for all doctors. Pick a doctor or a department to see individual appointments, or open a day.
        </p>
      )}
      <div className="relative max-h-[calc(100vh-260px)] min-h-[480px] overflow-auto">
        <div className="relative flex min-w-[860px]">
          <HourRail lo={lo} hi={hi} />
          {days.map((d) => {
            const mine = appts.filter((a) => isSameDay(new Date(a.start), d));
            const { placed, lanes } = packLanes(mine);
            const byHour = Array.from({ length: hi - lo }, (_, i) => mine.filter((a) => new Date(a.start).getHours() === lo + i).length);
            const peak = Math.max(1, ...byHour);
            return (
              <div key={d.toISOString()} className="relative flex-1 border-l border-line">
                <button onClick={() => onDay(d)} className="sticky top-0 z-[3] flex h-11 w-full items-center justify-between gap-2 border-b border-line bg-surface/95 px-2.5 text-left backdrop-blur hover:bg-subtle">
                  <span className={cn('text-xs font-medium', isToday(d) ? 'text-brand' : 'text-ink')}>
                    {format(d, 'EEE')} <span className="num">{format(d, 'd')}</span>
                  </span>
                  <span className="num text-2xs text-ink-3">{mine.length}</span>
                </button>
                <div className="relative" style={{ height: (hi - lo) * HOUR_PX }}>
                  {byHour.map((n, i) => (
                    <div key={i} className="relative border-b border-line/70" style={{ height: HOUR_PX }}>
                      {dense && n > 0 && (
                        <button
                          onClick={() => onDay(d)}
                          className="absolute inset-[3px] flex items-center justify-center rounded text-2xs font-medium text-ink"
                          style={{ background: `rgb(var(--brand) / ${0.08 + (n / peak) * 0.4})` }}
                          aria-label={`${format(d, 'EEE d MMM')} ${lo + i}:00, ${n} appointments`}
                        >
                          <span className="num">{n}</span>
                        </button>
                      )}
                    </div>
                  ))}
                  {!dense &&
                    placed.map(({ a, lane }) => {
                      const s = new Date(a.start);
                      const top = ((s.getHours() - lo) * 60 + s.getMinutes()) * (HOUR_PX / 60);
                      return <Block key={a.id} a={a} onOpen={onOpen} compact={lanes > 2} top={top} height={a.durationMin * (HOUR_PX / 60)} left={`calc(${(lane / lanes) * 100}% + 2px)`} width={`calc(${100 / lanes}% - 4px)`} />;
                    })}
                </div>
              </div>
            );
          })}
          {days.some((d) => isSameDay(d, now)) && <NowLine now={now} lo={lo} hi={hi} />}
        </div>
      </div>
    </div>
  );
}

function MonthView({ cursor, from, to, appts, onDay }: { cursor: Date; from: Date; to: Date; appts: Appointment[]; onDay: (d: Date) => void }) {
  const days = eachDayOfInterval({ start: from, end: addDays(to, -1) });
  const byDay = useMemo(() => {
    const m = new Map<string, Appointment[]>();
    appts.forEach((a) => {
      const k = format(new Date(a.start), 'yyyy-MM-dd');
      m.set(k, [...(m.get(k) ?? []), a]);
    });
    return m;
  }, [appts]);
  return (
    <div className="panel overflow-hidden">
      <div className="grid grid-cols-7 border-b border-line text-2xs font-medium uppercase tracking-[0.06em] text-ink-3">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="px-2.5 py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = byDay.get(format(d, 'yyyy-MM-dd')) ?? [];
          const active = list.filter((a) => a.status !== 'cancelled');
          return (
            <button
              key={d.toISOString()}
              onClick={() => onDay(d)}
              className={cn('flex min-h-[92px] flex-col gap-1 border-b border-l border-line p-2 text-left transition-colors first:border-l-0 hover:bg-subtle sm:min-h-[112px] [&:nth-child(7n+1)]:border-l-0', !isSameMonth(d, cursor) && 'bg-subtle/60 text-ink-3')}
              aria-label={`${format(d, 'EEEE d MMMM')}, ${active.length} appointments`}
            >
              <span className={cn('num grid size-6 place-items-center rounded-full text-xs', isToday(d) ? 'bg-brand font-semibold text-white' : 'text-ink-2')}>{format(d, 'd')}</span>
              {active.length > 0 && (
                <>
                  <span className="num hidden text-xs font-medium text-ink sm:block">{active.length} appts</span>
                  <span className="num text-2xs font-medium text-ink sm:hidden">{active.length}</span>
                  <span className="hidden space-y-0.5 sm:block">
                    {active.slice(0, 2).map((a) => (
                      <span key={a.id} className="block truncate text-2xs text-ink-3">
                        <span className="mono">{format(new Date(a.start), 'HH:mm')}</span> {a.patientName}
                      </span>
                    ))}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ListView({ appts, now, onOpen }: { appts: Appointment[]; now: Date; onOpen: (id: string) => void }) {
  const sorted = [...appts].sort((a, b) => a.start.localeCompare(b.start));
  if (!sorted.length)
    return (
      <div className="panel">
        <EmptyState icon={<CalendarX2 />} title="No appointments" body="Change the date or filters, or book a new appointment." />
      </div>
    );
  const nowIdx = sorted.findIndex((a) => new Date(a.start) > now);
  return (
    <ol className="panel divide-y divide-line">
      {sorted.map((a, i) => {
        const s = new Date(a.start);
        return (
          <li key={a.id}>
            {i === nowIdx && isSameDay(s, now) && (
              <div className="flex items-center gap-2 px-4 py-1" aria-label="Now">
                <span className="mono text-2xs font-semibold text-crit">{format(now, 'HH:mm')}</span>
                <span className="h-px flex-1 bg-crit" />
              </div>
            )}
            <button onClick={() => onOpen(a.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-subtle">
              <span className="mono w-12 shrink-0 text-sm text-ink">{format(s, 'HH:mm')}</span>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-sm font-medium', a.status === 'cancelled' ? 'text-ink-3 line-through' : 'text-ink')}>{a.patientName}</span>
                <span className="block truncate text-xs text-ink-3">
                  {a.type} · {a.durationMin} min · {DOCTOR[a.doctorId]?.name}
                </span>
              </span>
              <ApptBadge status={a.status} />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function AppointmentSheet({ id, onClose, onReschedule }: { id: string | null; onClose: () => void; onReschedule: (a: Appointment) => void }) {
  const appts = useHospital((s) => s.appointments);
  const setStatus = useHospital((s) => s.setAppointmentStatus);
  const a = id ? appts.find((x) => x.id === id) : undefined;
  const [confirm, setConfirm] = useState(false);
  const conflicts = useMemo(() => (a ? findConflicts(appts, a.doctorId, new Date(a.start), a.durationMin, a.id) : []), [appts, a]);
  if (!a) return null;
  const s = new Date(a.start);
  const doc = DOCTOR[a.doctorId];
  const closed = a.status === 'completed' || a.status === 'cancelled' || a.status === 'no-show';
  const change = (st: AppointmentStatus, msg: string) => {
    const prev = a.status;
    setStatus(a.id, st);
    toast.success(msg, { action: { label: 'Undo', onClick: () => setStatus(a.id, prev) } });
  };
  return (
    <>
      <Sheet
        open={!!a}
        onOpenChange={(o) => !o && onClose()}
        width={440}
        title={a.patientName}
        subtitle={
          <span className="flex items-center gap-2">
            <span className="mono text-xs">{a.id}</span>
            <ApptBadge status={a.status} />
          </span>
        }
        footer={
          !closed && (
            <>
              {a.status === 'scheduled' && (
                <Button variant="primary" onClick={() => change('checked-in', 'Checked in')}>
                  Check in
                </Button>
              )}
              {a.status === 'checked-in' && (
                <Button variant="primary" onClick={() => change('in-progress', 'Consultation started')}>
                  Start
                </Button>
              )}
              {a.status === 'in-progress' && (
                <Button variant="primary" onClick={() => change('completed', 'Marked complete')}>
                  Complete
                </Button>
              )}
              <Button onClick={() => onReschedule(a)}>Reschedule</Button>
              {a.status === 'scheduled' && s < new Date() && (
                <Button variant="ghost" onClick={() => change('no-show', 'Marked as no-show')}>
                  No-show
                </Button>
              )}
              <Button variant="danger-ghost" className="ml-auto" onClick={() => setConfirm(true)}>
                Cancel
              </Button>
            </>
          )
        }
      >
        <div className="space-y-6 px-6 py-5 text-sm">
          {conflicts.length > 0 && !closed && (
            <div role="alert" className="flex gap-2.5 rounded-lg bg-warn-soft px-3.5 py-3 text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <div>
                <p className="font-semibold">Overlaps {conflicts.length} other booking{conflicts.length > 1 ? 's' : ''}</p>
                <p className="mt-0.5 text-ink-2">
                  {conflicts.map((c) => `${format(new Date(c.start), 'HH:mm')} ${c.patientName}`).join(', ')}. Reschedule one of them to clear the conflict.
                </p>
              </div>
            </div>
          )}
          <dl className="grid grid-cols-[110px_1fr] gap-y-3">
            <dt className="flex items-center gap-2 text-ink-3">
              <Clock className="size-3.5" /> When
            </dt>
            <dd className="text-ink">
              {format(s, 'EEE d MMM')} · <span className="mono">{format(s, 'HH:mm')}–{format(addMinutes(s, a.durationMin), 'HH:mm')}</span>
              <span className="text-ink-3"> ({a.durationMin} min)</span>
            </dd>
            <dt className="flex items-center gap-2 text-ink-3">
              <Stethoscope className="size-3.5" /> Doctor
            </dt>
            <dd className="text-ink">
              {doc?.name}
              <span className="block text-xs text-ink-3">
                {DEPT[a.departmentId].name} · Room {doc?.room}
              </span>
            </dd>
            <dt className="flex items-center gap-2 text-ink-3">
              <User className="size-3.5" /> Patient
            </dt>
            <dd className="text-ink">
              {a.patientId ? (
                <Link to={`/patients/${a.patientId}`} className="font-medium text-brand hover:underline">
                  {a.patientName} <span className="mono text-xs">{a.patientId}</span>
                </Link>
              ) : (
                <>
                  {a.patientName} <Badge className="ml-1">New patient</Badge>
                </>
              )}
            </dd>
            <dt className="text-ink-3">Type</dt>
            <dd className="text-ink">{a.type}</dd>
            {a.notes && (
              <>
                <dt className="text-ink-3">Notes</dt>
                <dd className="text-ink">{a.notes}</dd>
              </>
            )}
          </dl>
          {!closed && differenceInMinutes(s, new Date()) > 0 && (
            <p className="text-xs text-ink-3">Starts in {differenceInMinutes(s, new Date()) >= 60 ? `${Math.floor(differenceInMinutes(s, new Date()) / 60)} h ` : ''}{differenceInMinutes(s, new Date()) % 60} min.</p>
          )}
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Cancel this appointment?"
        description={`${a.patientName} with ${doc?.name} on ${format(s, 'd MMM, HH:mm')}. The slot is released. You can undo from the notification.`}
        confirmLabel="Cancel appointment"
        destructive
        onConfirm={() => change('cancelled', 'Appointment cancelled')}
      />
    </>
  );
}
