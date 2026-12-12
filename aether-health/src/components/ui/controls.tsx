import * as C from '@radix-ui/react-checkbox';
import * as Sw from '@radix-ui/react-switch';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/utils/cn';

export function Checkbox({ checked, onCheckedChange, ariaLabel, className }: { checked: boolean | 'indeterminate'; onCheckedChange: (c: boolean) => void; ariaLabel: string; className?: string }) {
  return (
    <C.Root
      checked={checked}
      onCheckedChange={(c) => onCheckedChange(c === true)}
      aria-label={ariaLabel}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'grid size-4 shrink-0 place-items-center rounded-[4px] bg-surface shadow-[0_0_0_1px_rgb(var(--line-strong))] transition-colors data-[state=checked]:bg-brand data-[state=checked]:shadow-none data-[state=indeterminate]:bg-brand data-[state=indeterminate]:shadow-none',
        className,
      )}
    >
      <C.Indicator className="text-white">{checked === 'indeterminate' ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}</C.Indicator>
    </C.Root>
  );
}

export function Switch({ checked, onCheckedChange, ariaLabel, id }: { checked: boolean; onCheckedChange: (c: boolean) => void; ariaLabel?: string; id?: string }) {
  return (
    <Sw.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors data-[state=checked]:bg-brand"
    >
      <Sw.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-transform data-[state=checked]:translate-x-[18px]" />
    </Sw.Root>
  );
}
