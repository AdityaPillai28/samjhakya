import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { isSameDay, format } from 'date-fns';
import { CalendarDays, Phone, Search, Stethoscope, Users } from 'lucide-react';
import type { DepartmentId, DoctorStatus } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge, type Tone } from '@/components/ui/badge';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { useLoad } from '@/hooks/useLoad';
import { useNow } from '@/hooks/useNow';
import { DEPARTMENTS, DEPT, DOCTORS } from '@/data/reference';
import { cn } from '@/utils/cn';

export const DOCTOR_STATUS: Record<DoctorStatus, { label: string; tone: Tone }> = {
  available: { label: 'Available', tone: 'ok' },
  busy: { label: 'In consultation', tone: 'warn' },
  off: { label: 'Off duty', tone: 'neutral' },
};

export default function Doctors() {
  const appts = useHospital((s) => s.appointments);
  const patients = useHospital((s) => s.patients);
  const [params, setParams] = useSearchParams();
  const dep = (params.get('d') as DepartmentId | null) ?? 'all';
  const [status, setStatus] = useState<DoctorStatus | 'all'>('all');
  const [q, setQ] = useState('');
  const { loading } = useLoad('doctors');
  const now = useNow(60_000);

  const stats = useMemo(() => {
    const m = new Map<string, { today: number; left: number; next?: Date; inpatients: number }>();
    DOCTORS.forEach((d) => m.set(d.id, { today: 0, left: 0, inpatients: 0 }));
    appts.forEach((a) => {
      const s = new Date(a.start);
      if (!isSameDay(s, now) || a.status === 'cancelled') return;
      const st = m.get(a.doctorId);
      if (!st) return;
      st.today++;
      if (a.status === 'scheduled' || a.status === 'checked-in') {
        st.left++;
        if (s > now && (!st.next || s < st.next)) st.next = s;
      }
    });
    patients.forEach((p) => {
      if (p.status !== 'discharged') {
        const st = m.get(p.doctorId);
        if (st) st.inpatients++;
      }
    });
    return m;
  }, [appts, patients, now]);

  const list = DOCTORS.filter(
    (d) =>
      (dep === 'all' || d.departmentId === dep) &&
      (status === 'all' || d.status === status) &&
      `${d.name} ${d.specialization} ${d.title}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const counts = { available: 0, busy: 0, off: 0 };
  DOCTORS.forEach((d) => counts[d.status]++);

  return (
    <>
      <PageHeader
        title="Doctors"
        description={
          <>
            <span className="num">{DOCTORS.length}</span> on the roster · <span className="num">{counts.available}</span> available · <span className="num">{counts.busy}</span> in consultation ·{' '}
            <span className="num">{counts.off}</span> off duty
          </>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-[260px]">
          <Input leading={<Search />} placeholder="Search name or specialty" value={q} onChange={(e) => setQ(e.target.value)} className="h-8" aria-label="Search doctors" />
        </div>
        <Select<DepartmentId | 'all'>
          size="sm"
          ariaLabel="Department"
          className="w-[160px]"
          value={dep}
          onChange={(v) => {
            const n = new URLSearchParams(params);
            if (v === 'all') n.delete('d');
            else n.set('d', v);
            setParams(n, { replace: true });
          }}
          options={[{ value: 'all', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))]}
        />
        <Select<DoctorStatus | 'all'>
          size="sm"
          ariaLabel="Availability"
          className="w-[160px]"
          value={status}
          onChange={setStatus}
          options={[{ value: 'all', label: 'Any availability' }, ...(Object.keys(DOCTOR_STATUS) as DoctorStatus[]).map((s) => ({ value: s, label: DOCTOR_STATUS[s].label }))]}
        />
      </div>
      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[184px] rounded-xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="panel">
          <EmptyState icon={<Stethoscope />} title="No doctors match" body="Try a different search or clear the filters." />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {list.map((d) => {
            const st = stats.get(d.id)!;
            return (
              <article key={d.id} className="panel flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <div className="relative">
                    <Avatar name={d.name} size={44} />
                    <span
                      className={cn('absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-surface', d.status === 'available' ? 'bg-ok' : d.status === 'busy' ? 'bg-warn' : 'bg-ink-3')}
                      aria-hidden
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">{d.name}</p>
                    <p className="truncate text-sm text-ink-2">{d.specialization}</p>
                    <p className="truncate text-xs text-ink-3">
                      {d.title} · {DEPT[d.departmentId].name}
                    </p>
                  </div>
                  <Badge tone={DOCTOR_STATUS[d.status].tone} dot>
                    {DOCTOR_STATUS[d.status].label}
                  </Badge>
                </div>
                <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
                  {(
                    [
                      ['Today', st.today],
                      ['Remaining', st.left],
                      ['Inpatients', st.inpatients],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-subtle py-2">
                      <dd className="num text-lg font-semibold text-ink">{v}</dd>
                      <dt className="text-2xs text-ink-3">{k}</dt>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-xs text-ink-3">
                  Shift {d.shift} · Room {d.room}
                  {st.next && (
                    <>
                      {' '}
                      · next at <span className="mono text-ink-2">{format(st.next, 'HH:mm')}</span>
                    </>
                  )}
                </p>
                <div className="mt-4 flex gap-2">
                  <Button asChild size="sm" className="flex-1">
                    <Link to={`/appointments?doctor=${d.id}`}>
                      <CalendarDays /> Schedule
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="ghost" className="flex-1">
                    <Link to={`/patients?doctor=${d.id}`}>
                      <Users /> Patients
                    </Link>
                  </Button>
                  <Button asChild size="icon-sm" variant="ghost" aria-label={`Call ${d.name}, ${d.phone}`}>
                    <a href={`tel:${d.phone.replace(/\s/g, '')}`}>
                      <Phone />
                    </a>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
