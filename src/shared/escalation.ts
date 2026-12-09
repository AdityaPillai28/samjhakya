// Escalation ladder.
//   urgent   (home red flag):  family told to call 108 (voice) → ward dashboard → on-call doctor → ASHA worker;
//                              not acknowledged by a nurse within ACK_MINUTES → auto-call the on-call doctor.
//   callback (not understood, missed critical dose, unanswered question): goes to the nurse's call-back queue.
import type { Alert, AlertKind, Escalation, Patient } from './types';

export const ACK_MINUTES = 10;

export function levelFor(kind: AlertKind): 'urgent' | 'callback' {
  return kind === 'red_flag' ? 'urgent' : 'callback';
}

export function initialEscalations(alert: Pick<Alert, 'kind'>, patient: Patient | undefined, atIso: string, smsEnabled = false): Escalation[] {
  if (levelFor(alert.kind) === 'callback') {
    return [{ to: 'ward', channel: 'dashboard', note: 'Added to the nurse call-back queue', at: atIso, simulated: false }];
  }
  const steps: Escalation[] = [
    { to: 'family', channel: 'voice', note: 'Family told by voice to call 108 now', at: atIso, simulated: false },
    { to: 'ward', channel: 'dashboard', note: 'Ward dashboard: urgent alert raised', at: atIso, simulated: false },
    { to: 'doctor', channel: 'sms', note: 'On-call cardiologist notified by SMS', at: atIso, simulated: !smsEnabled },
  ];
  if (patient?.asha) {
    steps.push({
      to: 'asha',
      channel: 'sms',
      note: `ASHA ${patient.asha.name} (${patient.asha.area}) asked to check on the family`,
      at: atIso,
      simulated: !smsEnabled,
    });
  }
  return steps;
}

/** The escalation to add now, if an urgent alert has waited too long for a nurse. */
export function overdueEscalation(alert: Alert, nowMs: number, smsEnabled = false): Escalation | null {
  if (alert.resolved || alert.acknowledged_at || (alert.level ?? levelFor(alert.kind)) !== 'urgent') return null;
  if (alert.escalations?.some((e) => e.to === 'doctor' && e.channel === 'call')) return null;
  if (nowMs - Date.parse(alert.created_at) < ACK_MINUTES * 60_000) return null;
  return {
    to: 'doctor',
    channel: 'call',
    note: `Not acknowledged in ${ACK_MINUTES} min: auto-call to the on-call doctor`,
    at: new Date(nowMs).toISOString(),
    simulated: !smsEnabled,
  };
}

/** Nurse call-back queue: urgent first, then unacknowledged, then oldest. */
export function callbackQueue(alerts: Alert[]): Alert[] {
  const rank = (a: Alert) => ((a.level ?? levelFor(a.kind)) === 'urgent' ? 0 : 1);
  return alerts
    .filter((a) => !a.resolved)
    .sort((a, b) => rank(a) - rank(b) || Number(!!a.acknowledged_at) - Number(!!b.acknowledged_at) || a.created_at.localeCompare(b.created_at));
}
