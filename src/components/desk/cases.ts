// The desk's view of cases: where they come from, how they are grouped, and how time left is said.
import { useEffect, useState } from 'react';
import { nurseToken } from '../../api';
import type { CareCase, CaseOwner, CaseKind } from '../../shared/cases/types';
import type { DbState, Lang, Patient } from '../../shared/types';

export type Bucket = 'now' | 'waiting' | 'family' | 'solved';

/** The app may not close this one: the answer changes a medicine, so a person phones and hears it back. */
export const byPhone = (c: CareCase) => c.status === 'answered' && c.facts.confirm_by === 'phone';

const isToday = (iso: string | undefined, now: number) => !!iso && new Date(iso).toDateString() === new Date(now).toDateString();

export function bucketOf(c: CareCase, now: number): Bucket | null {
  if (c.status === 'solved') return isToday(c.solved_at, now) ? 'solved' : null;
  if (c.status === 'answered' && !byPhone(c)) return 'family';
  return c.urgency === 'now' || new Date(c.due_at).getTime() <= now ? 'now' : 'waiting';
}

export function groupCases(cases: CareCase[], now: number) {
  const g: Record<Bucket, CareCase[]> = { now: [], waiting: [], family: [], solved: [] };
  for (const c of cases) {
    const b = bucketOf(c, now);
    if (b) g[b].push(c);
  }
  const byDue = (a: CareCase, b: CareCase) => a.due_at.localeCompare(b.due_at);
  g.now.sort(byDue);
  g.waiting.sort(byDue);
  g.family.sort((a, b) => (latestAt(b) ?? '').localeCompare(latestAt(a) ?? ''));
  g.solved.sort((a, b) => (b.solved_at ?? '').localeCompare(a.solved_at ?? ''));
  return g;
}

const latestAt = (c: CareCase) => c.events[c.events.length - 1]?.at ?? c.opened_at;

/** "52 min left", "3 h 10 left", "12 min overdue". Always text, never colour alone. */
export function timeLeft(dueIso: string, now: number): { text: string; overdue: boolean; minutes: number } {
  const mins = Math.round((new Date(dueIso).getTime() - now) / 60_000);
  const abs = Math.abs(mins);
  const span = abs < 60 ? `${abs} min` : `${Math.floor(abs / 60)} h${abs % 60 ? ` ${abs % 60}` : ''}`;
  return mins >= 0 ? { text: `${span} left`, overdue: false, minutes: mins } : { text: `${span} overdue`, overdue: true, minutes: mins };
}

/** Re-renders every 30 s so countdowns stay true. */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export const OWNER_LABEL: Record<CaseOwner | 'app', string> = {
  nurse: 'Nurse',
  doctor: 'Doctor',
  pharmacist: 'Pharmacist',
  opd_desk: 'OPD desk',
  asha: 'ASHA worker',
  family: 'Family',
  app: 'SamjhaKya',
};

export const KIND_LABEL: Record<CaseKind, string> = {
  emergency: 'Emergency',
  symptom: 'Symptom',
  stop_medicine: 'Told to stop a medicine',
  medicine_supply: 'Medicine supply',
  medicine_mixup: 'Medicine mix-up',
  dose_problem: 'Dose problem',
  appointment: 'Appointment',
  papers: 'Papers',
  wellbeing: 'Wellbeing',
  question: 'Question',
};

export const LANG_NAME: Record<Lang, string> = { hi: 'Hindi', kn: 'Kannada', en: 'English' };
/** Browser dictation language for the clinician's reply. */
export const DICTATE_LANG: Record<Lang, string> = { hi: 'hi-IN', kn: 'kn-IN', en: 'en-IN' };

export const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

/** Days since discharge, from the patient's discharge date; null if it can't be read. */
export function dayAtHome(p: Patient, now: number): number | null {
  const d = new Date(`${p.discharge_date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor((new Date(now).setHours(0, 0, 0, 0) - d.getTime()) / 86_400_000);
}

/**
 * What the clinician needs to answer: the engine's facts when present, otherwise only what the record
 * holds (condition, critical medicines, the instruction the case is about). Nothing is invented.
 */
export function factsFor(c: CareCase, state: DbState): [string, string][] {
  const p = state.patients.find((x) => x.id === c.patient_id);
  const out: [string, string][] = [];
  if (p) out.push(['Condition', p.condition]);
  const ins = c.instruction_id ? state.instructions.find((i) => i.id === c.instruction_id) : undefined;
  if (ins) out.push(['About', ins.text]);
  const crit = state.instructions
    .filter((i) => i.patient_id === c.patient_id && i.critical && i.medication)
    .map((i) => `${i.medication!.generic}${i.medication!.strength ? ` ${i.medication!.strength}` : ''}`);
  if (crit.length) out.push(['Critical medicines', [...new Set(crit)].join(', ')]);
  const doses = state.doses.filter((d) => d.patient_id === c.patient_id && d.status !== 'unclear').sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (doses[0]) out.push(['Last dose checked', `${doses[0].medicine}, ${doses[0].slot}, ${doses[0].status === 'taken' ? 'given' : 'missed'}`]);
  for (const [k, label] of FACT_LABEL) if (c.facts[k]) out.push([label, c.facts[k]]);
  return out;
}

/** Engine facts worth a clinician's eyes. Internal ones (question_id, confirm_by …) stay internal. */
const FACT_LABEL: [string, string][] = [
  ['sign', 'Danger sign'],
  ['symptom', 'Symptom'],
  ['finding', 'What we found'],
  ['asked_by', 'Asked by'],
  ['source', 'Came from'],
  ['problem', 'Problem'],
  ['reason', 'Reason'],
  ['tablets_left', 'Tablets left'],
];

/** POST as the signed-in nurse. Throws with the server's message. */
export async function nursePost<T>(path: string, body: unknown = {}): Promise<T> {
  const token = nurseToken.get();
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    nurseToken.set(null);
    throw new Error('Your sign-in expired. Enter the ward PIN again.');
  }
  if (!res.ok) throw new Error((data as { error?: string }).error || `The server returned ${res.status}.`);
  return data as T;
}

export const takeCase = (id: string, owner?: CaseOwner) => nursePost<CareCase>(`/api/cases/${encodeURIComponent(id)}/take`, owner ? { owner } : {});
export const confirmByPhone = (id: string, transcript: string) => nursePost<CareCase>(`/api/cases/${encodeURIComponent(id)}/confirm-by-phone`, { transcript });
export const callWithAnswer = (id: string) => nursePost<{ mode: 'twilio' | 'simulated'; message?: string }>(`/api/cases/${encodeURIComponent(id)}/call`);
export const answerCase = (id: string, text: string, say_back: string[]) =>
  nursePost<CareCase>(`/api/cases/${encodeURIComponent(id)}/answer`, { text, say_back });
