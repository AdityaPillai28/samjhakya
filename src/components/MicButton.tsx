// The family's only control: one large microphone. Tap to begin, tap while listening to finish early.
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
      </button>
      <p
        className={`text-[20px] font-semibold text-center min-h-[1.75rem] ${dark ? 'text-white' : 'text-ink-500'} ${
          state === 'error' ? '!text-ember' : ''
        }`}
        aria-live="polite"
      >
        {text}
      </p>
    </div>
  );
}
