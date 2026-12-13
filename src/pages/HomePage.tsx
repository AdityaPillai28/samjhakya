// /home/:id — the family's phone. One question, one button; below it, everything the plan knows about today.
// A problem said here becomes a case. It ends when she can explain the answer back, not when we answer.
import { CalendarDays, House, Phone, Pill, QrCode } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api, useStore } from '../api';
import { OrbSlot } from '../components/OrbSlot';
import { EmergencyCardQr } from '../features/care/EmergencyCardQr';
import { DaysPanel, DoseCard, MedicineDay, PeopleCard, PlanNotice, VisitCard, useDay } from '../features/care/HomePanels';
import { MedicineCabinet, RunsOutSoon } from '../features/care/MedicineCabinet';
import '../features/care/family.css';
import '../features/care/home.css';
import { useScript, useVoice, type VoiceState } from '../features/care/hooks';
import { words, type Words } from '../features/care/text';
import { closingQuestion, needsHospital } from '../shared/cases/engine';
import { SITE_BLEED } from '../shared/cases/playbooks';
import type { CareCase, ConfirmResult } from '../shared/cases/types';
import type { DbState, Lang, Patient } from '../shared/types';

/** Presenter only: what the family would say, when the hall is too loud for the microphone. */
const SIM: Record<Lang, { problem: string[]; reply: string[] }> = {
  hi: {
    problem: ['Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo', 'Discharge ka kaagaz kho gaya', 'Jahan se pipe daala tha wahan se khoon aa raha hai'],
    reply: ['Theek hai, kal se goli band', 'Goli roz deni hai, doctor bole bina band nahi karni', 'Haan'],
  },
  en: {
    problem: ['The dentist says to stop the blood thinner for a tooth extraction', 'We lost the discharge papers', 'There is bleeding where they put the tube in'],
    reply: ['OK, we will stop it from tomorrow', 'We keep giving it every day, only the heart doctor can stop it', 'Yes'],
  },
  kn: {
    problem: ['ಹಲ್ಲು ಕೀಳಲು ರಕ್ತ ತೆಳು ಮಾತ್ರೆ ನಿಲ್ಲಿಸಿ ಅಂತ ಡೆಂಟಿಸ್ಟ್ ಹೇಳಿದರು', 'ಡಿಸ್ಚಾರ್ಜ್ ಕಾಗದ ಕಳೆದು ಹೋಗಿದೆ', 'ಪೈಪ್ ಹಾಕಿದ ಜಾಗದಿಂದ ರಕ್ತ ಬರ್ತಿದೆ'],
    reply: ['ಸರಿ, ನಾಳೆಯಿಂದ ಮಾತ್ರೆ ನಿಲ್ಲಿಸ್ತೀವಿ', 'ಮಾತ್ರೆ ಪ್ರತಿದಿನ ಕೊಡ್ತೀನಿ, ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸುತ್ತೇವೆ', 'ಹೌದು'],
  },
};

export default function HomePage() {
  const { id = '' } = useParams();
  const { state } = useStore();
  const patient = state?.patients.find((p) => p.id === id);
  if (!state || !patient)
    return (
      <div className="fam">
        <div className="fam-col" style={{ paddingTop: '30vh', textAlign: 'center' }}>
          <p>{state ? 'This link is not valid. Please ask the hospital for a new one.' : '…'}</p>
        </div>
      </div>
    );
  return <Home key={id} state={state} patient={patient} />;
}

function Home({ state, patient }: { state: DbState; patient: Patient }) {
  const lang = patient.language;
  const [script, toggleScript] = useScript();
  const w = useMemo(() => words(lang, script), [lang, script]);
  const voice = useVoice(lang);
  const [params] = useSearchParams();
  const [sim, setSim] = useState(params.get('sim') === '1');

  const cases = useMemo(() => state.cases.filter((c) => c.patient_id === patient.id).sort((a, b) => b.opened_at.localeCompare(a.opened_at)), [state.cases, patient.id]);
  const [focusId, setFocus] = useState<string | null>(null);
  const focus = cases.find((c) => c.id === focusId) ?? null;
  /** a question answered on the spot from the plan or an approved answer: no case needed */
  const [direct, setDirect] = useState<{ said: string; reply: string } | null>(null);
  const [notHeard, setNotHeard] = useState(false);
  /** browsers only allow sound after a tap; once she has tapped, answers may play by themselves */
  const tapped = useRef(false);
  const played = useRef(new Set<string>());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const speakProblem = (scripted?: string) => {
    tapped.current = true;
    return voice.run(async () => {
      setNotHeard(false);
      setDirect(null);
      const said = scripted ?? (await voice.hear());
      if (!said) return setNotHeard(true);
      voice.setState('thinking');
      const r = await api.ask({ patient_id: patient.id, transcript: said, lang });
      if (r.case) setFocus(r.case.id);
      else {
        setFocus(null);
        setDirect({ said, reply: r.reply });
      }
      await voice.say(r.reply);
      if (r.case?.kind === 'emergency') await voice.say(r.reply);
    });
  };

  const explain = useCallback(
    async (c: CareCase, scripted?: string) => {
      setNotHeard(false);
      let tries = 0;
      for (;;) {
        const said = scripted ?? (await voice.hear());
        if (!said) {
          setNotHeard(true);
          return;
        }
        voice.setState('thinking');
        const r: ConfirmResult = await api.confirmCase(c.id, said);
        await voice.say(r.reply);
        if (r.case.kind === 'emergency' && c.kind !== 'emergency') await voice.say(r.reply);
        // a real conversation carries on by itself; a scripted line is one step at a time
        if (scripted || (r.result !== 'try_again' && r.result !== 'unclear') || ++tries >= 3) return;
      }
    },
    [voice],
  );

  const playAnswer = (c: CareCase, thenListen: boolean) => {
    played.current.add(`${c.id}|${c.answer}`);
    return voice.run(async () => {
      if (c.facts.confirm_by === 'phone') return voice.say(closingQuestion(c));
      await voice.say(c.answer!);
      await voice.say(closingQuestion(c));
      if (thenListen && voice.canListen()) await explain(c);
    });
  };

  // The answer arrives while she is on the screen: it plays by itself.
  const play = useRef(playAnswer);
  play.current = playAnswer;
  useEffect(() => {
    if (!focus || focus.status !== 'answered' || voice.busy || !tapped.current) return;
    if (played.current.has(`${focus.id}|${focus.answer}`)) return;
    void play.current(focus, !sim);
  }, [focus, voice.busy, sim]);

  // Danger beats everything, whichever case is open. It stays until the hospital has replied.
  const sos = cases.find((c) => c.kind === 'emergency' && needsHospital(c));
  const open = cases.filter((c) => c.status !== 'solved' && c.id !== focusId);

  // Holding the name for a second opens the presenter strip.
  const hold = useRef<ReturnType<typeof setTimeout>>();
  const holdProps = {
    onPointerDown: () => (hold.current = setTimeout(() => setSim((s) => !s), 900)),
    onPointerUp: () => clearTimeout(hold.current),
    onPointerLeave: () => clearTimeout(hold.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };

  const [tab, setTab] = useState<Tab>('home');
  const go = (t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };
  const showCase = (cid: string | null) => {
    setFocus(cid);
    setDirect(null);
    setNotHeard(false);
    go('home');
  };
  const day = useDay(state, patient, now);
  const panel = { w, voice, day, patient };

  const simBar = sim && (
    <div className="fam-sim">
      <p>Presenter: simulated speech</p>
      {(focus?.status === 'answered' ? (focus.check ? SIM[lang].reply : [w.t('yes'), w.t('no')]) : SIM[lang].problem).map((s) => (
        <button key={s} type="button" disabled={voice.busy} onClick={() => (focus?.status === 'answered' ? void voice.run(() => explain(focus, s)) : void speakProblem(s))}>
          “{s}”
        </button>
      ))}
    </div>
  );

  if (sos)
    return (
      <div className="fam">
        <div className="fam-sos" role="alert">
          <a href="tel:108">
            <strong>108</strong>
            <span>{w.t('call108')}</span>
          </a>
          <p>{sos.facts.bleeding_site ? w.line(SITE_BLEED[lang]) : w.line(sos.promise)}</p>
        </div>
      </div>
    );

  return (
    <div className="fam fam-app" lang={lang} data-tab={tab}>
      <div className="fam-stage">
        <header className="fam-top">
          <button type="button" className="fam-brand" {...holdProps} aria-label="SamjhaKya">
            Samjha<b>Kya</b>
          </button>
          {lang === 'hi' && (
            <button type="button" className="fam-chip" onClick={toggleScript} aria-label={script === 'dev' ? 'Roman letters' : 'देवनागरी में पढ़ें'}>
              {script === 'dev' ? 'Abc' : 'अ आ'}
            </button>
          )}
          <a className="fam-108" href="tel:108" aria-label="108">
            <Phone size={18} strokeWidth={2.5} aria-hidden /> 108
          </a>
        </header>

        {focus || direct ? (
          <div className="fam-sheet">
            {focus ? (
              <CaseView
                c={focus}
                w={w}
                now={now}
                voice={voice}
                notHeard={notHeard}
                onPlay={() => {
                  tapped.current = true;
                  void playAnswer(focus, !sim);
                }}
                onSpeak={() => {
                  tapped.current = true;
                  void voice.run(() => explain(focus));
                }}
                onSay={(s) => {
                  tapped.current = true;
                  void voice.run(() => explain(focus, s));
                }}
              />
            ) : (
              <section aria-live="polite">
                <p className="fam-quiet">{w.t('your_words')}</p>
                <p className="fam-said">“{direct!.said}”</p>
                <div className="fam-answer">
                  <p>{w.line(direct!.reply)}</p>
                </div>
              </section>
            )}
            <Trouble voice={voice} w={w} notHeard={false} />
            {!voice.busy && (
              <button type="button" className="fam-btn ghost" style={{ marginTop: '1rem' }} onClick={() => showCase(null)}>
                {w.t('another')}
              </button>
            )}
          </div>
        ) : (
          <section className="fam-ask">
            <p className="fam-hello">
              {w.t('namaste')}, {patient.caregiver}
              <span>{patient.name}, {w.t('day').toLowerCase()} {day.n} / 30</span>
            </p>
            <button type="button" className="fam-mic fam-orb" data-state={voice.state} onClick={() => (voice.busy ? voice.finish() : void speakProblem())} disabled={voice.state === 'thinking'} aria-label={w.t('press')}>
              <OrbSlot state={voice.state} tone="dark" className="absolute inset-0" />
              <span className="fam-orb-glyph">
                {voice.state === 'speaking' || voice.state === 'thinking' ? <span className="fam-bars" aria-hidden><i /><i /><i /><i /></span> : <MicGlyph />}
              </span>
            </button>
            <h1>{w.t('ask')}</h1>
            <p className="fam-hint" aria-live="polite">
              {voice.state === 'listening' ? voice.interim || w.t('listening') : voice.state === 'thinking' ? w.t('thinking') : voice.state === 'speaking' ? w.t('speaking') : w.t('press')}
            </p>
            <Trouble voice={voice} w={w} notHeard={notHeard} />
          </section>
        )}
      </div>

      <main className="fam-panel">
        <nav className="fam-tabs" aria-label="SamjhaKya">
          {TABS.map(({ id, icon: Icon, word }) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>
              <Icon size={24} aria-hidden />
              <span>{w.t(word)}</span>
            </button>
          ))}
        </nav>

        <div key={tab} className="fam-view">
          {tab === 'home' && (
            <>
              {open.length > 0 && (
                <section>
                  <h2>{w.t('open')}</h2>
                  <div className="fam-cases">
                    {open.map((c) => (
                      <button key={c.id} type="button" className="fam-case" onClick={() => showCase(c.id)}>
                        <b>{c.facts.source === 'medicine cabinet' ? c.facts.medicine : `“${c.said}”`}</b>
                        <span className="fam-steps" aria-hidden>
                          {[1, 2, 3, 4].map((i) => <i key={i} className={i <= (c.status === 'answered' ? 3 : c.status === 'taken' ? 2 : 1) ? 'on' : ''} />)}
                        </span>
                        <small>{w.owner(c.owner)}: {stepText(c, w)}</small>
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <PlanNotice state={state} patient={patient} voice={voice} />
              <DoseCard {...panel} />
              <div className="fam-duo">
                <VisitCard {...panel} onOpen={() => go('days')} />
                <button type="button" className="fam-tile papers" onClick={() => go('card')}>
                  <QrCode size={34} aria-hidden />
                  <b>{w.t('card')}</b>
                </button>
              </div>
              <RunsOutSoon patientId={patient.id} w={w} />
              <PeopleCard {...panel} />
            </>
          )}
          {tab === 'med' && (
            <>
              <MedicineDay {...panel} />
              <section className="fam-box">
                <h2>{w.t('cabinet')}</h2>
                <MedicineCabinet patientId={patient.id} w={w} sim={sim} say={(s) => voice.run(() => voice.say(s))} />
              </section>
            </>
          )}
          {tab === 'days' && <DaysPanel {...panel} />}
          {tab === 'card' && (
            <section className="fam-box">
              <h2>{w.t('card')}</h2>
              <EmergencyCardQr patientId={patient.id} w={w} />
            </section>
          )}
          <p className="fam-note fam-foot">Sample data for demonstration, not medical advice.</p>
        </div>
      </main>
      {simBar}
    </div>
  );
}

type Tab = 'home' | 'med' | 'days' | 'card';
const TABS = [
  { id: 'home', icon: House, word: 'tab_home' },
  { id: 'med', icon: Pill, word: 'tab_med' },
  { id: 'days', icon: CalendarDays, word: 'tab_days' },
  { id: 'card', icon: QrCode, word: 'tab_card' },
] as const;

type Voice = ReturnType<typeof useVoice>;

function Trouble({ voice, w, notHeard }: { voice: Voice; w: Words; notHeard: boolean }) {
  const text = voice.problem === 'mic' ? w.t('no_mic') : voice.problem === 'network' ? w.t('no_net') : notHeard ? w.t('not_heard') : '';
  return text ? (
    <p className="fam-err" role="status">
      {text}
    </p>
  ) : null;
}

const stepText = (c: CareCase, w: Words) =>
  c.status === 'answered' ? w.t('answered') : c.status === 'taken' ? w.t('looking') : c.status === 'reopened' ? w.t('will_call') : w.t('sent');

function CaseView({ c, w, now, voice, notHeard, onPlay, onSpeak, onSay }: { c: CareCase; w: Words; now: number; voice: Voice; notHeard: boolean; onPlay: () => void; onSpeak: () => void; onSay: (s: string) => void }) {
  const attempts = c.events.filter((e) => e.who === 'family' && e.verdict);
  const last = attempts.at(-1);
  const lastWords = c.events.filter((e) => e.who === 'family').at(-1)?.text ?? c.said;
  const steps = [w.t('sent'), `${w.owner(c.owner)}: ${w.t('looking').toLowerCase()}`, w.t('answered'), c.check || !c.answer ? w.t('understood') : w.t('solved')];
  const byPhone = c.facts.confirm_by === 'phone';

  // the points still missing from her last try, in her words
  const missing = useMemo(() => {
    if (!c.check || !last || last.verdict === 'understood') return [];
    const said = c.check.key_elements.filter((k) => !k.phrases.some((p) => last.text.toLowerCase().includes(p)));
    return (said.length ? said : c.check.key_elements).map((k) => w.point(k.name));
  }, [c.check, last, w]);

  if (c.status === 'solved')
    return (
      <section aria-live="polite">
        <div className="fam-solved">
          <h1>
            <Tick /> {w.t('solved')}
          </h1>
          <p className="fam-said">“{lastWords}”</p>
        </div>
        <Track steps={steps} done={4} solved />
      </section>
    );

  const mic = (
    <>
      <Mic small state={voice.state} label={w.t('speak')} onClick={() => (voice.busy ? voice.finish() : onSpeak())} />
      <p className="fam-hint" aria-live="polite">
        {voice.state === 'listening' ? voice.interim || w.t('listening') : voice.state === 'thinking' ? w.t('thinking') : voice.state === 'speaking' ? w.t('speaking') : w.t('speak')}
      </p>
    </>
  );

  if (c.status === 'answered' && !byPhone)
    return (
      <section>
        {!(last && last.verdict !== 'understood') ? (
          <>
            <p className="fam-quiet">{w.t('your_words')}</p>
            <p className="fam-said" style={{ fontSize: '1.3rem' }}>“{c.said}”</p>
          </>
        ) : (
          <div className="fam-again" role="status">
            <h2>{w.t('once_more')}</h2>
            <p style={{ margin: '.25rem 0 0' }}>“{last.text}”</p>
            <ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
        <div className="fam-answer">
          <span className="fam-quiet">{w.owner(c.owner)}{w.t('says').startsWith("'") || w.t('says').startsWith(' ') ? '' : ' '}{w.t('says')}</span>
          <p>{w.line(c.answer!)}</p>
          <button type="button" className="fam-link" disabled={voice.busy} onClick={onPlay}>
            {last ? w.t('again') : w.t('play')}
          </button>
        </div>
        <div className="fam-explain">
          <h2>{w.line(closingQuestion(c))}</h2>
          {c.check ? (
            mic
          ) : (
            <>
              <div className="fam-yesno">
                <button type="button" className="fam-btn" disabled={voice.busy} onClick={() => onSay(w.t('yes'))}>{w.t('yes')}</button>
                <button type="button" className="fam-btn ghost" disabled={voice.busy} onClick={() => onSay(w.t('no'))}>{w.t('no')}</button>
              </div>
              {mic}
            </>
          )}
        </div>
        {notHeard && <p className="fam-err" role="status">{w.t('not_heard')}</p>}
      </section>
    );

  // waiting for the hospital, or a person is about to phone
  const phone = byPhone || c.status === 'reopened';
  const left = Date.parse(c.due_at) - now;
  return (
    <section>
      <p className="fam-quiet">{w.t('your_words')}</p>
      <p className="fam-said">“{c.said}”</p>
      <p className="fam-who" aria-live="polite">
        {phone ? w.t('will_call') : w.owner(c.owner)}
        {!phone && left > 0 && <span>{w.within(left)}</span>}
      </p>
      <p style={{ fontSize: '1.25rem' }}>{w.line(byPhone ? closingQuestion(c) : c.status === 'reopened' ? c.events.at(-1)!.text : c.promise)}</p>
      {!phone && <Track steps={steps} done={1} now={c.status === 'taken' ? 1 : undefined} />}
      {voice.state === 'speaking' && <p className="fam-hint">{w.t('speaking')}</p>}
    </section>
  );
}

/** Like tracking a parcel: only what has really happened is ticked. */
function Track({ steps, done, now, solved = false }: { steps: string[]; done: number; now?: number; solved?: boolean }) {
  return (
    <ol className={`fam-track ${solved ? 'solved' : ''}`}>
      {steps.map((s, i) => {
        const cls = i < done ? 'done' : i === now ? 'now' : '';
        return (
          <li key={s} className={cls} aria-current={i === now ? 'step' : undefined}>
            <span className="fam-dot" aria-hidden>{i < done && <Tick small />}</span>
            <span>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Tick({ small = false }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={small ? 16 : 40} height={small ? 16 : 40} fill="none" stroke="currentColor" strokeWidth={small ? 4 : 3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4.5 12.5 10 18 19.5 7" />
    </svg>
  );
}

function Mic({ state, label, onClick, small = false }: { state: VoiceState; label: string; onClick: () => void; small?: boolean }) {
  return (
    <button type="button" className={`fam-mic ${small ? 'small' : ''}`} data-state={state} onClick={onClick} disabled={state === 'thinking'} aria-label={label}>
      {state === 'speaking' || state === 'thinking' ? (
        <span className="fam-bars" aria-hidden style={small ? { height: '2.25rem' } : undefined}><i /><i /><i /><i /></span>
      ) : (
        <MicGlyph />
      )}
    </button>
  );
}

function MicGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <rect x="8.75" y="2.75" width="6.5" height="11.5" rx="3.25" fill="currentColor" />
      <path d="M5 11.5a7 7 0 0 0 14 0M12 18.5v3" />
    </svg>
  );
}
