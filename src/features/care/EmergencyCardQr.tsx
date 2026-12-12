// The QR code for the fridge door. A signed-in nurse also gets the controls: fill in facts, switch off, reissue.
import { useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useNurseSignedIn } from '../../api';
import type { CardFacts } from '../../shared/care/types';
import './family.css';
import { careApi, useCare } from './hooks';
import { words, type Words } from './text';

export function Qr({ text, size = 220 }: { text: string; size?: number }) {
  const { n, d } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { n, d };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${n + 8} ${n + 8}`} width={size} height={size} role="img" aria-label="QR code for the doctor card" shapeRendering="crispEdges" style={{ maxWidth: '100%', height: 'auto', display: 'block' }}>
      <rect width={n + 8} height={n + 8} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

const FACTS: [keyof CardFacts, string, string][] = [
  ['event', 'What happened', 'text'],
  ['event_date', 'Date', 'date'],
  ['allergies', 'Allergies', 'text'],
  ['treating_doctor', 'Treating doctor', 'text'],
  ['hospital_contact', 'Hospital contact', 'text'],
];

export function EmergencyCardQr({ patientId, w = words('en', 'roman') }: { patientId: string; w?: Words }) {
  const { care, error, refresh } = useCare(patientId);
  const nurse = useNurseSignedIn();
  const [edit, setEdit] = useState<CardFacts | null>(null);
  const [err, setErr] = useState('');
  if (!care) return <p className="fam-note">{error || '…'}</p>;
  const url = care.card_token ? `${location.origin}/card/${care.card_token}` : '';
  const update = (b: Parameters<typeof careApi.updateCard>[1]) =>
    careApi
      .updateCard(patientId, b)
      .then(() => {
        setEdit(null);
        setErr('');
        return refresh();
      })
      .catch((e) => setErr((e as Error).message));

  return (
    <div style={{ paddingBottom: '1.25rem' }}>
      <p className="fam-quiet" style={{ marginTop: 0 }}>{w.t('card_help')}</p>
      {url ? (
        <>
          <a href={url} style={{ display: 'inline-block', border: '1px solid var(--line, #dfe6ed)', borderRadius: '1rem', overflow: 'hidden' }} aria-label={w.t('open_card')}>
            <Qr text={url} />
          </a>
          <div><a className="fam-link" href={url}>{w.t('open_card')}</a></div>
        </>
      ) : (
        <p>This card is switched off.</p>
      )}
      {nurse && (
        <div className="fam-note">
          <p>Nurse only</p>
          {edit ? (
            <form onSubmit={(e) => { e.preventDefault(); void update({ facts: edit }); }} style={{ display: 'grid', gap: '.6rem' }}>
              {FACTS.map(([k, label, type]) => (
                <label key={k}>
                  {label}
                  <input type={type} value={edit[k] ?? ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value || null })} placeholder="not recorded" style={{ display: 'block', width: '100%', minHeight: '2.9rem', border: '1px solid var(--line, #dfe6ed)', borderRadius: '.6rem', padding: '0 .7rem', background: '#fff' }} />
                </label>
              ))}
              <button className="fam-btn">Save card</button>
            </form>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 1.25rem' }}>
              <button type="button" className="fam-link" onClick={() => setEdit(care.card_facts)}>Edit facts</button>
              <button type="button" className="fam-link" onClick={() => void update({ enabled: !care.card_enabled })}>{care.card_enabled ? 'Switch off' : 'Switch on'}</button>
              <button type="button" className="fam-link" onClick={() => confirm('The old QR code will stop working. Issue a new one?') && void update({ rotate: true })}>New QR code</button>
            </div>
          )}
        </div>
      )}
      {err && <p className="fam-err">{err}</p>}
    </div>
  );
}
