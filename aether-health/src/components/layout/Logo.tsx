import { cn } from '@/utils/cn';

/** Geometric mark: a hexagonal "cell" with a precise cross: care inside structure. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={cn('shrink-0', className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="rgb(var(--brand))" />
      <path d="M16 6.5l8.2 4.75v9.5L16 25.5l-8.2-4.75v-9.5z" fill="none" stroke="#fff" strokeOpacity=".95" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 11.6v8.8M11.6 16h8.8" stroke="#9BE3D6" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ collapsed }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!collapsed && (
        <span className="leading-none">
          <span className="block font-display text-[15px] font-bold tracking-[-0.02em] text-ink">Aether Health</span>
        </span>
      )}
    </span>
  );
}
