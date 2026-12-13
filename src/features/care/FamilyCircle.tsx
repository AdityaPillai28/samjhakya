// Who does what at home. The person who gives the tablets is often not the one who decides or pays.
import { Link } from 'react-router-dom';
import { useStore } from '../../api';
import type { CareView, CircleMember } from '../../shared/care/types';
import type { CareCase } from '../../shared/cases/types';
import { adherence, localDay } from '../../shared/doses';
import type { DbState, Patient } from '../../shared/types';
import './family.css';
import { useCare } from './hooks';

const DOES: Record<CircleMember['role'], string> = { gives: 'Gives the medicines', decides: 'Decides and pays', nearby: 'Can go along to the hospital' };

export function FamilyCircle({ patientId }: { patientId: string }) {
  const { care, error } = useCare(patientId);
  if (!care) return <p className="fam-note">{error || '…'}</p>;
  if (!care.circle.length) return <p className="fam-quiet">No family members added yet.</p>;
  return (
    <div style={{ paddingBottom: '1rem' }}>
      {care.circle.map((m) => (
        <div key={m.name} className="fam-row">
          <span>
            <b>{m.name}</b>
            <small>{m.relation}, {m.place}</small>
          </span>
          <span className="fam-tag">{DOES[m.role]}</span>
        </div>
      ))}
      <Link className="fam-link" to={`/circle/${patientId}`}>Open the family page</Link>
    </div>
  );
}

const DAY = 86_400_000;

export interface Digest {
  solved: CareCase[];
  open: CareCase[];
  given: number;
  asked: number;
  action: { title: string; why: string };
}

/** The far-away relative's one screen: what was solved, what is open, and the one thing they can do. */
export function digestFor(state: DbState, patient: Patient, care: CareView, nowMs = Date.now()): Digest {
  const cases = state.cases.filter((c) => c.patient_id === patient.id);
  const solved = cases.filter((c) => c.status === 'solved' && nowMs - Date.parse(c.solved_at!) < DAY).sort((a, b) => b.solved_at!.localeCompare(a.solved_at!));
  const open = cases.filter((c) => c.status !== 'solved').sort((a, b) => a.due_at.localeCompare(b.due_at));
  const today = adherence(state.doses.filter((d) => d.patient_id === patient.id && d.date === localDay(nowMs)));
  const gives = care.circle.find((m) => m.role === 'gives')?.name ?? patient.caregiver;
  const nearby = care.circle.find((m) => m.role === 'nearby')?.name;

  const sos = open.find((c) => c.kind === 'emergency');
  const refill = care.cabinet.runs_out.find((r) => r.days_left <= 7);
  const waiting = open.find((c) => c.status === 'answered');
  const visit = open.find((c) => c.kind === 'appointment');
  const missing = care.cabinet.strips.length ? care.cabinet.missing[0] : undefined;
  const action = sos
    ? { title: `Call ${gives} now`, why: 'A danger sign was reported at home.' }
    : refill
      ? { title: `Order ${refill.medicine.toLowerCase()}`, why: refill.days_left === 0 ? 'It has run out.' : `${refill.days_left} day${refill.days_left === 1 ? '' : 's'} left.` }
      : missing
        ? { title: `Buy ${missing.medicine.toLowerCase()}`, why: 'It is in the plan, but there is none at home.' }
        : waiting
          ? { title: `Ask ${gives} to open the answer`, why: 'The hospital has replied.' }
          : visit && nearby
            ? { title: `Ask ${nearby} to go along to the OPD`, why: 'Nobody is free to go with them.' }
            : { title: `Call ${gives}`, why: 'Nothing is needed today. A call still helps.' };
  return { solved, open, given: today.taken, asked: today.taken + today.missed + today.unclear, action };
}
