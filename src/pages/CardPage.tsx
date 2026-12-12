// /card/:token — for a dentist, a village doctor or an ambulance crew. No login, no app.
// It says the one thing they must know, and gives them a way to ask the cardiologist instead of guessing.
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import '../features/care/family.css';
import { careApi } from '../features/care/hooks';
import type { CardReason, PublicCard } from '../shared/care/types';
import type { Lang } from '../shared/types';

const REASONS: [CardReason, string][] = [
  ['tooth', 'Tooth extraction or dental work'],
  ['surgery', 'Operation or procedure'],
  ['bleeding', 'The patient is bleeding'],
  ['other', 'Another reason'],
];
const STOP_LOCAL: Record<Lang, string> = {
  hi: 'इलाज करने वाले हार्ट डॉक्टर से पूछे बिना ये दवाइयाँ बंद न करें।',
  kn: 'ಚಿಕಿತ್ಸೆ ನೀಡುತ್ತಿರುವ ಹೃದಯದ ಡಾಕ್ಟರ್ ಅವರನ್ನು ಕೇಳದೆ ಈ ಔಷಧಿಗಳನ್ನು ನಿಲ್ಲಿಸಬೇಡಿ.',
  en: '',
};
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

export default function CardPage() {
  const { token = '' } = useParams();
  const [card, setCard] = useState<PublicCard | null>(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'closed' | 'medicine' | 'reason'>('closed');
  const [med, setMed] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => careApi.card(token).then(setCard).catch((e) => setError((e as Error).message)), [token]);
  useEffect(() => void load(), [load]);
  // While a request is out, keep looking for the cardiologist's reply.
  const waiting = !!card?.request && card.request.status !== 'answered' && card.request.reason !== 'bleeding';
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [waiting, load]);

  const send = async (reason: CardReason) => {
    setBusy(true);
    setError('');
    try {
      setCard(await careApi.requestChange(token, reason, med));
      setStep('closed');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!card) return <div className="fam"><main className="dcard"><p style={{ paddingTop: '25vh', fontSize: '1.3rem' }}>{error || 'Opening the card…'}</p></main></div>;
  const f = card.facts;
  const none = <span className="fam-quiet">not recorded</span>;
  const r = card.request;

  return (
    <div className="fam">
      <main className="dcard">
        <p className="fam-quiet" style={{ margin: 0 }}>Doctor card, from the patient's family</p>
        <h2 style={{ fontSize: '2rem', lineHeight: 1.2 }}>{card.name}, {card.age}</h2>
        <p style={{ fontSize: '1.3rem', margin: '.25rem 0 0', fontWeight: 600 }}>
          {f.event ?? card.condition}
          {f.event_date && <> {day(f.event_date)}.</>}
        </p>

        {card.thinners.length > 0 && (
          <section className="dcard-stop">
            <h1>Do not stop without the treating cardiologist</h1>
            <ul>{card.thinners.map((t) => <li key={t.instruction_id}>{t.medicine}<small>{t.rule}</small></li>)}</ul>
            {STOP_LOCAL[card.language] && <p lang={card.language} style={{ margin: '1rem 0 0' }}>{STOP_LOCAL[card.language]}</p>}
          </section>
        )}

        {r && (
          <section className="fam-answer" aria-live="polite">
            {r.reason === 'bleeding' ? (
              <>
                <b>If bleeding is heavy or does not stop: emergency care now. Call 108.</b>
                <p>Press firmly on the wound. The treating team has been told.</p>
              </>
            ) : r.status === 'answered' ? (
              <>
                <span className="fam-quiet">Reply from the treating team about {r.medicine}</span>
                <p>{r.answer}</p>
              </>
            ) : (
              <>
                <b>{r.status === 'seen' ? 'The treating team is looking at it.' : 'Sent to the treating team.'}</b>
                <p>Please wait for their reply before changing {r.medicine}.</p>
                <span className="fam-note">The reply will appear here.</span>
              </>
            )}
          </section>
        )}

        <section className="no-print">
          {step === 'closed' && (
            <button type="button" className={`fam-btn ${r ? 'ghost' : ''}`} onClick={() => setStep('medicine')}>I need to change or stop a medicine</button>
          )}
          {step === 'medicine' && (
            <div className="dcard-opt">
              <h2>Which medicine?</h2>
              {card.thinners.map((t) => (
                <button key={t.instruction_id} type="button" className="fam-btn ghost" onClick={() => { setMed(t.instruction_id); setStep('reason'); }}>{t.medicine}</button>
              ))}
            </div>
          )}
          {step === 'reason' && (
            <div className="dcard-opt">
              <h2>Why?</h2>
              {REASONS.map(([k, label]) => <button key={k} type="button" className="fam-btn ghost" disabled={busy} onClick={() => void send(k)}>{label}</button>)}
            </div>
          )}
          {step !== 'closed' && <button type="button" className="fam-link" onClick={() => setStep('closed')}>Cancel</button>}
          {error && <p className="fam-err" role="status">{error}</p>}
        </section>

        <dl>
          <dt>Allergies</dt><dd>{f.allergies ?? none}</dd>
          <dt>Other medicines</dt><dd>{card.others.join(', ') || none}</dd>
          <dt>Treating doctor</dt><dd>{f.treating_doctor ?? none}</dd>
          <dt>Hospital</dt><dd>{f.hospital_contact ?? none}</dd>
          <dt>At home</dt><dd>{card.caregiver}</dd>
        </dl>
        <button type="button" className="fam-link no-print" onClick={() => window.print()}>Print this card</button>
        <p className="fam-note">Sample data for demonstration, not medical advice.</p>
      </main>
    </div>
  );
}
