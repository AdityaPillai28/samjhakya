// /call/:id — simulated day-3 home call (styled as a phone call), same engine with home questions.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { PhoneIcon, RepeatIcon } from '../components/Icons';
import { MicButton } from '../components/MicButton';
import { NurseMenu } from '../components/NurseMenu';
import { Footer, Spinner, Wordmark } from '../components/common';
import type { ScenarioId } from '../speech/demoSpeech';
import { UI_TEXT, useFamilySession } from './useFamilySession';
import { DemoBadge, RedFlagCard, TranscriptBox } from './FamilyParts';
import { demoPath, useDemoParam } from './SessionPage';

export default function CallPage() {
  const { id = '' } = useParams();
  const { demo, auto } = useDemoParam();
  const loc = useLocation();
  return <DayThreeCall key={loc.key} id={id} demo={demo} auto={auto} />;
}

function useTimer(running: boolean) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
}

function DayThreeCall({ id, demo, auto }: { id: string; demo: ScenarioId | null; auto: boolean }) {
  const navigate = useNavigate();
  const [menu, setMenu] = useState(false);
  const s = useFamilySession(id, 'day3', demo, auto);
  const v = s.view;
  const lang = s.voice?.speakLang ?? s.patient?.language ?? 'hi';
  const timer = useTimer(s.status === 'running');

  if (!s.patient)
    return (
      <div className="night min-h-screen grid place-items-center">
        <Spinner label="Loading patient…" dark />
      </div>
    );

  const hangUp = () => {
    s.cleanup();
    navigate(`/patient/${id}`);
  };
  const runDemo = (sc: ScenarioId) => {
    s.cleanup();
    setMenu(false);
    navigate(demoPath(id, sc), { replace: true, state: { autoStart: true } });
  };

  const statusLine =
    s.status === 'ready' ? 'Incoming call…' : s.status === 'running' ? timer : s.status === 'ended' ? 'Call ended' : 'Call failed';

  return (
    <div className="night min-h-screen flex flex-col">
      <header className="w-full max-w-5xl mx-auto px-5 pt-5 flex items-center gap-3">
        <span className="mr-auto flex items-center gap-4">
          <Wordmark dark size="sm" />
          <span className="hidden sm:inline text-xs text-paper/50 border-l border-white/10 pl-4">Simulated day-3 call</span>
        </span>
        {demo && <DemoBadge id={demo} />}
        <button className="night-chip hover:bg-white/10 hover:text-paper transition" onClick={() => setMenu(true)}>
          Nurse
        </button>
      </header>

      <main className="flex-1 flex flex-col items-center justify-between gap-6 px-5 py-8 text-center">
        <div className="flex flex-col items-center animate-rise">
          <p className="eyebrow !text-paper/45">Hospital follow-up</p>
          <p className="mt-2 font-display text-[30px] sm:text-[40px] font-light leading-tight text-paper">
            Calling <span className="italic">{s.patient.caregiver}</span>
          </p>
          <p className="text-paper/55 mt-1">about {s.patient.name}</p>
          <p className="mt-3 font-mono text-sm tracking-widest text-ember" aria-live="polite">
            {statusLine}
          </p>
        </div>

        {s.status === 'ready' && (
          <MicButton state="idle" lang={lang} size={240} label="" />
        )}

        {s.status === 'running' && v && (
          <div className="flex flex-col items-center gap-5 w-full">
            <p key={v.question} className="font-display text-[26px] sm:text-[34px] font-light leading-snug max-w-2xl text-paper animate-rise">
              {v.question || v.caption}
            </p>
            <MicButton state={v.mic} lang={lang} onClick={v.mic === 'listening' ? s.finishAnswer : undefined} size={240} />
            <TranscriptBox text={v.transcript} lang={lang} dark />
            <button className="btn-secondary !min-h-[44px] px-6" onClick={s.replay} disabled={v.phase !== 'LISTEN'}>
              <RepeatIcon width={15} height={15} />
              <span>{UI_TEXT.replay[lang]}</span>
            </button>
          </div>
        )}

        {s.status === 'ended' && <p className="font-display text-3xl font-light text-paper">Dhanyavaad — call complete.</p>}
        {s.status === 'error' && <p className="max-w-md text-ember">{s.error}</p>}

        <div className="flex items-center gap-14">
          {s.status === 'ready' ? (
            <button
              className="h-[72px] w-[72px] rounded-full bg-[#2F7D4F] grid place-items-center text-white shadow-[0_0_0_10px_rgba(47,125,79,0.15)] hover:scale-105 transition"
              onClick={() => void s.start()}
              aria-label="Answer call"
            >
              <PhoneIcon width={26} height={26} />
            </button>
          ) : null}
          <button
            className="h-[72px] w-[72px] rounded-full bg-[#B3261E] grid place-items-center text-white hover:scale-105 transition"
            onClick={hangUp}
            aria-label="End call"
          >
            <PhoneIcon width={26} height={26} className="rotate-[135deg]" />
          </button>
        </div>
      </main>
      {v?.phase === 'RED_FLAG' && <RedFlagCard lang={lang} flag={v.redFlag} onNurse={() => setMenu(true)} />}
      {menu && <NurseMenu onExit={hangUp} onDemo={runDemo} onClose={() => setMenu(false)} />}
      <Footer dark />
    </div>
  );
}
