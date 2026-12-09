// Session engine — pure TypeScript, UI-agnostic, unit-testable.
//
//   ASK -> LISTEN -> GRADE -> understood: CONFIRM ("Bilkul sahi") -> NEXT
//                          partly/wrong: REEXPLAIN (simple_text) -> ASK (different wording), max 2 retries
//                          critical & still wrong after 2 retries: ALERT -> NEXT
//                          non-critical & still wrong after 2 retries: needs-review -> NEXT
//                          partly + missing element has an approved follow-up question:
//                            REEXPLAIN -> ask only about that element -> grade (previous + new answer together)
//   all done -> SUMMARY (built only from simple_text) -> END
//
// Unclear audio: if speech recognition reports low confidence and the answer is not
// understood (and has no danger phrase), the family gets one free "please say it again".
//
// Day-3 only: a keyword red-flag check runs on every transcript BEFORE grading;
// a hit stops the call and speaks "Abhi 108 par call kijiye".

import { detectRedFlag, gradeRule, isOutOfPlanQuestion } from './ruleGrader';
import { selectRechecks } from './memory';
import type { Attempt, GradeResult, Instruction, Lang, SessionKind, Verdict } from './types';

export const MAX_RETRIES = 2; // => at most 3 attempts per instruction
/** Below this speech-recognition confidence (0–1) a not-understood answer earns one free re-listen. 0 = unknown, ignored. */
export const LOW_ASR_CONFIDENCE = 0.5;

export type Phase =
  | 'IDLE'
  | 'INTRO'
  | 'ASK'
  | 'LISTEN'
  | 'GRADE'
  | 'CONFIRM'
  | 'REEXPLAIN'
  | 'ALERT'
  | 'REVIEW'
  | 'OUT_OF_PLAN'
  | 'NEXT'
  | 'SUMMARY'
  | 'RED_FLAG'
  | 'END'
  | 'STOPPED';

export type MicState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export const PHRASES: Record<string, Record<Lang, string>> = {
  intro: {
    hi: 'Namaste. Main aapse ghar ki dawaiyon ke baare mein kuch sawaal poochhunga. Apne shabdon mein jawab dijiye.',
    en: 'Hello. I will ask you a few questions about the medicines at home. Please answer in your own words.',
    kn: 'ನಮಸ್ಕಾರ. ಮನೆಯ ಔಷಧಿಗಳ ಬಗ್ಗೆ ಕೆಲವು ಪ್ರಶ್ನೆ ಕೇಳುತ್ತೇನೆ. ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಉತ್ತರಿಸಿ.',
  },
  introDay3: {
    hi: 'Namaste, main hospital se bol raha hoon. Ghar par papa kaise hain, yeh jaanne ke liye kuch sawaal.',
    en: 'Hello, this is the hospital calling to check how things are at home.',
    kn: 'ನಮಸ್ಕಾರ, ಆಸ್ಪತ್ರೆಯಿಂದ ಕರೆ ಮಾಡುತ್ತಿದ್ದೇನೆ. ಮನೆಯಲ್ಲಿ ಹೇಗಿದ್ದಾರೆ ಎಂದು ತಿಳಿಯಲು ಕೆಲವು ಪ್ರಶ್ನೆಗಳು.',
  },
  confirm: { hi: 'Bilkul sahi.', en: 'Exactly right.', kn: 'ಸರಿಯಾಗಿದೆ.' },
  reexplain: {
    hi: 'Koi baat nahi, main phir se samjhata hoon.',
    en: 'No problem, let me explain again.',
    kn: 'ಪರವಾಗಿಲ್ಲ, ಮತ್ತೆ ವಿವರಿಸುತ್ತೇನೆ.',
  },
  alert: {
    hi: 'Is baare mein nurse aapse khud baat karengi.',
    en: 'The nurse will talk to you about this herself.',
    kn: 'ಇದರ ಬಗ್ಗೆ ನರ್ಸ್ ನಿಮ್ಮ ಜೊತೆ ಮಾತನಾಡುತ್ತಾರೆ.',
  },
  outOfPlan: {
    hi: 'Yeh main nurse ko bata deta hoon.',
    en: 'I will pass this question to the nurse.',
    kn: 'ಇದನ್ನು ನಾನು ನರ್ಸ್‌ಗೆ ತಿಳಿಸುತ್ತೇನೆ.',
  },
  noAnswer: { hi: 'Phir se boliye.', en: 'Please say that again.', kn: 'ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.' },
  notClear: {
    hi: 'Maaf kijiye, theek se sunai nahi diya. Phir se boliye.',
    en: "Sorry, I didn't hear that clearly. Please say it again.",
    kn: 'ಕ್ಷಮಿಸಿ, ಸರಿಯಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.',
  },
  redFlag: { hi: 'Abhi 108 par call kijiye.', en: 'Call 108 right now.', kn: 'ಈಗಲೇ 108 ಗೆ ಕರೆ ಮಾಡಿ.' },
  summary: { hi: 'Ek baar poora plan sun lijiye.', en: 'Here is the whole plan once more.', kn: 'ಒಮ್ಮೆ ಪೂರ್ತಿ ಯೋಜನೆ ಕೇಳಿ.' },
  bye: {
    hi: 'Dhanyavaad. Apna aur papa ka khayal rakhiye.',
    en: 'Thank you. Take care.',
    kn: 'ಧನ್ಯವಾದಗಳು. ಕಾಳಜಿ ವಹಿಸಿ.',
  },
};

// ---------------- pure helpers ----------------

/** Critical first, then by position. */
export function orderItems(items: Instruction[]): Instruction[] {
  return [...items].sort((a, b) => Number(b.critical) - Number(a.critical) || a.position - b.position);
}

/** Items for a session: bedside = discharge plan; day-3 = re-check of top critical discharge item + home questions. */
export interface FollowUpContext {
  /** this patient's answers so far — drives the memory model */
  attempts: Attempt[];
  /** when the call happens (epoch ms) */
  atMs: number;
}

/**
 * Items for a session. Bedside = the discharge plan, critical first.
 * Home call = discharge instructions to re-check + the day-3 symptom questions. With a
 * FollowUpContext, the re-checks are chosen by the memory model (what is most likely to have
 * been forgotten by then); without one, the first critical instruction is re-checked.
 */
export function itemsForSession(all: Instruction[], kind: SessionKind, ctx?: FollowUpContext): Instruction[] {
  if (kind === 'discharge') return orderItems(all.filter((i) => i.stage === 'discharge'));
  const orderedDischarge = orderItems(all.filter((i) => i.stage === 'discharge'));
  const recheck = ctx ? selectRechecks(orderedDischarge, ctx.attempts, ctx.atMs) : orderedDischarge.slice(0, 1);
  const home = all.filter((i) => i.stage === 'day3').sort((a, b) => a.position - b.position);
  return [...recheck, ...home];
}

/** A different wording for every attempt (attemptNo is 1-based). */
export function pickQuestion(item: Instruction, lang: Lang, attemptNo: number): string {
  const qs = item.questions[lang]?.length ? item.questions[lang] : item.questions.hi;
  return qs[(attemptNo - 1) % qs.length];
}

export type Decision = 'confirm' | 'reexplain' | 'alert' | 'review';

export function decide(item: Pick<Instruction, 'critical'>, attemptNo: number, verdict: Verdict): Decision {
  if (verdict === 'understood') return 'confirm';
  if (attemptNo <= MAX_RETRIES) return 'reexplain';
  return item.critical ? 'alert' : 'review';
}

export function buildSummary(items: Instruction[], lang: Lang): string {
  return [PHRASES.summary[lang], ...orderItems(items.filter((i) => i.stage === 'discharge')).map((i) => i.simple_text[lang])].join(' ');
}

// ---------------- runner ----------------

export interface AttemptRecord {
  instruction_id: string;
  session_kind: SessionKind;
  attempt_no: number;
  transcript: string;
  verdict: Verdict;
  missing: string[];
  grader_detail: string;
  needs_review?: boolean;
}

/** Follow-up for a "partly" answer: ask about one missing element, then grade old + new answer together. */
export function pickFollowup(item: Instruction, missing: string[], lang: Lang): { element: string; question: string } | null {
  for (const name of missing) {
    const el = item.key_elements.find((k) => k.name === name);
    const q = el?.followup?.[lang] || el?.followup?.hi;
    if (el && q) return { element: el.name, question: q };
  }
  return null;
}

export interface EngineIO {
  speak(text: string): Promise<void>;
  /** Resolves with the final transcript. Rejects with ReplayRequest when the user asks to hear the question again. */
  listen(onInterim: (text: string) => void): Promise<string>;
  grade(item: Instruction, transcript: string): Promise<GradeResult>;
  /** Speech-recognition confidence (0–1) of the last listen(); null or 0 when unknown. Optional. */
  listenConfidence?(): number | null;
  recordAttempt(a: AttemptRecord): Promise<void>;
  raiseAlert(a: { instruction_id: string | null; kind: 'not_understood' | 'red_flag'; reason: string; transcript: string }): Promise<void>;
  /** Logs an out-of-plan question; may return an approved answer to speak instead of "I'll tell the nurse". */
  logQuestion(q: { instruction_id: string; transcript: string }): Promise<string | void>;
}

export class ReplayRequest extends Error {
  constructor() {
    super('replay');
  }
}
export class StopRequest extends Error {
  constructor() {
    super('stopped');
  }
}

export interface ItemOutcome {
  instruction_id: string;
  verdict: Verdict;
  attempts: number;
  outcome: 'understood' | 'alert' | 'needs_review' | 'red_flag' | 'pending';
}

export interface EngineView {
  phase: Phase;
  mic: MicState;
  index: number;
  total: number;
  attemptNo: number;
  question: string;
  /** What the app is saying right now (shown as caption). */
  caption: string;
  transcript: string;
  lastVerdict: Verdict | null;
  lastMissing: string[];
  outcomes: ItemOutcome[];
  redFlag: string | null;
  aiStatus: GradeResult['aiStatus'] | null;
}

export interface EngineConfig {
  kind: SessionKind;
  lang: Lang;
  items: Instruction[];
  /** Hard stop after this many items (used by demo scenarios). */
  maxItems?: number;
}

export class SessionEngine {
  private view: EngineView;
  private stopped = false;
  private lastSpoken = '';

  constructor(
    private cfg: EngineConfig,
    private io: EngineIO,
    private onChange: (v: EngineView) => void = () => {},
  ) {
    const items = cfg.maxItems ? cfg.items.slice(0, cfg.maxItems) : cfg.items;
    this.cfg = { ...cfg, items };
    this.view = {
      phase: 'IDLE',
      mic: 'idle',
      index: 0,
      total: items.length,
      attemptNo: 0,
      question: '',
      caption: '',
      transcript: '',
      lastVerdict: null,
      lastMissing: [],
      outcomes: items.map((i) => ({ instruction_id: i.id, verdict: 'wrong', attempts: 0, outcome: 'pending' })),
      redFlag: null,
      aiStatus: null,
    };
  }

  get state(): EngineView {
    return this.view;
  }

  stop() {
    this.stopped = true;
    this.set({ phase: 'STOPPED', mic: 'idle' });
  }

  private set(patch: Partial<EngineView>) {
    this.view = { ...this.view, ...patch };
    this.onChange(this.view);
  }

  private check() {
    if (this.stopped) throw new StopRequest();
  }

  private async say(text: string, phase?: Phase) {
    this.check();
    this.lastSpoken = text;
    this.set({ mic: 'speaking', caption: text, ...(phase ? { phase } : {}) });
    await this.io.speak(text);
    this.check();
  }

  /** Runs the whole session. Resolves when it ends (END, RED_FLAG or STOPPED). */
  async run(): Promise<EngineView> {
    const { lang, kind, items } = this.cfg;
    try {
      await this.say(kind === 'day3' ? PHRASES.introDay3[lang] : PHRASES.intro[lang], 'INTRO');
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        this.set({ index: idx, attemptNo: 0, lastVerdict: null, lastMissing: [], transcript: '' });
        const result = await this.runItem(item, idx);
        if (result === 'red_flag') return this.view;
      }
      if (kind === 'discharge') await this.say(buildSummary(items, lang), 'SUMMARY');
      await this.say(PHRASES.bye[lang], 'SUMMARY');
      this.set({ phase: 'END', mic: 'idle', caption: '' });
    } catch (e) {
      if (!(e instanceof StopRequest)) throw e;
    }
    return this.view;
  }

  private updateOutcome(idx: number, patch: Partial<ItemOutcome>) {
    const outcomes = this.view.outcomes.map((o, i) => (i === idx ? { ...o, ...patch } : o));
    this.set({ outcomes });
  }

  private async runItem(item: Instruction, idx: number): Promise<'done' | 'red_flag'> {
    const { lang, kind } = this.cfg;
    let attemptNo = 1;
    let freeRelistens = 1; // one silent "Phir se boliye" per item before an empty answer counts
    let oopUsed = false; // one out-of-plan question per item does not consume an attempt
    let unclearRelistens = 1; // one free re-listen when speech recognition was unsure
    let followup: { element: string; question: string; carry: string } | null = null;
    let askAgain = true;
    while (true) {
      this.check();
      const question = followup?.question ?? pickQuestion(item, lang, attemptNo);
      if (askAgain) {
        this.set({ attemptNo, question, transcript: '' });
        await this.say(question, 'ASK');
      }
      askAgain = true;

      // LISTEN
      this.set({ phase: 'LISTEN', mic: 'listening', transcript: '' });
      let transcript: string;
      try {
        transcript = await this.io.listen((t) => this.set({ transcript: t }));
      } catch (e) {
        if (e instanceof ReplayRequest) continue; // re-ask same wording, no attempt used
        throw e;
      }
      this.check();
      transcript = (transcript ?? '').trim();
      this.set({ transcript });

      if (!transcript && freeRelistens > 0) {
        freeRelistens--;
        this.set({ mic: 'error' });
        await this.say(PHRASES.noAnswer[lang]);
        askAgain = false;
        continue;
      }

      // Day-3 red-flag check — BEFORE any grading / AI call.
      if (kind === 'day3') {
        const flag = detectRedFlag(transcript);
        if (flag) {
          this.set({ redFlag: flag, phase: 'RED_FLAG', mic: 'idle' });
          await this.io.recordAttempt({
            instruction_id: item.id,
            session_kind: kind,
            attempt_no: attemptNo,
            transcript,
            verdict: 'wrong',
            missing: [],
            grader_detail: `RED FLAG keyword "${flag}" — call stopped before grading`,
          });
          await this.io.raiseAlert({
            instruction_id: item.id,
            kind: 'red_flag',
            reason: `Day-3 red flag: "${flag}" — family told to call 108`,
            transcript,
          });
          this.updateOutcome(idx, { outcome: 'red_flag', attempts: attemptNo });
          await this.say(PHRASES.redFlag[lang], 'RED_FLAG');
          await this.say(PHRASES.redFlag[lang], 'RED_FLAG');
          this.set({ phase: 'RED_FLAG', mic: 'idle' });
          return 'red_flag';
        }
      }

      // Out-of-plan question
      if (!oopUsed && isOutOfPlanQuestion(item, transcript)) {
        oopUsed = true;
        // The family line answers it by voice if a clinician already approved an answer.
        const reply = await this.io.logQuestion({ instruction_id: item.id, transcript });
        await this.say(reply || PHRASES.outOfPlan[lang], 'OUT_OF_PLAN');
        continue; // re-ask (same attempt number)
      }

      // A follow-up answer is graded together with the answer it completes.
      const graded: string = followup ? `${followup.carry} ${transcript}` : transcript;

      // Unclear audio: low recognition confidence + not understood + no danger → ask again, free.
      const conf = this.io.listenConfidence?.() ?? null;
      if (unclearRelistens > 0 && conf !== null && conf > 0 && conf < LOW_ASR_CONFIDENCE) {
        const local = gradeRule(item, graded);
        if (local.verdict !== 'understood' && !local.danger) {
          unclearRelistens--;
          this.set({ mic: 'error' });
          await this.say(PHRASES.notClear[lang]);
          askAgain = false;
          continue;
        }
      }

      // GRADE
      this.set({ phase: 'GRADE', mic: 'thinking' });
      const g = await this.io.grade(item, graded);
      this.check();
      this.set({ lastVerdict: g.verdict, lastMissing: g.missing, aiStatus: g.aiStatus });
      const notes = [
        followup ? `follow-up on "${followup.element}", graded with previous answer "${followup.carry}"` : '',
        conf ? `asr confidence ${Math.round(conf * 100) / 100}` : '',
      ].filter(Boolean);
      await this.io.recordAttempt({
        instruction_id: item.id,
        session_kind: kind,
        attempt_no: attemptNo,
        transcript,
        verdict: g.verdict,
        missing: g.missing,
        grader_detail: [...notes, g.detail].join('; '),
        needs_review: g.needsReview,
      });

      const d = decide(item, attemptNo, g.verdict);
      this.updateOutcome(idx, { verdict: g.verdict, attempts: attemptNo });
      if (d === 'confirm') {
        this.updateOutcome(idx, { outcome: 'understood' });
        await this.say(PHRASES.confirm[lang], 'CONFIRM');
        return 'done';
      }
      if (d === 'reexplain') {
        await this.say(`${PHRASES.reexplain[lang]} ${item.simple_text[lang]}`, 'REEXPLAIN');
        attemptNo++;
        // Only a "partly" answer (something right, nothing dangerous) is carried into a follow-up.
        const next = g.verdict === 'partly' && !g.rule.danger ? pickFollowup(item, g.rule.missing, lang) : null;
        followup = next ? { ...next, carry: graded } : null;
        continue;
      }
      if (d === 'alert') {
        await this.io.raiseAlert({
          instruction_id: item.id,
          kind: 'not_understood',
          reason: `Critical instruction still "${g.verdict}" after ${MAX_RETRIES} retries`,
          transcript,
        });
        this.updateOutcome(idx, { outcome: 'alert' });
        this.set({ phase: 'ALERT' });
        await this.say(PHRASES.alert[lang], 'ALERT');
        return 'done';
      }
      // review
      this.updateOutcome(idx, { outcome: 'needs_review' });
      this.set({ phase: 'REVIEW' });
      await this.say(PHRASES.alert[lang], 'REVIEW');
      return 'done';
    }
  }

  /** The text most recently spoken (for the "Phir se suniye" button when not listening). */
  get lastUtterance() {
    return this.lastSpoken;
  }
}
