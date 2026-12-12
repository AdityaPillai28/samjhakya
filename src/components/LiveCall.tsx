// A real phone call, live on the nurse's screen: who is being called, what the app just asked,
// what the family said back and how it was graded. Fed by the server's `event: ivr` stream.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useStore } from '../api';
import { PhoneIcon } from './Icons';
import { VerdictPill } from './common';
import type { LiveCallView, Patient, SessionKind } from '../shared/types';

const STATUS_LABEL: Record<LiveCallView['status'], string> = {
  queued: 'Dialling…',
  ringing: 'Ringing…',
  in_progress: 'On the call',
  completed: 'Call finished',
  red_flag: 'Emergency: told to call 108',
  failed: 'Call failed',
};

const isLive = (c: LiveCallView) => c.status === 'queued' || c.status === 'ringing' || c.status === 'in_progress';

/** The call to show: a live one if any, else the most recent one from the last 10 minutes. */
export function pickCall(calls: LiveCallView[], patientId?: string): LiveCallView | undefined {
  const mine = patientId ? calls.filter((c) => c.patientId === patientId) : calls;
  return mine.find(isLive) ?? mine.find((c) => Date.now() - Date.parse(c.updatedAt) < 10 * 60_000);
}

export function LiveCallCard({ call, patient, compact = false }: { call: LiveCallView; patient?: Patient; compact?: boolean }) {
  const live = isLive(call);
  const danger = call.status === 'red_flag' || call.status === 'failed';
  const logRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [call.log.length]);

  return (
    <section
      className={`card overflow-hidden border-2 ${danger ? 'border-ember-600' : live ? 'border-med-400' : 'border-paper-300'}`}
      aria-live="polite"
      aria-label="Live phone call"
    >
      <header className={`flex flex-wrap items-center gap-3 px-5 py-3 ${danger ? 'bg-ember-50' : live ? 'bg-med-50' : 'bg-paper-50'}`}>
        <span className={`relative grid place-items-center h-9 w-9 rounded-full ${danger ? 'bg-ember-600' : 'bg-med-600'} text-white`}>
          <PhoneIcon width={16} height={16} />
          {live && <span className="absolute inset-0 rounded-full animate-ping bg-med-400/40" aria-hidden />}
        </span>
        <div className="mr-auto min-w-0">
          <p className={`text-sm font-bold ${danger ? 'text-ember-700' : 'text-ink'}`}>
            {STATUS_LABEL[call.status]} · {call.to}
          </p>
          <p className="text-xs text-ink-500">
            Real phone call · {call.kind === 'day3' ? 'follow-up check' : 'teach-back'}
            {patient && (
              <>
                {' · '}
                <Link className="font-semibold text-med-700 hover:underline" to={`/patient/${patient.id}`}>
                  {patient.name}
                </Link>
              </>
            )}
          </p>
        </div>
        {live && <span className="tag bg-med-600 text-white animate-pulse">LIVE</span>}
      </header>
      <ol ref={logRef} className={`px-5 py-3 space-y-2 overflow-y-auto ${compact ? 'max-h-48' : 'max-h-80'}`}>
        {call.log.length === 0 && <li className="text-sm text-ink-400">Waiting for the phone network…</li>}
        {call.log.map((e, i) => (
          <li key={i} className={`flex gap-2 text-sm ${e.who === 'family' ? 'justify-end' : ''}`}>
            {e.who === 'system' ? (
              <span className={`text-xs font-semibold ${/RED FLAG|alerted|failed|refused/i.test(e.text) ? 'text-ember-700' : 'text-ink-400'} flex items-center gap-2`}>
                {e.verdict && <VerdictPill verdict={e.verdict} />}
                {e.text}
              </span>
            ) : (
              <span
                className={`rounded-2xl px-3 py-1.5 max-w-[85%] ${
                  e.who === 'family' ? 'bg-ink text-white rounded-br-sm' : 'bg-paper-200 text-ink-700 rounded-bl-sm'
                }`}
              >
                <span className="block text-[10px] font-bold uppercase tracking-wider opacity-60">{e.who === 'family' ? 'Family said' : 'SamjhaKya'}</span>
                {e.text}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Live call strip for a patient chart or the worklist. Renders nothing when there is no recent call. */
export function LiveCallSlot({ patientId }: { patientId?: string }) {
  const { calls, state } = useStore();
  const call = pickCall(calls, patientId);
  if (!call) return null;
  return (
    <div className="mt-4">
      <LiveCallCard call={call} patient={patientId ? undefined : state?.patients.find((p) => p.id === call.patientId)} compact={!patientId} />
    </div>
  );
}

/** "Call a phone": dial the family (or a judge's phone on stage) for a bedside teach-back or a follow-up check. */
export function CallPhoneModal({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const { ivrEnabled } = useStore();
  const [to, setTo] = useState(patient.phone);
  const [kind, setKind] = useState<SessionKind>('discharge');
  const [consent, setConsent] = useState(!!patient.consent?.granted);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [simulated, setSimulated] = useState<string | null>(null);
  const needsConsent = !patient.consent?.granted;

  const call = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (ivrEnabled && needsConsent && !consent) return setErr('Tick the consent box: the person must agree to the call out loud first.');
    setBusy(true);
    try {
      const res = await api.startIvrCall(patient.id, { to: to.trim(), kind, consentAttested: needsConsent && consent });
      if (res.mode === 'simulated') setSimulated(res.callUrl ?? null);
      else onClose();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm animate-backdrop flex p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Call a phone">
      <form className="liquid-modal rounded-[24px] w-full max-w-md p-6 space-y-4 m-auto animate-modal" onSubmit={call}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900">Call a phone</h2>
          <button type="button" className="text-slate-400 hover:text-slate-800 font-bold px-2" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {!ivrEnabled && (
          <p className="rounded-lg bg-paper-100 border border-paper-300 px-3 py-2 text-xs text-ink-500">
            Phone calls are off: set <code>TWILIO_*</code> and <code>PUBLIC_BASE_URL</code> (run <code>npm run ivr:check</code>). Until then this opens
            the same conversation in the browser.
          </p>
        )}
        <label className="block text-sm font-semibold text-slate-700">
          Phone number
          <input
            className="mt-1 w-full glass-input px-3 py-2 font-mono text-lg"
            inputMode="tel"
            autoFocus
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="+91 98765 43210"
          />
          <span className="block mt-1 text-xs font-normal text-ink-400">The family's number, or anyone's: it is masked on screen.</span>
        </label>
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="text-sm font-semibold text-slate-700 mb-1">Conversation</legend>
          {(
            [
              ['discharge', 'Teach-back', 'Explain the plan back'],
              ['day3', 'Follow-up', 'Home check with red flags'],
            ] as const
          ).map(([k, label, sub]) => (
            <label
              key={k}
              className={`cursor-pointer rounded-xl border-2 px-3 py-2 ${kind === k ? 'border-med-600 bg-med-50' : 'border-paper-300 bg-white'}`}
            >
              <input type="radio" name="kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />
              <span className="block text-sm font-bold text-ink">{label}</span>
              <span className="block text-xs text-ink-500">{sub}</span>
            </label>
          ))}
        </fieldset>
        {needsConsent && (
          <label className="flex items-start gap-2 text-sm text-ink-700">
            <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              The person I am calling agreed out loud to this call. <span className="text-ink-400">(Recorded as nurse-confirmed consent, DPDP Act 2023.)</span>
            </span>
          </label>
        )}
        {err && <p className="text-sm text-ember-700 font-semibold">{err}</p>}
        {simulated ? (
          <Link to={simulated} className="btn-primary w-full justify-center">
            Open the call in the browser
          </Link>
        ) : (
          <button type="submit" className="btn-primary w-full justify-center" disabled={busy}>
            <PhoneIcon width={15} height={15} />
            <span>{busy ? 'Dialling…' : ivrEnabled ? 'Call now' : 'Continue'}</span>
          </button>
        )}
      </form>
    </div>
  );
}
