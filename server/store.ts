// In-memory store persisted to DATA_DIR/db.json, with change listeners for SSE.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { seedState } from '../src/shared/seed';
import type { Alert, Attempt, DbState, OutOfPlanQuestion, PatientStatus, SessionKind } from '../src/shared/types';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

type Listener = (s: DbState) => void;

export class Store {
  private state: DbState;
  private listeners = new Set<Listener>();
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.state = this.load();
    this.recomputeAll();
    this.save();
  }

  private load(): DbState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) as DbState;
        if (parsed?.patients && parsed?.instructions) {
          parsed.questions ??= [];
          // a server restart ends any session that was running
          parsed.patients.forEach((p) => (p.active_session = null));
          console.log(`[store] loaded ${DB_FILE}`);
          return parsed;
        }
      }
    } catch (e) {
      console.warn('[store] could not read db.json, re-seeding:', (e as Error).message);
    }
    console.log('[store] first boot — seeding sample patients');
    return seedState();
  }

  private save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = `${DB_FILE}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(this.state, null, 1));
        fs.renameSync(tmp, DB_FILE);
      } catch (e) {
        console.warn('[store] save failed:', (e as Error).message);
      }
    }, 150);
  }

  get snapshot(): DbState {
    return this.state;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed() {
    this.recomputeAll();
    this.save();
    for (const fn of this.listeners) fn(this.state);
  }

  /** ALERT if any unresolved alert; In progress during a session; All clear when every critical item is understood. */
  computeStatus(patientId: string): PatientStatus {
    const s = this.state;
    const p = s.patients.find((x) => x.id === patientId);
    if (!p) return 'not_started';
    if (s.alerts.some((a) => a.patient_id === patientId && !a.resolved)) return 'alert';
    if (p.active_session) return 'in_progress';
    const attempts = s.attempts.filter((a) => a.patient_id === patientId);
    if (attempts.length === 0) return 'not_started';
    const critical = s.instructions.filter((i) => i.patient_id === patientId && i.stage === 'discharge' && i.critical);
    const allUnderstood = critical.every((ins) => {
      const latest = attempts
        .filter((a) => a.instruction_id === ins.id && a.session_kind === 'discharge')
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .pop();
      return latest?.verdict === 'understood';
    });
    return allUnderstood ? 'all_clear' : 'in_progress';
  }

  private recomputeAll() {
    for (const p of this.state.patients) p.status = this.computeStatus(p.id);
  }

  reset() {
    this.state = seedState();
    this.changed();
  }

  setSession(patientId: string, kind: SessionKind | null) {
    const p = this.state.patients.find((x) => x.id === patientId);
    if (!p) return false;
    p.active_session = kind;
    this.changed();
    return true;
  }

  addAttempt(a: Omit<Attempt, 'id' | 'created_at'>): Attempt {
    const rec: Attempt = { ...a, id: randomUUID(), created_at: new Date().toISOString() };
    this.state.attempts.push(rec);
    this.changed();
    return rec;
  }

  addAlert(a: Omit<Alert, 'id' | 'created_at' | 'resolved'>): Alert {
    const rec: Alert = { ...a, id: randomUUID(), resolved: false, created_at: new Date().toISOString() };
    this.state.alerts.push(rec);
    this.changed();
    return rec;
  }

  resolveAlert(id: string) {
    const a = this.state.alerts.find((x) => x.id === id);
    if (!a) return false;
    a.resolved = true;
    this.changed();
    return true;
  }

  addQuestion(q: Omit<OutOfPlanQuestion, 'id' | 'created_at'>): OutOfPlanQuestion {
    const rec: OutOfPlanQuestion = { ...q, id: randomUUID(), created_at: new Date().toISOString() };
    this.state.questions.push(rec);
    this.changed();
    return rec;
  }

  clearPatientHistory(patientId: string) {
    const s = this.state;
    s.attempts = s.attempts.filter((a) => a.patient_id !== patientId);
    s.alerts = s.alerts.filter((a) => a.patient_id !== patientId);
    s.questions = s.questions.filter((a) => a.patient_id !== patientId);
    this.changed();
  }
}
