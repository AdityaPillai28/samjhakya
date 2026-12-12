import * as D from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-[60] bg-[rgb(10_20_30/0.32)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
            </D.Overlay>
            <D.Content asChild forceMount aria-describedby={description ? undefined : undefined}>
              <motion.div
                className="fixed left-1/2 top-[8vh] z-[61] flex max-h-[84vh] w-[calc(100vw-24px)] -translate-x-1/2 flex-col rounded-xl bg-surface shadow-pop focus:outline-none"
                style={{ maxWidth: width }}
                initial={{ opacity: 0, y: 8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.985 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <div className="flex items-start gap-4 px-6 pb-4 pt-5">
                  <div className="min-w-0 flex-1">
                    <D.Title className="font-display text-lg font-semibold text-ink">{title}</D.Title>
                    {description ? <D.Description className="mt-1 text-sm text-ink-2">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
                  </div>
                  <D.Close className="-mr-2 -mt-1 grid size-8 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Close">
                    <X className="size-4" />
                  </D.Close>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">{children}</div>
                {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-subtle px-6 py-3.5 rounded-b-xl">{footer}</div>}
              </motion.div>
            </D.Content>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}

/** Right-hand slide-in drawer. */
export function Sheet({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  footer,
  width = 480,
  headerExtra,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  headerExtra?: React.ReactNode;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-[60] bg-[rgb(10_20_30/0.22)]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
            </D.Overlay>
            <D.Content asChild forceMount>
              <motion.aside
                className="fixed inset-y-0 right-0 z-[61] flex w-full flex-col bg-surface shadow-drawer focus:outline-none"
                style={{ maxWidth: width }}
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 40, opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <header className="flex items-start gap-3 border-b border-line px-6 py-4">
                  <div className="min-w-0 flex-1">
                    <D.Title className="font-display text-lg font-semibold text-ink">{title}</D.Title>
                    <D.Description asChild>
                      <div className="mt-0.5 text-sm text-ink-2">{subtitle ?? ''}</div>
                    </D.Description>
                  </div>
                  {headerExtra}
                  <D.Close className={cn('-mr-2 grid size-8 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-ink')} aria-label="Close">
                    <X className="size-4" />
                  </D.Close>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
                {footer && <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-subtle px-6 py-3">{footer}</footer>}
              </motion.aside>
            </D.Content>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}
