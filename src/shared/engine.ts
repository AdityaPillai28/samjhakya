// Session engine — pure TypeScript, UI-agnostic, unit-testable.
//
//   ASK -> LISTEN -> GRADE -> understood: CONFIRM ("Bilkul sahi") -> NEXT
//                          partly/wrong: REEXPLAIN (simple_text) -> ASK (different wording), max 2 retries
//                          critical & still wrong after 2 retries: ALERT -> NEXT
//                          non-critical & still wrong after 2 retries: needs-review -> NEXT
//                          partly + missing element has an approved follow-up question:
//                            REEXPLAIN -> ask only about that element -> grade (previous + new answer together)
//   understood + medicine with a strip check (discharge only):
//     SHOW_PILL ("show me the strip") -> match: confirm · mismatch: say which strip it is, ask once more
//     -> mismatch again: ALERT (critical) / needs-review · unreadable or no camera: skip, voice verdict stands
//   all done -> SUMMARY (built only from simple_text) -> END
//
// Unclear audio: if speech recognition reports low confidence and the answer is not
// understood (and has no danger phrase), the family gets one free "please say it again".
//
// Day-3 only: a keyword red-flag check runs on every transcript BEFORE grading;
// a hit stops the call and speaks "Abhi 108 par call kijiye".

import { detectRedFlag, detectUrgentSymptom, gradeRule, isOutOfPlanQuestion } from './ruleGrader';
import { otherDrugShort } from './pillMatch';
import { selectRechecks } from './memory';
import type { Attempt, GradeResult, Instruction, Lang, Medication, Patient, PillCheck, SessionKind, Verdict } from './types';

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
  | 'SHOW_PILL'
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
  pillMatch: { hi: 'Haan, yahi sahi goli hai.', en: 'Yes, that is the right strip.', kn: 'ಹೌದು, ಇದೇ ಸರಿಯಾದ ಮಾತ್ರೆ.' },
  pillStrength: {
    hi: 'Naam sahi hai, lekin is par taakat alag likhi hai. Nurse ise check karengi.',
    en: 'The name is right, but the strength printed on it is different. The nurse will check it.',
    kn: 'ಹೆಸರು ಸರಿ, ಆದರೆ ಅದರ ಮೇಲೆ ಬೇರೆ ಶಕ್ತಿ ಬರೆದಿದೆ. ನರ್ಸ್ ಪರಿಶೀಲಿಸುತ್ತಾರೆ.',
  },
  pillCombination: {
    hi: 'Is patte mein ek se zyada dawai hai. Nurse aapko ise samjha dengi.',
    en: 'This strip has more than one medicine in it. The nurse will go over it with you.',
    kn: 'ಈ ಪಟ್ಟಿಯಲ್ಲಿ ಒಂದಕ್ಕಿಂತ ಹೆಚ್ಚು ಔಷಧಿ ಇದೆ. ನರ್ಸ್ ವಿವರಿಸುತ್ತಾರೆ.',
  },
  pillUnreadable: {
    hi: 'Patta saaf nahi dikha. Koi baat nahi, aage badhte hain.',
    en: "I could not read the strip. That's fine, let's go on.",
    kn: 'ಪಟ್ಟಿ ಸರಿಯಾಗಿ ಕಾಣಲಿಲ್ಲ. ಪರವಾಗಿಲ್ಲ, ಮುಂದೆ ಹೋಗೋಣ.',
  },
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

/** After a plan changes, the bedside check and the call go over what changed, not the whole plan again. */
export function itemsToTeach(all: Instruction[], patient: Pick<Patient, 'plan'>): Instruction[] {
  const p = patient.plan;
  const changed = p && p.version > 1 ? all.filter((i) => i.stage !== 'discharge' || p.taught.includes(i.id)) : all;
  return changed.some((i) => i.stage === 'discharge') ? changed : all;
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

/** Brand / generic names the family can look for on the strip ("Clopidogrel ya Clopilet"). */
function stripNames(med: Medication, lang: Lang): string {
  const names = [med.generic.replace(/^\w/, (c) => c.toUpperCase()), ...med.brand_aliases.slice(0, 1)];
  return names.join({ hi: ' ya ', en: ' or ', kn: ' ಅಥವಾ ' }[lang]);
}

export function pillPrompt(med: Medication, lang: Lang, retry = false): string {
  const label = med.label[lang] || med.label.en;
  const names = stripNames(med, lang);
  if (retry)
    return {
      hi: `Ek baar aur — ${label} ka patta dikhaiye. Us par ${names} likha hoga.`,
      en: `Once more — show me the ${label} strip. It will say ${names}.`,
      kn: `ಇನ್ನೊಮ್ಮೆ — ${label} ಪಟ್ಟಿ ತೋರಿಸಿ. ಅದರ ಮೇಲೆ ${names} ಎಂದು ಬರೆದಿರುತ್ತದೆ.`,
    }[lang];
  return {
    hi: `Ab ${label} ka patta camera ke saamne dikhaiye, naam wali taraf.`,
    en: `Now hold the ${label} strip up to the camera, with the name facing it.`,
    kn: `ಈಗ ${label} ಪಟ್ಟಿಯನ್ನು ಕ್ಯಾಮೆರಾ ಮುಂದೆ ಹಿಡಿಯಿರಿ, ಹೆಸರು ಇರುವ ಕಡೆ.`,
  }[lang];
}

export function pillWrongPhrase(med: Medication, check: PillCheck, lang: Lang): string {
  const label = med.label[lang] || med.label.en;
  const other = otherDrugShort(check.other_drug) || { hi: 'koi aur dawai', en: 'a different medicine', kn: 'ಬೇರೆ ಔಷಧಿ' }[lang];
  return {
    hi: `Yeh ${other} ka patta lag raha hai, ${label} ka nahi.`,
    en: `That looks like ${other}, not the ${label}.`,
    kn: `ಇದು ${other} ಪಟ್ಟಿ ಎಂದು ಕಾಣುತ್ತದೆ, ${label} ಅಲ್ಲ.`,
  }[lang];
}

/** Verdict a strip check contributes to the instruction. A combination strip is the right drug: nurse review, not a fail. */
export function pillVerdict(c: PillCheck): Verdict {
  return c.status === 'mismatch' ? 'wrong' : 'understood';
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
  pill_check?: PillCheck;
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
  /**
   * "Show me the pill": open the camera and resolve with the strip check once the strip is read
   * (or "unreadable" on timeout). null = no camera / not available: the check is skipped. Optional.
   */
  showPill?(item: Instruction, tryNo: number): Promise<PillCheck | null>;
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
  /** The strip check on screen (SHOW_PILL): looking = camera open, waiting for a readable strip. */
  pill: { looking: boolean; label: string; names: string; result: PillCheck | null } | null;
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
      pill: null,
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
        const flag = detectRedFlag(transcript) ?? detectUrgentSymptom(transcript);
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
        if (kind === 'discharge' && item.medication && this.io.showPill) await this.runPillCheck(item, idx, attemptNo);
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

  /** "Show me the pill" after a medicine was explained back correctly. At most two strips are looked at. */
  private async runPillCheck(item: Instruction, idx: number, attemptNo: number): Promise<void> {
    const { lang, kind } = this.cfg;
    const med = item.medication!;
    const view = { label: med.label[lang] || med.label.en, names: [med.generic, ...med.brand_aliases.slice(0, 2)].join(' · ') };
    try {
      for (let tryNo = 1; tryNo <= 2; tryNo++) {
        if (tryNo === 1) await this.say(pillPrompt(med, lang), 'SHOW_PILL');
        this.set({ phase: 'SHOW_PILL', mic: 'thinking', pill: { ...view, looking: true, result: null } });
        const r = await this.io.showPill!(item, tryNo);
        this.check();
        if (!r) return; // no camera: the voice verdict stands
        this.set({ pill: { ...view, looking: false, result: r } });
        if (r.status === 'unreadable') {
          await this.say(PHRASES.pillUnreadable[lang]);
          return;
        }
        attemptNo++;
        const other = otherDrugShort(r.other_drug);
        await this.io.recordAttempt({
          instruction_id: item.id,
          session_kind: kind,
          attempt_no: attemptNo,
          transcript: `[showed strip] ${r.read_text}`.slice(0, 2000),
          verdict: pillVerdict(r),
          missing:
            r.status === 'mismatch'
              ? [`showed ${other || 'another medicine'} instead of ${med.generic}`]
              : r.status === 'combination'
                ? [`combination strip: also contains ${r.other_drug}`]
                : r.strength_mismatch
                  ? [`strength on strip differs from plan (${med.strength ?? '?'})`]
                  : [],
          grader_detail: `pill check (${r.source}): ${r.status}${r.matched ? ` "${r.matched}"` : ''}${other ? ` other=${other}` : ''}${r.note ? ` [${r.note}]` : ''}`,
          needs_review: r.status === 'combination' || !!r.strength_mismatch,
          pill_check: r,
        });
        if (r.status === 'match') {
          await this.say(r.strength_mismatch ? PHRASES.pillStrength[lang] : PHRASES.pillMatch[lang]);
          return;
        }
        if (r.status === 'combination') {
          await this.say(PHRASES.pillCombination[lang]);
          return;
        }
        // mismatch
        if (tryNo === 1) {
          await this.say(`${pillWrongPhrase(med, r, lang)} ${pillPrompt(med, lang, true)}`, 'SHOW_PILL');
          continue;
        }
        if (item.critical) {
          await this.io.raiseAlert({
            instruction_id: item.id,
            kind: 'not_understood',
            reason: `Showed the wrong strip twice for ${med.generic} (showed ${other || 'another medicine'})`,
            transcript: r.read_text,
          });
          this.updateOutcome(idx, { outcome: 'alert', verdict: 'wrong' });
          this.set({ phase: 'ALERT' });
        } else {
          this.updateOutcome(idx, { outcome: 'needs_review', verdict: 'wrong' });
          this.set({ phase: 'REVIEW' });
        }
        await this.say(PHRASES.alert[lang]);
        return;
      }
    } finally {
      this.set({ pill: null });
    }
  }

  /** The text most recently spoken (for the "Phir se suniye" button when not listening). */
  get lastUtterance() {
    return this.lastSpoken;
  }
}
