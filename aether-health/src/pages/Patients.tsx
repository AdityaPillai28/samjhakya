import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { format, subDays } from 'date-fns';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { Download, LayoutGrid, List, UserPlus, Users, X } from 'lucide-react';
import type { ClinicalStatus, DepartmentId, Patient } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/ui/data-table';
import { usePatientColumns } from '@/components/dashboard/RecentPatients';
import { PatientDrawer } from '@/components/patients/PatientDrawer';
import { PatientRowMenu } from '@/components/patients/PatientActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Segmented } from '@/components/ui/tabs';
import { Avatar, EmptyState, Skeleton } from '@/components/ui/misc';
import { StatusBadge, CLINICAL } from '@/components/ui/badge';
import { useHospital } from '@/store/hospital';
import { useUi } from '@/store/ui';
import { useLoad } from '@/hooks/useLoad';
import { DEPARTMENTS, DEPT, DOCTOR } from '@/data/reference';
import { downloadCsv, toCsv } from '@/utils/csv';
import { fmtDate, fmtNum } from '@/utils/format';
import { cn } from '@/utils/cn';

type Admitted = 'any' | '24h' | '7d' | '30d' | 'custom';

export default function Patients() {
  const patients = useHospital((s) => s.patients);
  const beds = useHospital((s) => s.beds);
  const setUi = useUi((s) => s.set);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const doctorParam = params.get('doctor');
  const { loading } = useLoad('patients');
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [status, setStatus] = useState<ClinicalStatus | 'all' | 'inpatient'>('inpatient');
  const [dep, setDep] = useState<DepartmentId | 'all'>('all');
  const [admitted, setAdmitted] = useState<Admitted>('any');
  const [from, setFrom] = useState(format(subDays(new Date(), 14), 'yyyy-MM-dd'));
  const [to, setTo] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [open, setOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<Patient[]>([]);
  const [gridQuery, setGridQuery] = useState('');
  const [gridPage, setGridPage] = useState(0);
  const columns = usePatientColumns(setOpen);

  const filtered = useMemo(() => {
    const now = Date.now();
    const lim = { '24h': 1, '7d': 7, '30d': 30 } as Record<string, number>;
    return patients.filter((p) => {
      if (status === 'inpatient' ? p.status === 'discharged' : status !== 'all' && p.status !== status) return false;
      if (dep !== 'all' && p.departmentId !== dep) return false;
      if (doctorParam && p.doctorId !== doctorParam) return false;
      const t = new Date(p.admittedAt).getTime();
      if (admitted === 'custom') return t >= new Date(`${from}T00:00:00`).getTime() && t <= new Date(`${to}T23:59:59`).getTime();
      if (admitted !== 'any') return now - t <= lim[admitted] * 86400000;
      return true;
    });
  }, [patients, status, dep, admitted, from, to, doctorParam]);

  const counts = useMemo(() => {
    const c = { all: patients.length, inpatient: 0, stable: 0, observation: 0, critical: 0, discharged: 0 };
    patients.forEach((p) => {
      c[p.status]++;
      if (p.status !== 'discharged') c.inpatient++;
    });
    return c;
  }, [patients]);

  const activeFilters = (dep !== 'all' ? 1 : 0) + (admitted !== 'any' ? 1 : 0) + (doctorParam ? 1 : 0);

  const exportRows = (rows: Patient[], label: string) => {
    const data = rows.map((p) => ({
      id: p.id,
      name: p.name,
      age: p.age,
      sex: p.gender,
      blood: p.bloodGroup,
      department: DEPT[p.departmentId].name,
      bed: beds.find((b) => b.id === p.bedId)?.label ?? '',
      doctor: DOCTOR[p.doctorId]?.name ?? '',
      admitted: p.admittedAt,
      status: CLINICAL[p.status].label,
      diagnosis: p.primaryDiagnosis,
      allergies: p.allergies.join('; '),
    }));
    downloadCsv(
      `aether-patients-${label}-${format(new Date(), 'yyyy-MM-dd')}.csv`,
      toCsv(data, [
        { key: 'id', label: 'Patient ID' },
        { key: 'name', label: 'Name' },
        { key: 'age', label: 'Age' },
        { key: 'sex', label: 'Sex' },
        { key: 'blood', label: 'Blood group' },
        { key: 'department', label: 'Department' },
        { key: 'bed', label: 'Bed' },
        { key: 'doctor', label: 'Attending' },
        { key: 'admitted', label: 'Admitted' },
        { key: 'status', label: 'Status' },
        { key: 'diagnosis', label: 'Diagnosis' },
        { key: 'allergies', label: 'Allergies' },
      ]),
    );
    toast.success(`Exported ${fmtNum(rows.length)} patients`, { description: 'Synthetic data, CSV format.' });
  };

  const gridRows = useMemo(() => {
    const q = gridQuery.trim().toLowerCase();
    return q ? filtered.filter((p) => `${p.name} ${p.id}`.toLowerCase().includes(q)) : filtered;
  }, [filtered, gridQuery]);
  const GRID_PAGE = 24;
  const gridPages = Math.max(1, Math.ceil(gridRows.length / GRID_PAGE));

  const filters = (
    <div className="flex flex-wrap items-center gap-2">
      <Select<DepartmentId | 'all'> size="sm" ariaLabel="Department" value={dep} onChange={setDep} className="w-[160px]" options={[{ value: 'all', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))]} />
      <Select<Admitted>
        size="sm"
        ariaLabel="Admission date"
        value={admitted}
        onChange={setAdmitted}
        className="w-[160px]"
        options={[
          { value: 'any', label: 'Any admission date' },
          { value: '24h', label: 'Admitted < 24 h' },
          { value: '7d', label: 'Last 7 days' },
          { value: '30d', label: 'Last 30 days' },
          { value: 'custom', label: 'Custom range…' },
        ]}
      />
      {admitted === 'custom' && (
        <span className="flex items-center gap-1.5">
          <Input type="date" aria-label="Admitted from" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-8 w-[140px]" />
          <span className="text-ink-3">–</span>
          <Input type="date" aria-label="Admitted to" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-8 w-[140px]" />
        </span>
      )}
      {doctorParam && DOCTOR[doctorParam] && (
        <span className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand-soft px-2.5 text-sm text-brand-ink">
          {DOCTOR[doctorParam].name}
        </span>
      )}
      {activeFilters > 0 && (
        <Button size="sm" variant="ghost" onClick={() => { setDep('all'); setAdmitted('any'); setParams({}, { replace: true }); }}>
          <X /> Clear
        </Button>
      )}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Patients"
        description={`${fmtNum(counts.inpatient)} admitted now · ${fmtNum(counts.all)} on the register`}
        actions={
          <>
            <Button onClick={() => exportRows(selected.length ? selected : filtered, selected.length ? 'selected' : 'filtered')}>
              <Download /> {selected.length ? `Export ${selected.length} selected` : 'Export'}
            </Button>
            <Button variant="primary" onClick={() => setUi({ dialog: 'patient' })}>
              <UserPlus /> Register patient
            </Button>
          </>
        }
      />

      {/* Status scope: counts make the filter itself informative. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-line">
        {(
          [
            ['inpatient', 'Admitted', counts.inpatient],
            ['critical', 'Critical', counts.critical],
            ['observation', 'Observation', counts.observation],
            ['stable', 'Stable', counts.stable],
            ['discharged', 'Discharged', counts.discharged],
            ['all', 'All', counts.all],
          ] as const
        ).map(([v, label, n]) => (
          <button
            key={v}
            onClick={() => setStatus(v)}
            aria-pressed={status === v}
            className={cn('relative -mb-px flex h-10 items-center gap-2 px-3 text-sm font-medium transition-colors', status === v ? 'text-ink' : 'text-ink-2 hover:text-ink')}
          >
            {label}
            <span className={cn('num rounded px-1.5 text-2xs font-semibold', v === 'critical' && n > 0 ? 'bg-crit-soft text-crit' : 'bg-sunken text-ink-2')}>{fmtNum(n)}</span>
            {status === v && <motion.span layoutId="patients-scope" className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-brand" />}
          </button>
        ))}
        <div className="ml-auto pb-1.5">
          <Segmented
            ariaLabel="view"
            size="xs"
            value={view}
            onChange={setView}
            options={[
              { value: 'list', label: <><List /> List</>, title: 'List view' },
              { value: 'grid', label: <><LayoutGrid /> Grid</>, title: 'Grid view' },
            ]}
          />
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-[560px] rounded-xl" />
      ) : view === 'list' ? (
        <section className="panel">
          <DataTable
            data={filtered}
            columns={columns}
            getRowId={(p) => p.id}
            searchText={(p) => `${p.name} ${p.id} ${DOCTOR[p.doctorId]?.name} ${p.primaryDiagnosis}`}
            searchPlaceholder="Search name, ID, doctor or diagnosis"
            onRowClick={(p) => navigate(`/patients/${p.id}`)}
            selectable
            onSelectionChange={setSelected}
            pageSize={12}
            initialSort={[{ id: 'status', desc: false }]}
            emptyIcon={<Users />}
            emptyTitle="No patients match"
            toolbar={<div className="sm:ml-auto">{filters}</div>}
            minWidth={900}
          />
        </section>
      ) : (
        <section>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-[260px]">
              <Input placeholder="Search name or ID" value={gridQuery} onChange={(e) => { setGridQuery(e.target.value); setGridPage(0); }} className="h-8" aria-label="Search patients" />
            </div>
            <div className="sm:ml-auto">{filters}</div>
          </div>
          {gridRows.length === 0 ? (
            <div className="panel">
              <EmptyState icon={<Users />} title="No patients match" body="Try a different search or clear the filters." />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {gridRows.slice(gridPage * GRID_PAGE, (gridPage + 1) * GRID_PAGE).map((p) => (
                <article
                  key={p.id}
                  tabIndex={0}
                  onClick={() => setOpen(p.id)}
                  onKeyDown={(e) => e.key === 'Enter' && setOpen(p.id)}
                  className="group panel cursor-pointer p-4 transition-shadow hover:shadow-[0_4px_16px_-6px_rgb(16_24_40/0.12),0_0_0_1px_rgb(var(--line-strong))]"
                >
                  <div className="flex items-start gap-3">
                    <Avatar name={p.name} size={38} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{p.name}</p>
                      <p className="mono text-2xs text-ink-3">
                        {p.id} · {p.age} {p.gender[0]}
                      </p>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <PatientRowMenu patient={p} onOpen={() => setOpen(p.id)} />
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-1 text-sm text-ink-2">{p.primaryDiagnosis}</p>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <StatusBadge status={p.status} />
                    <span className="truncate text-xs text-ink-3">
                      {DEPT[p.departmentId].short} {beds.find((b) => b.id === p.bedId)?.label ?? ''} · {fmtDate(p.admittedAt)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="mt-4 flex items-center justify-end gap-2 text-xs text-ink-2">
            <span className="num">
              Page {gridPage + 1} of {gridPages} · {fmtNum(gridRows.length)} patients
            </span>
            <Button size="sm" variant="secondary" disabled={gridPage === 0} onClick={() => setGridPage((p) => p - 1)}>
              Previous
            </Button>
            <Button size="sm" variant="secondary" disabled={gridPage >= gridPages - 1} onClick={() => setGridPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </section>
      )}
      <PatientDrawer patientId={open} onClose={() => setOpen(null)} />
    </>
  );
}
