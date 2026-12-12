import { cn } from '@/utils/cn';
import { useEffect } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import * as D from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useUi } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { Sidebar, SidebarContent } from './Sidebar';
import { Topbar } from './Topbar';
import { CommandPalette } from './CommandPalette';
import { GlobalDialogs } from './GlobalDialogs';
import { AssistantPanel } from '../ai/AssistantPanel';
import { SkSignInDialog } from '../teachback/TeachBack';
import { connectSamjhaKya } from '@/services/samjhakya';

function MobileNav() {
  const open = useUi((s) => s.mobileNavOpen);
  const set = useUi((s) => s.set);
  return (
    <D.Root open={open} onOpenChange={(o) => set({ mobileNavOpen: o })}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-[60] bg-[rgb(10_20_30/0.32)] lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            </D.Overlay>
            <D.Content asChild forceMount>
              <motion.div
                className="fixed inset-y-0 left-0 z-[61] w-[272px] max-w-[85vw] bg-surface shadow-pop lg:hidden"
                initial={{ x: -280 }}
                animate={{ x: 0 }}
                exit={{ x: -280 }}
                transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <D.Title className="sr-only">Navigation</D.Title>
                <D.Description className="sr-only">Main navigation</D.Description>
                <D.Close className="absolute right-3 top-3.5 z-10 grid size-8 place-items-center rounded text-ink-3 hover:bg-sunken" aria-label="Close navigation">
                  <X className="size-4" />
                </D.Close>
                <SidebarContent collapsed={false} onNavigate={() => set({ mobileNavOpen: false })} />
              </motion.div>
            </D.Content>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}

export function AppShell() {
  const location = useLocation();
  const outlet = useOutlet();
  const ensureFresh = useHospital((s) => s.ensureFresh);
  useEffect(() => ensureFresh(), [ensureFresh]);
  useEffect(() => connectSamjhaKya(), []);
  useEffect(() => {
    document.getElementById('main')?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // The monitoring wall is full-bleed and dark; every other page sits in the standard container.
  const bleed = location.pathname === '/monitoring';

  return (
    <div className={cn('flex min-h-screen', bleed && 'dark bg-canvas text-ink')}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">
        Skip to content
      </a>
      <Sidebar />
      <MobileNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className={cn('min-w-0 flex-1', bleed && 'bg-mon-bg')}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className={bleed ? 'w-full' : 'mx-auto w-full max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-7'}
          >
            {outlet}
          </motion.div>
        </main>
      </div>
      <CommandPalette />
      <GlobalDialogs />
      <SkSignInDialog />
      <AssistantPanel />
    </div>
  );
}
