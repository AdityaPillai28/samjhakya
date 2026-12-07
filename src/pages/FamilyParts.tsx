import type { EngineView } from '../shared/engine';
import type { Instruction, Lang } from '../shared/types';
import { PhoneIcon } from '../components/Icons';
import { UI_TEXT } from './useFamilySession';

export function DemoBadge({ id }: { id: string }) {
  return <span className="night-chip !text-med-300 !border-med-400/40">Demo · scenario {id}</span>;
}

export function TranscriptBox({ text, lang, dark = false }: { text: string; lang: Lang; dark?: boolean }) {
  return (
    <div className="w-full max-w-xl min-h-[72px] px-2" aria-live="polite">
      <p className={`eyebrow ${dark ? '!text-paper/40' : ''}`}>{UI_TEXT.youSaid[lang]}</p>
      <p className={`font-display italic text-xl sm:text-2xl font-light mt-2 break-words ${dark ? 'text-paper/90' : 'text-ink'}`}>
        {text ? `“${text}”` : <span className={dark ? 'text-paper/25' : 'text-ink-300'}>…</span>}
      </p>
    </div>
  );
}

export function RedFlagCard({ lang, flag, onNurse }: { lang: Lang; flag: string | null; onNurse?: () => void }) {
  return (
    <div className="fixed inset-0 z-40 bg-[#B3261E] text-white flex flex-col items-center justify-center p-6 text-center animate-backdrop" role="alert">
      {onNurse && (
        <button className="absolute top-5 right-5 rounded-full border border-white/40 px-3 py-1 text-xs font-medium hover:bg-white/10" onClick={onNurse}>
          Nurse
        </button>
      )}
      <div className="font-display text-[150px] sm:text-[200px] leading-none font-light tracking-tight tabular-nums animate-pulse">108</div>
      <p className="font-display text-3xl sm:text-4xl mt-2">{UI_TEXT.call108[lang]}</p>
      <p className="text-lg mt-3 text-white/85">{UI_TEXT.nurseAlerted[lang]}</p>
      {flag && <p className="text-sm mt-1 text-white/65">Danger sign heard: “{flag}”</p>}
      <a href="tel:108" className="mt-10 inline-flex items-center gap-3 rounded-full bg-white text-[#B3261E] px-10 py-5 text-2xl font-semibold shadow-2xl hover:scale-[1.02] transition">
        <PhoneIcon width={24} height={24} />
        <span>Call 108</span>
      </a>
      <p className="mt-10 text-[11px] text-white/60">Sample data for demonstration, not medical advice.</p>
    </div>
  );
}

export function EndSummary({ view, items, lang, dark = false }: { view: EngineView; items: Instruction[]; lang: Lang; dark?: boolean }) {
  return (
    <div className="w-full max-w-xl text-center">
      <p className={`font-display text-[34px] sm:text-[44px] leading-tight font-light ${dark ? 'text-paper' : 'text-ink'}`}>{UI_TEXT.done[lang]}</p>
      <ul className={`mt-8 text-left border-t ${dark ? 'border-white/10' : 'border-paper-300'}`}>
        {view.outcomes.map((o, i) => {
          const ins = items.find((x) => x.id === o.instruction_id);
          const good = o.outcome === 'understood';
          return (
            <li
              key={o.instruction_id}
              className={`flex items-start gap-4 py-4 border-b animate-card ${dark ? 'border-white/10' : 'border-paper-300'}`}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span
                className={`mt-1 grid place-items-center h-5 w-5 rounded-full text-[11px] shrink-0 ${
                  good ? (dark ? 'bg-paper text-night' : 'bg-ink text-paper') : 'bg-ember text-white'
                }`}
                aria-hidden
              >
                {good ? '✓' : '!'}
              </span>
              <span>
                <span className={`block font-medium ${dark ? 'text-paper' : 'text-ink'}`}>{ins?.text.split(':')[0]}</span>
                <span className={`block text-sm mt-0.5 ${dark ? 'text-paper/55' : 'text-ink-500'}`}>
                  {good ? UI_TEXT.understood[lang] : UI_TEXT.nurseWillTalk[lang]}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className={`mt-8 text-lg ${dark ? 'text-paper/80' : 'text-ink'}`}>{UI_TEXT.callNurse[lang]}</p>
    </div>
  );
}
