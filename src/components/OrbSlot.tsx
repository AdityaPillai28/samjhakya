// Lazy wrapper so three.js (~150 kB gz) only loads on screens that show the orb.
import { Suspense, lazy, useMemo } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import type { OrbState, OrbTone } from './Orb';

const Orb = lazy(() => import('./Orb'));
const OrbFallbackLazy = lazy(() => import('./Orb').then((m) => ({ default: m.OrbFallback })));

function canWebgl(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function Placeholder({ tone, className }: { tone: OrbTone; className: string }) {
  return (
    <div className={`grid place-items-center ${className}`} aria-hidden>
      <div
        className="w-[62%] aspect-square rounded-full animate-breathe"
        style={{
          background:
            tone === 'dark'
              ? 'radial-gradient(circle at 34% 30%, rgba(142,224,211,0.5), rgba(19,137,127,0.25) 45%, transparent 72%)'
              : 'radial-gradient(circle at 34% 30%, rgba(70,177,163,0.35), rgba(8,111,104,0.12) 50%, transparent 75%)',
        }}
      />
    </div>
  );
}

export function OrbSlot({ state = 'idle', tone = 'dark', className = '' }: { state?: OrbState; tone?: OrbTone; className?: string }) {
  const webgl = useMemo(canWebgl, []);
  // A failed chunk load or a lost WebGL context must never take the page down: show the still orb instead.
  return (
    <ErrorBoundary fallback={() => <Placeholder tone={tone} className={className} />}>
      <Suspense fallback={<Placeholder tone={tone} className={className} />}>
        {webgl ? <Orb state={state} tone={tone} className={className} /> : <OrbFallbackLazy state={state} tone={tone} className={className} />}
      </Suspense>
    </ErrorBoundary>
  );
}

export type { OrbState, OrbTone };
