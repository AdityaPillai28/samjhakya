import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import type { BloodGroup, DepartmentId } from '@/types';
import { DEPARTMENTS, doctorsIn, INSURERS } from '@/data/reference';
import { useHospital } from '@/store/hospital';
import { mockMutation } from '@/services/api';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, Input } from '../ui/input';
import { Select } from '../ui/select';
import { Segmented } from '../ui/tabs';
import { Switch } from '../ui/controls';

const BLOOD: BloodGroup[] = ['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'];

const empty = {
  name: '',
  age: '',
  gender: 'Female' as 'Female' | 'Male',
  bloodGroup: '' as BloodGroup | '',
  phone: '+91 ',
  departmentId: 'general' as DepartmentId,
  doctorId: '',
  primaryDiagnosis: '',
  allergies: '',
  insurance: 'Self-pay',
  admit: true,
  status: 'stable' as 'stable' | 'observation' | 'critical',
};

export function AddPatientDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const addPatient = useHospital((s) => s.addPatient);
  const beds = useHospital((s) => s.beds);
  const navigate = useNavigate();
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setF(empty);
      setErrors({});
    }
  }, [open]);

  const doctors = useMemo(() => doctorsIn(f.departmentId), [f.departmentId]);
  const freeBeds = beds.filter((b) => b.departmentId === f.departmentId && b.state === 'available').length;
  const up = <K extends keyof typeof empty>(k: K, v: (typeof empty)[K]) => setF((x) => ({ ...x, [k]: v }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().split(/\s+/).length < 2) e.name = 'Enter first and last name.';
    const age = Number(f.age);
    if (f.age === '' || !Number.isInteger(age) || age < 0 || age > 120) e.age = 'Age must be a whole number from 0 to 120.';
    if (!/^\+91\s?[6-9]\d{4}\s?\d{5}$/.test(f.phone.trim())) e.phone = 'Use an Indian mobile number, e.g. +91 98450 12345.';
    if (!f.bloodGroup) e.bloodGroup = 'Select a blood group.';
    if (!f.doctorId) e.doctorId = 'Assign a doctor.';
    if (f.primaryDiagnosis.trim().length < 3) e.primaryDiagnosis = 'Describe the reason for the visit.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;
    setBusy(true);
    const p = await mockMutation(() =>
      addPatient({
        name: f.name.trim().replace(/\s+/g, ' '),
        age: Number(f.age),
        gender: f.gender,
        bloodGroup: f.bloodGroup as BloodGroup,
        phone: f.phone.trim(),
        departmentId: f.departmentId,
        doctorId: f.doctorId,
        primaryDiagnosis: f.primaryDiagnosis.trim(),
        allergies: f.allergies.split(',').map((a) => a.trim()).filter(Boolean),
        insurance: f.insurance,
        admit: f.admit,
        status: f.status,
      }),
    );
    setBusy(false);
    onOpenChange(false);
    toast.success(f.admit ? `${p.name} admitted` : `${p.name} registered`, {
      description: p.bedId ? `Bed ${p.bedId.split('-').slice(1).join('-')} · ${p.id}` : p.id,
      action: { label: 'Open', onClick: () => navigate(`/patients/${p.id}`) },
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Register patient"
      description="Creates a synthetic record. Admitting assigns the first free bed in the department."
      width={600}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="add-patient" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {f.admit ? 'Admit patient' : 'Register patient'}
          </Button>
        </>
      }
    >
      <form id="add-patient" onSubmit={submit} noValidate className="grid grid-cols-6 gap-x-4 gap-y-4">
        <Field label="Full name" error={errors.name} className="col-span-6 sm:col-span-4" htmlFor="ap-name">
          <Input id="ap-name" autoFocus value={f.name} aria-invalid={!!errors.name || undefined} onChange={(e) => up('name', e.target.value)} placeholder="e.g. Meera Nair" />
        </Field>
        <Field label="Age" error={errors.age} className="col-span-3 sm:col-span-2" htmlFor="ap-age">
          <Input id="ap-age" inputMode="numeric" value={f.age} aria-invalid={!!errors.age || undefined} onChange={(e) => up('age', e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="Years" />
        </Field>
        <Field label="Sex" className="col-span-3 sm:col-span-2">
          <Segmented ariaLabel="sex" value={f.gender} onChange={(v) => up('gender', v)} options={[{ value: 'Female', label: 'Female' }, { value: 'Male', label: 'Male' }]} className="w-full [&>button]:flex-1" />
        </Field>
        <Field label="Blood group" error={errors.bloodGroup} className="col-span-3 sm:col-span-2" htmlFor="ap-bg">
          <Select id="ap-bg" value={f.bloodGroup} invalid={!!errors.bloodGroup} onChange={(v) => up('bloodGroup', v)} options={BLOOD.map((b) => ({ value: b, label: b }))} placeholder="Select" />
        </Field>
        <Field label="Mobile" error={errors.phone} className="col-span-3 sm:col-span-2" htmlFor="ap-phone">
          <Input id="ap-phone" inputMode="tel" value={f.phone} aria-invalid={!!errors.phone || undefined} onChange={(e) => up('phone', e.target.value)} />
        </Field>
        <Field label="Department" className="col-span-6 sm:col-span-3" htmlFor="ap-dep" hint={f.admit ? `${freeBeds} free bed${freeBeds === 1 ? '' : 's'}` : undefined}>
          <Select
            id="ap-dep"
            value={f.departmentId}
            onChange={(v) => setF((x) => ({ ...x, departmentId: v, doctorId: '' }))}
            options={DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))}
          />
        </Field>
        <Field label="Assigned doctor" error={errors.doctorId} className="col-span-6 sm:col-span-3" htmlFor="ap-doc">
          <Select id="ap-doc" value={f.doctorId} invalid={!!errors.doctorId} onChange={(v) => up('doctorId', v)} options={doctors.map((d) => ({ value: d.id, label: d.name, hint: d.status === 'off' ? 'Off duty' : undefined }))} placeholder="Select doctor" />
        </Field>
        <Field label="Reason for visit / working diagnosis" error={errors.primaryDiagnosis} className="col-span-6" htmlFor="ap-dx">
          <Input id="ap-dx" value={f.primaryDiagnosis} aria-invalid={!!errors.primaryDiagnosis || undefined} onChange={(e) => up('primaryDiagnosis', e.target.value)} placeholder="e.g. Community-acquired pneumonia" />
        </Field>
        <Field label="Known allergies" hint="Separate with commas. Leave empty if none known." className="col-span-6 sm:col-span-3" htmlFor="ap-all">
          <Input id="ap-all" value={f.allergies} onChange={(e) => up('allergies', e.target.value)} placeholder="e.g. Penicillin" />
        </Field>
        <Field label="Payer" className="col-span-6 sm:col-span-3" htmlFor="ap-ins">
          <Select id="ap-ins" value={f.insurance} onChange={(v) => up('insurance', v)} options={INSURERS.map((i) => ({ value: i, label: i }))} />
        </Field>
        <div className="col-span-6 flex flex-wrap items-center gap-4 rounded-lg bg-subtle px-4 py-3">
          <label className="flex flex-1 items-center gap-3 text-sm">
            <Switch checked={f.admit} onCheckedChange={(c) => up('admit', c)} ariaLabel="Admit as inpatient" />
            <span>
              <span className="font-medium text-ink">Admit as inpatient</span>
              <span className="block text-xs text-ink-2">Otherwise registered as an outpatient.</span>
            </span>
          </label>
          {f.admit && (
            <Segmented
              ariaLabel="initial status"
              size="xs"
              value={f.status}
              onChange={(v) => up('status', v)}
              options={[
                { value: 'stable', label: 'Stable' },
                { value: 'observation', label: 'Observation' },
                { value: 'critical', label: 'Critical' },
              ]}
            />
          )}
        </div>
      </form>
    </Dialog>
  );
}
