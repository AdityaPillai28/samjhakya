// Demo autopilot: real TTS, but listen() plays back scripted transcripts word by word.
// The transcripts go through the SAME engine, grading, alerts and TTS as a real voice.
// This is NOT a typing box — families never see it; it is reached only via the Nurse PIN menu.
import { ReplayRequest, StopRequest } from '../shared/engine';
import type { Lang, SessionKind } from '../shared/types';
import type { SpeechProvider, SpeechSupport, VoiceChoice } from './SpeechProvider';

export type ScenarioId = 'A' | 'B' | 'C';

export interface Scenario {
  id: ScenarioId;
  title: string;
  description: string;
  kind: SessionKind;
  script: string[];
  maxItems?: number;
}

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  A: {
    id: 'A',
    title: 'Correction',
    description: 'Dangerous answer → re-explained by voice → understood after 1 retry, then the full plan.',
    kind: 'discharge',
    script: [
      'Jab tak chest pain hai, tab tak', // i1 → wrong (danger phrase)
      'Roz nashte ke baad, ek saal, doctor bole tabhi band', // i1 → understood
      'Aspirin roz dopahar ke khane ke baad', // i2
      'Seene mein dard ya saans phoole toh turant 108 par call karenge', // i5
      'Atorvastatin raat ko sone se pehle', // i3
      'Metoprolol subah aur raat dono time', // i4
      'Saat din baad cardiology OPD mein dikhana hai', // i6
    ],
  },
  B: {
    id: 'B',
    title: 'Escalation',
    description: 'Wrong answer three times on the blood thinner → red ALERT on the nurse dashboard.',
    kind: 'discharge',
    script: ['Jab tak chest pain hai, tab tak', 'Pata nahi', 'Theek lage toh band kar denge'],
    maxItems: 1,
  },
  C: {
    id: 'C',
    title: 'Home red flag (day-3)',
    description: 'Day-3 call: "Papa ki saans phool rahi hai" → "Abhi 108 par call kijiye" → nurse alerted.',
    kind: 'day3',
    script: ['Roz nashte ke baad, ek saal, doctor bole tabhi band', 'Papa ki saans phool rahi hai'],
  },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DemoSpeechProvider implements SpeechProvider {
  readonly name = 'Demo autopilot (scripted transcripts)';
  private cursor = 0;
  private abortFn: ((r: 'replay' | 'stop') => void) | null = null;
  private finishFn: (() => void) | null = null;

  constructor(
    private inner: SpeechProvider,
    private script: string[],
  ) {}

  support(): SpeechSupport {
    return { stt: true, tts: this.inner.support().tts };
  }
  chooseVoice(lang: Lang): Promise<VoiceChoice> {
    return this.inner.chooseVoice(lang);
  }
  speak(text: string, lang: Lang) {
    return this.inner.speak(text, lang);
  }
  cancelSpeech() {
    this.inner.cancelSpeech();
  }

  listen(_lang: Lang, onInterim: (text: string) => void): Promise<string> {
    const line = this.script[this.cursor++] ?? '';
    let aborted: 'replay' | 'stop' | null = null;
    let finished = false;
    return new Promise<string>((resolve, reject) => {
      this.abortFn = (r) => {
        aborted = r;
        reject(r === 'replay' ? new ReplayRequest() : new StopRequest());
      };
      this.finishFn = () => (finished = true);
      (async () => {
        await sleep(700);
        const words = line.split(' ');
        for (let i = 1; i <= words.length; i++) {
          if (aborted) return;
          if (finished) break;
          onInterim(words.slice(0, i).join(' '));
          await sleep(170);
        }
        await sleep(600); // stand-in for the 2-second silence timer
        if (aborted) return;
        this.abortFn = null;
        resolve(line);
      })();
    }).catch((e) => {
      if (aborted === 'replay') this.cursor--; // replay: reuse the same scripted line
      throw e;
    });
  }

  finishListen() {
    this.finishFn?.();
  }
  abortListen(reason: 'replay' | 'stop') {
    this.abortFn?.(reason);
    this.abortFn = null;
  }
}
