// Comprehension over time: a per-instruction memory model for spaced voice re-checks.
//
// One teach-back at the bedside is a snapshot; families forget most of what they hear
// within days. Each instruction gets a memory half-life h (days) from how the family
// answered, and predicted recall after t days is p = 2^(-t/h)  (half-life regression,
// Settles & Meeder, ACL 2016). A follow-up call re-checks only the instructions whose
// predicted recall has dropped below a bar: stricter for critical items. Every correct
// recall at home stretches the half-life (spacing effect), every lapse resets it.
//
// The model is deliberately simple, explainable to a nurse, and pure (unit-tested).

import type { Alert, Attempt, Instruction } from './types';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Days after discharge on which follow-up calls are offered. */
export const FOLLOW_UP_DAYS = [1, 3, 7, 21] as const;

/** Half-life (days) after a teach-back episode, by how it went. */
export const HALF_LIFE = {
  /** explained correctly at the first question */
  firstTry: 24,
  /** correct only after a re-explanation */
  afterRetry: 4,
} as const;

/** A later correct recall multiplies the half-life (spacing effect). */
export const GROWTH = 3;

/** Re-check when predicted recall falls below this. */
export const RECALL_BAR = { critical: 0.85, normal: 0.7 } as const;

/** Keep follow-up calls short. */
export const MAX_RECHECKS_PER_CALL = 3;

export type EpisodeOutcome = 'first_try' | 'after_retry' | 'not_understood';

export interface ItemMemory {
  instruction_id: string;
  critical: boolean;
  /** false until the family has been asked about this instruction at least once */
  tested: boolean;
  /** memory half-life in days; 0 = not (yet) understood, due now */
  halfLife: number;
  /** epoch ms of the last answer, or null */
  lastReviewMs: number | null;
  /** outcome of every teach-back episode, oldest first */
  episodes: EpisodeOutcome[];
}

const bar = (critical: boolean) => (critical ? RECALL_BAR.critical : RECALL_BAR.normal);

/** Split an instruction's attempts into episodes (each starts at attempt_no 1). */
function episodesOf(attempts: Attempt[]): { outcome: EpisodeOutcome; endMs: number }[] {
  const sorted = [...attempts].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const out: { outcome: EpisodeOutcome; endMs: number }[] = [];
  let cur: Attempt[] = [];
  const flush = () => {
    if (!cur.length) return;
    const hit = cur.find((a) => a.verdict === 'understood');
    const outcome: EpisodeOutcome = !hit ? 'not_understood' : hit.attempt_no <= 1 ? 'first_try' : 'after_retry';
    out.push({ outcome, endMs: Date.parse(cur[cur.length - 1].created_at) });
    cur = [];
  };
  for (const a of sorted) {
    if (a.attempt_no <= 1 && cur.length) flush();
    cur.push(a);
  }
  flush();
  return out;
}

/** Apply one episode outcome to a half-life. */
export function nextHalfLife(prev: number, outcome: EpisodeOutcome, firstEpisode: boolean): number {
  if (outcome === 'not_understood') return 0;
  if (outcome === 'after_retry') return HALF_LIFE.afterRetry;
  // first_try
  if (firstEpisode || prev <= 0) return HALF_LIFE.firstTry;
  return Math.max(prev, HALF_LIFE.afterRetry) * GROWTH;
}

export function memoryFor(item: Pick<Instruction, 'id' | 'critical'>, attempts: Attempt[]): ItemMemory {
  const eps = episodesOf(attempts.filter((a) => a.instruction_id === item.id));
  let h = 0;
  eps.forEach((e, i) => (h = nextHalfLife(h, e.outcome, i === 0)));
  return {
    instruction_id: item.id,
    critical: item.critical,
    tested: eps.length > 0,
    halfLife: h,
    lastReviewMs: eps.length ? eps[eps.length - 1].endMs : null,
    episodes: eps.map((e) => e.outcome),
  };
}

/** Predicted probability the family still remembers this instruction at time atMs. */
export function recallAt(mem: Pick<ItemMemory, 'halfLife' | 'lastReviewMs'>, atMs: number): number {
  if (mem.halfLife <= 0 || mem.lastReviewMs == null) return 0;
  const t = Math.max(0, atMs - mem.lastReviewMs) / DAY_MS;
  return Math.pow(2, -t / mem.halfLife);
}

/** Days after the last answer until recall drops below the bar (0 = due now). */
export function daysUntilDue(mem: ItemMemory): number {
  if (mem.halfLife <= 0) return 0;
  return mem.halfLife * Math.log2(1 / bar(mem.critical));
}

export function isDue(mem: ItemMemory, atMs: number): boolean {
  return recallAt(mem, atMs) < bar(mem.critical);
}

/** When the patient's teach-back began (first discharge answer), else the discharge date, else now. */
export function dischargeStartMs(attempts: Attempt[], dischargeDate?: string, nowMs = Date.now()): number {
  const first = attempts
    .filter((a) => a.session_kind === 'discharge')
    .map((a) => Date.parse(a.created_at))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)[0];
  if (first !== undefined) return first;
  const d = dischargeDate ? Date.parse(dischargeDate) : NaN;
  return Number.isFinite(d) ? d : nowMs;
}

/** The home call is the day-3 call: evaluate memory at day 3 after discharge, or now if later. */
export function followUpCallMs(attempts: Attempt[], dischargeDate?: string, nowMs = Date.now(), day = 3): number {
  return Math.max(nowMs, dischargeStartMs(attempts, dischargeDate, nowMs) + day * DAY_MS);
}

const riskOrder = (atMs: number) => (a: { item: Instruction; mem: ItemMemory }, b: { item: Instruction; mem: ItemMemory }) =>
  Number(b.item.critical) - Number(a.item.critical) ||
  recallAt(a.mem, atMs) - recallAt(b.mem, atMs) ||
  a.item.position - b.item.position;

/**
 * The discharge instructions to re-check on a follow-up call at atMs: those predicted to be
 * forgotten, critical first and weakest first, at most `max`. If nothing is due, the weakest
 * critical instruction is still re-checked (safety floor: a home call never skips the critical plan).
 */
export function selectRechecks(
  discharge: Instruction[],
  attempts: Attempt[],
  atMs: number,
  max = MAX_RECHECKS_PER_CALL,
): Instruction[] {
  const scored = discharge.map((item) => ({ item, mem: memoryFor(item, attempts) }));
  const due = scored.filter((s) => isDue(s.mem, atMs)).sort(riskOrder(atMs));
  if (due.length) return due.slice(0, max).map((s) => s.item);
  const floor = scored.filter((s) => s.item.critical).sort(riskOrder(atMs))[0] ?? scored.sort(riskOrder(atMs))[0];
  return floor ? [floor.item] : [];
}

export interface FollowUpCall {
  day: number;
  atMs: number;
  /** instruction ids re-checked on this call (projection assumes each re-check is answered correctly) */
  instructionIds: string[];
}

/**
 * Projected follow-up schedule: for each follow-up day, which instructions would be re-checked,
 * assuming every re-check is answered correctly (which spaces the next one further out).
 */
export function planFollowUps(discharge: Instruction[], attempts: Attempt[], startMs: number): FollowUpCall[] {
  const mems = new Map(discharge.map((i) => [i.id, memoryFor(i, attempts)]));
  return FOLLOW_UP_DAYS.map((day) => {
    const atMs = startMs + day * DAY_MS;
    const due = discharge
      .filter((i) => isDue(mems.get(i.id)!, atMs))
      .sort((a, b) => riskOrder(atMs)({ item: a, mem: mems.get(a.id)! }, { item: b, mem: mems.get(b.id)! }))
      .slice(0, MAX_RECHECKS_PER_CALL);
    for (const i of due) {
      const m = mems.get(i.id)!;
      mems.set(i.id, { ...m, tested: true, halfLife: nextHalfLife(m.halfLife, 'first_try', !m.tested), lastReviewMs: atMs });
    }
    return { day, atMs, instructionIds: due.map((i) => i.id) };
  });
}

export interface Readiness {
  ready: boolean;
  reasons: string[];
}

/** Comprehension as a discharge criterion: every critical instruction understood, no open alert. */
export function dischargeReadiness(discharge: Instruction[], attempts: Attempt[], alerts: Alert[]): Readiness {
  const reasons: string[] = [];
  const open = alerts.filter((a) => !a.resolved).length;
  if (open) reasons.push(`${open} open alert${open > 1 ? 's' : ''} to resolve`);
  for (const item of discharge.filter((i) => i.critical)) {
    const latest = attempts
      .filter((a) => a.instruction_id === item.id && a.session_kind === 'discharge')
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .pop();
    const name = item.text.split(':')[0];
    if (!latest) reasons.push(`${name}: not explained back yet`);
    else if (latest.verdict !== 'understood') reasons.push(`${name}: still ${latest.verdict}`);
  }
  return { ready: reasons.length === 0, reasons };
}
