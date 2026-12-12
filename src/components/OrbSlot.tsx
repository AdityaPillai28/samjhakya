// The microphone, everywhere a family speaks: one flat marigold disc. It looks the same on every screen.
// Each state changes what it shows, not its decoration:
//   idle       a microphone: press it        listening  ripples going in: it hears you
//   thinking   three slow bars               speaking   bars moving: it is talking
export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';
export type OrbTone = 'light' | 'dark';

export function OrbSlot({ state = 'idle', className = '' }: { state?: OrbState; tone?: OrbTone; className?: string }) {
  const bars = state === 'speaking' || state === 'thinking';
  return (
    <span className={`grid place-items-center ${className}`} aria-hidden>
      {state === 'listening' && (
        <>
          <span className="absolute h-[72%] w-[72%] rounded-full border-4 border-marigold animate-ring" />
          <span className="absolute h-[72%] w-[72%] rounded-full border-4 border-marigold animate-ring [animation-delay:0.7s]" />
        </>
      )}
      <span className={`relative grid h-[72%] w-[72%] place-items-center rounded-full bg-marigold text-ink ${state === 'error' ? 'animate-shake' : ''}`}>
        {bars ? (
          <span className="flex h-[34%] items-center gap-[7%] w-[38%]">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-full flex-1 origin-center rounded-full bg-ink animate-bar ${state === 'thinking' ? '[animation-duration:1.8s]' : ''}`} style={{ animationDelay: `${i * 0.14}s` }} />
            ))}
          </span>
        ) : (
          <svg viewBox="0 0 24 24" className="h-[44%] w-[44%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <rect x="8.75" y="2.75" width="6.5" height="11.5" rx="3.25" fill="currentColor" />
            <path d="M5 11.5a7 7 0 0 0 14 0M12 18.5v3" />
          </svg>
        )}
      </span>
    </span>
  );
}
