import * as P from '@radix-ui/react-popover';
import { cn } from '@/utils/cn';

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverClose = P.Close;
export function PopoverContent({ children, className, align = 'end', sideOffset = 8 }: { children: React.ReactNode; className?: string; align?: 'start' | 'center' | 'end'; sideOffset?: number }) {
  return (
    <P.Portal>
      <P.Content align={align} sideOffset={sideOffset} className={cn('z-[70] rounded-xl bg-surface shadow-pop focus:outline-none data-[state=open]:animate-[menu-in_140ms_ease-out]', className)}>
        {children}
      </P.Content>
    </P.Portal>
  );
}
