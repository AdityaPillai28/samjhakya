import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertOctagon, ChevronRight, FlaskConical, Plus } from 'lucide-react';
import type { LabOrder } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Badge, type Tone } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { usePatientMap } from '@/store/selectors';
import { useUi } from '@/store/ui';
import { useLoad } from '@/hooks/useLoad';
import { fmtDateTime, fmtRelative } from '@/utils/format';
import { cn } from '@/utils/cn';

const STAGES: LabOrder['status'][] = ['ordered', 'collected', 'processing', 'resulted'];
const STAGE_LABEL: Record<LabOrder['status'], string> = { ordered: 'Ordered', collected: 'Collected', processing: 'Processing', resulted: 'Resulted' };
const PRIORITY: Record<LabOrder['priority'], Tone> = { STAT: 'crit', Urgent: 'warn', Routine: 'neutral' };

export default function Laboratory() {
  const orders = useHospital((s) => s.labOrders);
  const advance = useHospital((s) => s.advanceLabOrder);
  const byId = usePatientMap();
  const setUi = useUi((s) => s.set);
  const { loading } = useLoad('lab');
  const [stage, setStage] = useState<LabOrder['status'] | 'open'>('open');

  const counts = useMemo(() => {
    const c = { ordered: 0, collected: 0, processing: 0, resulted: 0 };
    orders.forEach((o) => c[o.status]++);
    return c;
  }, [orders]);
  const data = useMemo(() => orders.filter((o) => (stage === 'open' ? o.status !== 'resulted' : o.status === stage)), [orders, stage]);
  const criticalResults = orders.filter((o) => o.status === 'resulted' && o.critical);

  const columns = useMemo<ColumnDef<LabOrder, any>[]>(
    () => [
      { accessorKey: 'id', header: 'Order', cell: ({ getValue }) => <span className="mono text-ink-2">{getValue()}</span> },
      {
        id: 'patient',
        header: 'Patient',
        accessorFn: (o) => byId.get(o.patientId)?.name ?? o.patientId,
        cell: ({ row, getValue }) => (
          <Link to={`/patients/${row.original.patientId}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink hover:underline">
            {getValue()}
          </Link>
        ),
      },
      { accessorKey: 'test', header: 'Test', cell: ({ getValue }) => <span className="text-ink">{getValue()}</span> },
      {
        accessorKey: 'priority',
        header: 'Priority',
        sortingFn: (a, b) => ['STAT', 'Urgent', 'Routine'].indexOf(a.original.priority) - ['STAT', 'Urgent', 'Routine'].indexOf(b.original.priority),
        cell: ({ getValue }) => <Badge tone={PRIORITY[getValue() as LabOrder['priority']]}>{getValue()}</Badge>,
      },
      {
        accessorKey: 'status',
        header: 'Progress',
        cell: ({ row }) => {
          const i = STAGES.indexOf(row.original.status);
          return (
            <span className="flex items-center gap-2">
              <span className="flex gap-0.5" aria-hidden>
                {STAGES.map((s, j) => (
                  <span key={s} className={cn('h-1.5 w-4 rounded-full', j <= i ? (row.original.critical && j === 3 ? 'bg-crit' : 'bg-brand') : 'bg-sunken')} />
                ))}
              </span>
              <span className="text-sm text-ink-2">{STAGE_LABEL[row.original.status]}</span>
              {row.original.critical && row.original.status === 'resulted' && (
                <Badge tone="crit" icon={<AlertOctagon />}>
                  Critical value
                </Badge>
              )}
            </span>
          );
        },
      },
      { accessorKey: 'orderedAt', header: 'Ordered', cell: ({ getValue }) => <span className="text-ink-3" title={fmtDateTime(getValue())}>{fmtRelative(getValue())}</span> },
      { accessorKey: 'orderedBy', header: 'By', cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      {
        id: 'act',
        header: '',
        enableSorting: false,
        cell: ({ row }) =>
          row.original.status !== 'resulted' ? (
            <Button
              size="xs"
              variant="secondary"
              onClick={(e) => {
                e.stopPropagation();
                advance(row.original.id);
                toast.success(`${row.original.test}: ${STAGE_LABEL[STAGES[STAGES.indexOf(row.original.status) + 1]].toLowerCase()}`);
              }}
            >
              {STAGE_LABEL[STAGES[STAGES.indexOf(row.original.status) + 1]]} <ChevronRight />
            </Button>
          ) : null,
      },
    ],
    [byId, advance],
  );

  return (
    <>
      <PageHeader
        title="Laboratory"
        description="Order tracking from request to result"
        actions={
          <Button variant="primary" onClick={() => setUi({ dialog: 'lab' })}>
            <Plus /> New order
          </Button>
        }
      />
      {criticalResults.length > 0 && (
        <div role="alert" className="mb-5 flex flex-wrap items-center gap-2 rounded-lg bg-crit-soft px-4 py-2.5 text-sm text-crit">
          <AlertOctagon className="size-4" />
          <span className="font-semibold">{criticalResults.length} critical result{criticalResults.length > 1 ? 's' : ''}</span>
          <span className="text-ink-2">need a call-back to the ordering clinician.</span>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {(
          [
            ['open', 'Open', counts.ordered + counts.collected + counts.processing],
            ['ordered', 'Ordered', counts.ordered],
            ['collected', 'Collected', counts.collected],
            ['processing', 'Processing', counts.processing],
            ['resulted', 'Resulted', counts.resulted],
          ] as const
        ).map(([v, l, n]) => (
          <button key={v} onClick={() => setStage(v)} aria-pressed={stage === v} className={cn('relative -mb-px flex h-10 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors', stage === v ? 'border-brand text-ink' : 'border-transparent text-ink-2 hover:text-ink')}>
            {l} <span className="num rounded bg-sunken px-1.5 text-2xs font-semibold text-ink-2">{n}</span>
          </button>
        ))}
      </div>
      {loading ? (
        <Skeleton className="h-[520px] rounded-xl" />
      ) : (
        <section className="panel">
          <DataTable
            data={data}
            columns={columns}
            getRowId={(o) => o.id}
            searchText={(o) => `${o.id} ${o.test} ${byId.get(o.patientId)?.name ?? ''} ${o.orderedBy}`}
            searchPlaceholder="Search order, test or patient"
            initialSort={[{ id: 'priority', desc: false }]}
            pageSize={12}
            emptyIcon={<FlaskConical />}
            emptyTitle="No orders here"
            minWidth={940}
          />
        </section>
      )}
    </>
  );
}
