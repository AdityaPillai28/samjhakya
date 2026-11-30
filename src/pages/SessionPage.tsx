// /session/:id — full-screen family mode. No nav bar, no text inputs, no tap-to-answer.
import { useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RepeatIcon } from '../components/Icons';
import { MicButton } from '../components/MicButton';
import { NurseMenu } from '../components/NurseMenu';
import { Footer, Spinner } from '../components/common';
import { SCENARIOS, type ScenarioId } from '../speech/demoSpeech';
import { UI_TEXT, useFamilySession } from './useFamilySession';
import { DemoBadge, EndSummary, RedFlagCard, TranscriptBox } from './FamilyParts';
import type { SessionKind } from '../shared/types';

export function useDemoParam(): { demo: ScenarioId | null; auto: boolean } {
  const [params] = useSearchParams();
  const loc = useLocation();
  const d = params.get('demo');
  const demo = d === 'A' || d === 'B' || d === 'C' ? d : null;
  return { demo, auto: !!(loc.state as any)?.autoStart };
}

/** Nurse menu → demo: route to the right screen for the scenario's session kind. */
export function demoPath(id: string, scenario: ScenarioId) {
  return SCENARIOS[scenario].kind === 'day3' ? `/call/${id}?demo=${scenario}` : `/session/${id}?demo=${scenario}`;
}

export default function SessionPage() {
  const { id = '' } = useParams();
  const { demo, auto } = useDemoParam();
  const loc = useLocation();
  return <FamilySession key={loc.key} id={id} kind="discharge" demo={demo} auto={auto} />;
}

function FamilySession({ id, kind, demo, auto }: { id: string; kind: SessionKind; demo: ScenarioId | null; auto: boolean }) {
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const s = useFamilySession(id, kind, demo, auto);
  const lang = s.voice?.speakLang ?? s.patient?.language ?? 'hi';
  const v = s.view;

  if (!s.patient) return <Spinner label="Loading patient…" />;

  const exit = () => {
    s.cleanup();
    navigate(`/patient/${id}`);
  };
  const runDemo = (sc: ScenarioId) => {
    s.cleanup();
    setMenu(false);
    navigate(demoPath(id, sc), { replace: true, state: { autoStart: true } });
  };

  return (
    <div className="min-h-full flex flex-col">
      <div className="max-w-3xl w-full mx-auto px-4 pt-4">
        <div className="liquid-bar rounded-full flex items-center gap-3 px-4 py-2">
          <div className="mr-auto flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt="SamjhaKya"
              className="h-9 sm:h-10 w-auto object-contain mix-blend-multiply select-none"
            />
            <p className="text-xs text-slate-500 border-l border-slate-200 pl-3">
              {s.patient.caregiver} ji · for {s.patient.name}
            </p>
          </div>
          {demo && <DemoBadge id={demo} />}
          {v && s.status === 'running' && v.total > 0 && (
            <span className="rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-bold tabular-nums text-slate-800" aria-label="Progress">
              {Math.min(v.index + 1, v.total)} of {v.total}
            </span>
          )}
          <button className="text-xs font-semibold text-slate-700 border border-slate-200 rounded-full px-3 py-1.5 bg-white/80 hover:bg-white transition" onClick={() => setMenu(true)}>
            Nurse
          </button>
        </div>
      </div>

      {s.voice?.fallback && (
        <p className="mx-auto max-w-2xl mt-3 rounded-2xl bg-white/85 backdrop-blur-md border border-white text-slate-800 text-sm px-4 py-2.5">
          No Kannada voice is installed on this device — questions are spoken in Hindi. Answers in Kannada are still understood.
        </p>
      )}

      <main className="flex-1 flex flex-col items-center justify-center gap-7 px-4 py-6 text-center">
        {s.status === 'ready' && (
          <div className="card max-w-xl w-full p-8 flex flex-col items-center gap-6">
            <div>
              <p className="font-display text-[30px] font-bold tracking-tight text-slate-900 leading-tight">
                {UI_TEXT.hello[s.patient.language]}, {s.patient.caregiver} ji
              </p>
              <p className="text-lg mt-2 text-slate-600">{UI_TEXT.intro[s.patient.language]}</p>
            </div>
            <MicButton state="idle" lang={s.patient.language} onClick={() => void s.start()} />
          </div>
        )}

        {s.status === 'running' && v && (
          <div className="card max-w-2xl w-full p-7 sm:p-9 flex flex-col items-center gap-6">
            <p className="font-display text-[28px] font-bold tracking-tight leading-snug text-slate-900" aria-live="polite">
              {v.question || v.caption}
            </p>
            {v.question && v.caption && v.caption !== v.question && v.mic === 'speaking' && (
              <p className="text-base text-slate-600 max-w-xl -mt-3">{v.caption}</p>
            )}
            <MicButton state={v.mic} lang={lang} onClick={v.mic === 'listening' ? s.finishAnswer : undefined} />
            <button
              className="btn-secondary text-base min-h-[48px] px-6"
              onClick={s.replay}
              disabled={v.phase !== 'LISTEN'}
              aria-label={UI_TEXT.replay[lang]}
            >
              <RepeatIcon width={16} height={16} />
              <span>{UI_TEXT.replay[lang]}</span>
            </button>
            <TranscriptBox text={v.transcript} lang={lang} />
          </div>
        )}

        {s.status === 'ended' && v && (
          <div className="card max-w-2xl w-full p-7 sm:p-9 flex flex-col items-center">
            <EndSummary view={v} items={s.items ?? []} lang={lang} />
          </div>
        )}

        {s.status === 'error' && (
          <div className="card max-w-md w-full p-7 flex flex-col items-center">
            <MicButton state="error" lang={lang} />
            <p className="mt-3 text-slate-700">{s.error}</p>
          </div>
        )}
      </main>
      {v?.phase === 'RED_FLAG' && <RedFlagCard lang={lang} flag={v.redFlag} onNurse={() => setMenu(true)} />}
      {menu && <NurseMenu onExit={exit} onDemo={runDemo} onClose={() => setMenu(false)} />}
      <Footer />
    </div>
  );
}
