// Every strip in the house, checked against the plan. Photo in, plain verdict out; no typing.
import { useRef, useState } from 'react';
import type { StripStatus, StripView } from '../../shared/care/types';
import { imageToCanvas, loadImage, ocr } from '../../pill/capture';
import './family.css';
import { careApi, useCare } from './hooks';
import { words, type Words, type TEXT } from './text';

const REASON: Partial<Record<StripStatus, keyof typeof TEXT>> = { duplicate: 'twice', wrong_strength: 'other_strength', not_on_plan: 'not_in_plan', on_plan: 'same_medicine' };

/** Presenter samples: drawn as a picture and sent through the real reader, so the verdict is real. */
const SAMPLES = ['DEPLATT 75|Clopidogrel Tablets IP|75 mg', 'ECOSPRIN-AV 75|Aspirin 75 mg|Atorvastatin 40 mg', 'ATORVA 40|Atorvastatin Tablets IP|40 mg'];

function drawSample(text: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 420;
  const g = c.getContext('2d')!;
  g.fillStyle = '#eef1f3';
  g.fillRect(0, 0, 900, 420);
  g.fillStyle = '#111';
  text.split('|').forEach((line, i) => {
    g.font = `${i === 0 ? 'bold 92' : '52'}px Arial`;
    g.fillText(line, 50, 130 + i * 110);
  });
  return c;
}

export function MedicineCabinet({ patientId, w = words('en', 'roman'), sim = false, say }: { patientId: string; w?: Words; sim?: boolean; say?: (s: string) => void }) {
  const { care, error, refresh } = useCare(patientId);
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<{ id: string; strip: StripView } | null>(null);
  const [count, setCount] = useState(10);
  const [reading, setReading] = useState(false);
  const [err, setErr] = useState('');

  const read = async (canvas: HTMLCanvasElement) => {
    setErr('');
    setDraft(null);
    setReading(true);
    try {
      const image = canvas.toDataURL('image/jpeg', 0.85);
      // With a vision model the server reads the photo; without one the phone's own OCR does.
      const health = (await (await fetch('/api/health')).json()) as { pillReader?: string };
      let r = await careApi.readStrip(patientId, image, health.pillReader === 'vision' ? '' : await ocr(canvas));
      if (r.strip.status === 'unreadable' && health.pillReader === 'vision') r = await careApi.readStrip(patientId, image, await ocr(canvas));
      if (r.strip.status === 'unreadable') setErr(w.t('unreadable'));
      else {
        setCount(10);
        setDraft({ id: r.draft_id, strip: r.strip });
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setReading(false);
    }
  };

  const onFile = async (f?: File) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      await read(imageToCanvas(await loadImage(url)));
    } catch {
      setErr(w.t('unreadable'));
    } finally {
      URL.revokeObjectURL(url);
      if (input.current) input.current.value = '';
    }
  };

  const add = async () => {
    if (!draft) return;
    try {
      const r = await careApi.addStrip(patientId, draft.id, count);
      setDraft(null);
      say?.(r.case ? r.case.promise : 'Haan, yahi sahi goli hai.');
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (!care) return <p className="fam-note">{error || '…'}</p>;
  const { strips, missing } = care.cabinet;

  return (
    <div style={{ paddingBottom: '1.25rem' }}>
      {strips.length === 0 && !draft && <p className="fam-quiet">{w.t('empty_cabinet')}</p>}
      {strips.map((s) => (
        <div key={s.id} className="fam-row">
          <span>
            <b>{s.brand}{s.strengths.length ? ` ${s.strengths.join('/')} mg` : ''}</b>
            <small>{verdict(s, w)}</small>
            <button type="button" className="fam-link" style={{ minHeight: '2.75rem', fontSize: '1.0625rem' }} onClick={() => void careApi.removeStrip(patientId, s.id).then(refresh)} aria-label={`${w.t('remove')}: ${s.brand}`}>
              {w.t('remove')}
            </button>
          </span>
          <span className={`fam-tag ${s.status === 'on_plan' ? 'ok' : 'warn'}`}>{s.status === 'on_plan' ? w.t('right_strip') : w.t('ask_pharmacist')}</span>
        </div>
      ))}
      {strips.length > 0 &&
        missing.map((m) => (
          <div key={m.instruction_id} className="fam-row">
            <span>
              <b>{m.medicine}</b>
              <small>{w.t('not_home')}</small>
            </span>
          </div>
        ))}

      {draft && (
        <div className="fam-answer" role="status">
          <span className="fam-quiet">{draft.strip.status === 'on_plan' ? w.t('right_strip') : w.t('ask_pharmacist')}</span>
          <p>{draft.strip.brand}{draft.strip.strengths.length ? ` ${draft.strip.strengths.join('/')} mg` : ''}</p>
          <span>{verdict(draft.strip, w)}</span>
          <p style={{ marginTop: '1.1rem' }}>{w.t('how_many')}</p>
          <div className="fam-step">
            <button type="button" onClick={() => setCount((n) => Math.max(1, n - 1))} aria-label="-1">−</button>
            <output aria-live="polite">{count}</output>
            <button type="button" onClick={() => setCount((n) => Math.min(400, n + 1))} aria-label="+1">+</button>
          </div>
          <div className="fam-yesno" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: '.9rem' }}>
            {[3, 10, 15, 30].map((n) => (
              <button key={n} type="button" className="fam-btn ghost" onClick={() => setCount(n)} aria-pressed={count === n}>{n}</button>
            ))}
          </div>
          <button type="button" className="fam-btn" onClick={() => void add()}>{w.t('add')}</button>
          <button type="button" className="fam-link" onClick={() => setDraft(null)}>{w.t('cancel')}</button>
        </div>
      )}

      {err && <p className="fam-err" role="status">{err}</p>}
      {!draft && (
        <button type="button" className="fam-btn" style={{ marginTop: '1rem' }} disabled={reading} onClick={() => input.current?.click()}>
          {reading ? w.t('reading') : w.t('photo')}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      {sim && !draft && (
        <div style={{ marginTop: '.75rem', display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
          {SAMPLES.map((s) => (
            <button key={s} type="button" className="fam-chip" style={{ margin: 0 }} disabled={reading} onClick={() => void read(drawSample(s))}>
              simulated: {s.split('|')[0]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function verdict(s: StripView, w: Words): string {
  const why = REASON[s.status];
  const extra = s.status === 'duplicate' && s.overlap ? `: ${s.overlap.join(', ')}` : s.status === 'on_plan' ? `: ${s.generics[0]}` : '';
  return why ? `${w.t(why)}${extra}` : w.t('unreadable');
}

/** Only what runs out within a week; says nothing when there is nothing to say. */
export function RunsOutSoon({ patientId, w = words('en', 'roman') }: { patientId: string; w?: Words }) {
  const { care } = useCare(patientId);
  const soon = care?.cabinet.runs_out.filter((r) => r.days_left <= 7) ?? [];
  return (
    <>
      {soon.map((r) => (
        <div key={r.instruction_id} className="fam-row">
          <span>
            <b>{r.medicine}</b>
            <small>{r.days_left} {w.t('days_left')}</small>
          </span>
          <span className={`fam-tag ${r.days_left <= 3 ? 'warn' : ''}`}>{r.tablets_left} {w.t('tablets')}</span>
        </div>
      ))}
    </>
  );
}
