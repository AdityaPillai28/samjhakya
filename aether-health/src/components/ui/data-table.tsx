import { useEffect, useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from 'lucide-react';
import { cn } from '@/utils/cn';
import { useUi } from '@/store/ui';
import { Button } from './button';
import { Checkbox } from './controls';
import { Input } from './input';
import { EmptyState } from './misc';

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, any>[];
  getRowId: (row: T) => string;
  searchPlaceholder?: string;
  /** text searched by the search box */
  searchText?: (row: T) => string;
  toolbar?: React.ReactNode;
  onRowClick?: (row: T) => void;
  selectable?: boolean;
  onSelectionChange?: (rows: T[]) => void;
  pageSize?: number;
  initialSort?: SortingState;
  emptyIcon?: React.ReactNode;
  emptyTitle?: string;
  emptyBody?: string;
  className?: string;
  hideSearch?: boolean;
  /** min table width before horizontal scroll kicks in */
  minWidth?: number;
  rowClassName?: (row: T) => string | undefined;
  footerExtra?: React.ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  searchPlaceholder = 'Search…',
  searchText,
  toolbar,
  onRowClick,
  selectable,
  onSelectionChange,
  pageSize = 10,
  initialSort = [],
  emptyIcon,
  emptyTitle = 'No results',
  emptyBody = 'Try a different search or clear the filters.',
  className,
  hideSearch,
  minWidth = 720,
  rowClassName,
  footerExtra,
}: DataTableProps<T>) {
  const density = useUi((s) => s.density);
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const [query, setQuery] = useState('');
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchText) return data;
    return data.filter((r) => searchText(r).toLowerCase().includes(q));
  }, [data, query, searchText]);

  const cols = useMemo<ColumnDef<T, any>[]>(
    () =>
      selectable
        ? [
            {
              id: '_select',
              size: 36,
              enableSorting: false,
              header: ({ table }) => (
                <Checkbox
                  ariaLabel="Select all rows on this page"
                  checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false}
                  onCheckedChange={(c) => table.toggleAllPageRowsSelected(c)}
                />
              ),
              cell: ({ row }) => <Checkbox ariaLabel="Select row" checked={row.getIsSelected()} onCheckedChange={(c) => row.toggleSelected(c)} />,
            },
            ...columns,
          ]
        : columns,
    [columns, selectable],
  );

  const table = useReactTable({
    data: filtered,
    columns: cols,
    state: { sorting, rowSelection },
    getRowId,
    enableRowSelection: !!selectable,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
    autoResetPageIndex: true,
  });

  useEffect(() => {
    if (!onSelectionChange) return;
    const ids = new Set(Object.keys(rowSelection).filter((k) => rowSelection[k]));
    onSelectionChange(data.filter((r) => ids.has(getRowId(r))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowSelection, data]);

  const { pageIndex, pageSize: ps } = table.getState().pagination;
  const total = table.getFilteredRowModel().rows.length;
  const from = total === 0 ? 0 : pageIndex * ps + 1;
  const to = Math.min(total, (pageIndex + 1) * ps);
  const rowH = density === 'compact' ? 'h-10' : 'h-[52px]';

  return (
    <div className={cn('flex flex-col', className)}>
      {(!hideSearch || toolbar) && (
        <div className="flex flex-wrap items-center gap-2 px-5 py-3">
          {!hideSearch && (
            <div className="w-full sm:w-[260px]">
              <Input leading={<Search />} placeholder={searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={searchPlaceholder} className="h-8" />
            </div>
          )}
          {toolbar}
        </div>
      )}
      <div className="relative overflow-x-auto">
        <table className="w-full border-collapse text-sm" style={{ minWidth }}>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-y border-line bg-subtle">
                {hg.headers.map((h) => {
                  const canSort = h.column.getCanSort();
                  const dir = h.column.getIsSorted();
                  return (
                    <th
                      key={h.id}
                      scope="col"
                      style={{ width: h.column.columnDef.size !== 150 ? h.column.columnDef.size : undefined }}
                      className={cn('h-9 whitespace-nowrap px-3 text-left text-xs font-medium text-ink-2 first:pl-5 last:pr-5', (h.column.columnDef.meta as any)?.align === 'right' && 'text-right')}
                      aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
                    >
                      {h.isPlaceholder ? null : canSort ? (
                        <button className="group inline-flex items-center gap-1 rounded hover:text-ink" onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {dir === 'asc' ? <ArrowUp className="size-3 text-ink" /> : dir === 'desc' ? <ArrowDown className="size-3 text-ink" /> : <ChevronsUpDown className="size-3 opacity-0 transition-opacity group-hover:opacity-60" />}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row.original) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                className={cn(
                  'group border-b border-line/70 transition-colors last:border-0',
                  rowH,
                  onRowClick && 'cursor-pointer hover:bg-subtle focus-visible:bg-subtle focus-visible:outline-none',
                  row.getIsSelected() && 'bg-brand-soft/50 hover:bg-brand-soft/70',
                  rowClassName?.(row.original),
                )}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className={cn('px-3 align-middle first:pl-5 last:pr-5', (cell.column.columnDef.meta as any)?.align === 'right' && 'text-right')}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {total === 0 && <EmptyState icon={emptyIcon ?? <Search />} title={emptyTitle} body={emptyBody} />}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-2.5 text-xs text-ink-2">
        <span className="num">
          {selectable && Object.keys(rowSelection).length > 0 ? `${Object.keys(rowSelection).length} selected · ` : ''}
          {from}–{to} of {total.toLocaleString('en-IN')}
        </span>
        {footerExtra}
        <div className="ml-auto flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            <ChevronLeft />
          </Button>
          <span className="num px-1">
            {pageIndex + 1} / {Math.max(1, table.getPageCount())}
          </span>
          <Button size="icon-sm" variant="ghost" aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
