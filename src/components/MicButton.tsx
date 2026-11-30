import type { MicState } from '../shared/engine';
import type { Lang } from '../shared/types';

export const MIC_LABELS: Record<MicState, Record<Lang, string>> = {
  idle: { hi: 'Shuru karne ke liye dabaiye', en: 'Tap to begin', kn: 'ಪ್ರಾರಂಭಿಸಲು ಒತ್ತಿ' },
  listening: { hi: 'Boliye… main sun raha hoon', en: 'Speak… I am listening', kn: 'ಮಾತನಾಡಿ… ಕೇಳುತ್ತಿದ್ದೇನೆ' },
  thinking: { hi: 'Samajh raha hoon…', en: 'Understanding…', kn: 'ಅರ್ಥ ಮಾಡಿಕೊಳ್ಳುತ್ತಿದ್ದೇನೆ…' },
  speaking: { hi: 'Suniye…', en: 'Listen…', kn: 'ಕೇಳಿ…' },
  error: { hi: 'Phir se boliye', en: 'Please say it again', kn: 'ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ' },
};

const STYLE: Record<MicState, string> = {
  idle: 'bg-brand-500 hover:bg-brand-600 text-white',
  listening: 'bg-rose-600 text-white',
  thinking: 'bg-amber-400 text-amber-950',
  speaking: 'bg-sky-600 text-white',
  error: 'bg-orange-500 text-white animate-shake',
};

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-14 w-14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" />
    </svg>
  );
}

function Wave() {
  return (
    <span className="flex items-center gap-1.5 h-14" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="w-2 h-12 rounded-full bg-white origin-center animate-bar" style={{ animationDelay: `${i * 0.12}s` }} />
      ))}
    </span>
  );
}

function Dots() {
  return (
    <span className="flex gap-2" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-4 w-4 rounded-full bg-amber-950 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

export function MicButton({
  state,
  lang,
  onClick,
  size = 120,
  label,
}: {
  state: MicState;
  lang: Lang;
  onClick?: () => void;
  size?: number;
  label?: string;
}) {
  const text = label ?? MIC_LABELS[state][lang];
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative" style={{ width: size, height: size }}>
        {state === 'listening' && (
          <>
            <span className="absolute inset-0 rounded-full bg-rose-500 animate-ring" aria-hidden />
            <span className="absolute inset-0 rounded-full bg-rose-500 animate-ring" style={{ animationDelay: '0.7s' }} aria-hidden />
          </>
        )}
        <button
          type="button"
          onClick={onClick}
          disabled={!onClick}
          aria-label={text}
          className={`relative grid place-items-center rounded-full shadow-xl transition ${STYLE[state]} disabled:cursor-default`}
          style={{ width: size, height: size }}
        >
          {state === 'speaking' ? <Wave /> : state === 'thinking' ? <Dots /> : <MicIcon />}
        </button>
      </div>
      <p className="text-xl font-semibold text-center min-h-[1.75rem]" aria-live="polite">
        {text}
      </p>
    </div>
  );
}
