// Nurse-side voice dictation: speak discharge orders instead of typing them.
// Uses the browser's speech recognition (en-IN by default: drug names and doses are dictated
// in English on Indian wards). Each finished phrase becomes one line of text.
import { useEffect, useRef, useState } from 'react';
import { tidyDictation } from '../shared/dictation';

const SR: any = typeof window !== 'undefined' ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;

export function DictateButton({
  onText,
  lang = 'en-IN',
  className = '',
  label = 'Dictate orders',
  variant = 'primary',
  title = 'Speak the discharge orders, one per sentence. Say “next line” to start a new one.',
}: {
  /** called with each finished line of dictated text */
  onText: (line: string) => void;
  lang?: string;
  className?: string;
  label?: string;
  /** secondary when another button on the screen is the main action */
  variant?: 'primary' | 'secondary';
  title?: string;
}) {
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState('');
  const [err, setErr] = useState('');
  const recRef = useRef<any>(null);
  const wantRef = useRef(false);

  useEffect(() => () => {
    wantRef.current = false;
    recRef.current?.abort?.();
  }, []);

  if (!SR) return null;

  const start = () => {
    setErr('');
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e: any) => {
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const line = tidyDictation(r[0].transcript);
          if (line) onText(line);
        } else partial += r[0].transcript;
      }
      setInterim(partial);
    };
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setErr('Microphone blocked: allow it in the address bar.');
        wantRef.current = false;
      } else if (e.error === 'network') {
        setErr('Speech service unreachable (needs internet).');
        wantRef.current = false;
      }
    };
    rec.onend = () => {
      // Chrome stops after a pause; keep dictating until the nurse presses Stop.
      if (wantRef.current) {
        try {
          rec.start();
          return;
        } catch {
          /* fall through */
        }
      }
      setOn(false);
      setInterim('');
    };
    recRef.current = rec;
    wantRef.current = true;
    try {
      rec.start();
      setOn(true);
    } catch {
      setErr('Could not start the microphone.');
    }
  };

  const stop = () => {
    wantRef.current = false;
    recRef.current?.stop?.();
  };

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        onClick={on ? stop : start}
        className={`${on ? 'btn-danger' : variant === 'primary' ? 'btn-primary' : 'btn-secondary'} !min-h-[38px] text-xs`}
        aria-pressed={on}
        title={title}
      >
        <span className={`h-2 w-2 rounded-full ${on ? 'bg-white animate-pulse' : variant === 'primary' ? 'bg-white/80' : 'bg-med-600'}`} aria-hidden />
        {on ? 'Stop dictating' : label}
      </button>
      {on && <span className="text-xs text-ink-500 italic max-w-xs truncate">{interim || 'Listening… speak one order at a time'}</span>}
      {err && <span className="text-xs text-ember-700 font-semibold">{err}</span>}
    </span>
  );
}
