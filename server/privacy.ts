// What someone who is NOT signed in as a nurse may see. Family screens, the projector and the jury's
// phones all read the same state; none of them needs a phone number or a real person's full name.
import type { DbState, Patient } from '../src/shared/types';

/** "+91 98102 44110" → "+91 ••••••••10" */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  const cc = phone.trim().startsWith('+') && digits.length > 10 ? `+${digits.slice(0, digits.length - 10)} ` : '';
  return `${cc}••••••••${digits.slice(-2)}`;
}

/** "Meena Kulkarni" → "M. K." */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts.slice(0, 3).map((p) => `${[...p][0].toUpperCase()}.`).join(' ') : '—';
}

function publicPatient(p: Patient): Patient {
  // field-study and jury entries are real people; the ward's sample patients are fictional
  const real = p.cohort === 'field' || p.cohort === 'jury';
  return {
    ...p,
    phone: maskPhone(p.phone),
    ...(p.asha ? { asha: { ...p.asha, phone: maskPhone(p.asha.phone) } } : {}),
    ...(real ? { name: initials(p.name), caregiver: initials(p.caregiver) } : {}),
  };
}

/** Open to anyone: the fictional ward, and the jury's own practice entries. Everybody else needs their family link. */
export const isOpenPatient = (p: Patient) => p.sample === true || p.cohort === 'jury';

/** Signed-out view: open patients plus those this browser holds a link for. No one else's records, and no plan drafts. */
export function publicState(s: DbState, linked: Set<string> = new Set()): DbState {
  const patients = s.patients.filter((p) => isOpenPatient(p) || linked.has(p.id));
  const ids = new Set(patients.map((p) => p.id));
  const mine = <T extends { patient_id: string | null }>(xs: T[]) => xs.filter((x) => x.patient_id === null || ids.has(x.patient_id));
  return {
    ...s,
    patients: patients.map(publicPatient),
    instructions: mine(s.instructions),
    attempts: mine(s.attempts),
    alerts: mine(s.alerts),
    questions: mine(s.questions),
    answers: mine(s.answers),
    doses: mine(s.doses),
    cases: mine(s.cases),
    history: mine(s.history),
    plans: [],
  };
}
