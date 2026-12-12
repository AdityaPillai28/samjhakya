// Per-patient clinical detail, generated deterministically from the patient id and current status.
// Physiology is coherent: a critical septic patient is tachycardic, hypotensive and febrile together,
// trending worse over the last hours, rather than random noise. All values are synthetic.
import { subDays, subHours, subMinutes, subYears } from 'date-fns';
import type {
  ClinicalNote,
  ClinicalStatus,
  HistoryEvent,
  LabResult,
  Medication,
  Patient,
  RiskAssessment,
  VitalKey,
  VitalSeries,
} from '@/types';
import { rng } from '@/utils/random';
import { DOCTOR, NURSES } from './reference';

type Base = { hr: number; sys: number; dia: number; spo2: number; temp: number; rr: number; glucose: number };

const BASE: Record<ClinicalStatus, Base> = {
  stable: { hr: 76, sys: 124, dia: 78, spo2: 97, temp: 36.8, rr: 15, glucose: 118 },
  discharged: { hr: 74, sys: 122, dia: 78, spo2: 98, temp: 36.7, rr: 14, glucose: 110 },
  observation: { hr: 98, sys: 146, dia: 90, spo2: 94, temp: 37.8, rr: 20, glucose: 172 },
  critical: { hr: 116, sys: 94, dia: 56, spo2: 91, temp: 38.5, rr: 25, glucose: 206 },
};

/** Direction each vital drifts as a patient gets worse (per unit of "severity"). */
const WORSEN: Base = { hr: 14, sys: -12, dia: -7, spo2: -2.2, temp: 0.4, rr: 4, glucose: 18 };

export const VITAL_META: Record<VitalKey, { label: string; unit: string; normal: [number, number]; staleAfterMin: number; every: number }> = {
  hr: { label: 'Heart rate', unit: 'bpm', normal: [60, 100], staleAfterMin: 60, every: 30 },
  bp: { label: 'Blood pressure', unit: 'mmHg', normal: [90, 140], staleAfterMin: 240, every: 60 },
  spo2: { label: 'Oxygen saturation', unit: '%', normal: [95, 100], staleAfterMin: 60, every: 30 },
  temp: { label: 'Body temperature', unit: '°C', normal: [36.1, 37.5], staleAfterMin: 360, every: 120 },
  rr: { label: 'Respiratory rate', unit: '/min', normal: [12, 20], staleAfterMin: 240, every: 60 },
  glucose: { label: 'Blood glucose', unit: 'mg/dL', normal: [70, 180], staleAfterMin: 480, every: 240 },
};

/** Round "now" to 5 minutes so generated series stay stable while a page is open. */
const anchor = () => {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() - (d.getMinutes() % 5));
  return d;
};

const cache = new Map<string, unknown>();
function memo<T>(key: string, f: () => T): T {
  if (!cache.has(key)) cache.set(key, f());
  return cache.get(key) as T;
}
export const clearClinicalCache = () => cache.clear();

function baseline(p: Patient): Base {
  const r = rng(`base-${p.id}`);
  const b = { ...BASE[p.status] };
  const kid = p.age < 12;
  return {
    hr: b.hr + r.normal(0, 4) + (kid ? 28 : 0),
    sys: b.sys + r.normal(0, 5) + (p.conditions.includes('Hypertension') ? 10 : 0) - (kid ? 22 : 0),
    dia: b.dia + r.normal(0, 3) - (kid ? 12 : 0),
    spo2: b.spo2 + r.normal(0, 0.6),
    temp: b.temp + r.normal(0, 0.15),
    rr: b.rr + r.normal(0, 1) + (kid ? 8 : 0),
    glucose: b.glucose + r.normal(0, 10) + (p.conditions.includes('Type 2 diabetes') ? 40 : 0),
  };
}

export function vitalsFor(p: Patient): VitalSeries[] {
  const now = anchor();
  return memo(`vitals-${p.id}-${p.status}-${now.getTime()}`, () => {
    const r = rng(`vitals-${p.id}`);
    const b = baseline(p);
    // Critical patients worsen over the last 8 hours; observation patients wobble; stable patients improve slightly.
    const sev = (hoursAgo: number) =>
      p.status === 'critical' ? Math.max(0, (8 - hoursAgo) / 8) : p.status === 'observation' ? 0.3 * Math.sin(hoursAgo / 3) : -0.15 * Math.max(0, (24 - hoursAgo) / 24);
    const series = (key: VitalKey): VitalSeries => {
      const meta = VITAL_META[key];
      // Last reading offset: monitored vitals are fresh; spot checks may be stale.
      const staleRoll = r.next();
      const lastOffset =
        key === 'hr' || key === 'spo2'
          ? p.status === 'discharged'
            ? 60 * 24
            : r.int(1, 9)
          : staleRoll < 0.18
            ? meta.staleAfterMin + r.int(20, 180)
            : r.int(5, meta.staleAfterMin - 10);
      const readings = [];
      const n = Math.floor((24 * 60) / meta.every);
      for (let i = n - 1; i >= 0; i--) {
        const minsAgo = lastOffset + i * meta.every;
        const h = minsAgo / 60;
        const s = sev(h);
        const jitter = (sd: number) => r.normal(0, sd);
        const at = subMinutes(now, minsAgo).toISOString();
        switch (key) {
          case 'hr':
            readings.push({ at, value: Math.round(b.hr + WORSEN.hr * s + jitter(2.5)) });
            break;
          case 'bp':
            readings.push({ at, value: Math.round(b.sys + WORSEN.sys * s + jitter(4)), value2: Math.round(b.dia + WORSEN.dia * s + jitter(3)) });
            break;
          case 'spo2':
            readings.push({ at, value: Math.min(100, Math.round(b.spo2 + WORSEN.spo2 * s + jitter(0.5))) });
            break;
          case 'temp':
            readings.push({ at, value: Math.round((b.temp + WORSEN.temp * s + jitter(0.08)) * 10) / 10 });
            break;
          case 'rr':
            readings.push({ at, value: Math.round(b.rr + WORSEN.rr * s + jitter(1)) });
            break;
          case 'glucose':
            readings.push({ at, value: Math.round(b.glucose + WORSEN.glucose * s + jitter(8)) });
            break;
        }
      }
      // Pediatric patients have no routine glucose: show it as missing, not as zero.
      const missing = key === 'glucose' && p.age < 12 && !p.conditions.includes('Type 2 diabetes');
      return { key, label: meta.label, unit: meta.unit, normal: meta.normal, staleAfterMin: meta.staleAfterMin, readings: missing ? [] : readings, missing };
    };
    return (['hr', 'bp', 'spo2', 'temp', 'rr', 'glucose'] as VitalKey[]).map(series);
  });
}

export const latest = (s: VitalSeries) => s.readings[s.readings.length - 1];
export const minutesSince = (iso: string) => Math.round((Date.now() - new Date(iso).getTime()) / 60000);
export const isStale = (s: VitalSeries) => !s.readings.length || minutesSince(latest(s).at) > s.staleAfterMin;

export function vitalFlag(s: VitalSeries): 'normal' | 'high' | 'low' {
  const l = latest(s);
  if (!l) return 'normal';
  if (l.value > s.normal[1]) return 'high';
  if (l.value < s.normal[0]) return 'low';
  return 'normal';
}

/* ------------------------------ risk (simulated) ------------------------------ */

/** NEWS2-style points per vital (simplified, illustrative). */
function points(key: VitalKey, v: number): number {
  switch (key) {
    case 'rr':
      return v <= 8 ? 3 : v <= 11 ? 1 : v <= 20 ? 0 : v <= 24 ? 2 : 3;
    case 'spo2':
      return v <= 91 ? 3 : v <= 93 ? 2 : v <= 95 ? 1 : 0;
    case 'bp':
      return v <= 90 ? 3 : v <= 100 ? 2 : v <= 110 ? 1 : v <= 219 ? 0 : 3;
    case 'hr':
      return v <= 40 ? 3 : v <= 50 ? 1 : v <= 90 ? 0 : v <= 110 ? 1 : v <= 130 ? 2 : 3;
    case 'temp':
      return v <= 35 ? 3 : v <= 36 ? 1 : v <= 38 ? 0 : v <= 39 ? 1 : 2;
    default:
      return 0;
  }
}

const FACTOR_LABEL: Record<VitalKey, string> = { hr: 'Heart rate', bp: 'Systolic BP', spo2: 'SpO₂', temp: 'Temperature', rr: 'Respiratory rate', glucose: 'Glucose' };

export function riskFor(p: Patient): RiskAssessment {
  const now = anchor();
  return memo(`risk-${p.id}-${p.status}-${now.getTime()}`, () => {
    const vit = vitalsFor(p);
    const r = rng(`risk-${p.id}`);
    const factors: RiskAssessment['factors'] = [];
    let raw = 0;
    for (const s of vit) {
      const l = latest(s);
      if (!l || s.key === 'glucose') continue;
      const pts = points(s.key, l.value);
      if (pts > 0) {
        raw += pts;
        factors.push({
          name: FACTOR_LABEL[s.key],
          weight: pts * 7.5,
          detail: `${s.key === 'bp' ? `${l.value}/${l.value2}` : l.value} ${s.unit}, outside ${s.normal[0]}–${s.normal[1]}`,
        });
      }
    }
    if (p.age >= 65) {
      raw += 1.5;
      factors.push({ name: 'Age', weight: 11, detail: `${p.age} years` });
    }
    if (p.conditions.length >= 2) {
      raw += 1;
      factors.push({ name: 'Comorbidities', weight: 7.5, detail: p.conditions.slice(0, 3).join(', ') });
    }
    const lactate = p.status === 'critical' ? 3.4 + r.float(0, 1.6) : p.status === 'observation' ? 1.6 + r.float(0, 0.8) : 0.9 + r.float(0, 0.5);
    if (lactate > 2) {
      raw += 2;
      factors.push({ name: 'Lactate', weight: 15, detail: `${lactate.toFixed(1)} mmol/L (lab, 2 h ago)` });
    }
    factors.sort((a, b) => b.weight - a.weight);
    const score = Math.max(3, Math.min(97, Math.round(raw * 6.2 + r.float(0, 6))));
    const category: RiskAssessment['category'] = score >= 70 ? 'very-high' : score >= 45 ? 'high' : score >= 20 ? 'moderate' : 'low';

    const history: RiskAssessment['history'] = [];
    for (let h = 47; h >= 0; h--) {
      const drift = p.status === 'critical' ? -Math.max(0, h - 4) * 0.9 : p.status === 'observation' ? Math.sin(h / 5) * 5 : h * 0.12;
      const s = Math.max(2, Math.min(98, Math.round(score + drift + r.normal(0, 2))));
      const width = 6 + (h / 47) * 4;
      history.push({ at: subHours(now, h).toISOString(), score: s, lower: Math.max(0, s - width), upper: Math.min(100, s + width) });
    }
    history[history.length - 1].score = score;
    const trend = score - history[history.length - 25].score;
    const staleCount = vit.filter((s) => s.missing || isStale(s)).length;
    const completeness = Math.max(0.5, 1 - staleCount * 0.09 - (p.status === 'critical' ? 0 : r.float(0, 0.05)));
    const sepsis = Math.round(
      Math.min(96, (p.status === 'critical' ? 52 : p.status === 'observation' ? 22 : 5) + (lactate > 2 ? 14 : 0) + (latest(vit[3])?.value > 38 ? 9 : 0) + r.float(0, 8)),
    );
    const readmission = Math.round(Math.min(90, 8 + p.conditions.length * 7 + (p.age > 65 ? 10 : 0) + (p.status === 'critical' ? 14 : 0) + r.float(0, 10)));
    return { score, category, trend, factors: factors.slice(0, 6), history, completeness, sepsis, readmission, assessedAt: subMinutes(now, r.int(2, 14)).toISOString() };
  });
}

export const RISK_LABEL: Record<RiskAssessment['category'], string> = { low: 'Low', moderate: 'Moderate', high: 'High', 'very-high': 'Very high' };

/* ------------------------------ history, meds, labs, notes ------------------------------ */

export function historyFor(p: Patient): HistoryEvent[] {
  return memo(`hist-${p.id}-${p.status}`, () => {
    const r = rng(`hist-${p.id}`);
    const doc = DOCTOR[p.doctorId]?.name ?? 'Attending physician';
    const adm = new Date(p.admittedAt);
    const ev: HistoryEvent[] = [
      { at: p.admittedAt, kind: 'admission', title: `Admitted to ${p.departmentId === 'icu' ? 'ICU' : 'ward'}`, detail: `Presenting with ${p.primaryDiagnosis.toLowerCase()}. Admitted under ${doc}.`, by: doc },
      { at: new Date(adm.getTime() + 50 * 60000).toISOString(), kind: 'lab', title: 'Admission bloods', detail: 'CBC, metabolic panel, CRP and coagulation profile sent.', by: r.pick(NURSES) },
      { at: new Date(adm.getTime() + 3 * 3600000).toISOString(), kind: 'diagnosis', title: 'Working diagnosis confirmed', detail: p.primaryDiagnosis, by: doc },
    ];
    if (p.status === 'critical')
      ev.push({ at: subHours(new Date(), r.int(3, 9)).toISOString(), kind: 'transfer', title: 'Escalated to higher level of care', detail: 'Early-warning score ≥ 7 on two consecutive observations.', by: doc });
    if (p.status === 'discharged' && p.dischargedAt)
      ev.push({ at: p.dischargedAt, kind: 'discharge', title: 'Discharged home', detail: 'Medicines reconciled; follow-up booked in 2 weeks.', by: doc });
    ev.push(
      ...p.conditions.map((c, i) => ({
        at: subYears(adm, 2 + i * 2).toISOString(),
        kind: 'diagnosis' as const,
        title: c,
        detail: 'Long-term condition, managed in primary care.',
        by: 'External record',
      })),
      { at: subDays(adm, r.int(90, 500)).toISOString(), kind: 'visit', title: 'Outpatient review', detail: 'Routine follow-up; medicines continued.', by: doc },
    );
    if (r.chance(0.4)) ev.push({ at: subYears(adm, r.int(3, 9)).toISOString(), kind: 'procedure', title: r.pick(['Laparoscopic cholecystectomy', 'Appendectomy', 'Cataract surgery, right eye', 'Knee arthroscopy']), detail: 'Uneventful recovery.', by: 'External record' });
    return ev.sort((a, b) => b.at.localeCompare(a.at));
  });
}

const MEDS: Record<Patient['departmentId'], [string, string, string, string][]> = {
  general: [['Ceftriaxone', '1 g', 'IV', 'Once daily'], ['Paracetamol', '1 g', 'Oral', 'Every 6 h, as needed'], ['Enoxaparin', '40 mg', 'SC', 'Once daily'], ['Pantoprazole', '40 mg', 'Oral', 'Before breakfast']],
  icu: [['Piperacillin–tazobactam', '4.5 g', 'IV', 'Every 6 h'], ['Noradrenaline', '0.12 µg/kg/min', 'IV infusion', 'Titrate to MAP ≥ 65'], ['Fentanyl', '50 µg/h', 'IV infusion', 'Continuous'], ['Insulin regular', 'Sliding scale', 'IV', 'Per protocol'], ['Heparin', '5000 IU', 'SC', 'Every 12 h']],
  emergency: [['Ondansetron', '4 mg', 'IV', 'Once, then as needed'], ['Paracetamol', '1 g', 'IV', 'Once'], ['Normal saline', '1 L', 'IV', 'Over 2 h']],
  pediatrics: [['Paracetamol', '15 mg/kg', 'Oral', 'Every 6 h, as needed'], ['Salbutamol', '2.5 mg', 'Nebulised', 'Every 4 h'], ['ORS', '75 mL/kg', 'Oral', 'Over 4 h']],
  cardiology: [['Aspirin', '75 mg', 'Oral', 'Once daily'], ['Clopidogrel', '75 mg', 'Oral', 'Once daily'], ['Atorvastatin', '80 mg', 'Oral', 'At night'], ['Metoprolol succinate', '25 mg', 'Oral', 'Once daily'], ['Furosemide', '40 mg', 'IV', 'Twice daily']],
  neurology: [['Aspirin', '150 mg', 'Oral', 'Once daily'], ['Atorvastatin', '40 mg', 'Oral', 'At night'], ['Levetiracetam', '500 mg', 'Oral', 'Twice daily']],
};

export function medicationsFor(p: Patient): Medication[] {
  const r = rng(`meds-${p.id}`);
  const doc = DOCTOR[p.doctorId]?.name ?? 'Attending physician';
  const list = MEDS[p.departmentId].map(([name, dose, route, frequency], i) => ({
    name,
    dose,
    route,
    frequency,
    started: new Date(new Date(p.admittedAt).getTime() + i * 3600000).toISOString(),
    status: (p.status === 'discharged' ? 'completed' : i === 2 && r.chance(0.3) ? 'held' : 'active') as Medication['status'],
    prescriber: doc,
  }));
  if (p.conditions.includes('Hypertension')) list.push({ name: 'Amlodipine', dose: '5 mg', route: 'Oral', frequency: 'Once daily', started: subYears(new Date(), 3).toISOString(), status: 'active', prescriber: 'Home medicine' });
  if (p.conditions.includes('Type 2 diabetes')) list.push({ name: 'Metformin', dose: '500 mg', route: 'Oral', frequency: 'Twice daily', started: subYears(new Date(), 5).toISOString(), status: p.status === 'critical' ? 'held' : 'active', prescriber: 'Home medicine' });
  return list;
}

export function labsFor(p: Patient): LabResult[] {
  const now = anchor();
  return memo(`labs-${p.id}-${p.status}`, () => {
    const r = rng(`labs-${p.id}`);
    const sev = p.status === 'critical' ? 1 : p.status === 'observation' ? 0.45 : 0;
    const make = (test: string, panel: string, unit: string, range: [number, number], v: number, digits: number, hoursAgo: number): LabResult => {
      const value = Math.round(v * 10 ** digits) / 10 ** digits;
      const span = range[1] - range[0];
      const flag: LabResult['flag'] = value > range[1] + span * 1.2 || value < range[0] - span * 0.6 ? 'critical' : value > range[1] ? 'high' : value < range[0] ? 'low' : 'normal';
      return { id: `${p.id}-${test}`, test, panel, value, unit, range, flag, at: subHours(now, hoursAgo).toISOString() };
    };
    return [
      make('Haemoglobin', 'Complete blood count', 'g/dL', [12, 16], 13.2 - sev * 3 + r.normal(0, 0.5), 1, 5),
      make('White cell count', 'Complete blood count', '×10⁹/L', [4, 11], 7.4 + sev * 10 + r.normal(0, 1), 1, 5),
      make('Platelets', 'Complete blood count', '×10⁹/L', [150, 400], 260 - sev * 120 + r.normal(0, 20), 0, 5),
      make('Sodium', 'Metabolic panel', 'mmol/L', [135, 145], 139 - sev * 6 + r.normal(0, 1.5), 0, 5),
      make('Potassium', 'Metabolic panel', 'mmol/L', [3.5, 5.1], 4.2 + sev * 1.2 + r.normal(0, 0.2), 1, 5),
      make('Creatinine', 'Metabolic panel', 'mg/dL', [0.6, 1.2], 0.9 + sev * 1.3 + r.normal(0, 0.1), 2, 5),
      make('C-reactive protein', 'Inflammation', 'mg/L', [0, 5], 3 + sev * 140 + r.float(0, 10), 0, 11),
      make('Lactate', 'Blood gas', 'mmol/L', [0.5, 2], 1 + sev * 3.2 + r.float(0, 0.6), 1, 2),
      make('Troponin I (hs)', 'Cardiac', 'ng/L', [0, 26], p.departmentId === 'cardiology' ? 40 + sev * 900 + r.float(0, 80) : 6 + r.float(0, 8), 0, 8),
    ];
  });
}

export function notesFor(p: Patient): ClinicalNote[] {
  const r = rng(`notes-${p.id}`);
  const doc = DOCTOR[p.doctorId]?.name ?? 'Attending physician';
  const nurse = r.pick(NURSES);
  const now = anchor();
  const notes: ClinicalNote[] = [
    {
      id: `${p.id}-n1`,
      at: subHours(now, 2).toISOString(),
      author: doc,
      role: 'Attending',
      kind: 'Progress',
      body:
        p.status === 'critical'
          ? `Remains critically unwell. ${p.primaryDiagnosis}. Haemodynamics labile overnight; vasopressor requirement increased. Plan: repeat lactate in 2 h, review cultures, family updated.`
          : p.status === 'observation'
            ? `Improving but not yet at baseline. ${p.primaryDiagnosis}. Continue current treatment, 4-hourly observations, reassess this evening.`
            : `Clinically stable, tolerating oral intake. ${p.primaryDiagnosis}. Plan step-down of IV therapy and discharge planning within 48 h.`,
    },
    { id: `${p.id}-n2`, at: subHours(now, 6).toISOString(), author: nurse, role: 'Staff nurse', kind: 'Nursing', body: 'Observations recorded. Pressure areas intact. Pain score 3/10 after analgesia. Family visited.' },
    { id: `${p.id}-n3`, at: p.admittedAt, author: doc, role: 'Attending', kind: 'Admission', body: `Admitted with ${p.primaryDiagnosis.toLowerCase()}. Past history: ${p.conditions.join(', ') || 'nil significant'}. Allergies: ${p.allergies.join(', ') || 'none known'}.` },
  ];
  if (p.departmentId === 'cardiology' || p.departmentId === 'icu')
    notes.splice(1, 0, { id: `${p.id}-n4`, at: subHours(now, 4).toISOString(), author: p.departmentId === 'icu' ? 'Dr. Lakshmi Menon' : 'Dr. Kavya Iyer', role: 'Consultant', kind: 'Consult', body: 'Seen at request of primary team. Agree with current management; will follow up after repeat investigations.' });
  return notes;
}
