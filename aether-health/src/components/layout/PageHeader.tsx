import { Info } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * Page title row. `sample` (on by default) shows that the page's hospital data is fictional; pages whose
 * content is live from SamjhaKya, or that hold no data, turn it off.
 */
export function PageHeader({
  title,
  description,
  actions,
  meta,
  className,
  sample = true,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  meta?: React.ReactNode;
  className?: string;
  sample?: boolean;
}) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end gap-x-6 gap-y-4', className)}>
      <div className="min-w-[min(100%,340px)] flex-1">
        <h1 className="font-display text-[28px] font-semibold leading-[34px] tracking-[-0.025em] text-ink">{title}</h1>
        {description && <p className="mt-1.5 max-w-[68ch] text-[14.5px] text-ink-2">{description}</p>}
        {(meta || sample) && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-3">
            {sample && <SampleDataLabel />}
            {meta}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SampleDataLabel() {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md bg-sunken px-2 py-0.5 text-xs font-medium text-ink-2"
      title="Patients, staff, beds and figures in this dashboard are fictional. Discharge teach-back panels are live from SamjhaKya."
    >
      <Info className="size-3.5" aria-hidden />
      Sample hospital data
    </span>
  );
}
