import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';
import { Download, FileText, FolderOpen } from 'lucide-react';
import type { MedicalDocument } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { usePatientMap } from '@/store/selectors';
import { useLoad } from '@/hooks/useLoad';
import { fmtDate } from '@/utils/format';

const KINDS: MedicalDocument['kind'][] = ['Discharge summary', 'Radiology', 'Consent', 'Lab report', 'Referral', 'Operative note'];

export default function Records() {
  const docs = useHospital((s) => s.documents);
  const byId = usePatientMap();
  const { loading } = useLoad('records');
  const [kind, setKind] = useState<MedicalDocument['kind'] | 'all'>('all');
  const data = useMemo(() => (kind === 'all' ? docs : docs.filter((d) => d.kind === kind)), [docs, kind]);

  const columns = useMemo<ColumnDef<MedicalDocument, any>[]>(
    () => [
      {
        accessorKey: 'title',
        header: 'Document',
        cell: ({ row }) => (
          <span className="flex items-center gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-sunken text-ink-3">
              <FileText className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium text-ink">{row.original.title}</span>
              <span className="mono block text-2xs text-ink-3">{row.original.id}</span>
            </span>
          </span>
        ),
      },
      { accessorKey: 'kind', header: 'Type', cell: ({ getValue }) => <Badge>{getValue()}</Badge> },
      {
        id: 'patient',
        header: 'Patient',
        accessorFn: (d) => byId.get(d.patientId)?.name ?? '',
        cell: ({ row, getValue }) => (
          <Link to={`/patients/${row.original.patientId}`} className="text-ink hover:underline">
            {getValue()}
          </Link>
        ),
      },
      { accessorKey: 'author', header: 'Author', cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      { accessorKey: 'at', header: 'Date', cell: ({ getValue }) => <span className="text-ink-2">{fmtDate(getValue())}</span> },
      { accessorKey: 'sizeKb', header: 'Size', cell: ({ row }) => <span className="num text-ink-3">{row.original.pages} pp · {row.original.sizeKb} KB</span> },
      {
        id: 'dl',
        header: '',
        enableSorting: false,
        cell: ({ row }) => (
          <Button size="icon-sm" variant="ghost" aria-label={`Download ${row.original.title}`} onClick={() => toast.info('Demo document', { description: `${row.original.title} is synthetic and has no attached file.` })}>
            <Download />
          </Button>
        ),
      },
    ],
    [byId],
  );

  return (
    <>
      <PageHeader title="Medical records" description={`${docs.length} documents across all patients. Access is logged.`} />
      {loading ? (
        <Skeleton className="h-[520px] rounded-xl" />
      ) : (
        <section className="panel">
          <DataTable
            data={data}
            columns={columns}
            getRowId={(d) => d.id}
            searchText={(d) => `${d.title} ${d.id} ${byId.get(d.patientId)?.name ?? ''} ${d.author}`}
            searchPlaceholder="Search title, patient or author"
            initialSort={[{ id: 'at', desc: true }]}
            toolbar={
              <Select<MedicalDocument['kind'] | 'all'>
                size="sm"
                ariaLabel="Document type"
                className="w-[180px] sm:ml-auto"
                value={kind}
                onChange={setKind}
                options={[{ value: 'all', label: 'All types' }, ...KINDS.map((k) => ({ value: k, label: k }))]}
              />
            }
            pageSize={12}
            emptyIcon={<FolderOpen />}
            emptyTitle="No documents match"
            minWidth={880}
          />
        </section>
      )}
    </>
  );
}
