import { useEffect, useMemo, useState } from 'react';
import { addMinutes, format, isBefore, isSameDay, setHours, setMinutes, startOfDay } from 'date-fns';
import { toast } from 'sonner';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { Appointment, AppointmentType, DepartmentId } from '@/types';
import { DEPARTMENTS, DOCTOR, doctorsIn } from '@/data/reference';
import { findConflicts, useHospital } from '@/store/hospital';
import { mockMutation } from '@/services/api';
import { cn } from '@/utils/cn';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field, Input, Textarea } from '../ui/input';
import { Select } from '../ui/select';
import { PatientPicker } from '../patients/PatientPicker';

const TYPES: AppointmentType[] = ['Consultation', 'Follow-up', 'Procedure', 'Imaging', 'Teleconsult', 'Pre-op review'];
const DURATIONS = [15, 20, 30, 45, 60];

/** 08:00–19:45, every 15 minutes */
const SLOTS = Array.from({ length: 48 }, (_, i) => ({ h: 8 + Math.floor(i / 4), m: (i % 4) * 15 }));

export function BookingDialog({
  open,
  onOpenChange,
  editing,
  defaults,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** reschedule an existing appointment */
  editing?: Appointment | null;
  defaults?: { date?: Date; doctorId?: string; patient?: { id: string | null; name: string } };
}) {
  const appointments = useHospital((s) => s.appointments);
  const add = useHospital((s) => s.addAppointment);
  const update = useHospital((s) => s.updateAppointment);

  const [patient, setPatient] = useState<{ id: string | null; name: string }>({ id: null, name: '' });
  const [dep, setDep] = useState<DepartmentId>('general');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [slot, setSlot] = useState<string>('');
  const [duration, setDuration] = useState(30);
  const [type, setType] = useState<AppointmentType>('Consultation');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (editing) {
      const s = new Date(editing.start);
      setPatient({ id: editing.patientId, name: editing.patientName });
      setDep(editing.departmentId);
      setDoctorId(editing.doctorId);
      setDate(format(s, 'yyyy-MM-dd'));
      setSlot(format(s, 'HH:mm'));
      setDuration(editing.durationMin);
      setType(editing.type);
      setNotes(editing.notes ?? '');
    } else {
      const d = defaults?.doctorId ? DOCTOR[defaults.doctorId] : undefined;
      setPatient(defaults?.patient ?? { id: null, name: '' });
      setDep(d?.departmentId ?? 'general');
      setDoctorId(d?.id ?? '');
      setDate(format(defaults?.date ?? new Date(), 'yyyy-MM-dd'));
      setSlot('');
      setDuration(30);
      setType('Consultation');
      setNotes('');
    }
    // Reset only when the dialog opens: `defaults` is often a fresh object on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);

  const day = useMemo(() => startOfDay(new Date(`${date}T00:00:00`)), [date]);
  const slotStart = (s: { h: number; m: number }) => setMinutes(setHours(day, s.h), s.m);
  const now = new Date();

  const slotInfo = useMemo(
    () =>
      SLOTS.map((s) => {
        const start = setMinutes(setHours(day, s.h), s.m);
        const key = format(start, 'HH:mm');
        const past = isBefore(start, now) && isSameDay(start, now) ? true : isBefore(day, startOfDay(now));
        const busySlot = doctorId ? findConflicts(appointments, doctorId, start, duration, editing?.id).length > 0 : false;
        return { key, start, past, busy: busySlot };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [day, doctorId, duration, appointments, editing?.id],
  );

  const chosen = slotInfo.find((s) => s.key === slot);
  const conflicts = chosen && doctorId ? findConflicts(appointments, doctorId, chosen.start, duration, editing?.id) : [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (patient.name.trim().length < 3) er.patient = 'Choose a patient or enter a full name.';
    if (!doctorId) er.doctor = 'Choose a doctor.';
    if (!slot) er.slot = 'Pick a time slot.';
    else if (chosen?.past) er.slot = 'That time has already passed.';
    else if (conflicts.length) er.slot = 'This slot overlaps another appointment for this doctor.';
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    const [h, m] = slot.split(':').map(Number);
    const start = setMinutes(setHours(day, h), m).toISOString();
    await mockMutation(() => {
      if (editing) update(editing.id, { start, durationMin: duration, doctorId, departmentId: dep, type, notes, status: editing.status === 'cancelled' ? 'scheduled' : editing.status });
      else add({ patientName: patient.name.trim(), patientId: patient.id, doctorId, departmentId: dep, start, durationMin: duration, type, status: 'scheduled', notes });
    });
    setBusy(false);
    onOpenChange(false);
    toast.success(editing ? 'Appointment rescheduled' : 'Appointment booked', {
      description: `${patient.name} · ${DOCTOR[doctorId].name} · ${format(new Date(start), 'EEE d MMM, HH:mm')}`,
    });
  };

  const doctors = doctorsIn(dep);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? 'Reschedule appointment' : 'New appointment'}
      description={editing ? `${editing.patientName} · ${editing.type}` : 'Slots that overlap the doctor’s existing bookings are unavailable.'}
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="booking" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {editing ? 'Save changes' : 'Book appointment'}
          </Button>
        </>
      }
    >
      <form id="booking" onSubmit={submit} noValidate className="grid grid-cols-6 gap-x-4 gap-y-4">
        <Field label="Patient" error={errors.patient} className="col-span-6" htmlFor="bk-patient">
          {editing ? <Input id="bk-patient" value={patient.name} disabled /> : <PatientPicker id="bk-patient" value={patient} onChange={setPatient} allowFreeText invalid={!!errors.patient} />}
        </Field>
        <Field label="Department" className="col-span-6 sm:col-span-3" htmlFor="bk-dep">
          <Select id="bk-dep" value={dep} onChange={(v) => { setDep(v); setDoctorId(''); }} options={DEPARTMENTS.map((d) => ({ value: d.id, label: d.name }))} />
        </Field>
        <Field label="Doctor" error={errors.doctor} className="col-span-6 sm:col-span-3" htmlFor="bk-doc">
          <Select id="bk-doc" value={doctorId} invalid={!!errors.doctor} onChange={setDoctorId} placeholder="Select doctor" options={doctors.map((d) => ({ value: d.id, label: d.name, hint: d.status === 'off' ? 'Off duty' : undefined }))} />
        </Field>
        <Field label="Date" className="col-span-3 sm:col-span-2" htmlFor="bk-date">
          <Input id="bk-date" type="date" value={date} min={format(new Date(), 'yyyy-MM-dd')} onChange={(e) => { setDate(e.target.value); setSlot(''); }} />
        </Field>
        <Field label="Duration" className="col-span-3 sm:col-span-2" htmlFor="bk-dur">
          <Select id="bk-dur" value={String(duration)} onChange={(v) => setDuration(Number(v))} options={DURATIONS.map((d) => ({ value: String(d), label: `${d} min` }))} />
        </Field>
        <Field label="Type" className="col-span-6 sm:col-span-2" htmlFor="bk-type">
          <Select id="bk-type" value={type} onChange={setType} options={TYPES.map((t) => ({ value: t, label: t }))} />
        </Field>

        <div className="col-span-6">
          <div className="mb-1.5 flex items-center gap-3">
            <span className="text-xs font-medium text-ink-2">Time</span>
            <span className="flex items-center gap-3 text-2xs text-ink-3">
              <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-surface shadow-[0_0_0_1px_rgb(var(--line-strong))]" />Free</span>
              <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-[repeating-linear-gradient(135deg,rgb(var(--line-strong))_0_2px,transparent_2px_4px)]" />Booked</span>
            </span>
          </div>
          {!doctorId ? (
            <p className="rounded-lg bg-subtle px-3 py-4 text-center text-sm text-ink-2">Choose a doctor to see their free slots.</p>
          ) : (
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8" role="radiogroup" aria-label="Time slot">
              {slotInfo.map((s) => {
                const disabled = s.past || (s.busy && s.key !== slot);
                return (
                  <button
                    key={s.key}
                    type="button"
                    role="radio"
                    aria-checked={slot === s.key}
                    disabled={disabled}
                    title={s.busy ? 'Doctor already booked' : s.past ? 'In the past' : undefined}
                    onClick={() => setSlot(s.key)}
                    className={cn(
                      'num h-8 rounded-md text-xs font-medium transition-colors',
                      slot === s.key
                        ? 'bg-brand text-white'
                        : s.busy
                          ? 'cursor-not-allowed bg-[repeating-linear-gradient(135deg,rgb(var(--sunken))_0_4px,rgb(var(--line))_4px_6px)] text-ink-3 line-through'
                          : s.past
                            ? 'cursor-not-allowed text-ink-3/60'
                            : 'bg-surface text-ink shadow-[0_0_0_1px_rgb(var(--line-strong))] hover:shadow-[0_0_0_1px_rgb(var(--brand))]',
                    )}
                  >
                    {s.key}
                  </button>
                );
              })}
            </div>
          )}
          {errors.slot && <p className="mt-1.5 text-xs text-crit" role="alert">{errors.slot}</p>}
          {conflicts.length > 0 && !errors.slot && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-warn">
              <AlertTriangle className="size-3.5" />
              Overlaps {conflicts[0].patientName} at {format(new Date(conflicts[0].start), 'HH:mm')} ({conflicts[0].durationMin} min).
            </p>
          )}
          {chosen && !conflicts.length && (
            <p className="mt-2 text-xs text-ink-2">
              {format(slotStart({ h: Number(slot.slice(0, 2)), m: Number(slot.slice(3)) }), 'EEEE d MMMM')}, {slot}–{format(addMinutes(chosen.start, duration), 'HH:mm')}
            </p>
          )}
        </div>
        <Field label="Notes" className="col-span-6" htmlFor="bk-notes">
          <Textarea id="bk-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" className="min-h-[64px]" />
        </Field>
      </form>
    </Dialog>
  );
}
