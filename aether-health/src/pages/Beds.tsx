import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertOctagon, ArrowRightLeft, BedDouble, Check, Download, LayoutGrid, List, LogOut, Sparkles, Wrench, Bookmark, User } from 'lucide-react';
import type { Bed, BedDisplayState, DepartmentId } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Segmented } from '@/components/ui/tabs';
import { Sheet } from '@/components/ui/dialog';
import { dischargeNote, useTeachBack } from '@/services/samjhakya';
import { ConfirmDialog } from '@/components/ui/confirm';
import { DataTable } from '@/components/ui/data-table';
import { Badge, StatusBadge, type Tone } from '@/components/ui/badge';
import { Avatar, Skeleton } from '@/components/ui/misc';
import { useHospital } from '@/store/hospital';
import { bedDisplayState, usePatientMap, usePermissions } from '@/store/selectors';
import { useLoad } from '@/hooks/useLoad';
import { DEPARTMENTS, DEPT, DOCTOR } from '@/data/reference';
import { downloadCsv, toCsv } from '@/utils/csv';
import { fmtNum, fmtRelative, fmtPct } from '@/utils/format';
import { cn } from '@/utils/cn';

export const BED_STATE: Record<BedDisplayState, { label: string; tone: Tone; icon: React.ReactNode; tile: string }> = {
  available: { label: 'Available', tone: 'ok', icon: <Check />, tile: 'bg-ok-soft text-ok shadow-[inset_0_0_0_1px_rgb(var(--ok)/0.25)]' },
  occupied: { label: 'Occupied', tone: 'brand', icon: <User />, tile: 'bg-surface text-ink shadow-[inset_0_0_0_1px_rgb(var(--line-strong))]' },
  critical: { label: 'Critical', tone: 'crit', icon: <AlertOctagon />, tile: 'bg-crit-soft text-crit shadow-[inset_0_0_0_1.5px_rgb(var(--crit)/0.6)]' },
  reserved: { label: 'Reserved', tone: 'info', icon: <Bookmark />, tile: 'bg-info-soft text-info shadow-[inset_0_0_0_1px_rgb(var(--info)/0.3)]' },
  cleaning: { label: 'Cleaning', tone: 'warn', icon: <Sparkles />, tile: 'bg-warn-soft text-warn shadow-[inset_0_0_0_1px_rgb(var(--warn)/0.3)]' },
  maintenance: { label: 'Maintenance', tone: 'neutral', icon: <Wrench />, tile: 'bg-sunken text-ink-3 [background-image:repeating-linear-gradient(135deg,transparent_0_5px,rgb(var(--line-strong)/0.5)_5px_6px)]' },
};

export default function Beds() {
  const beds = useHospital((s) => s.beds);
  const wards = useHospital((s) => s.wards);
  const byId = usePatientMap();
  const [params, setParams] = useSearchParams();
  const { loading } = useLoad('beds');
  const dep = (params.get('dept') as DepartmentId | null) ?? 'all';
  const ward = params.get('ward') ?? 'all';
  const [building, setBuilding] = useState<string>('all');
  const [state, setState] = useState<BedDisplayState | 'all'>('all');
  const [view, setView] = useState<'map' | 'table'>('map');
  const [openBed, setOpenBed] = useState<string | null>(null);

  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v === 'all') n.delete(k);
    else n.set(k, v);
    if (k === 'dept') n.delete('ward');
    setParams(n, { replace: true });
  };

  const buildings = Array.from(new Set(DEPARTMENTS.map((d) => d.building)));
  const visibleWards = wards.filter((w) => (dep === 'all' || w.departmentId === dep) && (building === 'all' || w.building === building) && (ward === 'all' || w.id === ward));

  const filtered = useMemo(() => {
    const wardIds = new Set(visibleWards.map((w) => w.id));
    return beds.filter((b) => wardIds.has(b.wardId) && (state === 'all' || bedDisplayState(b, byId) === state));
  }, [beds, visibleWards, state, byId]);

  const counts = useMemo(() => {
    const c: Record<BedDisplayState, number> = { available: 0, occupied: 0, critical: 0, reserved: 0, cleaning: 0, maintenance: 0 };
    const wardIds = new Set(visibleWards.map((w) => w.id));
    beds.forEach((b) => wardIds.has(b.wardId) && c[bedDisplayState(b, byId)]++);
    return c;
  }, [beds, visibleWards, byId]);
  const scopeTotal = Object.values(counts).reduce((a, b) => a + b, 0);
  const occupiedAll = counts.occupied + counts.critical;

  const columns = useMemo<ColumnDef<Bed, any>[]>(
    () => [
      { accessorKey: 'label', header: 'Bed', cell: ({ row }) => <span className="mono font-medium text-ink">{row.original.label}</span> },
      { id: 'ward', header: 'Ward', accessorFn: (b) => wards.find((w) => w.id === b.wardId)?.name ?? '', cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      { accessorKey: 'room', header: 'Room', cell: ({ getValue }) => <span className="num text-ink-2">{getValue()}</span> },
      {
        id: 'state',
        header: 'State',
        accessorFn: (b) => bedDisplayState(b, byId),
        cell: ({ getValue }) => {
          const s = BED_STATE[getValue() as BedDisplayState];
          return (
            <Badge tone={s.tone} icon={s.icon}>
              {s.label}
            </Badge>
          );
        },
      },
      {
        id: 'patient',
        header: 'Patient',
        accessorFn: (b) => (b.patientId ? byId.get(b.patientId)?.name ?? '' : ''),
        cell: ({ getValue }) => (getValue() ? <span className="text-ink">{getValue()}</span> : <span className="text-ink-3">—</span>),
      },
      { accessorKey: 'nurse', header: 'Nurse', cell: ({ getValue }) => <span className="text-ink-2">{getValue()}</span> },
      { accessorKey: 'updatedAt', header: 'Updated', cell: ({ getValue }) => <span className="text-ink-3">{fmtRelative(getValue())}</span> },
    ],
    [wards, byId],
  );

  const exportCsv = () => {
    downloadCsv(
      'aether-beds.csv',
      toCsv(
        filtered.map((b) => ({
          bed: b.label,
          dept: DEPT[b.departmentId].name,
          ward: wards.find((w) => w.id === b.wardId)?.name ?? '',
          room: b.room,
          state: BED_STATE[bedDisplayState(b, byId)].label,
          patient: b.patientId ? byId.get(b.patientId)?.name ?? '' : '',
          nurse: b.nurse,
        })),
        [
          { key: 'bed', label: 'Bed' },
          { key: 'dept', label: 'Department' },
          { key: 'ward', label: 'Ward' },
          { key: 'room', label: 'Room' },
          { key: 'state', label: 'State' },
          { key: 'patient', label: 'Patient' },
          { key: 'nurse', label: 'Nurse' },
        ],
      ),
    );
    toast.success(`Exported ${filtered.length} beds`);
  };

  return (
    <>
      <PageHeader
        title="Bed management"
        description={
          <>
            <span className="num">{fmtNum(occupiedAll)}</span> of <span className="num">{fmtNum(scopeTotal)}</span> beds occupied ({fmtPct(scopeTotal ? (occupiedAll / scopeTotal) * 100 : 0)}) ·{' '}
            <span className="num">{counts.available}</span> ready for admission
          </>
        }
        actions={
          <Button onClick={exportCsv}>
            <Download /> Export
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select size="sm" ariaLabel="Building" className="w-[150px]" value={building} onChange={setBuilding} options={[{ value: 'all', label: 'All buildings' }, ...buildings.map((b) => ({ value: b, label: b }))]} />
        <Select<DepartmentId | 'all'> size="sm" ariaLabel="Department" className="w-[160px]" value={dep} onChange={(v) => setParam('dept', v)} options={[{ value: 'all', label: 'All departments' }, ...DEPARTMENTS.filter((d) => building === 'all' || d.building === building).map((d) => ({ value: d.id, label: `${d.name} · F${d.floor}` }))]} />
        <Select
          size="sm"
          ariaLabel="Ward"
          className="w-[180px]"
          value={ward}
          onChange={(v) => setParam('ward', v)}
          options={[{ value: 'all', label: 'All wards' }, ...wards.filter((w) => (dep === 'all' || w.departmentId === dep) && (building === 'all' || w.building === building)).map((w) => ({ value: w.id, label: w.name }))]}
        />
        <div className="ml-auto">
          <Segmented
            ariaLabel="View"
            size="xs"
            value={view}
            onChange={setView}
            options={[
              { value: 'map', label: <><LayoutGrid /> Floor map</> },
              { value: 'table', label: <><List /> Table</> },
            ]}
          />
        </div>
      </div>

      {/* Legend doubles as a filter. Icon + word on every state. */}
      <div className="mb-5 flex flex-wrap gap-1.5" role="group" aria-label="Filter by bed state">
        {(Object.keys(BED_STATE) as BedDisplayState[]).map((k) => {
          const s = BED_STATE[k];
          const on = state === k;
          return (
            <button
              key={k}
              aria-pressed={on}
              onClick={() => setState(on ? 'all' : k)}
              className={cn('inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-sm transition-colors [&_svg]:size-3.5', on ? 'bg-ink text-surface' : 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_rgb(var(--line))] hover:text-ink')}
            >
              <span className={cn('grid size-4 place-items-center rounded', on ? '' : s.tile)}>{s.icon}</span>
              {s.label}
              <span className="num text-xs opacity-70">{counts[k]}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <Skeleton className="h-[560px] rounded-xl" />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
            {view === 'map' ? (
              <div className="space-y-8">
                {visibleWards.map((w) => {
                  const wb = filtered.filter((b) => b.wardId === w.id);
                  if (!wb.length) return null;
                  const rooms = Array.from(new Set(wb.map((b) => b.room)));
                  const all = beds.filter((b) => b.wardId === w.id);
                  const occ = all.filter((b) => b.state === 'occupied').length;
                  return (
                    <section key={w.id} aria-label={w.name}>
                      <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
                        <h2 className="text-md font-semibold text-ink">{w.name}</h2>
                        <span className="text-xs text-ink-3">
                          {DEPT[w.departmentId].name} · {w.building}, floor {w.floor} · <span className="num">{occ}/{all.length}</span> occupied
                        </span>
                      </div>
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
                        {rooms.map((r) => (
                          <div key={r} className="rounded-xl bg-subtle p-2 shadow-[inset_0_0_0_1px_rgb(var(--line))]">
                            <p className="mb-1.5 px-1 text-2xs font-medium text-ink-3">Room {r}</p>
                            <div className="grid grid-cols-2 gap-1.5">
                              {wb
                                .filter((b) => b.room === r)
                                .map((b) => {
                                  const ds = bedDisplayState(b, byId);
                                  const s = BED_STATE[ds];
                                  const p = b.patientId ? byId.get(b.patientId) : undefined;
                                  return (
                                    <button
                                      key={b.id}
                                      onClick={() => setOpenBed(b.id)}
                                      className={cn('flex h-[58px] flex-col justify-between rounded-lg p-1.5 text-left transition-transform hover:-translate-y-px focus-visible:-translate-y-px [&_svg]:size-3', s.tile)}
                                      aria-label={`Bed ${b.label}, ${s.label}${p ? `, ${p.name}` : ''}`}
                                    >
                                      <span className="flex items-center justify-between">
                                        <span className="mono text-2xs font-medium">{b.label.split('-').pop()}</span>
                                        {s.icon}
                                      </span>
                                      <span className="block w-full truncate text-2xs font-medium">{p ? p.name.split(' ')[0] : s.label}</span>
                                    </button>
                                  );
                                })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
                {filtered.length === 0 && (
                  <div className="panel py-14 text-center text-sm text-ink-2">
                    <BedDouble className="mx-auto mb-3 size-5 text-ink-3" />
                    No beds match these filters.
                  </div>
                )}
              </div>
            ) : (
              <section className="panel">
                <DataTable
                  data={filtered}
                  columns={columns}
                  getRowId={(b) => b.id}
                  searchText={(b) => `${b.label} ${b.nurse} ${b.patientId ? byId.get(b.patientId)?.name : ''}`}
                  searchPlaceholder="Search bed, patient or nurse"
                  onRowClick={(b) => setOpenBed(b.id)}
                  pageSize={15}
                  emptyIcon={<BedDouble />}
                  emptyTitle="No beds match"
                />
              </section>
            )}
          </motion.div>
        </AnimatePresence>
      )}
      <BedSheet id={openBed} onClose={() => setOpenBed(null)} />
    </>
  );
}

function BedSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const beds = useHospital((s) => s.beds);
  const wards = useHospital((s) => s.wards);
  const byId = usePatientMap();
  const transfer = useHospital((s) => s.transferPatient);
  const discharge = useHospital((s) => s.dischargePatient);
  const setBedState = useHospital((s) => s.setBedState);
  const perms = usePermissions();
  const [target, setTarget] = useState('');
  const [confirm, setConfirm] = useState<'discharge' | 'transfer' | null>(null);
  const bed = id ? beds.find((b) => b.id === id) : undefined;
  const { conn: tbConn, tb } = useTeachBack(bed?.patientId ? byId.get(bed.patientId) : undefined);
  if (!bed) return null;
  const p = bed.patientId ? byId.get(bed.patientId) : undefined;
  const ds = bedDisplayState(bed, byId);
  const s = BED_STATE[ds];
  const ward = wards.find((w) => w.id === bed.wardId);
  const free = beds.filter((b) => b.state === 'available' && b.id !== bed.id);
  const targetBed = beds.find((b) => b.id === target);

  const setState = (st: Exclude<Bed['state'], 'occupied'>, msg: string) => {
    const prev = bed.state as Exclude<Bed['state'], 'occupied'>;
    setBedState(bed.id, st);
    toast.success(msg, { action: { label: 'Undo', onClick: () => setBedState(bed.id, prev) } });
  };

  return (
    <>
      <Sheet
        open={!!bed}
        onOpenChange={(o) => {
          if (!o) {
            setTarget('');
            onClose();
          }
        }}
        width={440}
        title={<span className="mono">{bed.label}</span>}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={s.tone} icon={s.icon}>
              {s.label}
            </Badge>
            <span>
              {ward?.name} · Room {bed.room}
            </span>
          </span>
        }
      >
        <div className="space-y-7 px-6 py-5">
          {p ? (
            <section>
              <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.06em] text-ink-3">Patient</h3>
              <Link to={`/patients/${p.id}`} className="flex items-center gap-3 rounded-lg p-2 -m-2 hover:bg-subtle">
                <Avatar name={p.name} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    <span className="mono">{p.id}</span> · {p.age} {p.gender[0]} · {DOCTOR[p.doctorId]?.name}
                  </span>
                </span>
                <StatusBadge status={p.status} />
              </Link>
              <p className="mt-3 text-sm text-ink-2">{p.primaryDiagnosis}</p>
            </section>
          ) : (
            <p className="text-sm text-ink-2">No patient in this bed.</p>
          )}

          <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-sm">
            <dt className="text-ink-3">Department</dt>
            <dd className="text-ink">{DEPT[bed.departmentId].name}</dd>
            <dt className="text-ink-3">Location</dt>
            <dd className="text-ink">
              {ward?.building}, floor {ward?.floor}
            </dd>
            <dt className="text-ink-3">Nurse</dt>
            <dd className="text-ink">{bed.nurse}</dd>
            <dt className="text-ink-3">Last change</dt>
            <dd className="text-ink">{fmtRelative(bed.updatedAt)}</dd>
          </dl>

          {p && perms.clinicalEdit && (
            <section className="space-y-3">
              <h3 className="text-xs font-medium uppercase tracking-[0.06em] text-ink-3">Transfer</h3>
              <Select
                ariaLabel="Destination bed"
                placeholder={free.length ? 'Choose an available bed…' : 'No beds available'}
                value={target}
                onChange={setTarget}
                className="w-full"
                options={free.slice(0, 200).map((b) => ({ value: b.id, label: `${b.label} · ${DEPT[b.departmentId].name} · ${wards.find((w) => w.id === b.wardId)?.name ?? ''}` }))}
              />
              <div className="flex flex-wrap gap-2">
                <Button disabled={!target} onClick={() => setConfirm('transfer')}>
                  <ArrowRightLeft /> Transfer
                </Button>
                <Button variant="danger-ghost" onClick={() => setConfirm('discharge')}>
                  <LogOut /> Discharge…
                </Button>
              </div>
            </section>
          )}

          {!p && (
            <section className="space-y-3">
              <h3 className="text-xs font-medium uppercase tracking-[0.06em] text-ink-3">Set state</h3>
              <div className="flex flex-wrap gap-2">
                {bed.state !== 'available' && (
                  <Button variant="primary" onClick={() => setState('available', `${bed.label} ready for admission`)}>
                    <Check /> Mark ready
                  </Button>
                )}
                {bed.state !== 'cleaning' && (
                  <Button onClick={() => setState('cleaning', `${bed.label} sent for cleaning`)}>
                    <Sparkles /> Cleaning
                  </Button>
                )}
                {bed.state !== 'reserved' && (
                  <Button onClick={() => setState('reserved', `${bed.label} reserved`)}>
                    <Bookmark /> Reserve
                  </Button>
                )}
                {bed.state !== 'maintenance' && (
                  <Button variant="ghost" onClick={() => setState('maintenance', `${bed.label} out of service`)}>
                    <Wrench /> Maintenance
                  </Button>
                )}
              </div>
            </section>
          )}
          {p && !perms.clinicalEdit && <p className="text-xs text-ink-3">Transfers and discharges are made by clinical staff.</p>}
        </div>
      </Sheet>
      {p && (
        <>
          <ConfirmDialog
            open={confirm === 'discharge'}
            onOpenChange={(o) => !o && setConfirm(null)}
            title={`Discharge ${p.name}?`}
            description={`${bed.label} goes to cleaning and open alerts for this patient are closed. Occupancy and KPIs update straight away.${dischargeNote(tbConn, tb, !!p.samjhakyaId)}`}
            confirmLabel="Discharge"
            destructive
            onConfirm={() => {
              discharge(p.id);
              toast.success(`${p.name} discharged`, { description: `${bed.label} sent for cleaning.` });
              onClose();
            }}
          />
          <ConfirmDialog
            open={confirm === 'transfer'}
            onOpenChange={(o) => !o && setConfirm(null)}
            title={`Transfer ${p.name}?`}
            description={`From ${bed.label} to ${targetBed?.label ?? ''} (${targetBed ? DEPT[targetBed.departmentId].name : ''}). ${bed.label} goes to cleaning.`}
            confirmLabel="Transfer"
            onConfirm={() => {
              transfer(p.id, target);
              toast.success(`${p.name} moved to ${targetBed?.label}`);
              setTarget('');
              onClose();
            }}
          />
        </>
      )}
    </>
  );
}
