import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useHospital } from '@/store/hospital';
import type { Patient } from '@/types';
import { cn } from '@/utils/cn';
import { Input } from '../ui/input';
import { Avatar } from '../ui/misc';

/** Type-ahead patient search. `allowFreeText` lets a new (unregistered) name through. */
export function PatientPicker({
  value,
  onChange,
  inpatientsOnly,
  allowFreeText,
  invalid,
  id,
}: {
  value: { id: string | null; name: string };
  onChange: (v: { id: string | null; name: string }) => void;
  inpatientsOnly?: boolean;
  allowFreeText?: boolean;
  invalid?: boolean;
  id?: string;
}) {
  const patients = useHospital((s) => s.patients);
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const q = value.name.trim().toLowerCase();
    const pool = inpatientsOnly ? patients.filter((p) => p.status !== 'discharged') : patients;
    if (q.length < 2) return [];
    return pool.filter((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)).slice(0, 6);
  }, [value.name, patients, inpatientsOnly]);

  const pick = (p: Patient) => {
    onChange({ id: p.id, name: p.name });
    setOpen(false);
  };

  return (
    <div className="relative">
      <Input
        id={id}
        leading={<Search />}
        value={value.name}
        aria-invalid={invalid || undefined}
        placeholder={allowFreeText ? 'Search existing patient or type a new name' : 'Search by name or patient ID'}
        onChange={(e) => {
          onChange({ id: null, name: e.target.value });
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        autoComplete="off"
      />
      {value.id && (
        <button type="button" className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1 rounded bg-brand-soft px-1.5 py-0.5 text-2xs font-medium text-brand-ink" onClick={() => onChange({ id: null, name: '' })}>
          {value.id} <X className="size-3" />
        </button>
      )}
      {open && matches.length > 0 && !value.id && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg bg-surface p-1 shadow-pop">
          {matches.map((p) => (
            <button
              type="button"
              key={p.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(p)}
              className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-sunken')}
            >
              <Avatar name={p.name} size={24} />
              <span className="flex-1 truncate">{p.name}</span>
              <span className="mono text-xs text-ink-3">{p.id}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
