// Derived views over the store. Components select raw slices (stable references) and derive here,
// so nothing on screen is hard-coded: KPIs move when the data moves.
import { useMemo } from 'react';
import { isSameDay } from 'date-fns';
import type { Bed, BedDisplayState, DepartmentId, Patient } from '@/types';
import { DEPARTMENTS } from '@/data/reference';
import { useHospital } from './hospital';
import { useUi } from './ui';

export function usePatientMap() {
  const patients = useHospital((s) => s.patients);
  return useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
}

export function bedDisplayState(bed: Bed, byId: Map<string, Patient>): BedDisplayState {
  if (bed.state === 'occupied' && bed.patientId && byId.get(bed.patientId)?.status === 'critical') return 'critical';
  return bed.state;
}

export function useKpis() {
  const patients = useHospital((s) => s.patients);
  const beds = useHospital((s) => s.beds);
  const appointments = useHospital((s) => s.appointments);
  const alerts = useHospital((s) => s.alerts);
  const lastMonthTotal = useHospital((s) => s.lastMonthTotal);
  return useMemo(() => {
    const now = new Date();
    const today = appointments.filter((a) => isSameDay(new Date(a.start), now));
    const remaining = today.filter((a) => a.status === 'scheduled' || a.status === 'checked-in').length;
    const occupied = beds.filter((b) => b.state === 'occupied').length;
    const critical = patients.filter((p) => p.status === 'critical').length;
    const newAlerts = alerts.filter((a) => !a.acknowledgedAt && now.getTime() - new Date(a.createdAt).getTime() < 60 * 60000).length;
    const openAlerts = alerts.filter((a) => !a.acknowledgedAt).length;
    const inpatients = patients.filter((p) => p.status !== 'discharged').length;
    return {
      totalPatients: patients.length,
      monthChangePct: ((patients.length - lastMonthTotal) / lastMonthTotal) * 100,
      appointmentsToday: today.length,
      appointmentsRemaining: remaining,
      appointmentsCompleted: today.filter((a) => a.status === 'completed').length,
      occupied,
      totalBeds: beds.length,
      occupancyPct: (occupied / beds.length) * 100,
      critical,
      newAlerts,
      openAlerts,
      inpatients,
      observation: patients.filter((p) => p.status === 'observation').length,
    };
  }, [patients, beds, appointments, alerts, lastMonthTotal]);
}

export interface DeptOccupancy {
  id: DepartmentId;
  name: string;
  total: number;
  occupied: number;
  available: number;
  unavailable: number;
  critical: number;
  pct: number;
  hue: string;
}

export function useDeptOccupancy(): DeptOccupancy[] {
  const beds = useHospital((s) => s.beds);
  const byId = usePatientMap();
  return useMemo(
    () =>
      DEPARTMENTS.map((d) => {
        const db = beds.filter((b) => b.departmentId === d.id);
        const occupied = db.filter((b) => b.state === 'occupied').length;
        const available = db.filter((b) => b.state === 'available').length;
        return {
          id: d.id,
          name: d.name,
          total: db.length,
          occupied,
          available,
          unavailable: db.length - occupied - available,
          critical: db.filter((b) => bedDisplayState(b, byId) === 'critical').length,
          pct: db.length ? (occupied / db.length) * 100 : 0,
          hue: d.hue,
        };
      }),
    [beds, byId],
  );
}

/**
 * Role-based interface: administrators see billing and staffing but cannot change clinical status;
 * doctors and nurses work clinically; only administrators manage billing.
 */
export function usePermissions() {
  const role = useUi((s) => s.role);
  return {
    role,
    billing: role === 'admin',
    staffManagement: role !== 'doctor',
    clinicalEdit: role !== 'admin',
    prescribe: role === 'doctor',
  };
}
