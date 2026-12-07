// /session/:id — full-screen family mode. No nav bar, no text inputs, no tap-to-answer.
import { useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RepeatIcon } from '../components/Icons';
import { MicButton } from '../components/MicButton';
import { NurseMenu } from '../components/NurseMenu';
import { Footer, Spinner, Wordmark } from '../components/common';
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

  if (!s.patient)
    return (
      <div className="night min-h-screen grid place-items-center">
        <Spinner label="Loading patient…" dark />
      </div>
    );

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
    <div className="night min-h-screen flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-5 pt-5 flex items-center gap-3">
        <div className="mr-auto flex items-center gap-4 min-w-0">
          <Wordmark dark size="sm" />
          <p className="hidden sm:block text-xs text-paper/50 border-l border-white/10 pl-4 truncate">
            {s.patient.caregiver} ji · for {s.patient.name}
          </p>
        </div>
        {demo && <DemoBadge id={demo} />}
        <button className="night-chip hover:bg-white/10 hover:text-paper transition" onClick={() => setMenu(true)}>
          Nurse
        </button>
      </header>

      {v && s.status === 'running' && v.total > 0 && <SegmentedProgress index={v.index} total={v.total} />}

      {s.voice?.fallback && (
        <p className="mx-auto max-w-xl mt-4 px-4 text-center text-sm text-paper/60">
          No Kannada voice is installed on this device — questions are spoken in Hindi. Answers in Kannada are still understood.
        </p>
      )}

      <main className="flex-1 flex flex-col items-center justify-center gap-6 px-5 py-8 text-center">
        {s.status === 'ready' && (
          <div className="flex flex-col items-center gap-2 animate-rise">
            <p className="eyebrow !text-paper/45">{s.patient.name} · discharge check</p>
            <h1 className="font-display text-[40px] sm:text-[56px] leading-[1.05] font-light text-paper">
              {UI_TEXT.hello[s.patient.language]}, <span className="italic">{s.patient.caregiver} ji</span>
            </h1>
            <p className="text-base sm:text-lg text-paper/60 max-w-lg mt-2">{UI_TEXT.intro[s.patient.language]}</p>
            <div className="mt-4">
              <MicButton state="idle" lang={s.patient.language} onClick={() => void s.start()} size={300} />
            </div>
          </div>
        )}

        {s.status === 'running' && v && (
          <div className="w-full max-w-3xl flex flex-col items-center gap-5">
            <p key={v.question} className="font-display text-[28px] sm:text-[40px] leading-[1.15] font-light text-paper animate-rise" aria-live="polite">
              {v.question || v.caption}
            </p>
            {v.question && v.caption && v.caption !== v.question && v.mic === 'speaking' && (
              <p className="text-base text-paper/55 max-w-xl -mt-1">{v.caption}</p>
            )}
            <MicButton state={v.mic} lang={lang} onClick={v.mic === 'listening' ? s.finishAnswer : undefined} size={280} />
            <TranscriptBox text={v.transcript} lang={lang} dark />
            <button className="btn-secondary !min-h-[44px] px-6" onClick={s.replay} disabled={v.phase !== 'LISTEN'} aria-label={UI_TEXT.replay[lang]}>
              <RepeatIcon width={15} height={15} />
              <span>{UI_TEXT.replay[lang]}</span>
            </button>
          </div>
        )}

        {s.status === 'ended' && v && (
          <div className="w-full max-w-xl animate-rise">
            <EndSummary view={v} items={s.items ?? []} lang={lang} dark />
          </div>
        )}

        {s.status === 'error' && (
          <div className="max-w-md w-full flex flex-col items-center">
            <MicButton state="error" lang={lang} size={220} />
            <p className="mt-2 text-paper/60">{s.error}</p>
          </div>
        )}
      </main>
      {v?.phase === 'RED_FLAG' && <RedFlagCard lang={lang} flag={v.redFlag} onNurse={() => setMenu(true)} />}
      {menu && <NurseMenu onExit={exit} onDemo={runDemo} onClose={() => setMenu(false)} />}
      <Footer dark />
    </div>
  );
}

/** "3 of 6" as quiet segments plus an accessible label. */
export function SegmentedProgress({ index, total }: { index: number; total: number }) {
  const at = Math.min(index + 1, total);
  return (
    <div className="w-full max-w-5xl mx-auto px-5 mt-5" aria-label={`Progress: ${at} of ${total}`}>
      <div className="flex items-center gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-[3px] flex-1 rounded-full transition-colors duration-500 ${i < index ? 'bg-paper/70' : i === index ? 'bg-med-400' : 'bg-white/10'}`}
          />
        ))}
        <span className="ml-3 text-xs tabular-nums text-paper/50">
          {at} / {total}
        </span>
      </div>
    </div>
  );
}
