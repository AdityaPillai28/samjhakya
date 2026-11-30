import type { EngineView } from '../shared/engine';
import type { Instruction, Lang } from '../shared/types';
import { PhoneIcon } from '../components/Icons';
import { UI_TEXT } from './useFamilySession';

export function DemoBadge({ id }: { id: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 text-white px-3 py-1 text-xs font-semibold tracking-wide">
      Demo · Scenario {id}
    </span>
  );
}

export function TranscriptBox({ text, lang, dark = false }: { text: string; lang: Lang; dark?: boolean }) {
  return (
    <div
      className={`w-full max-w-xl rounded-3xl px-6 py-4 min-h-[88px] transition-all duration-200 ${
        dark
          ? 'bg-white/10 backdrop-blur-xl text-white border border-white/20'
          : 'bg-white/75 backdrop-blur-xl border border-white/90 text-slate-900 shadow-sm'
      }`}
      aria-live="polite"
    >
      <p className={`text-xs font-bold uppercase tracking-wide ${dark ? 'text-slate-300' : 'text-slate-500'}`}>{UI_TEXT.youSaid[lang]}</p>
      <p className="text-xl mt-1 break-words">{text ? `“${text}”` : <span className="opacity-40">…</span>}</p>
    </div>
  );
}

export function RedFlagCard({ lang, flag, onNurse }: { lang: Lang; flag: string | null; onNurse?: () => void }) {
  return (
    <div className="fixed inset-0 z-40 bg-red-600 text-white flex flex-col items-center justify-center p-6 text-center" role="alert">
      {onNurse && (
        <button className="absolute top-3 right-4 text-xs font-semibold border border-white/60 rounded-lg px-2.5 py-1.5" onClick={onNurse}>
          Nurse
        </button>
      )}
      <div className="text-[120px] leading-none font-black tracking-tight animate-pulse">108</div>
      <p className="text-3xl font-extrabold mt-4">{UI_TEXT.call108[lang]}</p>
      <p className="text-lg mt-2 opacity-90">{UI_TEXT.nurseAlerted[lang]}</p>
      {flag && <p className="text-sm mt-1 opacity-75">Danger sign heard: “{flag}”</p>}
      <a href="tel:108" className="mt-8 inline-flex items-center gap-3 rounded-full bg-white text-red-700 px-10 py-5 text-2xl font-black shadow-2xl">
        <PhoneIcon width={26} height={26} />
        <span>Call 108</span>
      </a>
      <p className="mt-8 text-xs opacity-80">Sample data for demonstration, not medical advice.</p>
    </div>
  );
}

export function EndSummary({ view, items, lang, dark = false }: { view: EngineView; items: Instruction[]; lang: Lang; dark?: boolean }) {
  return (
    <div className="w-full max-w-xl text-center">
      <p className={`font-display text-[28px] font-bold leading-tight ${dark ? 'text-white' : 'text-slate-900'}`}>{UI_TEXT.done[lang]}</p>
      <ul className="mt-5 space-y-2 text-left">
        {view.outcomes.map((o) => {
          const ins = items.find((i) => i.id === o.instruction_id);
          const good = o.outcome === 'understood';
          return (
            <li
              key={o.instruction_id}
              className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${
                dark ? 'bg-white/10 text-white border border-white/20' : 'bg-white/80 border border-slate-200/80 text-slate-900'
              }`}
            >
              <span className={`text-lg font-bold ${good ? (dark ? 'text-white' : 'text-slate-900') : 'text-rose-600'}`} aria-hidden>
                {good ? '✓' : '!'}
              </span>
              <span>
                <span className="block font-semibold">{ins?.text.split(':')[0]}</span>
                <span className={`block text-sm ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
                  {good ? UI_TEXT.understood[lang] : UI_TEXT.nurseWillTalk[lang]}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className={`mt-5 text-lg font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>{UI_TEXT.callNurse[lang]}</p>
    </div>
  );
}
