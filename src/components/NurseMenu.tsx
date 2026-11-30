// Nurse-only PIN gate on the family screens. Exit and demo autopilot live behind it.
import { useState } from 'react';
import { api } from '../api';
import { SCENARIOS, type ScenarioId } from '../speech/demoSpeech';

export function NurseMenu({
  onExit,
  onDemo,
  onClose,
}: {
  onExit: () => void;
  onDemo: (id: ScenarioId) => void;
  onClose: () => void;
}) {
  const [pin, setPin] = useState('');
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState(false);

  const press = async (d: string) => {
    setErr(false);
    const next = (pin + d).slice(0, 8);
    setPin(next);
    if (next.length >= 4) {
      const good = await api.checkPin(next).catch(() => false);
      if (good) setOk(true);
      else if (next.length >= 4) {
        setErr(true);
        setPin('');
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/45 backdrop-blur-sm animate-backdrop grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Nurse menu">
      <div className="liquid-modal rounded-[24px] w-full max-w-sm p-5 text-slate-900 animate-modal">
        {!ok ? (
          <>
            <h2 className="text-lg font-bold">Nurse PIN</h2>
            <p className="text-sm text-slate-500">Enter the 4-digit PIN to leave family mode.</p>
            <div className="flex justify-center gap-3 my-4" aria-live="polite">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-slate-900' : 'bg-slate-200'}`} />
              ))}
            </div>
            {err && <p className="text-center text-rose-600 text-sm font-semibold mb-2">Wrong PIN</p>}
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d) =>
                d === '' ? (
                  <span key="blank" />
                ) : (
                  <button
                    key={d}
                    className="btn-secondary text-xl h-14"
                    onClick={() => (d === '⌫' ? setPin(pin.slice(0, -1)) : press(d))}
                    aria-label={d === '⌫' ? 'Delete' : d}
                  >
                    {d}
                  </button>
                ),
              )}
            </div>
            <button className="btn-secondary w-full mt-3" onClick={onClose}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <h2 className="text-lg font-bold mb-3">Nurse menu</h2>
            <button className="btn-primary w-full mb-4" onClick={onExit}>
              Exit to nurse dashboard
            </button>
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Demo scenario (scripted voice)</h3>
            <div className="space-y-2">
              {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => (
                <button key={id} className="btn-secondary w-full !justify-start text-left !py-2 h-auto" onClick={() => onDemo(id)}>
                  <span className="grid place-items-center h-8 w-8 rounded-lg bg-slate-900 text-white font-black shrink-0">{id}</span>
                  <span>
                    <span className="block font-bold text-slate-900">{SCENARIOS[id].title}</span>
                    <span className="block text-xs font-normal text-slate-500">{SCENARIOS[id].description}</span>
                  </span>
                </button>
              ))}
            </div>
            <button className="btn-secondary w-full mt-4" onClick={onClose}>
              Back to family mode
            </button>
          </>
        )}
      </div>
    </div>
  );
}
