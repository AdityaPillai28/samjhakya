// /call/:id — simulated day-3 home call (styled as a phone call), same engine with home questions.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { MicButton } from '../components/MicButton';
import { NurseMenu } from '../components/NurseMenu';
import { Footer, Spinner } from '../components/common';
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

  if (!s.patient) return <Spinner label="Loading patient…" />;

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
    <div className="min-h-full flex flex-col bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900 text-white">
      <div className="flex items-center gap-2 px-4 pt-3">
        <span className="text-xs text-slate-400 mr-auto">Simulated day-3 call</span>
        {demo && <DemoBadge id={demo} />}
        <button className="text-xs font-semibold text-slate-300 border border-slate-600 rounded-lg px-2.5 py-1.5" onClick={() => setMenu(true)}>
          Nurse
        </button>
      </div>

      <main className="flex-1 flex flex-col items-center justify-between gap-6 px-4 py-6 text-center">
        <div className="flex flex-col items-center">
          <div className="h-24 w-24 rounded-full bg-brand-500 grid place-items-center text-4xl font-black shadow-xl" aria-hidden>
            स
          </div>
          <p className="mt-3 text-2xl font-bold">SamjhaKya · Hospital follow-up</p>
          <p className="text-slate-300">
            calling {s.patient.caregiver} about {s.patient.name}
          </p>
          <p className="mt-1 font-mono text-lg text-emerald-300" aria-live="polite">
            {statusLine}
          </p>
        </div>

        {s.status === 'running' && v && (
          <div className="flex flex-col items-center gap-6 w-full">
            <p className="text-[28px] font-bold leading-snug max-w-2xl">{v.question || v.caption}</p>
            <MicButton state={v.mic} lang={lang} onClick={v.mic === 'listening' ? s.finishAnswer : undefined} />
            <button className="rounded-xl border border-slate-500 px-6 min-h-[56px] text-lg font-semibold disabled:opacity-40" onClick={s.replay} disabled={v.phase !== 'LISTEN'}>
              🔁 {UI_TEXT.replay[lang]}
            </button>
            <TranscriptBox text={v.transcript} lang={lang} dark />
          </div>
        )}

        {s.status === 'ended' && <p className="text-2xl font-semibold">Dhanyavaad — call complete.</p>}
        {s.status === 'error' && <p className="max-w-md text-amber-200">{s.error}</p>}

        <div className="flex items-center gap-16">
          {s.status === 'ready' ? (
            <button
              className="h-20 w-20 rounded-full bg-emerald-500 grid place-items-center text-3xl shadow-xl animate-pulse"
              onClick={() => void s.start()}
              aria-label="Answer call"
            >
              📞
            </button>
          ) : null}
          <button className="h-20 w-20 rounded-full bg-red-600 grid place-items-center text-3xl shadow-xl rotate-[135deg]" onClick={hangUp} aria-label="End call">
            📞
          </button>
        </div>
      </main>
      {v?.phase === 'RED_FLAG' && <RedFlagCard lang={lang} flag={v.redFlag} onNurse={() => setMenu(true)} />}
      {menu && <NurseMenu onExit={hangUp} onDemo={runDemo} onClose={() => setMenu(false)} />}
      <Footer dark />
    </div>
  );
}
