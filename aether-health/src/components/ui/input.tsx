import { forwardRef } from 'react';
import { cn } from '@/utils/cn';

export const fieldBase =
  'w-full rounded bg-surface text-sm text-ink placeholder:text-ink-3 shadow-[0_0_0_1px_rgb(var(--line-strong))] transition-shadow focus:outline-none focus:shadow-[0_0_0_1px_rgb(var(--brand)),0_0_0_4px_rgb(var(--brand)/0.14)] disabled:opacity-60 aria-[invalid=true]:shadow-[0_0_0_1px_rgb(var(--crit)),0_0_0_4px_rgb(var(--crit)/0.12)]';

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { leading?: React.ReactNode }>(
  ({ className, leading, ...props }, ref) =>
    leading ? (
      <div className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3 [&_svg]:size-4">{leading}</span>
        <input ref={ref} className={cn(fieldBase, 'h-9 pl-8 pr-3', className)} {...props} />
      </div>
    ) : (
      <input ref={ref} className={cn(fieldBase, 'h-9 px-3', className)} {...props} />
    ),
);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(fieldBase, 'min-h-[84px] px-3 py-2 leading-5', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export function Field({ label, error, hint, children, className, htmlFor }: { label: string; error?: string; hint?: string; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-xs font-medium text-ink-2">
        {label}
      </label>
      {children}
      {error ? <p className="text-xs text-crit" role="alert">{error}</p> : hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
    </div>
  );
}
