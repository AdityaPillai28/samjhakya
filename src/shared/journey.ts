// Care-journey orchestrator: the 30 days after discharge as ONE plan of voice touchpoints.
// Every contact with the family (bedside teach-back, spaced re-check calls, dose reminders,
// OPD reminder, day-30 outcome call) is derived from the discharge plan and the memory model,
// and shows its live status. This is what the scheduler executes and what the nurse sees.
import { adherence, doseSchedule } from './doses';
import { DAY_MS, dischargeReadiness, dischargeStartMs, planFollowUps } from './memory';
import { orderItems } from './engine';
import type { Alert, Attempt, DoseLog, Instruction, Patient } from './types';

export const JOURNEY_DAYS = 30;

export type TouchpointKind = 'teachback' | 'recheck_call' | 'dose_calls' | 'opd_reminder' | 'opd_visit' | 'outcome_call' | 'emergency';
export type TouchpointStatus = 'done' | 'due' | 'upcoming' | 'missed' | 'attention';

export interface Touchpoint {
  id: string;
  day: number;
  atMs: number;
  kind: TouchpointKind;
  title: string;
  detail: string;
  status: TouchpointStatus;
  channel: 'bedside voice' | 'phone call' | 'phone + WhatsApp' | 'in person' | 'alert';
}

/** Follow-up calls that actually happened: day-3-kind attempts grouped into sessions (gap > 30 min = new call). */
export function followUpSessions(attempts: Attempt[]): number[] {
  const times = attempts
    .filter((a) => a.session_kind === 'day3')
    .map((a) => Date.parse(a.created_at))
    .sort((a, b) => a - b);
  const starts: number[] = [];
  for (const t of times) if (!starts.length || t - starts[starts.length - 1] > 30 * 60_000) starts.push(t);
  return starts;
}

function timeStatus(atMs: number, nowMs: number): TouchpointStatus {
  if (nowMs < atMs) return 'upcoming';
  if (nowMs < atMs + DAY_MS) return 'due';
  return 'missed';
}

export function careJourney(input: {
  patient: Patient;
  items: Instruction[];
  attempts: Attempt[];
  alerts: Alert[];
  doses: DoseLog[];
  nowMs?: number;
}): Touchpoint[] {
  const now = input.nowMs ?? Date.now();
  const discharge = orderItems(input.items.filter((i) => i.stage === 'discharge'));
  const start = dischargeStartMs(input.attempts, input.patient.discharge_date, now);
  const nameOf = (id: string) => input.items.find((i) => i.id === id)?.text.split(/[:(]/)[0].trim() ?? id;
  const out: Touchpoint[] = [];

  // Day 0: bedside teach-back
  const ready = dischargeReadiness(discharge, input.attempts, input.alerts.filter((a) => a.kind !== 'question'));
  const askedAtBedside = input.attempts.some((a) => a.session_kind === 'discharge');
  out.push({
    id: 'teachback',
    day: 0,
    atMs: start,
    kind: 'teachback',
    title: 'Bedside teach-back',
    detail: ready.ready ? 'Every critical instruction explained back' : askedAtBedside ? ready.reasons.slice(0, 2).join(' · ') : 'Family explains each instruction back, by voice',
    status: ready.ready ? 'done' : askedAtBedside ? 'attention' : 'due',
    channel: 'bedside voice',
  });

  // Spaced re-check calls (memory model)
  const sessions = followUpSessions(input.attempts);
  planFollowUps(discharge, input.attempts, start).forEach((c, i) => {
    const names = c.instructionIds.map(nameOf);
    out.push({
      id: `recheck-${c.day}`,
      day: c.day,
      atMs: c.atMs,
      kind: 'recheck_call',
      title: `Follow-up call · day ${c.day}`,
      detail: `${names.length ? `Re-check: ${names.join(', ')}` : 'Nothing predicted to be forgotten'} + danger-sign questions`,
      status: sessions.length > i ? 'done' : timeStatus(c.atMs, now),
      channel: 'phone call',
    });
  });

  // Dose reminder calls (daily)
  const sched = doseSchedule(discharge);
  if (sched.length) {
    const a = adherence(input.doses);
    const perDay = sched.length;
    out.push({
      id: 'doses',
      day: 1,
      atMs: start + DAY_MS,
      kind: 'dose_calls',
      title: `Dose reminder calls · ${perDay} a day for ${JOURNEY_DAYS} days`,
      detail: a.pct === null ? `${sched.map((d) => `${d.name} ${d.time}`).join(' · ')}` : `${a.pct}% given so far · ${a.missed} missed`,
      status: a.missed > 0 ? 'attention' : a.pct === null ? timeStatus(start + DAY_MS, now) === 'missed' ? 'due' : 'upcoming' : 'done',
      channel: 'phone call',
    });
  }

  // OPD visit + reminder the day before, read from the plan ("Follow-up in Cardiology OPD after 7 days")
  for (const ins of discharge) {
    const m = ins.text.match(/(?:follow[- ]?up|opd|review|visit)[^.]*?after\s+(\d{1,2})\s+days?/i);
    if (!m) continue;
    const day = Number(m[1]);
    const where = ins.text.match(/in ([A-Z][\w ]*OPD)/)?.[1] ?? 'OPD';
    out.push({
      id: 'opd-reminder',
      day: day - 1,
      atMs: start + (day - 1) * DAY_MS,
      kind: 'opd_reminder',
      title: `Appointment reminder call · day ${day - 1}`,
      detail: `“Tomorrow is the ${where} visit.” Reschedule by voice if needed`,
      status: timeStatus(start + (day - 1) * DAY_MS, now),
      channel: 'phone + WhatsApp',
    });
    out.push({
      id: 'opd-visit',
      day,
      atMs: start + day * DAY_MS,
      kind: 'opd_visit',
      title: `${where} visit · day ${day}`,
      detail: 'Attendance confirmed by the OPD desk',
      status: now < start + day * DAY_MS ? 'upcoming' : 'due',
      channel: 'in person',
    });
    break;
  }

  // Emergencies reported at home
  for (const al of input.alerts.filter((x) => x.kind === 'red_flag')) {
    const t = Date.parse(al.created_at);
    out.push({
      id: `emergency-${al.id}`,
      day: Math.max(0, Math.floor((t - start) / DAY_MS)),
      atMs: t,
      kind: 'emergency',
      title: 'Danger sign reported',
      detail: al.reason,
      status: al.resolved ? 'done' : 'attention',
      channel: 'alert',
    });
  }

  // Day 30: outcome call (feeds the hospital's readmission metric and re-fits the risk model)
  out.push({
    id: 'outcome',
    day: JOURNEY_DAYS,
    atMs: start + JOURNEY_DAYS * DAY_MS,
    kind: 'outcome_call',
    title: '30-day outcome call',
    detail: 'Readmitted? Still on all medicines? Satisfied? Closes the loop for the hospital',
    status: timeStatus(start + JOURNEY_DAYS * DAY_MS, now),
    channel: 'phone call',
  });

  return out.sort((a, b) => a.day - b.day || a.atMs - b.atMs);
}

/** Number of automated voice touchpoints the journey schedules (for capacity/cost planning). */
export function plannedVoiceContacts(journey: Touchpoint[], dosesPerDay: number): number {
  const calls = journey.filter((t) => t.channel === 'phone call' || t.channel === 'phone + WhatsApp' || t.channel === 'bedside voice').length;
  return calls - (dosesPerDay ? 1 : 0) + dosesPerDay * JOURNEY_DAYS;
}
