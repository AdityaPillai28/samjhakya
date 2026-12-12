// /circle/:id — for the son or daughter in another city. One screen, one thing to do.
import { Wordmark } from '../components/common';
import { useParams } from 'react-router-dom';
import { useStore } from '../api';
import { digestFor } from '../features/care/FamilyCircle';
import '../features/care/family.css';
import { useCare } from '../features/care/hooks';

const OWNER: Record<string, string> = { doctor: 'heart doctor', nurse: 'nurse', pharmacist: 'pharmacist', opd_desk: 'OPD desk', asha: 'ASHA worker', family: 'family' };

export default function CirclePage() {
  const { id = '' } = useParams();
  const { state } = useStore();
  const { care, error } = useCare(id);
  const patient = state?.patients.find((p) => p.id === id);
  if (!state || !patient || !care)
    return (
      <div className="fam"><div className="fam-col" style={{ paddingTop: '30vh', textAlign: 'center' }}>{error || (state && !patient ? 'This link is not valid.' : '…')}</div></div>
    );
  const d = digestFor(state, patient, care);
  const you = care.circle.find((m) => m.role === 'decides');
  const first = patient.name.split(' ')[0];
  // No medicine, illness or hospital in the message: WhatsApp groups are bigger than families.
  const message = `${first}: ${d.solved.length} problem${d.solved.length === 1 ? '' : 's'} solved today, ${d.open.length} still open. Details: ${location.origin}/circle/${id}`;

  return (
    <div className="fam">
      <div className="fam-col">
        <header className="fam-top"><span className="fam-brand"><Wordmark size="sm" /></span></header>
        <p className="fam-quiet" style={{ margin: 0 }}>{you ? `${you.name}, for ${first}` : `For ${first}'s family`}</p>
        <h1 style={{ fontSize: '2.1rem', lineHeight: 1.25, margin: '.25rem 0 .35rem' }}>{d.action.title}</h1>
        <p style={{ fontSize: '1.25rem', margin: '0 0 1.25rem' }}>{d.action.why}</p>

        {d.solved.map((c) => (
          <div key={c.id} className="fam-solved" style={{ padding: '1.2rem 1.25rem' }}>
            <b>Solved today: {c.title}</b>
            <p className="fam-said" style={{ fontSize: '1.3rem', margin: '.5rem 0 0' }}>“{c.events.filter((e) => e.who === 'family').at(-1)?.text}”</p>
          </div>
        ))}

        <section className="fam-sec">
          <h2>{d.open.length ? 'Still open' : 'Nothing is open'}</h2>
          {d.open.map((c) => (
            <div key={c.id} className="fam-row">
              <span>
                <b>{c.title}</b>
                <small>{c.status === 'answered' ? 'Answered. The family still has to explain it back.' : `With the ${OWNER[c.owner]}`}</small>
              </span>
            </div>
          ))}
        </section>

        <section className="fam-sec">
          <h2>Medicines</h2>
          <div className="fam-row"><span><b>{d.asked ? `${d.given} of ${d.asked} checked doses given today` : 'No dose has been checked today'}</b></span></div>
          {care.cabinet.runs_out.map((r) => (
            <div key={r.instruction_id} className="fam-row">
              <span><b>{r.medicine}</b><small>{r.tablets_left} tablets at home</small></span>
              <span className={`fam-tag ${r.days_left <= 3 ? 'warn' : ''}`}>{r.days_left} days</span>
            </div>
          ))}
        </section>

        <section className="fam-sec">
          <a className="fam-btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
          <p className="fam-note">You choose who gets it. The message has no medical details.</p>
          <p className="fam-note">Sample data for demonstration, not medical advice.</p>
        </section>
      </div>
    </div>
  );
}
