import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useUi } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { DOCTOR } from '@/data/reference';
import { ROLE_PROFILE } from '@/store/ui';
import type { EmergencyCase, LabOrder } from '@/types';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, Input } from '../ui/input';
import { Select } from '../ui/select';
import { Segmented } from '../ui/tabs';
import { AddPatientDialog } from '../patients/AddPatientDialog';
import { PatientPicker } from '../patients/PatientPicker';
import { BookingDialog } from '../appointments/BookingDialog';

export const LAB_TESTS = ['Complete blood count', 'Basic metabolic panel', 'Troponin I (hs)', 'Arterial blood gas', 'Blood culture', 'Lipid profile', 'HbA1c', 'Liver function tests', 'Coagulation profile', 'CRP', 'Procalcitonin', 'Urinalysis'];

function LabOrderDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const addLabOrder = useHospital((s) => s.addLabOrder);
  const patients = useHospital((s) => s.patients);
  const role = useUi((s) => s.role);
  const [patient, setPatient] = useState<{ id: string | null; name: string }>({ id: null, name: '' });
  const [test, setTest] = useState('');
  const [priority, setPriority] = useState<LabOrder['priority']>('Routine');
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => {
    if (open) {
      setPatient({ id: null, name: '' });
      setTest('');
      setPriority('Routine');
      setErr({});
    }
  }, [open]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!patient.id) er.patient = 'Choose an admitted patient from the list.';
    if (!test) er.test = 'Choose a test.';
    setErr(er);
    if (Object.keys(er).length) return;
    const p = patients.find((x) => x.id === patient.id)!;
    addLabOrder({ patientId: p.id, test, priority, orderedBy: role === 'doctor' ? ROLE_PROFILE.doctor.name : DOCTOR[p.doctorId].name });
    onOpenChange(false);
    toast.success(`${test} ordered`, { description: `${p.name} · ${priority}` });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Order lab test"
      width={480}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="lab-order">
            Place order
          </Button>
        </>
      }
    >
      <form id="lab-order" onSubmit={submit} noValidate className="space-y-4">
        <Field label="Patient" error={err.patient} htmlFor="lo-p">
          <PatientPicker id="lo-p" value={patient} onChange={setPatient} inpatientsOnly invalid={!!err.patient} />
        </Field>
        <Field label="Test" error={err.test} htmlFor="lo-t">
          <Select id="lo-t" value={test} invalid={!!err.test} onChange={setTest} options={LAB_TESTS.map((t) => ({ value: t, label: t }))} placeholder="Select test" />
        </Field>
        <Field label="Priority">
          <Segmented ariaLabel="priority" value={priority} onChange={setPriority} options={(['Routine', 'Urgent', 'STAT'] as const).map((p) => ({ value: p, label: p }))} />
        </Field>
      </form>
    </Dialog>
  );
}

const ESI_OPTS = [
  { value: '1', label: 'ESI 1 — Resuscitation' },
  { value: '2', label: 'ESI 2 — Emergent' },
  { value: '3', label: 'ESI 3 — Urgent' },
  { value: '4', label: 'ESI 4 — Less urgent' },
  { value: '5', label: 'ESI 5 — Non-urgent' },
];

function ErArrivalDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const add = useHospital((s) => s.addEmergencyCase);
  const blank = { name: '', age: '', gender: 'Male' as EmergencyCase['gender'], complaint: '', esi: '3', mode: 'Walk-in' as EmergencyCase['mode'] };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => {
    if (open) {
      setF(blank);
      setErr({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (f.name.trim().length < 2) er.name = 'Enter a name, or “Unknown” if not known.';
    const age = Number(f.age);
    if (f.age === '' || age < 0 || age > 120) er.age = 'Enter an approximate age.';
    if (f.complaint.trim().length < 3) er.complaint = 'Describe the presenting complaint.';
    setErr(er);
    if (Object.keys(er).length) return;
    add({ name: f.name.trim(), age, gender: f.gender, complaint: f.complaint.trim(), esi: Number(f.esi) as EmergencyCase['esi'], mode: f.mode });
    onOpenChange(false);
    toast.success('Arrival logged', { description: `${f.name} · ESI ${f.esi}` });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log emergency arrival"
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="er-arrival">
            Add to queue
          </Button>
        </>
      }
    >
      <form id="er-arrival" onSubmit={submit} noValidate className="grid grid-cols-6 gap-4">
        <Field label="Name" error={err.name} className="col-span-6 sm:col-span-4" htmlFor="er-n">
          <Input id="er-n" autoFocus value={f.name} aria-invalid={!!err.name || undefined} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Age" error={err.age} className="col-span-3 sm:col-span-2" htmlFor="er-a">
          <Input id="er-a" inputMode="numeric" value={f.age} aria-invalid={!!err.age || undefined} onChange={(e) => setF({ ...f, age: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
        </Field>
        <Field label="Sex" className="col-span-3 sm:col-span-2">
          <Segmented ariaLabel="er-sex" value={f.gender} onChange={(v) => setF({ ...f, gender: v })} options={[{ value: 'Female', label: 'F' }, { value: 'Male', label: 'M' }]} />
        </Field>
        <Field label="Arrival" className="col-span-6 sm:col-span-4">
          <Segmented ariaLabel="er-mode" value={f.mode} onChange={(v) => setF({ ...f, mode: v })} options={(['Walk-in', 'Ambulance', 'Referral'] as const).map((m) => ({ value: m, label: m }))} />
        </Field>
        <Field label="Presenting complaint" error={err.complaint} className="col-span-6" htmlFor="er-c">
          <Input id="er-c" value={f.complaint} aria-invalid={!!err.complaint || undefined} onChange={(e) => setF({ ...f, complaint: e.target.value })} placeholder="e.g. Chest pain for 40 minutes" />
        </Field>
        <Field label="Triage level" className="col-span-6" htmlFor="er-esi" hint="Emergency Severity Index, assigned by the triage nurse.">
          <Select id="er-esi" value={f.esi} onChange={(v) => setF({ ...f, esi: v })} options={ESI_OPTS} />
        </Field>
      </form>
    </Dialog>
  );
}

export function GlobalDialogs() {
  const dialog = useUi((s) => s.dialog);
  const set = useUi((s) => s.set);
  const close = (o: boolean) => !o && set({ dialog: null });
  return (
    <>
      <AddPatientDialog open={dialog === 'patient'} onOpenChange={close} />
      <BookingDialog open={dialog === 'appointment'} onOpenChange={close} />
      <LabOrderDialog open={dialog === 'lab'} onOpenChange={close} />
      <ErArrivalDialog open={dialog === 'er'} onOpenChange={close} />
    </>
  );
}
