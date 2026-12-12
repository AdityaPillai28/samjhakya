import { useState } from 'react';
import { format, isSameDay } from 'date-fns';
import { toast } from 'sonner';
import { BedDouble, CalendarCheck, Download, FileSpreadsheet, FlaskConical, HeartPulse, Pill, Receipt, Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { useHospital } from '@/store/hospital';
import { usePermissions } from '@/store/selectors';
import type { DbState } from '@/data/seed';
import { DEPARTMENTS, DEPT, DOCTOR } from '@/data/reference';
import { CLINICAL, APPT } from '@/components/ui/badge';
import { downloadCsv, toCsv } from '@/utils/csv';
import { mockMutation } from '@/services/api';

interface Report {
  id: string;
  title: string;
  body: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
  build: (s: DbState) => { rows: Record<string, unknown>[]; cols: { key: string; label: string }[] };
}

const REPORTS: Report[] = [
  {
    id: 'census',
    title: 'Daily census',
    body: 'Every admitted patient with department, bed, attending and status.',
    icon: <HeartPulse />,
    build: (s) => ({
      rows: s.patients
        .filter((p) => p.status !== 'discharged')
        .map((p) => ({ id: p.id, name: p.name, dept: DEPT[p.departmentId].name, bed: s.beds.find((b) => b.id === p.bedId)?.label ?? '', doctor: DOCTOR[p.doctorId]?.name ?? '', status: CLINICAL[p.status].label, admitted: p.admittedAt })),
      cols: [
        { key: 'id', label: 'Patient ID' },
        { key: 'name', label: 'Name' },
        { key: 'dept', label: 'Department' },
        { key: 'bed', label: 'Bed' },
        { key: 'doctor', label: 'Attending' },
        { key: 'status', label: 'Status' },
        { key: 'admitted', label: 'Admitted' },
      ],
    }),
  },
  {
    id: 'occupancy',
    title: 'Occupancy by department',
    body: 'Bed states per department: occupied, available, cleaning, reserved, maintenance.',
    icon: <BedDouble />,
    build: (s) => ({
      rows: DEPARTMENTS.map((d) => {
        const b = s.beds.filter((x) => x.departmentId === d.id);
        const c = (st: string) => b.filter((x) => x.state === st).length;
        return { dept: d.name, total: b.length, occupied: c('occupied'), available: c('available'), cleaning: c('cleaning'), reserved: c('reserved'), maintenance: c('maintenance'), pct: ((c('occupied') / b.length) * 100).toFixed(1) };
      }),
      cols: [
        { key: 'dept', label: 'Department' },
        { key: 'total', label: 'Beds' },
        { key: 'occupied', label: 'Occupied' },
        { key: 'available', label: 'Available' },
        { key: 'cleaning', label: 'Cleaning' },
        { key: 'reserved', label: 'Reserved' },
        { key: 'maintenance', label: 'Maintenance' },
        { key: 'pct', label: 'Occupancy %' },
      ],
    }),
  },
  {
    id: 'appointments',
    title: 'Today’s appointments',
    body: 'All of today’s bookings with doctor, type and outcome.',
    icon: <CalendarCheck />,
    build: (s) => ({
      rows: s.appointments
        .filter((a) => isSameDay(new Date(a.start), new Date()))
        .map((a) => ({ time: format(new Date(a.start), 'HH:mm'), patient: a.patientName, doctor: DOCTOR[a.doctorId]?.name ?? '', type: a.type, status: APPT[a.status].label })),
      cols: [
        { key: 'time', label: 'Time' },
        { key: 'patient', label: 'Patient' },
        { key: 'doctor', label: 'Doctor' },
        { key: 'type', label: 'Type' },
        { key: 'status', label: 'Status' },
      ],
    }),
  },
  {
    id: 'labs',
    title: 'Open lab orders',
    body: 'Orders not yet resulted, with priority and time since order.',
    icon: <FlaskConical />,
    build: (s) => ({
      rows: s.labOrders.filter((o) => o.status !== 'resulted').map((o) => ({ id: o.id, patient: o.patientId, test: o.test, priority: o.priority, status: o.status, ordered: o.orderedAt })),
      cols: [
        { key: 'id', label: 'Order' },
        { key: 'patient', label: 'Patient ID' },
        { key: 'test', label: 'Test' },
        { key: 'priority', label: 'Priority' },
        { key: 'status', label: 'Status' },
        { key: 'ordered', label: 'Ordered' },
      ],
    }),
  },
  {
    id: 'pharmacy',
    title: 'Pharmacy stock',
    body: 'Full formulary stock position with reorder levels and expiry.',
    icon: <Pill />,
    build: (s) => ({
      rows: s.pharmacy.map((m) => ({ name: m.name, strength: m.strength, stock: m.stock, reorder: m.reorderLevel, expiry: m.expiry.slice(0, 10) })),
      cols: [
        { key: 'name', label: 'Item' },
        { key: 'strength', label: 'Strength' },
        { key: 'stock', label: 'Stock' },
        { key: 'reorder', label: 'Reorder level' },
        { key: 'expiry', label: 'Expiry' },
      ],
    }),
  },
  {
    id: 'billing',
    title: 'Outstanding invoices',
    body: 'Pending and overdue invoices with payer and amount (INR).',
    icon: <Receipt />,
    adminOnly: true,
    build: (s) => ({
      rows: s.invoices.filter((i) => i.status === 'pending' || i.status === 'overdue').map((i) => ({ id: i.id, patient: i.patientId, payer: i.insurer, amount: i.amount, status: i.status, issued: i.issuedAt.slice(0, 10) })),
      cols: [
        { key: 'id', label: 'Invoice' },
        { key: 'patient', label: 'Patient ID' },
        { key: 'payer', label: 'Payer' },
        { key: 'amount', label: 'Amount (INR)' },
        { key: 'status', label: 'Status' },
        { key: 'issued', label: 'Issued' },
      ],
    }),
  },
];

export default function Reports() {
  const perms = usePermissions();
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<{ title: string; at: Date; rows: number }[]>([]);

  const run = async (r: Report) => {
    setBusy(r.id);
    try {
      const out = await mockMutation(() => r.build(useHospital.getState()));
      downloadCsv(`aether-${r.id}-${format(new Date(), 'yyyy-MM-dd-HHmm')}.csv`, toCsv(out.rows, out.cols));
      setHistory((h) => [{ title: r.title, at: new Date(), rows: out.rows.length }, ...h].slice(0, 8));
      toast.success(`${r.title} ready`, { description: `${out.rows.length} rows · CSV` });
    } catch {
      toast.error('Report failed', { description: 'The demo service returned an error. Try again.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader title="Reports" description="Generated from live (synthetic) data at the moment you run them. Files open in Excel, Numbers or Sheets." />
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <ul className="divide-y divide-line border-y border-line">
          {REPORTS.map((r) => {
            const locked = r.adminOnly && !perms.billing;
            return (
              <li key={r.id} className="flex items-center gap-4 py-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand [&_svg]:size-[18px]">{r.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{r.title}</p>
                  <p className="text-sm text-ink-2">{locked ? 'Available to administrators.' : r.body}</p>
                </div>
                <Button onClick={() => run(r)} disabled={!!busy || locked}>
                  {busy === r.id ? <Loader2 className="animate-spin" /> : <Download />}
                  {busy === r.id ? 'Generating' : 'CSV'}
                </Button>
              </li>
            );
          })}
        </ul>
        <aside>
          <h2 className="text-sm font-semibold text-ink">This session</h2>
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-ink-3">Reports you generate appear here.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {history.map((h, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm">
                  <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-ok" />
                  <span>
                    <span className="block text-ink">{h.title}</span>
                    <span className="text-xs text-ink-3">
                      {format(h.at, 'HH:mm:ss')} · {h.rows} rows
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}
