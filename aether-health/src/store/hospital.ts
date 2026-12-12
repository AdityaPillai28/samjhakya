// The single source of truth. Every screen reads from here, so changing a patient's status
// moves the KPIs, bed map, alerts and risk tables together. Persisted to localStorage.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { addMinutes, format } from 'date-fns';
import type {
  AppNotification,
  ClinicalNote,
  Appointment,
  AppointmentStatus,
  BedState,
  ClinicalStatus,
  DepartmentId,
  EmergencyCase,
  Invoice,
  LabOrder,
  Patient,
} from '@/types';
import { buildAppointments, buildDb, DB_VERSION, type DbState } from '@/data/seed';
import { clearClinicalCache } from '@/data/clinical';
import { DOCTOR } from '@/data/reference';

export interface NewPatientInput {
  name: string;
  age: number;
  gender: Patient['gender'];
  bloodGroup: Patient['bloodGroup'];
  phone: string;
  departmentId: DepartmentId;
  doctorId: string;
  primaryDiagnosis: string;
  allergies: string[];
  insurance: string;
  admit: boolean;
  status: Exclude<ClinicalStatus, 'discharged'>;
}

interface Actions {
  /** Rebuild on schema change; roll today's appointments over at midnight. */
  ensureFresh: () => void;
  reset: () => void;
  addPatient: (input: NewPatientInput) => Patient;
  setPatientStatus: (id: string, status: ClinicalStatus, by?: string) => void;
  dischargePatient: (id: string) => void;
  transferPatient: (id: string, bedId: string) => void;
  setBedState: (bedId: string, state: Exclude<BedState, 'occupied'>) => void;
  acknowledgeAlert: (id: string, by: string) => void;
  addAppointment: (a: Omit<Appointment, 'id'>) => Appointment;
  updateAppointment: (id: string, patch: Partial<Appointment>) => void;
  setAppointmentStatus: (id: string, status: AppointmentStatus) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  pushNotification: (n: Omit<AppNotification, 'id' | 'at' | 'read'>) => void;
  advanceLabOrder: (id: string) => void;
  addLabOrder: (o: Omit<LabOrder, 'id' | 'orderedAt' | 'status' | 'critical'>) => void;
  adjustStock: (id: string, delta: number) => void;
  setInvoiceStatus: (id: string, status: Invoice['status']) => void;
  addEmergencyCase: (c: Omit<EmergencyCase, 'id' | 'arrivedAt' | 'status'>) => void;
  setEmergencyStatus: (id: string, status: EmergencyCase['status']) => void;
  toggleStaffDuty: (id: string) => void;
  addNote: (patientId: string, note: Omit<ClinicalNote, 'id' | 'at'>) => void;
}

export type HospitalStore = DbState & Actions;

const nowIso = () => new Date().toISOString();
const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

export const useHospital = create<HospitalStore>()(
  persist(
    (set, get) => ({
      ...buildDb(),

      ensureFresh: () => {
        const s = get();
        if (s.version !== DB_VERSION) {
          clearClinicalCache();
          set(buildDb());
          return;
        }
        const today = format(new Date(), 'yyyy-MM-dd');
        if (s.dayKey !== today) set({ dayKey: today, appointments: buildAppointments(new Date(), s.patients) });
      },

      reset: () => {
        clearClinicalCache();
        set(buildDb());
      },

      addPatient: (input) => {
        const s = get();
        const nextId = Math.max(...s.patients.map((p) => Number(p.id.slice(3)))) + 1;
        const bed = input.admit ? s.beds.find((b) => b.departmentId === input.departmentId && b.state === 'available') : undefined;
        const p: Patient = {
          id: `AH-${nextId}`,
          name: input.name,
          age: input.age,
          gender: input.gender,
          bloodGroup: input.bloodGroup,
          phone: input.phone,
          departmentId: input.departmentId,
          doctorId: input.doctorId,
          admittedAt: nowIso(),
          status: input.admit ? input.status : 'discharged',
          bedId: bed?.id ?? null,
          allergies: input.allergies,
          conditions: [],
          primaryDiagnosis: input.primaryDiagnosis,
          insurance: input.insurance,
          registeredAt: nowIso(),
          dischargedAt: input.admit ? undefined : nowIso(),
        };
        set({
          patients: [p, ...s.patients],
          beds: bed ? s.beds.map((b) => (b.id === bed.id ? { ...b, state: 'occupied', patientId: p.id, updatedAt: nowIso() } : b)) : s.beds,
        });
        get().pushNotification({
          kind: 'bed',
          title: input.admit ? `Admitted to ${bed?.label ?? 'waiting list'}` : 'Patient registered',
          body: `${p.name} (${p.id})${input.admit && !bed ? ' — no free bed in department, placed on waiting list' : ''}`,
          href: `/patients/${p.id}`,
        });
        return p;
      },

      setPatientStatus: (id, status, by = 'Clinician') => {
        if (status === 'discharged') return get().dischargePatient(id);
        const s = get();
        const p = s.patients.find((x) => x.id === id);
        if (!p || p.status === status) return;
        clearClinicalCache();
        const patch: Partial<DbState> = { patients: s.patients.map((x) => (x.id === id ? { ...x, status } : x)) };
        if (status === 'critical') {
          const alert = {
            id: uid('AL'),
            patientId: id,
            severity: 'critical' as const,
            title: 'Marked critical',
            description: `Clinical status escalated to critical by ${by}. Senior review required.`,
            createdAt: nowIso(),
          };
          patch.alerts = [alert, ...s.alerts];
          patch.notifications = [
            { id: uid('N'), kind: 'alert', title: 'Patient marked critical', body: `${p.name} · ${alert.description}`, at: nowIso(), read: false, href: `/patients/${id}` },
            ...s.notifications,
          ];
        }
        set(patch);
      },

      dischargePatient: (id) => {
        const s = get();
        const p = s.patients.find((x) => x.id === id);
        if (!p) return;
        clearClinicalCache();
        set({
          patients: s.patients.map((x) => (x.id === id ? { ...x, status: 'discharged', bedId: null, dischargedAt: nowIso() } : x)),
          // A vacated bed goes to cleaning before it can be used again.
          beds: s.beds.map((b) => (b.patientId === id ? { ...b, state: 'cleaning', patientId: null, updatedAt: nowIso() } : b)),
          alerts: s.alerts.map((a) => (a.patientId === id && !a.acknowledgedAt ? { ...a, acknowledgedAt: nowIso(), acknowledgedBy: 'Auto: discharged' } : a)),
        });
      },

      transferPatient: (id, bedId) => {
        const s = get();
        const target = s.beds.find((b) => b.id === bedId);
        if (!target || target.state !== 'available') return;
        set({
          patients: s.patients.map((x) => (x.id === id ? { ...x, bedId, departmentId: target.departmentId } : x)),
          beds: s.beds.map((b) =>
            b.id === bedId
              ? { ...b, state: 'occupied', patientId: id, updatedAt: nowIso() }
              : b.patientId === id
                ? { ...b, state: 'cleaning', patientId: null, updatedAt: nowIso() }
                : b,
          ),
        });
      },

      setBedState: (bedId, state) => set((s) => ({ beds: s.beds.map((b) => (b.id === bedId && !b.patientId ? { ...b, state, updatedAt: nowIso() } : b)) })),

      acknowledgeAlert: (id, by) =>
        set((s) => ({ alerts: s.alerts.map((a) => (a.id === id && !a.acknowledgedAt ? { ...a, acknowledgedAt: nowIso(), acknowledgedBy: by } : a)) })),

      addAppointment: (a) => {
        const appt = { ...a, id: uid('AP') };
        set((s) => ({ appointments: [...s.appointments, appt].sort((x, y) => x.start.localeCompare(y.start)) }));
        return appt;
      },
      updateAppointment: (id, patch) =>
        set((s) => ({ appointments: s.appointments.map((a) => (a.id === id ? { ...a, ...patch } : a)).sort((x, y) => x.start.localeCompare(y.start)) })),
      setAppointmentStatus: (id, status) => set((s) => ({ appointments: s.appointments.map((a) => (a.id === id ? { ...a, status } : a)) })),

      markNotificationRead: (id) => set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) })),
      markAllNotificationsRead: () => set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) })),
      clearNotifications: () => set({ notifications: [] }),
      pushNotification: (n) => set((s) => ({ notifications: [{ ...n, id: uid('N'), at: nowIso(), read: false }, ...s.notifications].slice(0, 40) })),

      advanceLabOrder: (id) =>
        set((s) => ({
          labOrders: s.labOrders.map((o) => {
            if (o.id !== id) return o;
            const next = ({ ordered: 'collected', collected: 'processing', processing: 'resulted', resulted: 'resulted' } as const)[o.status];
            return { ...o, status: next };
          }),
        })),
      addLabOrder: (o) => set((s) => ({ labOrders: [{ ...o, id: uid('LB'), orderedAt: nowIso(), status: 'ordered', critical: false }, ...s.labOrders] })),

      adjustStock: (id, delta) => set((s) => ({ pharmacy: s.pharmacy.map((m) => (m.id === id ? { ...m, stock: Math.max(0, m.stock + delta) } : m)) })),
      setInvoiceStatus: (id, status) => set((s) => ({ invoices: s.invoices.map((i) => (i.id === id ? { ...i, status } : i)) })),

      addEmergencyCase: (c) => set((s) => ({ emergency: [{ ...c, id: uid('ER'), arrivedAt: nowIso(), status: 'waiting' }, ...s.emergency] })),
      setEmergencyStatus: (id, status) => set((s) => ({ emergency: s.emergency.map((c) => (c.id === id ? { ...c, status } : c)) })),

      toggleStaffDuty: (id) => set((s) => ({ staff: s.staff.map((m) => (m.id === id ? { ...m, onDuty: !m.onDuty } : m)) })),
      addNote: (patientId, note) => set((s) => ({ notes: [{ ...note, patientId, id: uid('NT'), at: nowIso() }, ...s.notes] })),
    }),
    {
      name: 'aether.db',
      version: DB_VERSION,
      storage: createJSONStorage(() => localStorage),
      // Any older saved schema is simply rebuilt.
      migrate: () => buildDb() as unknown as HospitalStore,
      partialize: (s) => {
        const { ...data } = s;
        return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v !== 'function')) as unknown as HospitalStore;
      },
    },
  ),
);

/** Conflicts for a doctor in a time window (excludes cancelled/no-show and the appointment being edited). */
export function findConflicts(appts: Appointment[], doctorId: string, start: Date, durationMin: number, ignoreId?: string) {
  const end = addMinutes(start, durationMin);
  return appts.filter((a) => {
    if (a.id === ignoreId || a.doctorId !== doctorId || a.status === 'cancelled' || a.status === 'no-show') return false;
    const s = new Date(a.start);
    const e = addMinutes(s, a.durationMin);
    return s < end && e > start;
  });
}

export const doctorName = (id: string) => DOCTOR[id]?.name ?? 'Unassigned';
