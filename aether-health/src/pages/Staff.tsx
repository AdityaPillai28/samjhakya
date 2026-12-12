import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';
import { Lock, UsersRound } from 'lucide-react';
import type { DepartmentId, StaffMember } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { DataTable } from '@/components/ui/data-table';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/controls';
import { Badge } from '@/components/ui/badge';
import { Avatar, Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { usePermissions } from '@/store/selectors';
import { useLoad } from '@/hooks/useLoad';
import { DEPARTMENTS, DEPT } from '@/data/reference';

export default function Staff() {
  const staff = useHospital((s) => s.staff);
  const toggle = useHospital((s) => s.toggleStaffDuty);
  const perms = usePermissions();
  const { loading } = useLoad('staff');
  const [dep, setDep] = useState<DepartmentId | 'all'>('all');
  const [shift, setShift] = useState<StaffMember['shift'] | 'all'>('all');
  const data = useMemo(() => staff.filter((m) => (dep === 'all' || m.departmentId === dep) && (shift === 'all' || m.shift === shift)), [staff, dep, shift]);
  const onDuty = staff.filter((m) => m.onDuty).length;

  const columns = useMemo<ColumnDef<StaffMember, any>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Name',
        cell: ({ row }) => (
          <span className="flex items-center gap-2.5">
            <Avatar name={row.original.name} size={28} />
            <span className="font-medium text-ink">{row.original.name}</span>
          </span>
        ),
      },
      { accessorKey: 'role', header: 'Role', cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      { id: 'dept', header: 'Department', accessorFn: (m) => DEPT[m.departmentId].name, cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      { accessorKey: 'shift', header: 'Shift', cell: ({ getValue }) => <Badge>{getValue()}</Badge> },
      { accessorKey: 'phone', header: 'Phone', cell: ({ getValue }) => <span className="mono text-xs text-ink-2">{getValue()}</span> },
      {
        accessorKey: 'onDuty',
        header: 'On duty',
        cell: ({ row }) => (
          <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {perms.staffManagement ? (
              <Switch
                ariaLabel={`${row.original.name} on duty`}
                checked={row.original.onDuty}
                onCheckedChange={() => {
                  toggle(row.original.id);
                  toast.success(`${row.original.name} ${row.original.onDuty ? 'signed off' : 'on duty'}`);
                }}
              />
            ) : (
              <Lock className="size-3.5 text-ink-3" aria-label="Read only" />
            )}
            <span className={row.original.onDuty ? 'text-sm text-ok' : 'text-sm text-ink-3'}>{row.original.onDuty ? 'On duty' : 'Off'}</span>
          </span>
        ),
      },
    ],
    [perms.staffManagement, toggle],
  );

  return (
    <>
      <PageHeader
        title="Staff"
        description={
          <>
            <span className="num">{onDuty}</span> of <span className="num">{staff.length}</span> nursing and support staff on duty{perms.staffManagement ? '' : ' · read-only for doctors'}
          </>
        }
      />
      {loading ? (
        <Skeleton className="h-[520px] rounded-xl" />
      ) : (
        <section className="panel">
          <DataTable
            data={data}
            columns={columns}
            getRowId={(m) => m.id}
            searchText={(m) => `${m.name} ${m.role}`}
            searchPlaceholder="Search name or role"
            toolbar={
              <div className="flex flex-wrap gap-2 sm:ml-auto">
                <Select<DepartmentId | 'all'> size="sm" ariaLabel="Department" className="w-[160px]" value={dep} onChange={setDep} options={[{ value: 'all', label: 'All departments' }, ...DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))]} />
                <Select<StaffMember['shift'] | 'all'>
                  size="sm"
                  ariaLabel="Shift"
                  className="w-[130px]"
                  value={shift}
                  onChange={setShift}
                  options={[{ value: 'all', label: 'Any shift' }, ...(['Morning', 'Evening', 'Night', 'Off'] as const).map((s) => ({ value: s, label: s }))]}
                />
              </div>
            }
            pageSize={12}
            emptyIcon={<UsersRound />}
            emptyTitle="No staff match"
            minWidth={820}
          />
        </section>
      )}
    </>
  );
}
