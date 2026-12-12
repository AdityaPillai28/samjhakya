import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { addMinutes, format, isSameDay } from 'date-fns';
import { ArrowRight } from 'lucide-react';
import { useHospital } from '@/store/hospital';
import { DEPT, DOCTOR, DOCTORS } from '@/data/reference';
import { useNow } from '@/hooks/useNow';
import { cn } from '@/utils/cn';
import { ApptBadge } from '../ui/badge';
import { Button } from '../ui/button';
import { Select } from '../ui/select';

export function TodaySchedule({ className }: { className?: string }) {
  const appts = useHospital((s) => s.appointments);
  const now = useNow(30_000);
  const [doctor, setDoctor] = useState<string>('all');
  const listRef = useRef<HTMLOListElement>(null);
  const nowRef = useRef<HTMLLIElement>(null);

  const today = useMemo(
    () => appts.filter((a) => isSameDay(new Date(a.start), now) && a.status !== 'cancelled' && (doctor === 'all' || a.doctorId === doctor)),
    [appts, now, doctor],
  );
  const nowIdx = today.findIndex((a) => new Date(a.start) > now);

  useEffect(() => {
    const list = listRef.current;
    const marker = nowRef.current;
    if (list && marker) list.scrollTop = Math.max(0, marker.offsetTop - list.clientHeight * 0.35);
  }, [doctor, today.length]);

  return (
    <section className={cn('panel flex flex-col', className)} aria-label="Today's schedule">
      <div className="flex items-start gap-3 px-5 pt-4">
        <div className="flex-1">
          <h2 className="text-md font-semibold tracking-[-0.01em] text-ink">Today’s schedule</h2>
          <p className="mt-0.5 text-sm text-ink-2">
            <span className="num">{today.length}</span> booked, excl. cancelled · {format(now, 'EEEE')}
          </p>
        </div>
        <Select
          size="sm"
          ariaLabel="Filter schedule by doctor"
          value={doctor}
          onChange={setDoctor}
          className="w-[150px]"
          options={[{ value: 'all', label: 'All doctors' }, ...DOCTORS.filter((d) => d.status !== 'off').map((d) => ({ value: d.id, label: d.name.replace('Dr. ', 'Dr ') }))]}
        />
      </div>

      <ol ref={listRef} className="relative mt-3 h-[452px] flex-none overflow-y-auto overscroll-contain px-5 pb-2" aria-label="Appointments">
        {today.map((a, i) => {
          const start = new Date(a.start);
          const current = a.status === 'in-progress';
          const past = addMinutes(start, a.durationMin) < now && !current;
          return (
            <Fragment key={a.id}>
              {i === nowIdx && (
                <li ref={nowRef} className="relative my-1 flex items-center gap-2 py-1" aria-label={`Now ${format(now, 'HH:mm')}`}>
                  <span className="mono w-11 text-right text-2xs font-semibold text-crit">{format(now, 'HH:mm')}</span>
                  <span className="relative h-px flex-1 bg-crit/70">
                    <span className="absolute -left-1 -top-[3px] size-[7px] rounded-full bg-crit" />
                  </span>
                </li>
              )}
              <li className="relative flex gap-3">
                <span className={cn('mono w-11 shrink-0 pt-[11px] text-right text-xs', current ? 'font-semibold text-brand' : past ? 'text-ink-3' : 'text-ink-2')}>{format(start, 'HH:mm')}</span>
                <span className="relative flex w-3 shrink-0 justify-center" aria-hidden>
                  <span className="absolute inset-y-0 w-px bg-line" />
                  <span className={cn('relative mt-[15px] size-[7px] rounded-full ring-[3px] ring-surface', current ? 'bg-brand' : past ? 'bg-line-strong' : 'bg-surface shadow-[0_0_0_1.5px_rgb(var(--ink-3))]')} />
                </span>
                <div
                  className={cn(
                    'mb-1.5 min-w-0 flex-1 rounded-lg px-3 py-2 transition-colors',
                    current ? 'bg-brand-soft shadow-[inset_2px_0_0_rgb(var(--brand))]' : 'hover:bg-subtle',
                    past && 'opacity-60',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{a.patientName}</p>
                    {(current || a.status === 'checked-in' || a.status === 'no-show') && <ApptBadge status={a.status} />}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-2">
                    {a.type} · {a.durationMin} min · {DOCTOR[a.doctorId]?.name.replace('Dr. ', 'Dr ')}
                  </p>
                  <p className="truncate text-2xs text-ink-3">{DEPT[a.departmentId].name}</p>
                </div>
              </li>
            </Fragment>
          );
        })}
        {nowIdx === -1 && today.length > 0 && (
          <li ref={nowRef} className="flex items-center gap-2 py-2 text-2xs text-ink-3">
            <span className="mono w-11 text-right font-semibold text-crit">{format(now, 'HH:mm')}</span> No more appointments today.
          </li>
        )}
        {today.length === 0 && <li className="py-12 text-center text-sm text-ink-2">No appointments for this doctor today.</li>}
      </ol>
      <div className="border-t border-line px-5 py-2.5">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/appointments">
            Open full calendar <ArrowRight />
          </Link>
        </Button>
      </div>
    </section>
  );
}
