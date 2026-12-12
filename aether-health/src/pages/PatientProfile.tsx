import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  CalendarPlus,
  Download,
  FileText,
  FlaskConical,
  Pill,
  Sparkles,
  Stethoscope,
  UserX,
  Receipt,
  Activity,
  Scissors,
  ArrowRightLeft,
  LogIn,
  LogOut,
  ClipboardList,
} from 'lucide-react';
import type { ClinicalNote, HistoryEvent, VitalKey } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { PatientRowMenu } from '@/components/patients/PatientActions';
import { DischargeReadiness, PatientTeachBackBadge } from '@/components/teachback/TeachBack';
import { VitalCard, VitalChart } from '@/components/patients/Vitals';
import { BookingDialog } from '@/components/appointments/BookingDialog';
import { Button } from '@/components/ui/button';
import { Badge, StatusBadge, type Tone } from '@/components/ui/badge';
import { Avatar, EmptyState, Panel, PanelHeader, SimTag, Skeleton } from '@/components/ui/misc';
import { Tabs, TabsContent, TabsList, Segmented } from '@/components/ui/tabs';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/input';
import { useHospital } from '@/store/hospital';
import { usePermissions } from '@/store/selectors';
import { ROLE_PROFILE, useUi } from '@/store/ui';
import { useLoad } from '@/hooks/useLoad';
import { DEPT, DOCTOR } from '@/data/reference';
import { historyFor, labsFor, medicationsFor, notesFor, RISK_LABEL, riskFor, vitalsFor } from '@/data/clinical';
import { fmtDate, fmtDateTime, fmtINR, fmtRelative } from '@/utils/format';
import { downloadCsv, toCsv } from '@/utils/csv';
import { cn } from '@/utils/cn';

const TABS = ['overview', 'discharge', 'vitals', 'history', 'labs', 'meds', 'notes', 'docs', 'billing'] as const;
type Tab = (typeof TABS)[number];

const HISTORY_ICON: Record<HistoryEvent['kind'], React.ReactNode> = {
  admission: <LogIn />,
  procedure: <Scissors />,
  diagnosis: <Stethoscope />,
  lab: <FlaskConical />,
  medication: <Pill />,
  note: <ClipboardList />,
  transfer: <ArrowRightLeft />,
  discharge: <LogOut />,
  visit: <Activity />,
};

export default function PatientProfile() {
  const { id = '' } = useParams();
  const patient = useHospital((s) => s.patients.find((p) => p.id === id));
  const beds = useHospital((s) => s.beds);
  const { loading } = useLoad(`patient-${id}`);
  const setUi = useUi((s) => s.set);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (TABS.includes(params.get('tab') as Tab) ? (params.get('tab') as Tab) : 'overview'));
  const [booking, setBooking] = useState(false);

  if (!patient)
    return (
      <Panel className="mx-auto mt-10 max-w-lg">
        <EmptyState
          icon={<UserX />}
          title="Patient not found"
          body={`No record matches “${id}”. It may have been removed when the demo data was reset.`}
          action={
            <Button asChild variant="secondary">
              <Link to="/patients">
                <ArrowLeft /> Back to patients
              </Link>
            </Button>
          }
        />
      </Panel>
    );

  const p = patient;
  const bed = beds.find((b) => b.id === p.bedId);
  const doc = DOCTOR[p.doctorId];

  return (
    <>
      <Link to="/patients" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft className="size-3.5" /> Patients
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Avatar name={p.name} size={44} />
            {p.name}
            <StatusBadge status={p.status} className="font-sans" />
            <PatientTeachBackBadge patient={p} className="font-sans" />
          </span>
        }
        meta={
          <>
            <span className="mono">{p.id}</span>
            <span>
              {p.age} y · {p.gender}
            </span>
            <span>
              Blood <span className="font-medium text-ink-2">{p.bloodGroup}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Stethoscope className="size-3.5" /> {doc?.name ?? 'Unassigned'}
            </span>
            <span className="inline-flex items-center gap-1">
              <BedDouble className="size-3.5" /> {DEPT[p.departmentId].name}
              {bed ? ` · ${bed.label}` : ''}
            </span>
            <span>Admitted {fmtDate(p.admittedAt)}</span>
          </>
        }
        actions={
          <>
            <Button onClick={() => setUi({ assistantOpen: true })}>
              <Sparkles /> Ask assistant
            </Button>
            <Button onClick={() => setBooking(true)}>
              <CalendarPlus /> Book
            </Button>
            <PatientRowMenu patient={p} />
          </>
        }
      />

      {p.allergies.length > 0 && (
        <div role="note" className="mb-5 flex flex-wrap items-center gap-2 rounded-lg bg-crit-soft px-4 py-2.5 text-sm text-crit">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="font-semibold">Allergies:</span>
          <span>{p.allergies.join(', ')}</span>
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList
          layoutId="profile-tab"
          value={tab}
          className="mb-6"
          tabs={[
            { value: 'overview', label: 'Overview' },
            { value: 'discharge', label: 'Discharge readiness' },
            { value: 'vitals', label: 'Vital signs' },
            { value: 'history', label: 'Medical history' },
            { value: 'labs', label: 'Lab reports' },
            { value: 'meds', label: 'Medications' },
            { value: 'notes', label: 'Clinical notes' },
            { value: 'docs', label: 'Documents' },
            { value: 'billing', label: 'Billing' },
          ]}
        />
        {loading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Skeleton className="h-[300px] rounded-xl lg:col-span-2" />
            <Skeleton className="h-[300px] rounded-xl" />
          </div>
        ) : (
          <>
            <TabsContent value="overview">
              <OverviewTab id={p.id} onTab={setTab} />
            </TabsContent>
            <TabsContent value="discharge">
              <DischargeReadiness patient={p} />
            </TabsContent>
            <TabsContent value="vitals">
              <VitalsTab id={p.id} />
            </TabsContent>
            <TabsContent value="history">
              <HistoryTab id={p.id} />
            </TabsContent>
            <TabsContent value="labs">
              <LabsTab id={p.id} />
            </TabsContent>
            <TabsContent value="meds">
              <MedsTab id={p.id} />
            </TabsContent>
            <TabsContent value="notes">
              <NotesTab id={p.id} />
            </TabsContent>
            <TabsContent value="docs">
              <DocsTab id={p.id} />
            </TabsContent>
            <TabsContent value="billing">
              <BillingTab id={p.id} />
            </TabsContent>
          </>
        )}
      </Tabs>
      <BookingDialog open={booking} onOpenChange={setBooking} defaults={{ doctorId: p.doctorId, patient: { id: p.id, name: p.name } }} />
    </>
  );
}

function usePatient(id: string) {
  return useHospital((s) => s.patients.find((p) => p.id === id))!;
}

const RISK_TONE: Record<string, Tone> = { low: 'ok', moderate: 'info', high: 'warn', 'very-high': 'crit' };

function OverviewTab({ id, onTab }: { id: string; onTab: (t: Tab) => void }) {
  const p = usePatient(id);
  const vit = vitalsFor(p);
  const risk = p.status !== 'discharged' ? riskFor(p) : null;
  const meds = medicationsFor(p).filter((m) => m.status === 'active');
  const labs = labsFor(p).filter((l) => l.flag !== 'normal');
  const hist = historyFor(p).slice(0, 4);
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-8">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-md font-semibold text-ink">Latest vitals</h2>
            <button onClick={() => onTab('vitals')} className="text-sm font-medium text-brand hover:underline">
              Trends →
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {vit.map((s) => (
              <VitalCard key={s.key} s={s} onClick={() => onTab('vitals')} />
            ))}
          </div>
        </section>
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-md font-semibold text-ink">Recent activity</h2>
            <button onClick={() => onTab('history')} className="text-sm font-medium text-brand hover:underline">
              Full history →
            </button>
          </div>
          <Timeline events={hist} />
        </section>
      </div>
      <aside className="space-y-6">
        {risk && (
          <Panel className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Deterioration risk</h2>
              <SimTag />
            </div>
            <div className="mt-3 flex items-end gap-3">
              <span className="mono text-kpi font-medium leading-none text-ink">{risk.score}</span>
              <span className="mb-1 text-sm text-ink-3">/ 100</span>
              <Badge tone={RISK_TONE[risk.category]} className="mb-0.5 ml-auto">
                {RISK_LABEL[risk.category]}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-ink-3">
              {risk.trend >= 0 ? '+' : '−'}
              {Math.abs(risk.trend)} points in 24 h · data {Math.round(risk.completeness * 100)}% complete
            </p>
            <ul className="mt-4 space-y-2 border-t border-line pt-4">
              {risk.factors.slice(0, 3).map((f) => (
                <li key={f.name} className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-ink-2">{f.name}</span>
                  <span className="num shrink-0 font-medium text-ink">+{f.weight}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-2xs leading-relaxed text-ink-3">Simulated score from a simplified early-warning scale. Not a diagnosis; clinical judgement takes precedence.</p>
          </Panel>
        )}
        <div>
          <h2 className="mb-2 text-sm font-semibold text-ink">Diagnosis</h2>
          <p className="text-sm text-ink">{p.primaryDiagnosis}</p>
          {p.conditions.length > 0 && <p className="mt-1 text-sm text-ink-2">Background: {p.conditions.join(', ')}</p>}
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-ink">Active medications</h2>
            <span className="num text-xs text-ink-3">{meds.length}</span>
          </div>
          <ul className="divide-y divide-line">
            {meds.slice(0, 5).map((m) => (
              <li key={m.name} className="flex justify-between gap-3 py-2 text-sm">
                <span className="text-ink">{m.name}</span>
                <span className="shrink-0 text-ink-3">
                  {m.dose} · {m.frequency}
                </span>
              </li>
            ))}
            {meds.length === 0 && <li className="py-2 text-sm text-ink-3">None active</li>}
          </ul>
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-ink">Out-of-range labs</h2>
            <span className="num text-xs text-ink-3">{labs.length}</span>
          </div>
          <ul className="divide-y divide-line">
            {labs.slice(0, 4).map((l) => (
              <li key={l.id} className="flex justify-between gap-3 py-2 text-sm">
                <span className="text-ink">{l.test}</span>
                <span className={cn('num shrink-0 font-medium', l.flag === 'critical' ? 'text-crit' : 'text-warn')}>
                  {l.value} {l.unit} {l.flag === 'high' ? '↑' : l.flag === 'low' ? '↓' : '!!'}
                </span>
              </li>
            ))}
            {labs.length === 0 && <li className="py-2 text-sm text-ink-3">All results within range</li>}
          </ul>
        </div>
        <div className="text-sm">
          <h2 className="mb-2 text-sm font-semibold text-ink">Contact & cover</h2>
          <dl className="grid grid-cols-[96px_1fr] gap-y-1.5">
            <dt className="text-ink-3">Phone</dt>
            <dd className="mono text-ink">{p.phone}</dd>
            <dt className="text-ink-3">Insurance</dt>
            <dd className="text-ink">{p.insurance}</dd>
            <dt className="text-ink-3">Registered</dt>
            <dd className="text-ink">{fmtDate(p.registeredAt)}</dd>
          </dl>
        </div>
      </aside>
    </div>
  );
}

function VitalsTab({ id }: { id: string }) {
  const p = usePatient(id);
  const vit = vitalsFor(p);
  const [key, setKey] = useState<VitalKey>('hr');
  const s = vit.find((v) => v.key === key) ?? vit[0];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {vit.map((v) => (
          <VitalCard key={v.key} s={v} active={v.key === key} onClick={() => setKey(v.key)} />
        ))}
      </div>
      <Panel>
        <PanelHeader
          title={`${s.label} · last ${s.readings.length ? Math.round((Date.now() - new Date(s.readings[0].at).getTime()) / 3600000) : 0} h`}
          subtitle={`Shaded band is the normal range (${s.normal[0]}–${s.normal[1]} ${s.unit}). Each point is a charted observation.`}
          actions={
            <Button
              size="sm"
              disabled={!s.readings.length}
              onClick={() => {
                downloadCsv(
                  `${p.id}-${s.key}.csv`,
                  toCsv(
                    s.readings.map((r) => ({ at: r.at, value: r.value2 !== undefined ? `${r.value}/${r.value2}` : r.value, unit: s.unit })),
                    [
                      { key: 'at', label: 'Time (ISO)' },
                      { key: 'value', label: s.label },
                      { key: 'unit', label: 'Unit' },
                    ],
                  ),
                );
                toast.success(`Exported ${s.readings.length} readings`);
              }}
            >
              <Download /> CSV
            </Button>
          }
        />
        <div className="px-2 pb-4 pt-4">
          <VitalChart s={s} height={300} />
        </div>
      </Panel>
    </div>
  );
}

function Timeline({ events }: { events: HistoryEvent[] }) {
  if (!events.length) return <p className="text-sm text-ink-3">No events recorded.</p>;
  return (
    <ol className="relative space-y-5 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-line">
      {events.map((e, i) => (
        <li key={i} className="relative flex gap-4">
          <span className="relative z-[1] grid size-8 shrink-0 place-items-center rounded-full bg-surface text-ink-3 shadow-[0_0_0_1px_rgb(var(--line))] [&_svg]:size-3.5">{HISTORY_ICON[e.kind]}</span>
          <div className="min-w-0 pt-1">
            <p className="text-sm font-medium text-ink">{e.title}</p>
            <p className="mt-0.5 text-sm text-ink-2">{e.detail}</p>
            <p className="mt-1 text-xs text-ink-3">
              <time dateTime={e.at}>{fmtDateTime(e.at)}</time> · {e.by}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function HistoryTab({ id }: { id: string }) {
  const p = usePatient(id);
  const all = historyFor(p);
  const [kind, setKind] = useState<'all' | HistoryEvent['kind']>('all');
  const kinds = Array.from(new Set(all.map((e) => e.kind)));
  const events = kind === 'all' ? all : all.filter((e) => e.kind === kind);
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div>
        <div className="mb-5 flex items-center gap-3">
          <Select<'all' | HistoryEvent['kind']>
            size="sm"
            ariaLabel="Event type"
            value={kind}
            onChange={setKind}
            className="w-[180px]"
            options={[{ value: 'all', label: 'All events' }, ...kinds.map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))]}
          />
          <span className="num text-sm text-ink-3">{events.length} events</span>
        </div>
        <Timeline events={events} />
      </div>
      <aside className="space-y-5 text-sm">
        <div>
          <h3 className="mb-2 font-semibold text-ink">Chronic conditions</h3>
          {p.conditions.length ? (
            <ul className="space-y-1 text-ink-2">
              {p.conditions.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-3">None recorded</p>
          )}
        </div>
        <div>
          <h3 className="mb-2 font-semibold text-ink">Allergies</h3>
          {p.allergies.length ? (
            <div className="flex flex-wrap gap-1.5">
              {p.allergies.map((a) => (
                <Badge key={a} tone="crit" icon={<AlertTriangle />}>
                  {a}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="text-ink-3">No known drug allergies</p>
          )}
        </div>
      </aside>
    </div>
  );
}

const LAB_FLAG: Record<string, { label: string; tone: Tone }> = {
  normal: { label: 'Normal', tone: 'neutral' },
  high: { label: 'High ↑', tone: 'warn' },
  low: { label: 'Low ↓', tone: 'warn' },
  critical: { label: 'Critical', tone: 'crit' },
};

function LabsTab({ id }: { id: string }) {
  const p = usePatient(id);
  const labs = labsFor(p);
  const orders = useHospital((s) => s.labOrders);
  const pending = useMemo(() => orders.filter((o) => o.patientId === id && o.status !== 'resulted'), [orders, id]);
  const setUi = useUi((s) => s.set);
  const panels = Array.from(new Set(labs.map((l) => l.panel)));
  return (
    <div className="space-y-6">
      {pending.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
          <span className="font-medium text-ink">Pending:</span>
          {pending.map((o) => (
            <Badge key={o.id} tone={o.priority === 'STAT' ? 'crit' : 'info'}>
              {o.test} · {o.priority} · {o.status}
            </Badge>
          ))}
        </div>
      )}
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setUi({ dialog: 'lab' })}>
          <FlaskConical /> Order test
        </Button>
      </div>
      {panels.map((panel) => (
        <Panel key={panel} className="overflow-hidden">
          <h3 className="px-5 pb-2 pt-4 text-sm font-semibold text-ink">{panel}</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-3">
                  <th className="px-5 py-2 font-medium">Test</th>
                  <th className="px-3 py-2 text-right font-medium">Result</th>
                  <th className="px-3 py-2 font-medium">Reference</th>
                  <th className="px-3 py-2 font-medium">Flag</th>
                  <th className="px-5 py-2 text-right font-medium">Collected</th>
                </tr>
              </thead>
              <tbody>
                {labs
                  .filter((l) => l.panel === panel)
                  .map((l) => (
                    <tr key={l.id} className="border-t border-line">
                      <td className="px-5 py-2.5 text-ink">{l.test}</td>
                      <td className={cn('num px-3 py-2.5 text-right font-medium', l.flag === 'critical' ? 'text-crit' : l.flag === 'normal' ? 'text-ink' : 'text-warn')}>
                        {l.value} <span className="font-normal text-ink-3">{l.unit}</span>
                      </td>
                      <td className="num px-3 py-2.5 text-ink-3">
                        {l.range[0]}–{l.range[1]}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={LAB_FLAG[l.flag].tone}>{LAB_FLAG[l.flag].label}</Badge>
                      </td>
                      <td className="px-5 py-2.5 text-right text-ink-3">{fmtDateTime(l.at)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
    </div>
  );
}

function MedsTab({ id }: { id: string }) {
  const p = usePatient(id);
  const meds = medicationsFor(p);
  const perms = usePermissions();
  const tone = { active: 'ok', held: 'warn', completed: 'neutral' } as const;
  return (
    <Panel className="overflow-hidden">
      <PanelHeader title="Medication chart" subtitle={perms.prescribe ? 'You can prescribe as a doctor.' : 'Read-only for your role. Prescribing is limited to doctors.'} />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-3">
              <th className="px-5 py-2 font-medium">Medication</th>
              <th className="px-3 py-2 font-medium">Dose</th>
              <th className="px-3 py-2 font-medium">Route</th>
              <th className="px-3 py-2 font-medium">Frequency</th>
              <th className="px-3 py-2 font-medium">Started</th>
              <th className="px-3 py-2 font-medium">Prescriber</th>
              <th className="px-5 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {meds.map((m) => (
              <tr key={m.name} className="border-t border-line">
                <td className="px-5 py-2.5 font-medium text-ink">{m.name}</td>
                <td className="num px-3 py-2.5 text-ink">{m.dose}</td>
                <td className="px-3 py-2.5 text-ink-2">{m.route}</td>
                <td className="px-3 py-2.5 text-ink-2">{m.frequency}</td>
                <td className="px-3 py-2.5 text-ink-3">{fmtDate(m.started)}</td>
                <td className="px-3 py-2.5 text-ink-2">{m.prescriber}</td>
                <td className="px-5 py-2.5">
                  <Badge tone={tone[m.status]} dot>
                    {m.status[0].toUpperCase() + m.status.slice(1)}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function NotesTab({ id }: { id: string }) {
  const p = usePatient(id);
  const stored = useHospital((s) => s.notes);
  const addNote = useHospital((s) => s.addNote);
  const role = useUi((s) => s.role);
  const perms = usePermissions();
  const [kind, setKind] = useState<ClinicalNote['kind']>(role === 'nurse' ? 'Nursing' : 'Progress');
  const [body, setBody] = useState('');
  const [filter, setFilter] = useState<'all' | ClinicalNote['kind']>('all');
  const notes = useMemo(
    () => [...stored.filter((n) => n.patientId === id), ...notesFor(p)].sort((a, b) => b.at.localeCompare(a.at)),
    [stored, id, p],
  );
  const shown = filter === 'all' ? notes : notes.filter((n) => n.kind === filter);
  const submit = () => {
    if (body.trim().length < 10) return toast.error('Note is too short', { description: 'Write at least 10 characters.' });
    const me = ROLE_PROFILE[role];
    addNote(id, { author: me.name, role: me.title, kind, body: body.trim() });
    setBody('');
    toast.success('Note signed and added');
  };
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div>
        <Segmented
          ariaLabel="Note type"
          value={filter}
          onChange={setFilter}
          className="mb-5"
          options={[
            { value: 'all', label: 'All' },
            { value: 'Progress', label: 'Progress' },
            { value: 'Nursing', label: 'Nursing' },
            { value: 'Consult', label: 'Consult' },
            { value: 'Admission', label: 'Admission' },
          ]}
        />
        {shown.length === 0 ? (
          <EmptyState icon={<ClipboardList />} title="No notes of this type" />
        ) : (
          <ul className="space-y-6">
            {shown.map((n) => (
              <li key={n.id} className="border-l-2 border-line pl-4">
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                  <span className="font-medium text-ink">{n.author}</span>
                  <span>{n.role}</span>·<Badge className="h-5">{n.kind}</Badge>·
                  <time dateTime={n.at} title={fmtDateTime(n.at)}>
                    {fmtRelative(n.at)}
                  </time>
                </p>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">{n.body}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside>
        <Panel className="p-5 lg:sticky lg:top-20">
          <h2 className="text-sm font-semibold text-ink">Add a note</h2>
          {perms.clinicalEdit ? (
            <>
              <Select<ClinicalNote['kind']>
                size="sm"
                ariaLabel="Note type"
                className="mt-3 w-full"
                value={kind}
                onChange={setKind}
                options={(['Progress', 'Nursing', 'Consult', 'Admission'] as const).map((k) => ({ value: k, label: `${k} note` }))}
              />
              <Textarea aria-label="Note" rows={6} className="mt-2" placeholder="Assessment, plan, observations…" value={body} onChange={(e) => setBody(e.target.value)} />
              <div className="mt-3 flex items-center justify-between">
                <span className="text-2xs text-ink-3">Signed as {ROLE_PROFILE[role].name}</span>
                <Button variant="primary" size="sm" onClick={submit}>
                  Sign & add
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-2">Administrators can read notes but not write them.</p>
          )}
        </Panel>
      </aside>
    </div>
  );
}

function DocsTab({ id }: { id: string }) {
  const all = useHospital((s) => s.documents);
  const docs = useMemo(() => all.filter((d) => d.patientId === id), [all, id]);
  if (!docs.length) return <Panel><EmptyState icon={<FileText />} title="No documents on file" body="Scanned and generated documents for this patient will appear here." /></Panel>;
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {docs.map((d) => (
        <li key={d.id} className="panel flex items-start gap-3 p-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sunken text-ink-3">
            <FileText className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{d.title}</p>
            <p className="text-xs text-ink-3">
              {d.kind} · {d.pages} pp · {d.sizeKb} KB
            </p>
            <p className="mt-1 text-xs text-ink-3">
              {d.author} · {fmtDate(d.at)}
            </p>
          </div>
          <Button size="icon-sm" variant="ghost" aria-label={`Download ${d.title}`} onClick={() => toast.info('Demo document', { description: 'Synthetic records have no attached file.' })}>
            <Download />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function BillingTab({ id }: { id: string }) {
  const all = useHospital((s) => s.invoices);
  const setStatus = useHospital((s) => s.setInvoiceStatus);
  const perms = usePermissions();
  const inv = useMemo(() => all.filter((i) => i.patientId === id), [all, id]);
  const tone = { draft: 'neutral', pending: 'info', paid: 'ok', overdue: 'warn' } as const;
  const due = inv.filter((i) => i.status === 'pending' || i.status === 'overdue').reduce((a, i) => a + i.amount, 0);
  if (!inv.length) return <Panel><EmptyState icon={<Receipt />} title="No invoices" body="Charges post here once the encounter is billed." /></Panel>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">
        Outstanding <span className="num font-semibold text-ink">{fmtINR(due)}</span> across {inv.length} invoice{inv.length > 1 ? 's' : ''}
      </p>
      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-3">
              <th className="px-5 py-2.5 font-medium">Invoice</th>
              <th className="px-3 py-2.5 font-medium">Issued</th>
              <th className="px-3 py-2.5 font-medium">Payer</th>
              <th className="px-3 py-2.5 text-right font-medium">Amount</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-5 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {inv.map((i) => (
              <tr key={i.id} className="border-t border-line">
                <td className="mono px-5 py-2.5 text-ink">{i.id}</td>
                <td className="px-3 py-2.5 text-ink-2">{fmtDate(i.issuedAt)}</td>
                <td className="px-3 py-2.5 text-ink-2">{i.insurer}</td>
                <td className="num px-3 py-2.5 text-right font-medium text-ink">{fmtINR(i.amount)}</td>
                <td className="px-3 py-2.5">
                  <Badge tone={tone[i.status]} dot>
                    {i.status[0].toUpperCase() + i.status.slice(1)}
                  </Badge>
                </td>
                <td className="px-5 py-2.5 text-right">
                  {perms.billing && i.status !== 'paid' ? (
                    <Button size="xs" onClick={() => { setStatus(i.id, 'paid'); toast.success(`${i.id} marked paid`); }}>
                      Mark paid
                    </Button>
                  ) : !perms.billing ? (
                    <span className="text-2xs text-ink-3">Admin only</span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
