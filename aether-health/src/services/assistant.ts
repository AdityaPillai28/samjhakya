// Simulated clinical assistant. Answers are computed from the live (synthetic) store — it does not
// call a language model and never invents data. Each answer says which parts are measured
// observations and which are simulated model estimates, and that a clinician must review it.
import { differenceInDays, differenceInHours } from 'date-fns';
import type { Patient } from '@/types';
import type { DbState } from '@/data/seed';
import { DEPT, DEPARTMENTS, DOCTOR } from '@/data/reference';
import { historyFor, latest, RISK_LABEL, riskFor, vitalsFor } from '@/data/clinical';
import { fmtDate, fmtRelative } from '@/utils/format';

export interface AssistantAnswer {
  intro: string;
  items?: { title: string; detail: string; href?: string; tone?: 'crit' | 'warn' | 'ok' | 'neutral' }[];
  measured?: string;
  estimated?: string;
  followUps?: string[];
}

export const SUGGESTED = [
  'Which patients require urgent review?',
  "Summarize today's ICU activity.",
  'Show patients with worsening vital sign trends.',
  'Which departments are experiencing high demand?',
  "Summarize this patient's admission history.",
];

const inpatients = (s: DbState) => s.patients.filter((p) => p.status !== 'discharged');
const bedOf = (s: DbState, p: Patient) => s.beds.find((b) => b.id === p.bedId)?.label ?? '—';

export function answer(q: string, s: DbState, ctxPatientId?: string): AssistantAnswer {
  const t = q.toLowerCase();

  if (/urgent|review|deteriorat|sickest|priority/.test(t) && !/history|summar/.test(t)) {
    const ranked = inpatients(s)
      .map((p) => ({ p, r: riskFor(p) }))
      .sort((a, b) => b.r.score - a.r.score)
      .slice(0, 5);
    return {
      intro: `${ranked.length} patients have the highest simulated deterioration risk right now. Highest first:`,
      items: ranked.map(({ p, r }) => ({
        title: `${p.name} · ${DEPT[p.departmentId].name} ${bedOf(s, p)}`,
        detail: `Risk ${r.score} (${RISK_LABEL[r.category]}, ${r.trend >= 0 ? '+' : ''}${r.trend} in 24 h). Drivers: ${r.factors.slice(0, 3).map((f) => f.name).join(', ') || 'none flagged'}.`,
        href: `/patients/${p.id}`,
        tone: r.category === 'very-high' ? 'crit' : r.category === 'high' ? 'warn' : 'neutral',
      })),
      measured: 'Vital signs, lab values and bed locations from the record.',
      estimated: 'Risk scores and 24-hour trends are simulated model outputs.',
      followUps: ['Show patients with worsening vital sign trends.', "Summarize today's ICU activity."],
    };
  }

  if (/icu|intensive/.test(t)) {
    const icuBeds = s.beds.filter((b) => b.departmentId === 'icu');
    const occ = icuBeds.filter((b) => b.state === 'occupied').length;
    const icuPts = inpatients(s).filter((p) => p.departmentId === 'icu');
    const crit = icuPts.filter((p) => p.status === 'critical');
    const newAdm = icuPts.filter((p) => differenceInHours(new Date(), new Date(p.admittedAt)) < 24).length;
    const alertsToday = s.alerts.filter((a) => icuPts.some((p) => p.id === a.patientId) && differenceInHours(new Date(), new Date(a.createdAt)) < 24);
    const open = alertsToday.filter((a) => !a.acknowledgedAt).length;
    return {
      intro: `ICU is at ${occ} of ${icuBeds.length} beds (${Math.round((occ / icuBeds.length) * 100)}%). ${crit.length} patients are critical, ${newAdm} were admitted in the last 24 hours, and ${alertsToday.length} alerts fired today (${open} still unacknowledged).`,
      items: crit.map((p) => {
        const a = s.alerts.filter((x) => x.patientId === p.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
        return { title: `${p.name} · ${bedOf(s, p)}`, detail: `${p.primaryDiagnosis}.${a ? ` Latest alert: ${a.title} (${fmtRelative(a.createdAt)}).` : ''}`, href: `/patients/${p.id}`, tone: 'crit' as const };
      }),
      measured: 'Bed occupancy, admissions and alerts are recorded events.',
      followUps: ['Which patients require urgent review?', 'Which departments are experiencing high demand?'],
    };
  }

  if (/worsen|trend|vital|declin/.test(t)) {
    const worsening = inpatients(s)
      .map((p) => ({ p, r: riskFor(p), v: vitalsFor(p) }))
      .filter((x) => x.r.trend >= 6)
      .sort((a, b) => b.r.trend - a.r.trend)
      .slice(0, 6);
    if (!worsening.length) return { intro: 'No admitted patient shows a sustained worsening trend over the last 24 hours.', measured: 'Based on recorded vital signs.' };
    return {
      intro: `${worsening.length} patients show worsening vital-sign patterns over the last 24 hours:`,
      items: worsening.map(({ p, r, v }) => {
        const hr = latest(v[0]);
        const spo2 = latest(v[2]);
        return {
          title: `${p.name} · ${DEPT[p.departmentId].name}`,
          detail: `HR ${hr?.value ?? '—'} bpm, SpO₂ ${spo2?.value ?? '—'}%. Risk up ${r.trend} points in 24 h.`,
          href: `/patients/${p.id}`,
          tone: r.trend > 15 ? 'crit' : 'warn',
        };
      }),
      measured: 'Heart rate and SpO₂ values are the latest recorded readings.',
      estimated: 'The 24-hour risk change is a simulated model output.',
    };
  }

  if (/department|demand|capacity|busy|occupan/.test(t)) {
    const rows = DEPARTMENTS.map((d) => {
      const beds = s.beds.filter((b) => b.departmentId === d.id);
      const occ = beds.filter((b) => b.state === 'occupied').length;
      return { d, pct: Math.round((occ / beds.length) * 100), occ, total: beds.length };
    }).sort((a, b) => b.pct - a.pct);
    const high = rows.filter((r) => r.pct >= 80);
    return {
      intro: high.length
        ? `${high.length} department${high.length === 1 ? ' is' : 's are'} at or above 80% occupancy:`
        : 'No department is above 80% occupancy. Highest first:',
      items: (high.length ? high : rows.slice(0, 3)).map((r) => ({
        title: `${r.d.name} · ${r.pct}%`,
        detail: `${r.occ} of ${r.total} beds occupied · average outpatient wait ${r.d.avgWaitMin} min.`,
        href: '/beds',
        tone: r.pct >= 90 ? 'crit' : r.pct >= 80 ? 'warn' : 'neutral',
      })),
      measured: 'Occupancy from the bed board; waiting times from clinic check-in records.',
      followUps: ["Summarize today's ICU activity."],
    };
  }

  if (/history|summar|admission|this patient/.test(t)) {
    const byName = s.patients.find((p) => t.includes(p.name.toLowerCase()));
    const p = byName ?? s.patients.find((x) => x.id === ctxPatientId);
    if (!p) return { intro: 'Open a patient’s profile (or name the patient) and ask again: I summarise the patient currently on screen.' };
    const h = historyFor(p);
    const days = differenceInDays(new Date(), new Date(p.admittedAt));
    const r = riskFor(p);
    return {
      intro: `${p.name}, ${p.age} ${p.gender === 'Female' ? 'F' : 'M'}, admitted ${fmtDate(p.admittedAt)} (${days === 0 ? 'today' : `day ${days + 1}`}) to ${DEPT[p.departmentId].name} under ${DOCTOR[p.doctorId]?.name}. Working diagnosis: ${p.primaryDiagnosis}. Background: ${p.conditions.join(', ') || 'nil significant'}. Allergies: ${p.allergies.join(', ') || 'none recorded'}.`,
      items: h.slice(0, 5).map((e) => ({ title: `${fmtDate(e.at)} · ${e.title}`, detail: e.detail, tone: 'neutral' as const })),
      measured: 'Admission details, diagnoses and timeline from the record.',
      estimated: p.status === 'discharged' ? undefined : `Current simulated deterioration risk: ${r.score} (${RISK_LABEL[r.category]}).`,
    };
  }

  return {
    intro: 'I can triage the ward, summarise ICU activity, find worsening trends, compare department demand, or summarise the patient on screen. Try one of these:',
    followUps: SUGGESTED,
  };
}
