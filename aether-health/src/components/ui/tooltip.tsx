import * as T from '@radix-ui/react-tooltip';

export const TooltipProvider = ({ children }: { children: React.ReactNode }) => (
  <T.Provider delayDuration={250} skipDelayDuration={150}>
    {children}
  </T.Provider>
);

export function Tooltip({ content, children, side = 'top', disabled }: { content: React.ReactNode; children: React.ReactNode; side?: 'top' | 'right' | 'bottom' | 'left'; disabled?: boolean }) {
  if (disabled) return <>{children}</>;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[80] max-w-[260px] rounded-md bg-[#14232D] px-2 py-1 text-xs font-medium text-white shadow-pop">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
