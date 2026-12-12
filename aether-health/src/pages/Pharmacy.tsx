import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { differenceInDays, format } from 'date-fns';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, CalendarClock, Download, Minus, PackagePlus, Pill, Plus } from 'lucide-react';
import type { PharmacyItem } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Progress, Skeleton } from '@/components/ui/misc';
import { Segmented } from '@/components/ui/tabs';
import { useHospital } from '@/store/hospital';
import { useLoad } from '@/hooks/useLoad';
import { downloadCsv, toCsv } from '@/utils/csv';
import { fmtNum } from '@/utils/format';

type Scope = 'all' | 'low' | 'expiring';
const daysLeft = (m: PharmacyItem) => differenceInDays(new Date(m.expiry), new Date());

export default function Pharmacy() {
  const items = useHospital((s) => s.pharmacy);
  const adjust = useHospital((s) => s.adjustStock);
  const { loading } = useLoad('pharmacy');
  const [scope, setScope] = useState<Scope>('all');

  const low = items.filter((m) => m.stock <= m.reorderLevel);
  const expiring = items.filter((m) => daysLeft(m) <= 60);
  const data = scope === 'low' ? low : scope === 'expiring' ? expiring : items;

  const columns = useMemo<ColumnDef<PharmacyItem, any>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Item',
        cell: ({ row }) => (
          <span>
            <span className="block font-medium text-ink">{row.original.name}</span>
            <span className="block text-xs text-ink-3">
              {row.original.strength} · {row.original.form}
            </span>
          </span>
        ),
      },
      {
        accessorKey: 'stock',
        header: 'Stock',
        cell: ({ row }) => {
          const m = row.original;
          const pct = Math.min(100, (m.stock / (m.reorderLevel * 3)) * 100);
          const isLow = m.stock <= m.reorderLevel;
          return (
            <span className="flex min-w-[160px] items-center gap-3">
              <span className="num w-14 text-right font-medium text-ink">{fmtNum(m.stock)}</span>
              <Progress value={pct} tone={m.stock === 0 ? 'crit' : isLow ? 'warn' : 'brand'} className="w-20" label={`${m.name} stock`} />
              {isLow && (
                <Badge tone={m.stock === 0 ? 'crit' : 'warn'} icon={<AlertTriangle />}>
                  {m.stock === 0 ? 'Out' : 'Low'}
                </Badge>
              )}
            </span>
          );
        },
      },
      { accessorKey: 'reorderLevel', header: 'Reorder at', cell: ({ row }) => <span className="num text-ink-2">{fmtNum(row.original.reorderLevel)} {row.original.unit}</span> },
      {
        accessorKey: 'expiry',
        header: 'Expiry',
        cell: ({ row }) => {
          const d = daysLeft(row.original);
          return (
            <span className="flex items-center gap-2">
              <span className="text-ink-2">{format(new Date(row.original.expiry), 'MMM yyyy')}</span>
              {d <= 60 && (
                <Badge tone={d <= 14 ? 'crit' : 'warn'} icon={<CalendarClock />}>
                  {d < 0 ? 'Expired' : `${d} d`}
                </Badge>
              )}
            </span>
          );
        },
      },
      { accessorKey: 'location', header: 'Location', cell: ({ getValue }) => <span className="mono text-xs text-ink-2">{getValue()}</span> },
      {
        id: 'act',
        header: '',
        enableSorting: false,
        cell: ({ row }) => {
          const m = row.original;
          return (
            <span className="flex justify-end gap-1">
              <Button size="icon-sm" variant="ghost" aria-label={`Dispense one ${m.unit} of ${m.name}`} disabled={m.stock === 0} onClick={() => adjust(m.id, -1)}>
                <Minus />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Add one ${m.unit} of ${m.name}`} onClick={() => adjust(m.id, 1)}>
                <Plus />
              </Button>
              <Button
                size="xs"
                variant="secondary"
                onClick={() => {
                  const qty = m.reorderLevel * 3 - m.stock;
                  if (qty <= 0) return toast.info(`${m.name} is already well stocked`);
                  adjust(m.id, qty);
                  toast.success(`Restocked ${m.name}`, { description: `+${fmtNum(qty)} ${m.unit}`, action: { label: 'Undo', onClick: () => adjust(m.id, -qty) } });
                }}
              >
                <PackagePlus /> Restock
              </Button>
            </span>
          );
        },
      },
    ],
    [adjust],
  );

  return (
    <>
      <PageHeader
        title="Pharmacy"
        description={
          <>
            <span className="num">{items.length}</span> formulary items · <span className="num">{low.length}</span> at or below reorder level · <span className="num">{expiring.length}</span> expire within 60 days
          </>
        }
        actions={
          <Button
            onClick={() => {
              downloadCsv(
                'aether-pharmacy-reorder.csv',
                toCsv(
                  low.map((m) => ({ name: m.name, strength: m.strength, form: m.form, stock: m.stock, reorder: m.reorderLevel, order: m.reorderLevel * 3 - m.stock, unit: m.unit })),
                  [
                    { key: 'name', label: 'Item' },
                    { key: 'strength', label: 'Strength' },
                    { key: 'form', label: 'Form' },
                    { key: 'stock', label: 'In stock' },
                    { key: 'reorder', label: 'Reorder level' },
                    { key: 'order', label: 'Suggested order' },
                    { key: 'unit', label: 'Unit' },
                  ],
                ),
              );
              toast.success(`Reorder list exported (${low.length} items)`);
            }}
            disabled={!low.length}
          >
            <Download /> Reorder list
          </Button>
        }
      />
      <div className="mb-4">
        <Segmented<Scope>
          ariaLabel="Scope"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'all', label: `All ${items.length}` },
            { value: 'low', label: `Low stock ${low.length}` },
            { value: 'expiring', label: `Expiring ${expiring.length}` },
          ]}
        />
      </div>
      {loading ? (
        <Skeleton className="h-[520px] rounded-xl" />
      ) : (
        <section className="panel">
          <DataTable data={data} columns={columns} getRowId={(m) => m.id} searchText={(m) => `${m.name} ${m.form} ${m.location}`} searchPlaceholder="Search formulary" pageSize={12} emptyIcon={<Pill />} emptyTitle="Nothing here" minWidth={880} />
        </section>
      )}
    </>
  );
}
