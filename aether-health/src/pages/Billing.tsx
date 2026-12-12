import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';
import { Download, Lock, Receipt } from 'lucide-react';
import type { Invoice } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Badge, type Tone } from '@/components/ui/badge';
import { EmptyState, Panel, Skeleton } from '@/components/ui/misc';
import { Segmented } from '@/components/ui/tabs';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { useHospital } from '@/store/hospital';
import { usePatientMap, usePermissions } from '@/store/selectors';
import { useUi } from '@/store/ui';
import { useLoad } from '@/hooks/useLoad';
import { downloadCsv, toCsv } from '@/utils/csv';
import { fmtDate, fmtINR } from '@/utils/format';
import { cn } from '@/utils/cn';

const STATUS: Record<Invoice['status'], { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  pending: { label: 'Pending', tone: 'info' },
  paid: { label: 'Paid', tone: 'ok' },
  overdue: { label: 'Overdue', tone: 'warn' },
};

export default function Billing() {
  const invoices = useHospital((s) => s.invoices);
  const setStatus = useHospital((s) => s.setInvoiceStatus);
  const byId = usePatientMap();
  const perms = usePermissions();
  const setUi = useUi((s) => s.set);
  const { loading } = useLoad('billing');
  const [scope, setScope] = useState<Invoice['status'] | 'all'>('all');
  const data = useMemo(() => (scope === 'all' ? invoices : invoices.filter((i) => i.status === scope)), [invoices, scope]);
  const sum = (st: Invoice['status']) => invoices.filter((i) => i.status === st).reduce((a, i) => a + i.amount, 0);

  const columns = useMemo<ColumnDef<Invoice, any>[]>(
    () => [
      { accessorKey: 'id', header: 'Invoice', cell: ({ getValue }) => <span className="mono text-ink">{getValue()}</span> },
      {
        id: 'patient',
        header: 'Patient',
        accessorFn: (i) => byId.get(i.patientId)?.name ?? i.patientId,
        cell: ({ row, getValue }) => (
          <Link to={`/patients/${row.original.patientId}`} className="text-ink hover:underline">
            {getValue()}
          </Link>
        ),
      },
      { accessorKey: 'insurer', header: 'Payer', cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      { accessorKey: 'issuedAt', header: 'Issued', cell: ({ getValue }) => <span className="text-ink-2">{fmtDate(getValue())}</span> },
      { accessorKey: 'items', header: 'Items', cell: ({ getValue }) => <span className="num text-ink-3">{getValue()}</span> },
      { accessorKey: 'amount', header: () => <span className="block text-right">Amount</span>, cell: ({ getValue }) => <span className="num block text-right font-medium text-ink">{fmtINR(getValue())}</span> },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ getValue }) => (
          <Badge tone={STATUS[getValue() as Invoice['status']].tone} dot>
            {STATUS[getValue() as Invoice['status']].label}
          </Badge>
        ),
      },
      {
        id: 'act',
        header: '',
        enableSorting: false,
        cell: ({ row }) =>
          row.original.status !== 'paid' && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="xs" variant="ghost">
                  Update
                </Button>
              </MenuTrigger>
              <MenuContent>
                {(['pending', 'paid', 'overdue'] as const)
                  .filter((s) => s !== row.original.status)
                  .map((s) => (
                    <MenuItem
                      key={s}
                      onSelect={() => {
                        const prev = row.original.status;
                        setStatus(row.original.id, s);
                        toast.success(`${row.original.id} marked ${STATUS[s].label.toLowerCase()}`, { action: { label: 'Undo', onClick: () => setStatus(row.original.id, prev) } });
                      }}
                    >
                      Mark {STATUS[s].label.toLowerCase()}
                    </MenuItem>
                  ))}
              </MenuContent>
            </Menu>
          ),
      },
    ],
    [byId, setStatus],
  );

  if (!perms.billing)
    return (
      <>
        <PageHeader title="Billing" />
        <Panel className="mx-auto max-w-lg">
          <EmptyState
            icon={<Lock />}
            title="Billing is limited to administrators"
            body="Switch to the administrator role to review invoices. Patient-level charges stay visible on each profile."
            action={<Button onClick={() => { setUi({ role: 'admin' }); toast.success('Switched to administrator (demo)'); }}>Switch role (demo)</Button>}
          />
        </Panel>
      </>
    );

  return (
    <>
      <PageHeader
        title="Billing"
        description="Invoices in Indian rupees. All amounts are synthetic."
        actions={
          <Button
            onClick={() => {
              downloadCsv(
                'aether-invoices.csv',
                toCsv(
                  data.map((i) => ({ id: i.id, patient: byId.get(i.patientId)?.name ?? '', payer: i.insurer, issued: i.issuedAt.slice(0, 10), amount: i.amount, status: STATUS[i.status].label })),
                  [
                    { key: 'id', label: 'Invoice' },
                    { key: 'patient', label: 'Patient' },
                    { key: 'payer', label: 'Payer' },
                    { key: 'issued', label: 'Issued' },
                    { key: 'amount', label: 'Amount (INR)' },
                    { key: 'status', label: 'Status' },
                  ],
                ),
              );
              toast.success(`Exported ${data.length} invoices`);
            }}
          >
            <Download /> Export
          </Button>
        }
      />
      <dl className="mb-8 grid grid-cols-2 gap-x-8 gap-y-6 md:grid-cols-4">
        {(
          [
            ['Collected', sum('paid'), 'paid invoices', 'text-ink'],
            ['Pending', sum('pending'), 'awaiting payer', 'text-ink'],
            ['Overdue', sum('overdue'), 'past 30 days', sum('overdue') > 0 ? 'text-warn' : 'text-ink'],
            ['Drafts', sum('draft'), 'not yet issued', 'text-ink'],
          ] as const
        ).map(([k, v, sub, tone]) => (
          <div key={k}>
            <dt className="text-xs text-ink-3">{k}</dt>
            <dd className={cn('num mt-1 text-[26px] font-semibold leading-none tracking-[-0.02em]', tone)}>{fmtINR(v)}</dd>
            <dd className="mt-1.5 text-xs text-ink-3">{sub}</dd>
          </div>
        ))}
      </dl>
      <div className="mb-4">
        <Segmented
          ariaLabel="Status"
          value={scope}
          onChange={setScope}
          options={[{ value: 'all', label: 'All' }, ...(Object.keys(STATUS) as Invoice['status'][]).map((s) => ({ value: s, label: STATUS[s].label }))]}
        />
      </div>
      {loading ? (
        <Skeleton className="h-[520px] rounded-xl" />
      ) : (
        <section className="panel">
          <DataTable data={data} columns={columns} getRowId={(i) => i.id} searchText={(i) => `${i.id} ${byId.get(i.patientId)?.name ?? ''} ${i.insurer}`} searchPlaceholder="Search invoice, patient or payer" initialSort={[{ id: 'issuedAt', desc: true }]} pageSize={12} emptyIcon={<Receipt />} emptyTitle="No invoices" minWidth={860} />
        </section>
      )}
    </>
  );
}
