// Nurse-only PIN gate on the family screens. Exit and demo autopilot live behind it.
import { useState } from 'react';
import { PinPad } from './PinPad';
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
  const [ok, setOk] = useState(false);

  return (
    <div className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm animate-backdrop grid place-items-center p-4" role="dialog" aria-modal="true" aria-label="Nurse menu">
      <div className="liquid-modal rounded-[24px] w-full max-w-sm p-5 text-slate-900 animate-modal">
        {!ok ? (
          <PinPad autoEnter hint="Enter the 4-digit PIN to leave family mode." onSuccess={() => setOk(true)} onCancel={onClose} />
        ) : (
          <>
            <h2 className="font-display text-2xl mb-4">Nurse menu</h2>
            <button className="btn-primary w-full mb-4" onClick={onExit}>
              Exit to nurse dashboard
            </button>
            <h3 className="eyebrow mb-2">Demo scenario · scripted voice</h3>
            <div className="space-y-2">
              {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => (
                <button key={id} className="btn-secondary w-full !justify-start text-left !py-2 h-auto" onClick={() => onDemo(id)}>
                  <span className="grid place-items-center h-8 w-8 rounded-full bg-ink text-paper font-display text-base shrink-0">{id}</span>
                  <span>
                    <span className="block font-medium text-ink">{SCENARIOS[id].title}</span>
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
