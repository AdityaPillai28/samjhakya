// 4-digit nurse PIN pad. A correct PIN signs this tab in as nurse (server-issued token).
import { useState } from 'react';
import { api } from '../api';

export function PinPad({ onSuccess, onCancel, hint }: { onSuccess: () => void; onCancel?: () => void; hint?: string }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const press = async (d: string) => {
    if (busy) return;
    setErr(null);
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    setBusy(true);
    try {
      if (await api.checkPin(next)) onSuccess();
      else {
        setErr('Wrong PIN');
        setPin('');
      }
    } catch (e) {
      setErr((e as Error).message || 'Could not reach the server');
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h2 className="font-display text-2xl">Nurse PIN</h2>
      <p className="text-sm text-slate-500">{hint ?? 'Enter the 4-digit PIN.'}</p>
      <div className="flex justify-center gap-3 my-4" aria-live="polite">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-slate-900' : 'bg-slate-200'}`} />
        ))}
      </div>
      {err && <p className="text-center text-rose-600 text-sm font-semibold mb-2">{err}</p>}
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d) =>
          d === '' ? (
            <span key="blank" />
          ) : (
            <button
              key={d}
              className="btn-secondary !text-xl h-14 font-display"
              disabled={busy}
              onClick={() => (d === '⌫' ? setPin(pin.slice(0, -1)) : press(d))}
              aria-label={d === '⌫' ? 'Delete' : d}
            >
              {d}
            </button>
          ),
        )}
      </div>
      {onCancel && (
        <button className="btn-secondary w-full mt-3" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}
