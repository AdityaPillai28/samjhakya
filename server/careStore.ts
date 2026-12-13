// What is in the house, who helps, and the doctor card. Kept in its own file (care.json) next to db.json.
// Records whose patient no longer exists are ignored and dropped on the next save.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { CardFacts, CardReason, CircleMember, StripEntry } from '../src/shared/care/types';

export interface CareRecord {
  strips: StripEntry[];
  /** instruction id -> the case already opened for this run-out, so one shortage is one case */
  refills: Record<string, string>;
  circle: CircleMember[];
  card: {
    token: string;
    enabled: boolean;
    facts: CardFacts;
    request: { case_id: string; medicine: string; reason: CardReason; at: string } | null;
  };
}

/** 192 random bits: not guessable, and short enough for a QR code that scans from a fridge door. */
export const newToken = () => randomBytes(24).toString('base64url');

const NO_FACTS: CardFacts = { event: null, event_date: null, allergies: null, hospital_contact: null, treating_doctor: null };

/** Ramesh's household, for the demo. Fictional. */
function seedFor(patientId: string): Pick<CareRecord, 'circle'> & { facts: CardFacts } {
  if (patientId !== 'ramesh') return { circle: [], facts: NO_FACTS };
  const d = new Date(Date.now() - 5 * 86_400_000);
  return {
    circle: [
      { name: 'Savitri', relation: 'wife', role: 'gives', place: 'at home' },
      { name: 'Suresh', relation: 'son', role: 'decides', place: 'Pune' },
      { name: 'Imran', relation: 'neighbour', role: 'nearby', place: 'next door' },
    ],
    facts: {
      event: 'Heart attack (STEMI). Drug-eluting stent placed.',
      event_date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      allergies: null,
      hospital_contact: 'Cardiology, Ward 4B (sample hospital)',
      treating_doctor: 'Dr. Ananya Sharma (sample)',
    },
  };
}

export class CareStore {
  private records: Record<string, CareRecord> = {};
  private file: string;

  constructor(dir: string, private exists: (patientId: string) => boolean) {
    this.file = path.join(dir, 'care.json');
    try {
      if (fs.existsSync(this.file)) this.records = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      console.warn('[care] could not read care.json, starting empty:', (e as Error).message);
    }
  }

  get(patientId: string): CareRecord | null {
    if (!this.exists(patientId)) return null;
    if (!Object.hasOwn(this.records, patientId)) {
      const { circle, facts } = seedFor(patientId);
      this.records[patientId] = { strips: [], refills: {}, circle, card: { token: newToken(), enabled: true, facts: { ...facts }, request: null } };
      this.save();
    }
    return this.records[patientId];
  }

  /** Patients that already have something in the cabinet (for the refill check). */
  ids(): string[] {
    return Object.keys(this.records).filter((id) => this.exists(id) && this.records[id].strips.length > 0);
  }

  byToken(token: string): { patientId: string; record: CareRecord } | null {
    if (token.length < 22) return null;
    const hit = Object.entries(this.records).find(([id, r]) => r.card.token === token && this.exists(id));
    return hit ? { patientId: hit[0], record: hit[1] } : null;
  }

  clear(patientId: string) {
    delete this.records[patientId];
    this.save();
  }

  save() {
    for (const id of Object.keys(this.records)) if (!this.exists(id)) delete this.records[id];
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.records, null, 1));
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.warn('[care] save failed:', (e as Error).message);
    }
  }
}
