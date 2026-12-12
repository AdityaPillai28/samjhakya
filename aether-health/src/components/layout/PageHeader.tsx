import { cn } from '@/utils/cn';

export function PageHeader({ title, description, actions, meta, className }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; meta?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end gap-x-6 gap-y-4', className)}>
      <div className="min-w-[min(100%,340px)] flex-1">
        <h1 className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.025em] text-ink">{title}</h1>
        {description && <p className="mt-1.5 max-w-[68ch] text-[14.5px] text-ink-2">{description}</p>}
        {meta && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-3">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
