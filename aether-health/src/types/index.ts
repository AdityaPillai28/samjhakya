// Typed data model. Every record is fictional and synthetic.

export type Gender = 'Female' | 'Male';
export type BloodGroup = 'A+' | 'A−' | 'B+' | 'B−' | 'AB+' | 'AB−' | 'O+' | 'O−';
export type ClinicalStatus = 'stable' | 'observation' | 'critical' | 'discharged';
export type Role = 'admin' | 'doctor' | 'nurse';

export interface Department {
  id: DepartmentId;
  name: string;
  short: string;
  building: string;
  floor: number;
  totalBeds: number;
  head: string;
  /** average outpatient wait, minutes (operational metric) */
  avgWaitMin: number;
  /** chart colour, rgb triplet */
  hue: string;
}

export type DepartmentId = 'general' | 'icu' | 'emergency' | 'pediatrics' | 'cardiology' | 'neurology';

export type DoctorStatus = 'available' | 'busy' | 'off';

export interface Doctor {
  id: string;
  name: string;
  initials: string;
  title: string;
  specialization: string;
  departmentId: DepartmentId;
  status: DoctorStatus;
  shift: string;
  room: string;
  yearsExperience: number;
  phone: string;
}

export interface Patient {
  id: string; // AH-xxxxx
  name: string;
  age: number;
  gender: Gender;
  bloodGroup: BloodGroup;
  phone: string;
  departmentId: DepartmentId;
  doctorId: string;
  admittedAt: string; // ISO
  dischargedAt?: string;
  status: ClinicalStatus;
  bedId: string | null;
  allergies: string[];
  conditions: string[];
  primaryDiagnosis: string;
  insurance: string;
  /** Linked patient in SamjhaKya (discharge teach-back). Patients enrolled later are linked by MRN instead. */
  samjhakyaId?: string;
  /** registered this calendar month (drives the KPI trend) */
  registeredAt: string;
}

export type BedState = 'available' | 'occupied' | 'reserved' | 'cleaning' | 'maintenance';
/** What a bed shows: an occupied bed with a critical patient is shown as critical. */
export type BedDisplayState = BedState | 'critical';

export interface Bed {
  id: string;
  label: string; // ICU-04
  departmentId: DepartmentId;
  wardId: string;
  room: string;
  state: BedState;
  patientId: string | null;
  nurse: string;
  updatedAt: string;
}

export interface Ward {
  id: string;
  name: string;
  departmentId: DepartmentId;
  building: string;
  floor: number;
}

export type AppointmentType = 'Consultation' | 'Follow-up' | 'Procedure' | 'Imaging' | 'Teleconsult' | 'Pre-op review';
export type AppointmentStatus = 'scheduled' | 'checked-in' | 'in-progress' | 'completed' | 'cancelled' | 'no-show';

export interface Appointment {
  id: string;
  patientName: string;
  patientId: string | null;
  doctorId: string;
  departmentId: DepartmentId;
  start: string; // ISO
  durationMin: number;
  type: AppointmentType;
  status: AppointmentStatus;
  notes?: string;
}

export type AlertSeverity = 'critical' | 'high' | 'moderate';

export interface ClinicalAlert {
  id: string;
  patientId: string;
  severity: AlertSeverity;
  title: string;
  description: string;
  createdAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  kind: 'alert' | 'appointment' | 'lab' | 'system' | 'bed';
  href?: string;
}

/* ---------- derived clinical detail (generated deterministically per patient) ---------- */

export type VitalKey = 'hr' | 'bp' | 'spo2' | 'temp' | 'rr' | 'glucose';

export interface VitalReading {
  at: string;
  value: number;
  /** diastolic, for blood pressure */
  value2?: number;
}

export interface VitalSeries {
  key: VitalKey;
  label: string;
  unit: string;
  readings: VitalReading[];
  normal: [number, number];
  /** minutes since last reading; > staleAfter means stale */
  staleAfterMin: number;
  missing?: boolean;
}

export interface HistoryEvent {
  at: string;
  kind: 'admission' | 'procedure' | 'diagnosis' | 'lab' | 'medication' | 'note' | 'transfer' | 'discharge' | 'visit';
  title: string;
  detail: string;
  by: string;
}

export interface Medication {
  name: string;
  dose: string;
  route: string;
  frequency: string;
  started: string;
  status: 'active' | 'held' | 'completed';
  prescriber: string;
}

export interface LabResult {
  id: string;
  test: string;
  panel: string;
  value: number;
  unit: string;
  range: [number, number];
  flag: 'normal' | 'high' | 'low' | 'critical';
  at: string;
}

export interface ClinicalNote {
  id: string;
  at: string;
  author: string;
  role: string;
  kind: 'Progress' | 'Nursing' | 'Consult' | 'Admission';
  body: string;
}

export interface RiskAssessment {
  score: number; // 0–100
  category: 'low' | 'moderate' | 'high' | 'very-high';
  trend: number; // change over 24h, points
  factors: { name: string; weight: number; detail: string }[];
  history: { at: string; score: number; lower: number; upper: number }[];
  completeness: number; // 0–1
  sepsis: number; // 0–100
  readmission: number; // 0–100
  assessedAt: string;
}

/* ---------- operational records ---------- */

export interface LabOrder {
  id: string;
  patientId: string;
  test: string;
  priority: 'STAT' | 'Urgent' | 'Routine';
  status: 'ordered' | 'collected' | 'processing' | 'resulted';
  orderedAt: string;
  orderedBy: string;
  critical: boolean;
}

export interface PharmacyItem {
  id: string;
  name: string;
  form: string;
  strength: string;
  stock: number;
  reorderLevel: number;
  unit: string;
  expiry: string;
  location: string;
}

export interface Invoice {
  id: string;
  patientId: string;
  amount: number; // INR
  insurer: string;
  status: 'draft' | 'pending' | 'paid' | 'overdue';
  issuedAt: string;
  items: number;
}

export interface StaffMember {
  id: string;
  name: string;
  role: 'Nurse' | 'Senior Nurse' | 'Technician' | 'Pharmacist' | 'Administrator' | 'Resident';
  departmentId: DepartmentId;
  shift: 'Morning' | 'Evening' | 'Night' | 'Off';
  onDuty: boolean;
  phone: string;
}

export interface EmergencyCase {
  id: string;
  name: string;
  age: number;
  gender: Gender;
  complaint: string;
  esi: 1 | 2 | 3 | 4 | 5;
  arrivedAt: string;
  status: 'waiting' | 'in-triage' | 'treatment' | 'admitted' | 'discharged';
  mode: 'Walk-in' | 'Ambulance' | 'Referral';
}

export interface MedicalDocument {
  id: string;
  patientId: string;
  title: string;
  kind: 'Discharge summary' | 'Radiology' | 'Consent' | 'Lab report' | 'Referral' | 'Operative note';
  author: string;
  at: string;
  pages: number;
  sizeKb: number;
}
