import * as T from '@radix-ui/react-tabs';
import { motion } from 'framer-motion';
import { cn } from '@/utils/cn';

export const Tabs = T.Root;
export const TabsContent = ({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) => (
  <T.Content value={value} className={cn('focus-visible:outline-none', className)}>
    {children}
  </T.Content>
);

/** Underline tabs with a sliding indicator. */
export function TabsList({ tabs, value, className, layoutId = 'tab-underline' }: { tabs: { value: string; label: React.ReactNode; count?: number }[]; value: string; className?: string; layoutId?: string }) {
  return (
    <T.List className={cn('relative flex gap-5 overflow-x-auto border-b border-line', className)}>
      {tabs.map((t) => (
        <T.Trigger
          key={t.value}
          value={t.value}
          className="relative flex h-10 shrink-0 items-center gap-1.5 text-sm font-medium text-ink-2 outline-none transition-colors hover:text-ink data-[state=active]:text-ink"
        >
          {t.label}
          {t.count !== undefined && <span className="num rounded bg-sunken px-1.5 text-2xs font-semibold text-ink-2">{t.count}</span>}
          {value === t.value && <motion.span layoutId={layoutId} className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-brand" transition={{ duration: 0.2 }} />}
        </T.Trigger>
      ))}
    </T.List>
  );
}

/** Compact segmented control (filters, view toggles). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = 'sm',
  className,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  size?: 'xs' | 'sm';
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex rounded-md bg-sunken p-0.5', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative inline-flex items-center gap-1 rounded-[5px] font-medium transition-colors [&_svg]:size-3.5',
              size === 'xs' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-sm',
              active ? 'text-ink' : 'text-ink-2 hover:text-ink',
            )}
          >
            {active && <motion.span layoutId={`seg-${ariaLabel ?? 'x'}`} className="absolute inset-0 rounded-[5px] bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.08),0_0_0_1px_rgb(var(--line))]" transition={{ duration: 0.18 }} />}
            <span className="relative inline-flex items-center gap-1">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
