import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, BedDouble, CalendarClock, Droplet, Phone, Stethoscope } from 'lucide-react';
import type { Patient } from '@/types';
import { DEPT, DOCTOR } from '@/data/reference';
import { isStale, latest, RISK_LABEL, riskFor, vitalsFor } from '@/data/clinical';
import { useHospital } from '@/store/hospital';
import { fmtDateTime, fmtRelative } from '@/utils/format';
import { cn } from '@/utils/cn';
import { Button } from '../ui/button';
import { StatusBadge } from '../ui/badge';
import { Sheet } from '../ui/dialog';
import { Avatar, SimTag } from '../ui/misc';
import { Sparkline } from '../charts/Sparkline';
import { PatientRowMenu } from './PatientActions';

export function PatientDrawer({ patientId, onClose }: { patientId: string | null; onClose: () => void }) {
  const patient = useHospital((s) => (patientId ? s.patients.find((p) => p.id === patientId) : undefined));
  const beds = useHospital((s) => s.beds);
  const navigate = useNavigate();
  return (
    <Sheet
      open={!!patientId && !!patient}
      onOpenChange={(o) => !o && onClose()}
      width={460}
      title={patient?.name ?? ''}
      subtitle={patient && <span className="mono text-xs">{patient.id}</span>}
      headerExtra={patient && <PatientRowMenu patient={patient} />}
      footer={
        patient && (
          <>
            <Button variant="primary" onClick={() => navigate(`/patients/${patient.id}`)}>
              Open full profile <ArrowUpRight />
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
          </>
        )
      }
    >
      {patient && <DrawerBody patient={patient} bedLabel={beds.find((b) => b.id === patient.bedId)?.label} />}
    </Sheet>
  );
}

function DrawerBody({ patient: p, bedLabel }: { patient: Patient; bedLabel?: string }) {
  const vit = vitalsFor(p);
  const risk = p.status !== 'discharged' ? riskFor(p) : null;
  const dep = DEPT[p.departmentId];
  return (
    <div className="space-y-6 px-6 py-5">
      <div className="flex items-center gap-4">
        <Avatar name={p.name} size={52} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <StatusBadge status={p.status} />
          <p className="text-sm text-ink-2">
            {p.age} y · {p.gender} · <span className="font-medium text-ink">{p.bloodGroup}</span>
          </p>
        </div>
      </div>

      {p.allergies.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg bg-crit-soft px-3 py-2.5 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-crit" />
          <p>
            <span className="font-semibold text-crit">Allergies: </span>
            <span className="text-ink">{p.allergies.join(', ')}</span>
          </p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
        {[
          [<Stethoscope key="i" />, 'Attending', DOCTOR[p.doctorId]?.name],
          [<BedDouble key="i" />, 'Location', p.bedId ? `${dep.name} · ${bedLabel}` : p.status === 'discharged' ? 'Discharged' : 'Awaiting bed'],
          [<CalendarClock key="i" />, p.status === 'discharged' ? 'Discharged' : 'Admitted', fmtDateTime(p.status === 'discharged' && p.dischargedAt ? p.dischargedAt : p.admittedAt)],
          [<Phone key="i" />, 'Contact', p.phone],
        ].map(([icon, label, value]) => (
          <div key={label as string} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-ink-3 [&_svg]:size-3.5">
              {icon}
              {label}
            </dt>
            <dd className="mt-0.5 truncate text-ink">{value}</dd>
          </div>
        ))}
        <div className="col-span-2">
          <dt className="text-xs text-ink-3">Working diagnosis</dt>
          <dd className="mt-0.5 text-ink">{p.primaryDiagnosis}</dd>
        </div>
      </dl>

      {p.status !== 'discharged' && (
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <p className="eyebrow">Latest vitals</p>
            <span className="text-2xs text-ink-3">Measured</span>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line">
            {vit.map((s) => {
              const l = latest(s);
              const stale = isStale(s);
              const out = l && (l.value > s.normal[1] || l.value < s.normal[0]);
              return (
                <div key={s.key} className="bg-surface px-3 py-2.5">
                  <p className="flex items-center justify-between text-xs text-ink-2">
                    {s.label}
                    {s.missing ? <span className="text-2xs text-ink-3">Not measured</span> : stale ? <span className="text-2xs font-medium text-warn">Stale</span> : null}
                  </p>
                  {l ? (
                    <div className="mt-1 flex items-end justify-between gap-2">
                      <p className={cn('mono text-lg font-medium leading-none', out ? 'text-crit' : 'text-ink', stale && 'opacity-60')}>
                        {s.key === 'bp' ? `${l.value}/${l.value2}` : l.value}
                        <span className="ml-1 font-sans text-xs font-normal text-ink-3">{s.unit}</span>
                      </p>
                      <Sparkline data={s.readings.slice(-16).map((r) => r.value)} width={56} height={20} fill={false} endDot={false} color={out ? 'rgb(var(--crit))' : 'rgb(var(--ink-3))'} />
                    </div>
                  ) : (
                    <p className="mono mt-1 text-lg leading-none text-ink-3">—</p>
                  )}
                  {l && <p className="mt-1 text-2xs text-ink-3">{fmtRelative(l.at)}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {risk && (
        <div className="rounded-lg bg-subtle px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-ink">Deterioration risk</p>
            <SimTag>Model estimate</SimTag>
          </div>
          <p className="mt-1 text-sm text-ink-2">
            <span className="mono text-xl font-medium text-ink">{risk.score}</span> / 100 · {RISK_LABEL[risk.category]}
            {risk.factors[0] && <> · driven by {risk.factors.slice(0, 2).map((f) => f.name.toLowerCase()).join(' and ')}</>}
          </p>
          <p className="mt-1 text-xs text-ink-3">Decision support only. Requires clinician review.</p>
        </div>
      )}
      <p className="flex items-center gap-1.5 text-xs text-ink-3">
        <Droplet className="size-3.5" /> {p.insurance} · registered {fmtRelative(p.registeredAt)}
      </p>
    </div>
  );
}
