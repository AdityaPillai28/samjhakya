// /session/:id — full-screen family mode. No nav bar, no text inputs, no tap-to-answer.
import { useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
    <div className="min-h-full flex flex-col bg-gradient-to-b from-brand-50 to-white">
      <div className="flex items-center gap-3 px-4 pt-3">
        <div className="mr-auto">
          <p className="font-extrabold text-brand-700">SamjhaKya</p>
          <p className="text-sm text-slate-600">
            {s.patient.caregiver} ji · for {s.patient.name}
          </p>
        </div>
        {demo && <DemoBadge id={demo} />}
        {v && s.status === 'running' && v.total > 0 && (
          <span className="rounded-full bg-white border border-slate-200 px-3 py-1 font-bold text-slate-700" aria-label="Progress">
            {Math.min(v.index + 1, v.total)} of {v.total}
          </span>
        )}
        <button className="text-xs font-semibold text-slate-500 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" onClick={() => setMenu(true)}>
          Nurse
        </button>
      </div>

      {s.voice?.fallback && (
        <p className="mx-4 mt-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-sm px-3 py-2">
          No Kannada voice is installed on this device — questions are spoken in Hindi. Answers in Kannada are still understood.
        </p>
      )}

      <main className="flex-1 flex flex-col items-center justify-center gap-7 px-4 py-6 text-center">
        {s.status === 'ready' && (
          <>
            <p className="text-[28px] font-extrabold leading-tight">
              {UI_TEXT.hello[s.patient.language]}, {s.patient.caregiver} ji
            </p>
            <p className="text-xl max-w-lg text-slate-700">{UI_TEXT.intro[s.patient.language]}</p>
            <MicButton state="idle" lang={s.patient.language} onClick={() => void s.start()} />
          </>
        )}

        {s.status === 'running' && v && (
          <>
            <p className="text-[28px] font-bold leading-snug max-w-2xl" aria-live="polite">
              {v.question || v.caption}
            </p>
            {v.question && v.caption && v.caption !== v.question && v.mic === 'speaking' && (
              <p className="text-lg text-slate-600 max-w-xl -mt-3">{v.caption}</p>
            )}
            <MicButton state={v.mic} lang={lang} onClick={v.mic === 'listening' ? s.finishAnswer : undefined} />
            <button
              className="btn-secondary text-lg min-h-[56px] px-6"
              onClick={s.replay}
              disabled={v.phase !== 'LISTEN'}
              aria-label={UI_TEXT.replay[lang]}
            >
              🔁 {UI_TEXT.replay[lang]}
            </button>
            <TranscriptBox text={v.transcript} lang={lang} />
          </>
        )}

        {s.status === 'ended' && v && <EndSummary view={v} items={s.items ?? []} lang={lang} />}

        {s.status === 'error' && (
          <div className="max-w-md">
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
