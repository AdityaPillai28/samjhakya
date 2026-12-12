// Builds the whole synthetic hospital from one seed. Numbers are chosen so the overview matches a
// believable morning: 1,284 patients, 400 beds (312 occupied), 12 critical, 186 appointments today.
import { addDays, addMinutes, format, setHours, setMinutes, startOfDay, subDays, subHours, subMinutes } from 'date-fns';
import type {
  AppNotification,
  Appointment,
  AppointmentStatus,
  AppointmentType,
  Bed,
  BedState,
  BloodGroup,
  ClinicalAlert,
  ClinicalNote,
  ClinicalStatus,
  DepartmentId,
  EmergencyCase,
  Invoice,
  LabOrder,
  MedicalDocument,
  Patient,
  PharmacyItem,
  StaffMember,
  Ward,
} from '@/types';
import { rng, type Rng } from '@/utils/random';
import {
  ALLERGIES,
  CONDITIONS,
  DEPARTMENTS,
  DIAGNOSES,
  DOCTORS,
  FIRST_F,
  FIRST_M,
  INSURERS,
  NURSES,
  SEED_CRITICAL,
  SEED_OBSERVATION,
  SEED_OCCUPIED,
  SURNAMES,
  doctorsIn,
} from './reference';

import { SAMJHAKYA_COHORT } from './samjhakyaCohort';

export const DB_VERSION = 5;
export const TOTAL_PATIENTS = 1284;
export const LAST_MONTH_TOTAL = 1142; // → +12.4% month on month

export interface DbState {
  version: number;
  seededAt: string;
  dayKey: string;
  lastMonthTotal: number;
  patients: Patient[];
  wards: Ward[];
  beds: Bed[];
  appointments: Appointment[];
  alerts: ClinicalAlert[];
  notifications: AppNotification[];
  labOrders: LabOrder[];
  pharmacy: PharmacyItem[];
  invoices: Invoice[];
  staff: StaffMember[];
  emergency: EmergencyCase[];
  documents: MedicalDocument[];
  /** notes written in the app (generated history comes from data/clinical.ts) */
  notes: (ClinicalNote & { patientId: string })[];
}

const BLOOD: BloodGroup[] = ['O+', 'O+', 'O+', 'B+', 'B+', 'B+', 'A+', 'A+', 'AB+', 'O−', 'A−', 'B−', 'AB−'];

/** Ward layout: [ward code, ward name, beds, beds per room] */
const WARD_PLAN: Record<DepartmentId, [string, string, number, number][]> = {
  general: [['2A', 'Ward 2A', 30, 4], ['2B', 'Ward 2B', 30, 4], ['2C', 'Ward 2C', 30, 4], ['2D', 'Ward 2D', 30, 4]],
  icu: [['IE', 'ICU East', 20, 1], ['IW', 'ICU West', 20, 1]],
  emergency: [['RS', 'Resuscitation', 8, 2], ['AB', 'Acute Bays', 32, 4]],
  pediatrics: [['1A', 'Ward 1A', 30, 4], ['1B', 'Ward 1B', 30, 4]],
  cardiology: [['CC', 'Coronary Care', 16, 2], ['3A', 'Ward 3A', 32, 4], ['3B', 'Ward 3B', 32, 4]],
  neurology: [['SU', 'Stroke Unit', 20, 2], ['2N', 'Ward 2N', 40, 4]],
};

function personName(r: Rng, gender: 'Female' | 'Male') {
  return `${r.pick(gender === 'Female' ? FIRST_F : FIRST_M)} ${r.pick(SURNAMES)}`;
}

function agesFor(dep: DepartmentId, r: Rng) {
  if (dep === 'pediatrics') return r.int(0, 15);
  if (dep === 'cardiology') return r.int(42, 86);
  if (dep === 'neurology') return r.int(24, 84);
  if (dep === 'icu') return r.int(28, 82);
  return r.int(18, 88);
}

function makePatient(r: Rng, idx: number, dep: DepartmentId, status: ClinicalStatus, admittedAt: Date, bedId: string | null, now: Date): Patient {
  const gender = r.chance(0.48) ? 'Female' : 'Male';
  const age = agesFor(dep, r);
  const docs = doctorsIn(dep);
  const nCond = age < 16 ? r.int(0, 1) : r.int(0, 3);
  const conditions = r.shuffle(CONDITIONS).slice(0, nCond);
  const allergies = r.chance(0.28) ? r.shuffle(ALLERGIES).slice(0, r.int(1, 2)) : [];
  const dischargedAt = status === 'discharged' ? addDays(admittedAt, r.int(1, 9)) : undefined;
  return {
    id: `AH-${24000 + idx}`,
    name: personName(r, gender),
    age,
    gender,
    bloodGroup: r.pick(BLOOD),
    phone: `+91 9${r.int(100000000, 999999999)}`.replace(/(\d{5})(\d{5})$/, '$1 $2'),
    departmentId: dep,
    doctorId: r.pick(docs).id,
    admittedAt: admittedAt.toISOString(),
    dischargedAt: dischargedAt && dischargedAt < now ? dischargedAt.toISOString() : dischargedAt ? subHours(now, r.int(2, 40)).toISOString() : undefined,
    status,
    bedId,
    allergies,
    conditions,
    primaryDiagnosis: r.pick(DIAGNOSES[dep]),
    insurance: r.pick(INSURERS),
    registeredAt: subDays(admittedAt, r.chance(0.7) ? 0 : r.int(1, 400)).toISOString(),
  };
}

const CRIT_ALERTS: Record<DepartmentId, [string, string][]> = {
  icu: [
    ['SpO₂ 86% on 6 L O₂', 'Desaturation sustained > 5 min despite increased FiO₂. Consider escalation of respiratory support.'],
    ['MAP 58 mmHg', 'Mean arterial pressure below 65 mmHg for 15 min on noradrenaline 0.12 µg/kg/min.'],
    ['Lactate 4.8 mmol/L', 'Rising lactate (3.1 → 4.8) over 4 h. Sepsis bundle review advised.'],
    ['NEWS2 score 9', 'Aggregate early-warning score ≥ 7. Urgent clinical review required.'],
    ['Urine output 0.3 mL/kg/h', 'Oliguria for 6 consecutive hours. Possible acute kidney injury.'],
    ['RR 32 /min', 'Tachypnoea with increased work of breathing.'],
    ['Potassium 6.4 mmol/L', 'Critical hyperkalaemia on morning panel. ECG changes to be reviewed.'],
  ],
  emergency: [
    ['Troponin I 2.4 ng/mL', 'Markedly raised high-sensitivity troponin. Cardiology notified.'],
    ['GCS 14 → 11', 'Fall in Glasgow Coma Scale over 40 min. Neuro observations every 15 min.'],
  ],
  cardiology: [
    ['HR 148 bpm, AF', 'Atrial fibrillation with rapid ventricular response, BP 96/60 mmHg.'],
    ['Ventricular ectopy', 'Runs of non-sustained VT on telemetry (3 episodes / 30 min).'],
  ],
  neurology: [['New left-sided weakness', 'Power 3/5 left arm, onset within the last 60 minutes. Stroke pathway activated.']],
  general: [],
  pediatrics: [],
};

const OBS_ALERTS: [string, string][] = [
  ['Temperature 38.9 °C', 'New fever spike. Blood cultures to be considered.'],
  ['BP 172/104 mmHg', 'Raised blood pressure on two consecutive readings.'],
  ['Glucose 312 mg/dL', 'Hyperglycaemia above sliding-scale threshold.'],
  ['SpO₂ 92% on room air', 'Borderline saturation; repeat in 30 min.'],
];

/** Today's (and nearby days') appointments. Today: 144 before now, 42 still to come. */
export function buildAppointments(now: Date, patients: Patient[], seed = 'appts'): Appointment[] {
  const r = rng(`${seed}-${format(now, 'yyyy-MM-dd')}`);
  const out: Appointment[] = [];
  const onDuty = DOCTORS.filter((d) => d.status !== 'off');
  const types: AppointmentType[] = ['Consultation', 'Consultation', 'Follow-up', 'Follow-up', 'Procedure', 'Imaging', 'Teleconsult', 'Pre-op review'];
  const linked = patients.filter((p) => p.status === 'discharged').slice(0, 400);
  let n = 0;
  const mk = (start: Date, dur: number, doctorIdx: number, status: AppointmentStatus): Appointment => {
    const d = onDuty[doctorIdx % onDuty.length];
    const link = r.chance(0.35) ? r.pick(linked) : null;
    const g = r.chance(0.5) ? 'Female' : 'Male';
    return {
      id: `AP-${format(start, 'MMdd')}-${String(++n).padStart(4, '0')}`,
      patientName: link?.name ?? personName(r, g),
      patientId: link?.id ?? null,
      doctorId: d.id,
      departmentId: d.departmentId,
      start: start.toISOString(),
      durationMin: dur,
      type: r.pick(types),
      status,
    };
  };

  // Today
  const day = startOfDay(now);
  const open = setMinutes(setHours(day, 8), 0);
  const close = setMinutes(setHours(day, 20), 0);
  const pastStart = now < addMinutes(open, 120) ? subMinutes(now, 240) : open;
  const futureEnd = now > subMinutes(close, 120) ? addMinutes(now, 240) : close;
  const split = (from: Date, to: Date, count: number, past: boolean) => {
    const perDoc = Math.ceil(count / onDuty.length);
    const span = (to.getTime() - from.getTime()) / 60000;
    const slot = span / perDoc;
    let made = 0;
    for (let k = 0; k < perDoc && made < count; k++) {
      for (let di = 0; di < onDuty.length && made < count; di++) {
        const offset = (di * 7) % Math.max(5, Math.floor(slot / 3));
        const start = addMinutes(from, Math.floor(k * slot + offset));
        const dur = Math.max(10, Math.min(r.pick([15, 20, 30, 30, 45]), Math.floor((slot - offset) / 5) * 5));
        let status: AppointmentStatus;
        if (past) {
          const end = addMinutes(start, dur);
          status = end > now ? 'in-progress' : r.chance(0.05) ? 'no-show' : r.chance(0.04) ? 'cancelled' : 'completed';
        } else {
          status = k === 0 && r.chance(0.5) ? 'checked-in' : 'scheduled';
        }
        out.push(mk(start, dur, di, status));
        made++;
      }
    }
  };
  split(pastStart, now, 144, true);
  split(addMinutes(now, 5), futureEnd, 42, false);

  // ±14 days, for the calendar
  for (let off = -14; off <= 21; off++) {
    if (off === 0) continue;
    const d = addDays(day, off);
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    const count = weekend ? r.int(10, 18) : r.int(30, 44);
    const perDoc = Math.ceil(count / onDuty.length);
    let made = 0;
    for (let k = 0; k < perDoc && made < count; k++) {
      for (let di = 0; di < onDuty.length && made < count; di++) {
        const start = addMinutes(setHours(d, 9), k * 70 + ((di * 13) % 40));
        const status: AppointmentStatus = off < 0 ? (r.chance(0.06) ? 'no-show' : r.chance(0.05) ? 'cancelled' : 'completed') : 'scheduled';
        out.push(mk(start, r.pick([15, 20, 30, 30, 45]), di, status));
        made++;
      }
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export function buildDb(now = new Date()): DbState {
  const r = rng('aether-health-v3');

  // Wards and beds
  const wards: Ward[] = [];
  const beds: Bed[] = [];
  for (const dep of DEPARTMENTS) {
    for (const [code, name, count, perRoom] of WARD_PLAN[dep.id]) {
      const wardId = `${dep.short}-${code}`;
      wards.push({ id: wardId, name, departmentId: dep.id, building: dep.building, floor: dep.floor });
      for (let i = 0; i < count; i++) {
        const room = `${code}-${String(Math.floor(i / perRoom) + 1).padStart(2, '0')}`;
        beds.push({
          id: `${wardId}-${String(i + 1).padStart(2, '0')}`,
          label: `${code}-${String(i + 1).padStart(2, '0')}`,
          departmentId: dep.id,
          wardId,
          room,
          state: 'available',
          patientId: null,
          nurse: NURSES[(i + code.charCodeAt(0)) % NURSES.length],
          updatedAt: subMinutes(now, r.int(5, 600)).toISOString(),
        });
      }
    }
  }

  // Inpatients fill beds
  const patients: Patient[] = [];
  let idx = 0;
  for (const dep of DEPARTMENTS) {
    const depBeds = r.shuffle(beds.filter((b) => b.departmentId === dep.id));
    const occupied = depBeds.slice(0, SEED_OCCUPIED[dep.id]);
    const free = depBeds.slice(SEED_OCCUPIED[dep.id]);
    occupied.forEach((bed, i) => {
      const status: ClinicalStatus = i < SEED_CRITICAL[dep.id] ? 'critical' : i < SEED_CRITICAL[dep.id] + SEED_OBSERVATION[dep.id] ? 'observation' : 'stable';
      const hoursAgo = dep.id === 'emergency' ? r.int(1, 20) : r.chance(0.12) ? r.int(1, 10) : r.int(12, 24 * 12);
      const p = makePatient(r, idx++, dep.id, status, subHours(now, hoursAgo), bed.id, now);
      patients.push(p);
      bed.state = 'occupied';
      bed.patientId = p.id;
    });
    free.forEach((bed) => {
      const x = r.next();
      bed.state = (x < 0.66 ? 'available' : x < 0.8 ? 'reserved' : x < 0.92 ? 'cleaning' : 'maintenance') as BedState;
    });
  }

  // The cardiac patients going home today are the same people SamjhaKya runs teach-back for.
  const cardiacStable = patients.filter((p) => p.departmentId === 'cardiology' && p.status !== 'critical');
  SAMJHAKYA_COHORT.forEach((c, i) => {
    const p = cardiacStable[i];
    if (!p) return;
    Object.assign(p, { name: c.name, age: c.age, gender: c.gender, primaryDiagnosis: c.diagnosis, status: 'stable', samjhakyaId: c.id });
  });

  // Discharged patients make up the rest of the register
  const depWeights: DepartmentId[] = ['general', 'general', 'general', 'cardiology', 'cardiology', 'pediatrics', 'pediatrics', 'neurology', 'emergency', 'emergency', 'icu'];
  while (patients.length < TOTAL_PATIENTS) {
    const dep = r.pick(depWeights);
    patients.push(makePatient(r, idx++, dep, 'discharged', subDays(now, r.int(3, 120)), null, now));
  }

  // Alerts
  const alerts: ClinicalAlert[] = [];
  const critical = patients.filter((p) => p.status === 'critical');
  const used: Partial<Record<DepartmentId, number>> = {};
  critical.forEach((p, i) => {
    const list = CRIT_ALERTS[p.departmentId];
    const k = used[p.departmentId] ?? 0;
    used[p.departmentId] = k + 1;
    const [title, description] = list[k % Math.max(1, list.length)] ?? ['Deteriorating vital signs', 'Early-warning score rising.'];
    const fresh = i < 3;
    const createdAt = fresh ? subMinutes(now, [7, 22, 41][i]) : subMinutes(now, r.int(75, 900));
    const acked = !fresh && r.chance(0.6);
    alerts.push({
      id: `AL-${3100 + i}`,
      patientId: p.id,
      severity: i % 4 === 3 ? 'high' : 'critical',
      title,
      description,
      createdAt: createdAt.toISOString(),
      acknowledgedAt: acked ? addMinutes(createdAt, r.int(2, 14)).toISOString() : undefined,
      acknowledgedBy: acked ? r.pick(['Dr. Kavya Iyer', 'Dr. Arjun Nair', 'Sr. Asha Thomas', 'Dr. Vikram Rao']) : undefined,
    });
  });
  patients
    .filter((p) => p.status === 'observation')
    .slice(0, 6)
    .forEach((p, i) => {
      const [title, description] = OBS_ALERTS[i % OBS_ALERTS.length];
      const createdAt = subMinutes(now, r.int(90, 600));
      alerts.push({ id: `AL-${3200 + i}`, patientId: p.id, severity: 'moderate', title, description, createdAt: createdAt.toISOString(), acknowledgedAt: i % 2 ? addMinutes(createdAt, 9).toISOString() : undefined, acknowledgedBy: i % 2 ? 'Sr. Bindu Varghese' : undefined });
    });

  const appointments = buildAppointments(now, patients);

  const notifications: AppNotification[] = [
    ...alerts
      .filter((a) => !a.acknowledgedAt)
      .slice(0, 5)
      .map<AppNotification>((a) => ({
        id: `N-${a.id}`,
        title: a.title,
        body: `${patients.find((p) => p.id === a.patientId)?.name} · ${a.description}`,
        at: a.createdAt,
        read: false,
        kind: 'alert',
        href: `/patients/${a.patientId}`,
      })),
    { id: 'N-lab-1', title: 'Critical lab result', body: 'Potassium 6.4 mmol/L reported for an ICU patient.', at: subMinutes(now, 33).toISOString(), read: false, kind: 'lab', href: '/laboratory' },
    { id: 'N-bed-1', title: 'ICU capacity at 90%', body: '36 of 40 ICU beds occupied. 2 transfers pending from Emergency.', at: subMinutes(now, 58).toISOString(), read: true, kind: 'bed', href: '/beds' },
    { id: 'N-app-1', title: '3 late check-ins', body: 'Cardiology outpatient clinic is running 18 min behind.', at: subMinutes(now, 95).toISOString(), read: true, kind: 'appointment', href: '/appointments' },
    { id: 'N-sys-1', title: 'Lab interface restored', body: 'Analyser feed reconnected after a 4-minute interruption.', at: subHours(now, 5).toISOString(), read: true, kind: 'system' },
  ];

  const inpatients = patients.filter((p) => p.status !== 'discharged');
  const tests = ['Complete blood count', 'Basic metabolic panel', 'Troponin I (hs)', 'Arterial blood gas', 'Blood culture', 'Lipid profile', 'HbA1c', 'Liver function tests', 'Coagulation profile', 'CRP', 'Procalcitonin', 'Urinalysis'];
  const labOrders: LabOrder[] = Array.from({ length: 56 }, (_, i) => {
    const p = inpatients[(i * 37) % inpatients.length];
    const status = (['ordered', 'collected', 'processing', 'resulted', 'resulted', 'resulted'] as const)[i % 6];
    return {
      id: `LB-${71200 + i}`,
      patientId: p.id,
      test: tests[i % tests.length],
      priority: p.status === 'critical' ? 'STAT' : i % 5 === 0 ? 'Urgent' : 'Routine',
      status,
      orderedAt: subMinutes(now, 20 + i * 23).toISOString(),
      orderedBy: DOCTORS.find((d) => d.id === p.doctorId)!.name,
      critical: status === 'resulted' && p.status === 'critical' && i % 2 === 0,
    };
  });

  const meds: [string, string, string, number, number][] = [
    ['Paracetamol', 'Tablet', '500 mg', 4200, 1500], ['Amoxicillin–clavulanate', 'Tablet', '625 mg', 860, 400], ['Ceftriaxone', 'Injection', '1 g', 214, 250],
    ['Piperacillin–tazobactam', 'Injection', '4.5 g', 96, 120], ['Noradrenaline', 'Injection', '4 mg/4 mL', 38, 60], ['Insulin regular', 'Injection', '100 IU/mL', 140, 80],
    ['Heparin', 'Injection', '5000 IU/mL', 310, 200], ['Enoxaparin', 'Injection', '40 mg', 420, 300], ['Clopidogrel', 'Tablet', '75 mg', 1900, 800],
    ['Aspirin', 'Tablet', '75 mg', 3100, 1000], ['Atorvastatin', 'Tablet', '40 mg', 2250, 900], ['Metoprolol succinate', 'Tablet', '25 mg', 1340, 600],
    ['Furosemide', 'Injection', '20 mg/2 mL', 190, 150], ['Pantoprazole', 'Injection', '40 mg', 460, 300], ['Ondansetron', 'Injection', '4 mg/2 mL', 520, 250],
    ['Salbutamol', 'Nebuliser', '2.5 mg/2.5 mL', 64, 150], ['Budesonide', 'Nebuliser', '0.5 mg/2 mL', 210, 120], ['Levetiracetam', 'Injection', '500 mg/5 mL', 88, 100],
    ['Alteplase', 'Injection', '50 mg', 6, 4], ['Amiodarone', 'Injection', '150 mg/3 mL', 72, 60], ['Midazolam', 'Injection', '5 mg/mL', 140, 100],
    ['Fentanyl', 'Injection', '50 µg/mL', 120, 100], ['Potassium chloride', 'Injection', '15%', 300, 150], ['Normal saline', 'Infusion', '0.9%, 500 mL', 980, 600],
    ['Ringer lactate', 'Infusion', '500 mL', 610, 500], ['Metformin', 'Tablet', '500 mg', 2600, 1000], ['Amlodipine', 'Tablet', '5 mg', 1800, 700],
    ['Vancomycin', 'Injection', '1 g', 44, 50], ['Meropenem', 'Injection', '1 g', 132, 80], ['Hydrocortisone', 'Injection', '100 mg', 160, 80],
  ];
  const pharmacy: PharmacyItem[] = meds.map(([name, form, strength, stock, reorder], i) => ({
    id: `RX-${500 + i}`,
    name,
    form,
    strength,
    stock,
    reorderLevel: reorder,
    unit: form === 'Tablet' ? 'tabs' : form === 'Infusion' ? 'bags' : form === 'Nebuliser' ? 'nebules' : 'vials',
    expiry: addDays(now, 30 + ((i * 47) % 600)).toISOString(),
    location: `${['A', 'B', 'C', 'D'][i % 4]}-${(i % 9) + 1}`,
  }));

  const invoices: Invoice[] = Array.from({ length: 72 }, (_, i) => {
    const p = patients[(i * 53) % patients.length];
    return {
      id: `INV-${88000 + i}`,
      patientId: p.id,
      amount: Math.round((p.status === 'critical' ? 380000 : 18000 + ((i * 7919) % 220000)) / 10) * 10,
      insurer: p.insurance,
      status: (['paid', 'paid', 'pending', 'pending', 'overdue', 'draft'] as const)[i % 6],
      issuedAt: subDays(now, i % 40).toISOString(),
      items: 3 + (i % 14),
    };
  });

  const roles: StaffMember['role'][] = ['Nurse', 'Nurse', 'Nurse', 'Senior Nurse', 'Technician', 'Pharmacist', 'Administrator', 'Resident'];
  const shifts: StaffMember['shift'][] = ['Morning', 'Morning', 'Evening', 'Night', 'Off'];
  const staff: StaffMember[] = Array.from({ length: 84 }, (_, i) => {
    const g = i % 3 === 0 ? 'Male' : 'Female';
    const shift = shifts[i % shifts.length];
    return {
      id: `ST-${400 + i}`,
      name: personName(r, g),
      role: roles[i % roles.length],
      departmentId: DEPARTMENTS[i % DEPARTMENTS.length].id,
      shift,
      onDuty: shift === 'Morning' || (shift === 'Evening' && now.getHours() >= 14),
      phone: `+91 9${String(800000000 + i * 1237).slice(0, 4)} ${String(10000 + i * 97).slice(0, 5)}`,
    };
  });

  const complaints = ['Chest pain', 'Shortness of breath', 'Fall with head injury', 'High fever', 'Abdominal pain', 'Road traffic accident', 'Palpitations', 'Seizure', 'Allergic reaction', 'Laceration, right hand', 'Vomiting and dizziness', 'Back pain'];
  const emergency: EmergencyCase[] = Array.from({ length: 16 }, (_, i) => {
    const g = i % 2 ? 'Female' : 'Male';
    const esi = ([2, 3, 3, 4, 2, 3, 1, 4, 5, 3, 2, 4, 3, 5, 3, 4] as const)[i];
    return {
      id: `ER-${9100 + i}`,
      name: personName(r, g),
      age: 6 + ((i * 17) % 78),
      gender: g,
      complaint: complaints[i % complaints.length],
      esi,
      arrivedAt: subMinutes(now, 4 + i * 13).toISOString(),
      status: i < 4 ? 'waiting' : i < 8 ? 'in-triage' : i < 13 ? 'treatment' : 'admitted',
      mode: esi <= 2 ? 'Ambulance' : i % 5 === 0 ? 'Referral' : 'Walk-in',
    };
  });

  const kinds: MedicalDocument['kind'][] = ['Discharge summary', 'Radiology', 'Consent', 'Lab report', 'Referral', 'Operative note'];
  const documents: MedicalDocument[] = Array.from({ length: 64 }, (_, i) => {
    const p = patients[(i * 19) % patients.length];
    const kind = kinds[i % kinds.length];
    return {
      id: `DOC-${12000 + i}`,
      patientId: p.id,
      title: `${kind} — ${p.primaryDiagnosis}`,
      kind,
      author: DOCTORS.find((d) => d.id === p.doctorId)!.name,
      at: subHours(now, 3 + i * 9).toISOString(),
      pages: 1 + (i % 6),
      sizeKb: 80 + ((i * 131) % 2400),
    };
  });

  return {
    version: DB_VERSION,
    seededAt: now.toISOString(),
    dayKey: format(now, 'yyyy-MM-dd'),
    lastMonthTotal: LAST_MONTH_TOTAL,
    patients,
    wards,
    beds,
    appointments,
    alerts,
    notifications,
    labOrders,
    pharmacy,
    invoices,
    staff,
    emergency,
    documents,
    notes: [],
  };
}
