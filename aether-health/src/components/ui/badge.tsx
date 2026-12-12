import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDot, Clock3, Eye, Info, LogOut, MinusCircle, XCircle } from 'lucide-react';
import { cn } from '@/utils/cn';
import type { AppointmentStatus, ClinicalStatus } from '@/types';

export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'brand';

const TONE: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  crit: 'bg-crit-soft text-crit',
  info: 'bg-info-soft text-info',
  neutral: 'bg-neutral-soft text-ink-2',
  brand: 'bg-brand-soft text-brand-ink',
};

export function Badge({ tone = 'neutral', icon, children, className, dot }: { tone?: Tone; icon?: React.ReactNode; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium [&_svg]:size-3', TONE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {icon}
      {children}
    </span>
  );
}

/** Clinical status: always icon + word, never colour alone. */
export const CLINICAL: Record<ClinicalStatus, { label: string; tone: Tone; icon: React.ReactNode }> = {
  stable: { label: 'Stable', tone: 'ok', icon: <CheckCircle2 aria-hidden /> },
  observation: { label: 'Under observation', tone: 'warn', icon: <Eye aria-hidden /> },
  critical: { label: 'Critical', tone: 'crit', icon: <AlertOctagon aria-hidden /> },
  discharged: { label: 'Discharged', tone: 'neutral', icon: <LogOut aria-hidden /> },
};

export function StatusBadge({ status, className }: { status: ClinicalStatus; className?: string }) {
  const s = CLINICAL[status];
  return (
    <Badge tone={s.tone} icon={s.icon} className={className}>
      {s.label}
    </Badge>
  );
}

export const APPT: Record<AppointmentStatus, { label: string; tone: Tone; icon: React.ReactNode }> = {
  scheduled: { label: 'Scheduled', tone: 'neutral', icon: <Clock3 aria-hidden /> },
  'checked-in': { label: 'Checked in', tone: 'info', icon: <CircleDot aria-hidden /> },
  'in-progress': { label: 'In progress', tone: 'brand', icon: <CircleDot aria-hidden /> },
  completed: { label: 'Completed', tone: 'ok', icon: <CheckCircle2 aria-hidden /> },
  cancelled: { label: 'Cancelled', tone: 'neutral', icon: <XCircle aria-hidden /> },
  'no-show': { label: 'No-show', tone: 'warn', icon: <MinusCircle aria-hidden /> },
};

export function ApptBadge({ status }: { status: AppointmentStatus }) {
  const s = APPT[status];
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {s.label}
    </Badge>
  );
}

export const SEVERITY = {
  critical: { label: 'Critical', tone: 'crit' as Tone, icon: <AlertOctagon aria-hidden /> },
  high: { label: 'High', tone: 'warn' as Tone, icon: <AlertTriangle aria-hidden /> },
  moderate: { label: 'Moderate', tone: 'info' as Tone, icon: <Info aria-hidden /> },
};
