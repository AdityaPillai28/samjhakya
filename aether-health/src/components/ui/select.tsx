import * as S from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/utils/cn';
import { fieldBase } from './input';

export interface Option<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  className,
  size = 'md',
  id,
  ariaLabel,
  invalid,
  leading,
}: {
  value: T | '';
  onChange: (v: T) => void;
  options: Option<T>[];
  placeholder?: string;
  className?: string;
  size?: 'sm' | 'md';
  id?: string;
  ariaLabel?: string;
  invalid?: boolean;
  leading?: React.ReactNode;
}) {
  return (
    <S.Root value={value || undefined} onValueChange={(v) => onChange(v as T)}>
      <S.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        className={cn(fieldBase, 'inline-flex items-center gap-2 text-left', size === 'sm' ? 'h-8 px-2.5 text-sm' : 'h-9 px-3', className)}
      >
        {leading && <span className="text-ink-3 [&_svg]:size-3.5">{leading}</span>}
        <span className="flex-1 truncate">
          <S.Value placeholder={<span className="text-ink-3">{placeholder}</span>} />
        </span>
        <S.Icon>
          <ChevronDown className="size-3.5 text-ink-3" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content position="popper" sideOffset={4} className="z-[70] max-h-[320px] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg bg-surface shadow-pop">
          <S.Viewport className="p-1">
            {options.map((o) => (
              <S.Item
                key={o.value}
                value={o.value}
                className="relative flex cursor-default select-none items-center gap-2 rounded-md py-1.5 pl-7 pr-2.5 text-sm text-ink outline-none data-[highlighted]:bg-sunken data-[state=checked]:font-medium"
              >
                <S.ItemIndicator className="absolute left-2">
                  <Check className="size-3.5 text-brand" />
                </S.ItemIndicator>
                <S.ItemText>{o.label}</S.ItemText>
                {o.hint && <span className="ml-auto pl-3 text-xs text-ink-3">{o.hint}</span>}
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
