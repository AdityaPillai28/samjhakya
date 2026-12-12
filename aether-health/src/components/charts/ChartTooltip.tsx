import { cn } from '@/utils/cn';

export interface TooltipRow {
  label: string;
  value: string;
  color: string;
  dashed?: boolean;
  muted?: boolean;
}

/** One tooltip style for every chart in the app. */
export function ChartTooltipCard({ title, rows, footer, className }: { title: string; rows: TooltipRow[]; footer?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-[180px] rounded-lg bg-surface px-3 py-2.5 text-xs shadow-pop', className)}>
      <p className="mb-1.5 font-medium text-ink">{title}</p>
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className={cn('flex items-center gap-2', r.muted && 'opacity-60')}>
            <span
              className="h-[3px] w-2.5 rounded-full"
              style={r.dashed ? { backgroundImage: `linear-gradient(90deg, ${r.color} 50%, transparent 50%)`, backgroundSize: '4px 3px' } : { background: r.color }}
            />
            <span className="flex-1 text-ink-2">{r.label}</span>
            <span className="mono font-medium text-ink">{r.value}</span>
          </div>
        ))}
      </div>
      {footer && <div className="mt-2 border-t border-line pt-1.5 text-ink-3">{footer}</div>}
    </div>
  );
}
