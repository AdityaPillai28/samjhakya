// The resolution engine: open -> taken -> answered -> solved. Pure functions, no I/O.
//
// The rule that makes it different: the hospital can ANSWER a case, but only the family can SOLVE it,
// by explaining the answer back correctly. "Haan" is not proof.
import { parseYesNo } from '../doses';
import { detectRedFlag, gradeRule, isSiteBleeding, normalize } from '../ruleGrader';
import type { Instruction, Lang, Verdict } from '../types';
import { classify } from './classify';
import { CASE_PHRASES, CRISIS_PROMISE, PLAYBOOKS, SITE_BLEED } from './playbooks';
import { findStopIntent } from './stopIntent';
import type { CareCase, CaseCheck, CaseOwner, CaseUrgency, ConfirmResult, OpenCaseInput } from './types';

/** Wrong this many times → a human phones. */
export const MAX_CHECKS = 2;

const iso = (ms: number) => new Date(ms).toISOString();
const plusMin = (ms: number, min: number) => iso(ms + min * 60_000);
const RANK: Record<CaseUrgency, number> = { now: 0, today: 1, soon: 2 };
const UP: Record<CaseUrgency, CaseUrgency> = { soon: 'today', today: 'now', now: 'now' };
const sooner = (a: CaseUrgency, b: CaseUrgency) => (RANK[a] <= RANK[b] ? a : b);
/** Deadline by urgency once a case has been raised above its playbook. */
const URGENCY_MAX_MIN: Record<CaseUrgency, number> = { now: 10, today: 120, soon: 24 * 60 };

/** Who takes over when the owner does not reply in time. */
export const ONE_UP: Record<CaseOwner, CaseOwner> = { opd_desk: 'nurse', pharmacist: 'nurse', asha: 'nurse', family: 'nurse', nurse: 'doctor', doctor: 'doctor' };
const OWNER_NAME: Record<CaseOwner, string> = { nurse: 'nurse', doctor: 'doctor', pharmacist: 'pharmacist', opd_desk: 'OPD desk', asha: 'ASHA worker', family: 'family' };

export const isOpen = (c: CareCase) => c.status !== 'solved';
/** Still waiting for the hospital (not for the family). */
export const needsHospital = (c: CareCase) => c.status === 'open' || c.status === 'taken' || c.status === 'reopened';

function dueMinutes(kind: CareCase['kind'], urgency: CaseUrgency, facts: Record<string, string>): number {
  if (facts.crisis) return 10;
  if (kind === 'medicine_supply' && facts.critical) return 60;
  return Math.min(PLAYBOOKS[kind].due_min, URGENCY_MAX_MIN[urgency]);
}

/** What the family hears first. A bleeding family is told one thing only. */
function promiseFor(kind: CareCase['kind'], facts: Record<string, string>, lang: Lang): string {
  if (kind === 'emergency' && facts.bleeding_site) return `${PLAYBOOKS.emergency.promise[lang]} ${SITE_BLEED[lang]}`;
  if (kind === 'wellbeing' && facts.crisis) return CRISIS_PROMISE[lang];
  return PLAYBOOKS[kind].promise[lang];
}

const TOPIC_STOP = /^(?:papa|mummy|kya|hai|hain|nahi|aur|goli|dawai|the|and|can|for|unko|unhe|sakte|sakta)$/;
const topic = (s: string) => new Set(normalize(s).split(' ').filter((w) => w.length > 3 && !TOPIC_STOP.test(w)));

/** An unsolved case this sentence is about, if the family is saying the same thing again. */
export function findSameCase(cases: CareCase[], input: OpenCaseInput, c: { kind: CareCase['kind']; instruction_id?: string; facts: Record<string, string> }): CareCase | undefined {
  return cases.find((x) => {
    if (x.patient_id !== input.patient_id || !isOpen(x) || x.kind !== c.kind) return false;
    if (x.instruction_id && c.instruction_id && x.instruction_id !== c.instruction_id) return false;
    if (x.facts.medicine && c.facts.medicine && x.facts.medicine !== c.facts.medicine) return false;
    if (x.facts.reason && c.facts.reason && x.facts.reason !== c.facts.reason) return false;
    if (x.kind === 'question') {
      const a = topic(x.said);
      return [...topic(input.said)].some((w) => a.has(w));
    }
    return true;
  });
}

export interface EngineCtx {
  id: string;
  nowMs: number;
  instructions: Instruction[];
  cases: CareCase[];
}

/** Opens a case, or updates the one already open about the same problem. Never mutates its inputs. */
export function openCase(input: OpenCaseInput, ctx: EngineCtx): { case: CareCase; created: boolean } {
  const heard = classify(input.said, ctx.instructions);
  // A danger sign in the words always wins over what the caller thinks the problem is.
  const useHeard = !input.kind || heard.kind === 'emergency' || !!heard.facts.crisis;
  const kind = useHeard ? heard.kind : input.kind!;
  const pb = PLAYBOOKS[kind];
  const facts = { ...(useHeard || heard.kind === kind ? heard.facts : {}), ...(input.facts ?? {}) };
  const urgency = useHeard || heard.kind === kind ? heard.urgency : facts.critical ? 'today' : pb.urgency;
  const instruction_id = input.instruction_id ?? heard.instruction_id;
  const at = iso(ctx.nowMs);

  const same = findSameCase(ctx.cases, input, { kind, instruction_id, facts });
  if (same) {
    const u = sooner(same.urgency, urgency);
    const due = plusMin(ctx.nowMs, dueMinutes(kind, u, facts));
    const next: CareCase = {
      ...same,
      urgency: u,
      facts: { ...same.facts, ...facts },
      promise: promiseFor(kind, { ...same.facts, ...facts }, same.lang),
      status: same.status === 'answered' ? 'reopened' : same.status,
      due_at: same.status === 'answered' || due < same.due_at ? due : same.due_at,
      events: [...same.events, { at, who: 'family', text: input.said }],
    };
    return { case: next, created: false };
  }

  const promise = promiseFor(kind, facts, input.lang);
  return {
    created: true,
    case: {
      id: ctx.id,
      patient_id: input.patient_id,
      kind,
      urgency,
      owner: pb.owner,
      status: 'open',
      title: input.title && !useHeard ? input.title : useHeard || heard.kind === kind ? heard.title : input.title ?? pb.title,
      said: input.said,
      lang: input.lang,
      promise,
      next_step: pb.next_step,
      check_attempts: 0,
      facts,
      opened_at: at,
      due_at: plusMin(ctx.nowMs, dueMinutes(kind, urgency, facts)),
      instruction_id,
      events: [
        { at, who: 'family', text: input.said },
        { at, who: 'app', text: promise },
      ],
    },
  };
}

export function takeCase(c: CareCase, nowMs: number, owner?: CaseOwner): CareCase {
  if (c.status === 'solved' || c.status === 'answered') return c;
  const who = owner ?? c.owner;
  return { ...c, owner: who, status: 'taken', events: [...c.events, { at: iso(nowMs), who, text: `Taken by the ${OWNER_NAME[who]}` }] };
}

/** The points a playbook can ask the family to explain back (for the clinician's tick boxes). */
export function checkPoints(c: Pick<CareCase, 'kind'>): string[] {
  return PLAYBOOKS[c.kind].check?.key_elements.map((k) => k.name) ?? [];
}

/**
 * What the family must say back for THIS answer.
 *
 * The dangerous mistake would be to grade a family against "keep giving it" after the doctor has
 * decided it should stop. So:
 *   - if the clinician's words say stop/hold, the playbook's points are dropped, ticked or not;
 *   - without ticks, only points the clinician actually said are asked back;
 *   - if nothing is left for a medicine decision, a human confirms by phone.
 */
export function checkFor(c: CareCase, answer: string, sayBack?: string[]): { check?: CaseCheck; byPhone: boolean } {
  const pb = PLAYBOOKS[c.kind].check;
  if (!pb) return { byPhone: false };
  if (c.kind === 'stop_medicine' && findStopIntent(answer, true)) return { byPhone: true };
  const points = pb.key_elements.filter((k) =>
    sayBack ? sayBack.includes(k.name) : gradeRule({ key_elements: [k], danger_phrases: [] }, answer).verdict === 'understood',
  );
  if (!points.length) return { byPhone: c.kind === 'stop_medicine' };
  return { check: { question: pb.question[c.lang], key_elements: points, danger_phrases: pb.danger_phrases }, byPhone: false };
}

export function answerCase(c: CareCase, text: string, nowMs: number, opts: { sayBack?: string[]; who?: CaseOwner } = {}): CareCase {
  const answer = text.trim();
  if (!answer || c.status === 'solved') return c;
  const { check, byPhone } = checkFor(c, answer, opts.sayBack);
  const who = opts.who ?? c.owner;
  const { confirm_by: _old, ...facts } = c.facts;
  return {
    ...c,
    status: 'answered',
    answer,
    check,
    check_attempts: 0,
    facts: byPhone ? { ...facts, confirm_by: 'phone' } : facts,
    next_step: byPhone ? 'Phone the family and hear them explain it back. The app will not check this one.' : 'Waiting for the family to explain it back.',
    events: [...c.events, { at: iso(nowMs), who, text: answer }],
  };
}

/** The question to ask after the answer has been spoken. */
export function closingQuestion(c: CareCase): string {
  if (c.facts.confirm_by === 'phone') return CASE_PHRASES.by_phone[c.lang];
  return c.check?.question ?? CASE_PHRASES.is_it_done[c.lang];
}

/** Grades the explain-back. The stop / don't-stop decision understands "band NAHI karenge". */
export function gradeCheck(c: CareCase, transcript: string): { verdict: Verdict; missing: string[]; danger: string | null } {
  const check = c.check!;
  if (c.kind === 'stop_medicine') {
    const stop = findStopIntent(transcript);
    const g = gradeRule({ key_elements: check.key_elements, danger_phrases: [] }, transcript);
    return stop ? { verdict: 'wrong', missing: check.key_elements.map((k) => k.name), danger: stop } : { verdict: g.verdict, missing: g.missing, danger: null };
  }
  const g = gradeRule({ key_elements: check.key_elements, danger_phrases: check.danger_phrases }, transcript);
  return { verdict: g.verdict, missing: g.missing, danger: g.danger };
}

const NOT_AN_ANSWER = /^(?:hello|hallo|haan ji|kya|kya bola|kya kaha|phir se|phir se boliye|sunai nahi diya|samajh nahi aaya|pardon|sorry|what|हेलो|क्या|फिर से|ಹಲೋ|ಏನು)$/;

/** The family's reply after hearing the answer. This is the only way a case becomes solved by voice. */
export function confirmCase(c: CareCase, transcript: string, nowMs: number): ConfirmResult {
  const at = iso(nowMs);
  const said = transcript.trim();
  const lang = c.lang;
  const heard = (verdict?: Verdict) => ({ at, who: 'family' as const, text: said, ...(verdict ? { verdict } : {}) });

  // Danger in the reply beats everything, whatever the case was about.
  const flag = said ? detectRedFlag(said) : null;
  if (flag) {
    const facts: Record<string, string> = { ...c.facts, sign: flag, ...(flag === 'bleeding' && isSiteBleeding(said) ? { bleeding_site: 'yes' } : {}) };
    const promise = promiseFor('emergency', facts, lang);
    return {
      result: 'human',
      reply: promise,
      case: {
        ...c, kind: 'emergency', urgency: 'now', owner: 'doctor', status: 'reopened', title: `Danger sign at home: ${flag}`, facts, promise,
        next_step: PLAYBOOKS.emergency.next_step, check: undefined, solved_at: undefined,
        due_at: plusMin(nowMs, PLAYBOOKS.emergency.due_min),
        events: [...c.events, heard(), { at, who: 'app', text: promise }],
      },
    };
  }
  if (c.status === 'solved') return { case: c, result: 'solved', reply: CASE_PHRASES.solved[lang] };
  if (c.status !== 'answered') return { case: c, result: 'unclear', reply: CASE_PHRASES.waiting[lang] };
  if (!said || NOT_AN_ANSWER.test(normalize(said))) return { case: c, result: 'unclear', reply: `${CASE_PHRASES.unclear[lang]} ${closingQuestion(c)}` };

  const toHuman = (verdict: Verdict | undefined, missing: string[] | undefined): ConfirmResult => {
    const urgency = UP[c.urgency];
    return {
      result: 'human',
      reply: CASE_PHRASES.human[lang],
      verdict,
      missing,
      case: {
        ...c,
        status: 'reopened',
        urgency,
        check_attempts: c.check_attempts + 1,
        due_at: plusMin(nowMs, Math.min(30, URGENCY_MAX_MIN[urgency])),
        next_step: 'Phone the family now. They could not explain the answer back.',
        events: [...c.events, heard(verdict), { at, who: 'app', text: CASE_PHRASES.human[lang] }],
      },
    };
  };

  if (c.facts.confirm_by === 'phone') {
    return { result: 'human', reply: CASE_PHRASES.by_phone[lang], case: { ...c, events: [...c.events, heard()] } };
  }

  if (c.check) {
    const g = gradeCheck(c, said);
    if (g.verdict === 'understood') {
      const reply = CASE_PHRASES.solved[lang];
      return {
        result: 'solved', reply, verdict: g.verdict, missing: [],
        case: { ...c, status: 'solved', solved_at: at, check_attempts: c.check_attempts + 1, next_step: 'Solved: the family explained it back.', events: [...c.events, heard(g.verdict), { at, who: 'app', text: reply }] },
      };
    }
    if (c.check_attempts + 1 >= MAX_CHECKS) return toHuman(g.verdict, g.missing);
    const reply = `${CASE_PHRASES.again[lang]} ${c.answer} ${c.check.question}`;
    return {
      result: 'try_again', reply, verdict: g.verdict, missing: g.missing,
      case: { ...c, check_attempts: c.check_attempts + 1, events: [...c.events, heard(g.verdict), { at, who: 'app', text: reply }] },
    };
  }

  const yes = parseYesNo(said);
  if (yes === 'unclear') return { case: c, result: 'unclear', reply: `${CASE_PHRASES.unclear[lang]} ${closingQuestion(c)}` };
  if (yes === 'missed') return toHuman(undefined, undefined);
  const reply = CASE_PHRASES.solved[lang];
  return { result: 'solved', reply, case: { ...c, status: 'solved', solved_at: at, next_step: 'Solved: the family confirmed it.', events: [...c.events, heard(), { at, who: 'app', text: reply }] } };
}

/**
 * A clinician phoned and heard the family explain it. Their words are required: they are the proof.
 * Only for cases the app itself may not close (the medicine was stopped, or the family was wrong twice).
 */
export function confirmByPhone(c: CareCase, familyWords: string, nowMs: number, who: CaseOwner = 'nurse'): CareCase {
  const words = familyWords.trim();
  if (!words || c.status === 'solved') return c;
  const at = iso(nowMs);
  return {
    ...c, status: 'solved', solved_at: at, next_step: 'Solved: confirmed by phone.',
    events: [...c.events, { at, who: 'family', text: words, verdict: 'understood' }, { at, who, text: 'Heard by phone' }],
  };
}

/** Hospital missed the deadline → one owner up, with a fresh deadline. Null when nothing is overdue. */
export function escalateCase(c: CareCase, nowMs: number): CareCase | null {
  if (!needsHospital(c) || nowMs < Date.parse(c.due_at)) return null;
  const owner = ONE_UP[c.owner];
  const urgency = UP[c.urgency];
  return {
    ...c,
    owner,
    urgency,
    due_at: plusMin(nowMs, Math.min(PLAYBOOKS[c.kind].due_min, URGENCY_MAX_MIN[urgency])),
    events: [...c.events, { at: iso(nowMs), who: 'app', text: owner === c.owner ? `No reply in time. ${OWNER_NAME[owner]} reminded.` : `No reply in time. Passed from ${OWNER_NAME[c.owner]} to ${OWNER_NAME[owner]}.` }],
  };
}

/** The desk's order: least time left first; cases waiting for the family come after. */
export function sortCases(cases: CareCase[]): CareCase[] {
  return [...cases].sort(
    (a, b) => Number(!needsHospital(a)) - Number(!needsHospital(b)) || Number(a.status === 'solved') - Number(b.status === 'solved') || a.due_at.localeCompare(b.due_at),
  );
}
