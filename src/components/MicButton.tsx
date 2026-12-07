// The family's only control: the voice orb. Tap to begin, tap while listening to finish early.
import type { MicState } from '../shared/engine';
import type { Lang } from '../shared/types';
import { OrbSlot, type OrbTone } from './OrbSlot';

export const MIC_LABELS: Record<MicState, Record<Lang, string>> = {
  idle: { hi: 'Shuru karne ke liye dabaiye', en: 'Tap to begin', kn: 'ಪ್ರಾರಂಭಿಸಲು ಒತ್ತಿ' },
  listening: { hi: 'Boliye… main sun raha hoon', en: 'Speak… I am listening', kn: 'ಮಾತನಾಡಿ… ಕೇಳುತ್ತಿದ್ದೇನೆ' },
  thinking: { hi: 'Samajh raha hoon…', en: 'Understanding…', kn: 'ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…' },
  speaking: { hi: 'Suniye…', en: 'Listen…', kn: 'ಕೇಳಿ…' },
  error: { hi: 'Phir se boliye', en: 'Please say it again', kn: 'ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ' },
};

function MicGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}

export function MicButton({
  state,
  lang,
  onClick,
  size = 260,
  label,
  tone = 'dark',
}: {
  state: MicState;
  lang: Lang;
  onClick?: () => void;
  size?: number;
  label?: string;
  tone?: OrbTone;
}) {
  const text = label ?? MIC_LABELS[state][lang];
  const dark = tone === 'dark';
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        aria-label={text}
        className="group relative rounded-full disabled:cursor-default transition-transform duration-500 enabled:hover:scale-[1.02] enabled:active:scale-[0.98]"
        style={{ width: size, height: size }}
      >
        <OrbSlot state={state} tone={tone} className="absolute inset-0" />
        {state === 'idle' && onClick && (
          <span
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center h-14 w-14 rounded-full backdrop-blur-md transition ${
              dark ? 'bg-white/10 text-paper border border-white/25 group-hover:bg-white/20' : 'bg-white/70 text-ink border border-paper-300'
            }`}
            aria-hidden
          >
            <MicGlyph />
          </span>
        )}
      </button>
      <p
        className={`text-base sm:text-lg text-center min-h-[1.75rem] tracking-tight ${dark ? 'text-paper/75' : 'text-ink-500'} ${
          state === 'error' ? '!text-ember' : ''
        }`}
        aria-live="polite"
      >
        {text}
      </p>
    </div>
  );
}
