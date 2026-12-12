import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowRight, Users } from 'lucide-react';
import type { ClinicalStatus, DepartmentId, Patient } from '@/types';
import { useHospital } from '@/store/hospital';
import { DEPARTMENTS, DEPT, DOCTOR } from '@/data/reference';
import { fmtDateTime } from '@/utils/format';
import { DataTable } from '../ui/data-table';
import { StatusBadge } from '../ui/badge';
import { Avatar } from '../ui/misc';
import { Select } from '../ui/select';
import { Button } from '../ui/button';
import { PatientDrawer } from '../patients/PatientDrawer';
import { PatientRowMenu } from '../patients/PatientActions';

const col = createColumnHelper<Patient>();
const STATUS_ORDER: Record<ClinicalStatus, number> = { critical: 0, observation: 1, stable: 2, discharged: 3 };

export function usePatientColumns(onOpen: (id: string) => void, opts: { compact?: boolean } = {}) {
  const beds = useHospital((s) => s.beds);
  return useMemo(
    () => [
      col.accessor('name', {
        header: 'Patient',
        cell: (c) => (
          <span className="flex items-center gap-3">
            <Avatar name={c.getValue()} size={30} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink">{c.getValue()}</span>
              <span className="block truncate text-2xs text-ink-3">
                <span className="mono">{c.row.original.id}</span>
                {opts.compact && (
                  <>
                    {' '}· {c.row.original.age} {c.row.original.gender[0]} · {DOCTOR[c.row.original.doctorId]?.name ?? 'Unassigned'}
                  </>
                )}
              </span>
            </span>
          </span>
        ),
      }),
      ...(opts.compact
        ? []
        : [
            col.accessor((p) => p.age, {
              id: 'age',
              header: 'Age / sex',
              cell: (c) => (
                <span className="num whitespace-nowrap text-ink-2">
                  {c.getValue()} · {c.row.original.gender[0]}
                </span>
              ),
            }),
          ]),
      col.accessor((p) => DEPT[p.departmentId].name, {
        id: 'department',
        header: 'Department',
        cell: (c) => {
          const bed = beds.find((b) => b.id === c.row.original.bedId);
          return (
            <span className="block leading-tight">
              <span className="text-ink">{c.getValue()}</span>
              {bed && <span className="mono block text-2xs text-ink-3">{bed.label}</span>}
            </span>
          );
        },
      }),
      ...(opts.compact
        ? []
        : [
            col.accessor((p) => DOCTOR[p.doctorId]?.name ?? '', {
              id: 'doctor',
              header: 'Doctor',
              cell: (c) => <span className="whitespace-nowrap text-ink-2">{c.getValue()}</span>,
            }),
          ]),
      col.accessor('admittedAt', {
        header: 'Admitted',
        cell: (c) => <span className="num whitespace-nowrap text-ink-2">{fmtDateTime(c.getValue())}</span>,
      }),
      col.accessor('status', {
        header: 'Status',
        sortingFn: (a, b) => STATUS_ORDER[a.original.status] - STATUS_ORDER[b.original.status],
        cell: (c) => <StatusBadge status={c.getValue()} />,
      }),
      col.display({
        id: 'actions',
        size: 44,
        header: () => <span className="sr-only">Actions</span>,
        cell: (c) => (
          <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
            <PatientRowMenu patient={c.row.original} onOpen={() => onOpen(c.row.original.id)} />
          </div>
        ),
      }),
    ],
    [beds, onOpen, opts.compact],
  );
}

export function RecentPatients({ className }: { className?: string }) {
  const patients = useHospital((s) => s.patients);
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState<ClinicalStatus | 'all'>('all');
  const [dep, setDep] = useState<DepartmentId | 'all'>('all');
  const columns = usePatientColumns(setOpen, { compact: true });

  const rows = useMemo(
    () =>
      patients
        .filter((p) => p.status !== 'discharged' || Date.now() - new Date(p.dischargedAt ?? 0).getTime() < 36 * 3600000)
        .filter((p) => (status === 'all' ? true : p.status === status))
        .filter((p) => (dep === 'all' ? true : p.departmentId === dep))
        .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt))
        .slice(0, 120),
    [patients, status, dep],
  );

  return (
    <section className={`panel flex flex-col ${className ?? ''}`} aria-label="Recent patients">
      <div className="flex items-center gap-3 px-5 pt-4">
        <div className="flex-1">
          <h2 className="text-md font-semibold tracking-[-0.01em] text-ink">Recent patients</h2>
          <p className="mt-0.5 text-sm text-ink-2">Latest admissions and discharges across the hospital</p>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/patients">
            View all <ArrowRight />
          </Link>
        </Button>
      </div>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(p) => p.id}
        searchText={(p) => `${p.name} ${p.id} ${DOCTOR[p.doctorId]?.name}`}
        searchPlaceholder="Search name, ID or doctor"
        onRowClick={(p) => setOpen(p.id)}
        pageSize={6}
        initialSort={[{ id: 'admittedAt', desc: true }]}
        emptyIcon={<Users />}
        minWidth={600}
        toolbar={
          <div className="ml-auto flex gap-2">
            <Select<ClinicalStatus | 'all'>
              size="sm"
              ariaLabel="Filter by status"
              value={status}
              onChange={setStatus}
              className="w-[168px]"
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'critical', label: 'Critical' },
                { value: 'observation', label: 'Under observation' },
                { value: 'stable', label: 'Stable' },
                { value: 'discharged', label: 'Discharged' },
              ]}
            />
            <Select<DepartmentId | 'all'>
              size="sm"
              ariaLabel="Filter by department"
              value={dep}
              onChange={setDep}
              className="w-[160px]"
              options={[{ value: 'all', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))]}
            />
          </div>
        }
      />
      <PatientDrawer patientId={open} onClose={() => setOpen(null)} />
    </section>
  );
}
