import { cn } from '@/utils/cn';
import { initialsOf } from '@/utils/format';
import { hashString } from '@/utils/random';

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden />;
}

const AVATAR_TONES = [
  'bg-[#E5F5F2] text-[#05524D]',
  'bg-[#EAF1FC] text-[#24539A]',
  'bg-[#F3EEE6] text-[#7A5418]',
  'bg-[#EEF0F4] text-[#3F4B5C]',
  'bg-[#F0EBF5] text-[#5B4473]',
  'bg-[#E8F2EC] text-[#21613F]',
];

export function Avatar({ name, size = 32, className, ring }: { name: string; size?: number; className?: string; ring?: boolean }) {
  const tone = AVATAR_TONES[hashString(name) % AVATAR_TONES.length];
  return (
    <span
      className={cn('inline-grid shrink-0 place-items-center rounded-full font-semibold tracking-tight dark:brightness-90', tone, ring && 'ring-2 ring-surface', className)}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }}
      aria-hidden
    >
      {initialsOf(name)}
    </span>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return <kbd className={cn('inline-grid h-5 min-w-5 place-items-center rounded bg-sunken px-1 font-sans text-2xs font-medium text-ink-2 shadow-[inset_0_-1px_0_rgb(var(--line-strong))]', className)}>{children}</kbd>;
}

export function Panel({ children, className, as: As = 'section', ...rest }: { children: React.ReactNode; className?: string; as?: 'section' | 'div' | 'article' } & React.HTMLAttributes<HTMLElement>) {
  return (
    <As className={cn('panel', className)} {...rest}>
      {children}
    </As>
  );
}

export function PanelHeader({ title, subtitle, actions, className }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-4 gap-y-2 px-5 pt-4', className)}>
      <div className="min-w-0 flex-1">
        <h2 className="text-md font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, body, action, className }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <span className="grid size-10 place-items-center rounded-lg bg-sunken text-ink-3 [&_svg]:size-5">{icon}</span>
      <p className="mt-3 text-sm font-medium text-ink">{title}</p>
      {body && <p className="mt-1 max-w-[320px] text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Progress({ value, tone = 'brand', className, label }: { value: number; tone?: 'brand' | 'warn' | 'crit' | 'ok' | 'blue'; className?: string; label?: string }) {
  const color = { brand: 'bg-brand', warn: 'bg-warn', crit: 'bg-crit', ok: 'bg-ok', blue: 'bg-blue' }[tone];
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-sunken', className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn('h-full rounded-full transition-[width] duration-500 ease-out', color)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

/** A small "Simulated" marker for synthetic or model-generated content. */
export function SimTag({ children = 'Simulated', className }: { children?: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-5 items-center gap-1 rounded border border-dashed border-line-strong px-1.5 text-2xs font-medium uppercase tracking-[0.06em] text-ink-3', className)}>
      {children}
    </span>
  );
}
