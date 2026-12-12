import * as M from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { cn } from '@/utils/cn';

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ children, align = 'end', className, sideOffset = 6 }: { children: React.ReactNode; align?: 'start' | 'end' | 'center'; className?: string; sideOffset?: number }) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-[70] min-w-[200px] overflow-hidden rounded-lg bg-surface p-1 shadow-pop origin-[var(--radix-dropdown-menu-content-transform-origin)] data-[state=open]:animate-[menu-in_140ms_ease-out]',
          className,
        )}
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}

export function MenuItem({
  children,
  icon,
  onSelect,
  danger,
  shortcut,
  disabled,
}: {
  children: React.ReactNode;
  icon?: React.ReactNode;
  onSelect?: () => void;
  danger?: boolean;
  shortcut?: string;
  disabled?: boolean;
}) {
  return (
    <M.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        'flex h-8 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-sm outline-none data-[disabled]:opacity-40 [&_svg]:size-4',
        danger ? 'text-crit data-[highlighted]:bg-crit-soft' : 'text-ink data-[highlighted]:bg-sunken',
      )}
    >
      {icon && <span className={cn('grid w-4 place-items-center', danger ? 'text-crit' : 'text-ink-3')}>{icon}</span>}
      <span className="flex-1">{children}</span>
      {shortcut && <span className="text-xs text-ink-3">{shortcut}</span>}
    </M.Item>
  );
}

export function MenuCheck({ checked, onSelect, children }: { checked: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <M.Item onSelect={(e) => { e.preventDefault(); onSelect(); }} className="flex h-8 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-sm text-ink outline-none data-[highlighted]:bg-sunken">
      <span className="grid w-4 place-items-center text-brand">{checked && <Check className="size-3.5" />}</span>
      <span className="flex-1">{children}</span>
    </M.Item>
  );
}

export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: React.ReactNode }) => <M.Label className="px-2 pb-1 pt-2 text-2xs font-semibold uppercase tracking-[0.08em] text-ink-3">{children}</M.Label>;
