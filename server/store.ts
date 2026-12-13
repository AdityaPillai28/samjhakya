// In-memory store persisted to DATA_DIR/db.json, with change listeners for SSE.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseEhrPayload } from '../src/shared/ehrImport';
import { compilePlan } from '../src/shared/rulebook/compile';
import { ORDER_SETS, RULEBOOK } from '../src/shared/rulebook/library';
import { samplePlan } from '../src/shared/rulebook/sample';
import type { Order, PlanVersion } from '../src/shared/rulebook/types';
import { ordersFromLines } from './plans';
import { buildInstructions, seedState } from '../src/shared/seed';
import { answerFamilyQuestion, type LineResult } from '../src/shared/careLine';
import { doseNeedsCallback, doseSchedule, localDay, parseYesNo } from '../src/shared/doses';
import { initialEscalations, levelFor, overdueEscalation } from '../src/shared/escalation';
import { answerCase, confirmByPhone, confirmCase, escalateCase, needsHospital, openCase, takeCase } from '../src/shared/cases/engine';
import type { CareCase, CaseOwner, ConfirmResult, OpenCaseInput } from '../src/shared/cases/types';
import type {
  Alert,
  ApprovedAnswer,
  ConsentRecord,
  DoseLog,
  DoseSlot,
  Lang,
  Attempt,
  ClinicianReview,
  DbState,
  Instruction,
  OutOfPlanQuestion,
  Patient,
  PatientStatus,
  SessionKind,
  Verdict,
} from '../src/shared/types';

/** Pools the same plan instruction across patients: the template key, else the instruction itself. */
export function instructionKey(ins: Pick<Instruction, 'id' | 'template_key'>): string {
  return ins.template_key ?? `custom:${ins.id}`;
}

/** Case kinds that put the patient on ALERT until the hospital replies. */
const MEDICAL: CareCase['kind'][] = ['emergency', 'symptom', 'stop_medicine', 'dose_problem'];

const DEFAULT_DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');

type Listener = (s: DbState) => void;

/** db.json files from before template keys / medication details: fill both in for template instructions. */
function migrateTemplateKeys(state: DbState) {
  const fresh = new Map(buildInstructions('x').map((i) => [i.template_key!, i]));
  for (const ins of state.instructions) {
    if (ins.template_key || ins.source === 'nurse' || ins.source === 'ehr') continue;
    const key = ins.id.startsWith(`${ins.patient_id}-`) ? ins.id.slice(ins.patient_id.length + 1) : '';
    const tpl = fresh.get(key);
    if (!tpl || tpl.text !== ins.text) continue;
    ins.template_key = key;
    if (!ins.medication && tpl.medication) ins.medication = tpl.medication;
  }
}

/**
 * DEMO_PHONE (env, never in the repo): the number Ramesh Kumar's family is called on, so a demo call rings
 * your own phone without typing it each time. A bare 10-digit Indian number gets +91.
 */
export function demoPhone(raw = process.env.DEMO_PHONE): string | null {
  const digits = (raw ?? '').replace(/[^\d+]/g, '');
  if (!digits) return null;
  if (/^\d{10}$/.test(digits)) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  return digits.startsWith('+') ? digits : `+${digits}`;
}

function applyDemoPhone(s: DbState): void {
  const phone = demoPhone();
  const ramesh = phone ? s.patients.find((p) => p.id === 'ramesh') : undefined;
  if (ramesh && phone) ramesh.phone = phone;
}

/** The fictional ward with its signed sample plans. */
function freshState(): DbState {
  const s = seedState();
  applyDemoPhone(s);
  for (const p of s.patients) {
    const plan = samplePlan(p.id, s.instructions.filter((i) => i.patient_id === p.id), new Date().toISOString());
    s.plans.push(plan);
    p.plan = { version: 1, state: 'published', signed_by: plan.signed_by, signed_at: plan.signed_at, taught: plan.taught };
  }
  return s;
}

/** The two lessons every family has even before a plan is signed: danger signs and 108. */
const emergencyOnly = (patientId: string) => compilePlan({ id: patientId, patient_id: patientId, orders: [] }).instructions;

export class Store {
  private state: DbState;
  private listeners = new Set<Listener>();
  private saveTimer: NodeJS.Timeout | null = null;
  private dataDir: string;
  private dbFile: string;

  constructor(dataDir = DEFAULT_DATA_DIR) {
    this.dataDir = dataDir;
    this.dbFile = path.join(dataDir, 'db.json');
    this.state = this.load();
    this.recomputeAll();
    this.save();
  }

  private load(): DbState {
    try {
      if (fs.existsSync(this.dbFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.dbFile, 'utf8')) as DbState;
        // Files from before plans were signed hold unsigned instructions. They are sample data, so start fresh.
        if (parsed?.patients && parsed?.instructions && parsed.plans) {
          parsed.questions ??= [];
          parsed.variants ??= [];
          parsed.history ??= [];
          migrateTemplateKeys(parsed);
          parsed.answers ??= [];
          parsed.doses ??= [];
          parsed.cases ??= [];
          // a server restart ends any session that was running
          parsed.patients.forEach((p) => (p.active_session = null));
          applyDemoPhone(parsed);
          console.log(`[store] loaded ${this.dbFile}`);
          return parsed;
        }
      }
    } catch (e) {
      console.warn('[store] could not read db.json, re-seeding:', (e as Error).message);
    }
    console.log('[store] first boot — seeding sample patients');
    return freshState();
  }

  private writeNow() {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const tmp = `${this.dbFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 1));
      fs.renameSync(tmp, this.dbFile);
    } catch (e) {
      const fallbackDir = path.join(os.tmpdir(), 'samjhakya-data');
      if (this.dataDir !== fallbackDir) {
        console.warn(`[store] ${this.dataDir} not writable (${(e as Error).message}), falling back to ${fallbackDir}`);
        this.dataDir = fallbackDir;
        this.dbFile = path.join(fallbackDir, 'db.json');
        this.writeNow();
      } else {
        console.warn('[store] save failed:', (e as Error).message);
      }
    }
  }

  private save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.writeNow();
    }, 150);
  }

  flush() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.writeNow();
    }
  }

  /** Directory for files kept next to db.json (pill-check photos). */
  get dir(): string {
    return this.dataDir;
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

  /** ALERT if any unresolved alert; In progress during a session; All clear when required discharge items are understood. */
  computeStatus(patientId: string): PatientStatus {
    const s = this.state;
    const p = s.patients.find((x) => x.id === patientId);
    if (!p) return 'not_started';
    // An unanswered family question waits in the call-back queue but does not make the patient "ALERT".
    if (s.alerts.some((a) => a.patient_id === patientId && !a.resolved && a.kind !== 'question')) return 'alert';
    // Same for a medical problem the hospital has not answered yet.
    if (s.cases.some((c) => c.patient_id === patientId && needsHospital(c) && (c.urgency === 'now' || MEDICAL.includes(c.kind)))) return 'alert';
    if (p.active_session) return 'in_progress';
    const attempts = s.attempts.filter((a) => a.patient_id === patientId);
    if (attempts.length === 0) return 'not_started';
    const discharge = s.instructions.filter((i) => i.patient_id === patientId && i.stage === 'discharge');
    if (discharge.length === 0) return 'in_progress';
    const critical = discharge.filter((i) => i.critical);
    const required = critical.length > 0 ? critical : discharge;
    const allUnderstood = required.every((ins) => {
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
    this.state = freshState();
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
    const ins = this.state.instructions.find((i) => i.id === a.instruction_id);
    const patient = this.state.patients.find((p) => p.id === a.patient_id);
    const rec: Attempt = {
      ...a,
      instruction_key: a.instruction_key ?? (ins ? instructionKey(ins) : undefined),
      lang: a.lang ?? patient?.language,
      id: randomUUID(),
      created_at: new Date().toISOString(),
    };
    this.state.attempts.push(rec);
    this.changed();
    return rec;
  }

  addAlert(a: Omit<Alert, 'id' | 'created_at' | 'resolved' | 'level' | 'escalations'>): Alert {
    const created_at = new Date().toISOString();
    const patient = this.state.patients.find((p) => p.id === a.patient_id);
    const rec: Alert = {
      ...a,
      id: randomUUID(),
      resolved: false,
      created_at,
      level: levelFor(a.kind),
      escalations: initialEscalations(a, patient, created_at, this.smsEnabled),
    };
    this.state.alerts.push(rec);
    // An emergency heard on any channel (line, follow-up call, phone) is also a case on the desk.
    if (rec.kind === 'red_flag' && !this.openingCase) {
      this.openCase({ patient_id: rec.patient_id, said: rec.transcript || rec.reason, lang: patient?.language ?? 'hi', kind: 'emergency', title: 'Danger sign at home' }, rec.id);
    }
    this.changed();
    return rec;
  }

  // ---------- problem cases (src/shared/cases): closed by the family's understanding, not by staff ----------
  private openingCase = false;

  private putCase(c: CareCase): CareCase {
    const i = this.state.cases.findIndex((x) => x.id === c.id);
    if (i >= 0) this.state.cases[i] = c;
    else this.state.cases.push(c);
    return c;
  }

  /** Opens a case (or updates the open one about the same problem) and puts it in the call-back queue. */
  openCase = (input: OpenCaseInput, alertId?: string): CareCase => {
    const { case: c, created } = openCase(input, {
      id: randomUUID(),
      nowMs: Date.now(),
      cases: this.state.cases,
      instructions: this.state.instructions.filter((i) => i.patient_id === input.patient_id),
    });
    const linked = alertId ?? c.alert_id;
    const alertOpen = this.state.alerts.some((a) => a.id === linked && !a.resolved);
    if (!alertOpen) c.alert_id = this.alertFor(c);
    else c.alert_id = linked;
    this.putCase(c);
    console.log(`[case] ${c.patient_id}: ${created ? 'opened' : 'updated'} ${c.kind} (${c.urgency}, ${c.owner})`);
    this.changed();
    return c;
  };

  /** The matching item in today's alert list, so the older screens show the case too. */
  private alertFor(c: CareCase): string {
    this.openingCase = true;
    try {
      return this.addAlert({
        patient_id: c.patient_id,
        instruction_id: c.id,
        kind: c.kind === 'emergency' ? 'red_flag' : 'question',
        reason: c.kind === 'emergency' ? `${c.title}. Family told to call 108` : c.title,
        transcript: c.events.filter((e) => e.who === 'family').at(-1)?.text ?? c.said,
      }).id;
    } finally {
      this.openingCase = false;
    }
  }

  private resolveCaseAlert(c: CareCase) {
    const a = this.state.alerts.find((x) => x.id === c.alert_id);
    if (a) a.resolved = true;
  }

  getCase(id: string): CareCase | undefined {
    return this.state.cases.find((c) => c.id === id);
  }

  takeCase(id: string, owner?: CaseOwner): CareCase | null {
    const c = this.getCase(id);
    if (!c) return null;
    const next = this.putCase(takeCase(c, Date.now(), owner));
    const a = this.state.alerts.find((x) => x.id === next.alert_id);
    if (a) a.acknowledged_at ??= new Date().toISOString();
    this.changed();
    return next;
  }

  answerCase(id: string, text: string, sayBack?: string[]): CareCase | null {
    const c = this.getCase(id);
    if (!c || !text.trim()) return null;
    const next = this.putCase(answerCase(c, text, Date.now(), { sayBack }));
    const q = this.state.questions.find((x) => x.id === next.facts.question_id);
    if (q?.status === 'open') q.status = 'answered';
    // The hospital has done its part: off the call-back queue, unless it must be confirmed by phone.
    if (next.facts.confirm_by !== 'phone') this.resolveCaseAlert(next);
    this.changed();
    return next;
  }

  confirmCase(id: string, transcript: string): ConfirmResult | null {
    const c = this.getCase(id);
    if (!c) return null;
    const r = confirmCase(c, transcript, Date.now());
    if (r.case !== c) {
      if (r.result === 'solved') this.resolveCaseAlert(r.case);
      // Needs a person again (wrong twice, "no", or a danger sign): back into the queue.
      if (r.case.status === 'reopened') {
        if (r.case.kind === 'emergency' && c.kind !== 'emergency') this.resolveCaseAlert(c);
        r.case.alert_id = this.alertFor(r.case);
      }
      this.putCase(r.case);
      this.changed();
    }
    return r;
  }

  /** A clinician heard the family explain it on the phone; their words are stored as the proof. */
  confirmCaseByPhone(id: string, familyWords: string): CareCase | null {
    const c = this.getCase(id);
    if (!c || !familyWords.trim()) return null;
    const next = this.putCase(confirmByPhone(c, familyWords, Date.now()));
    this.resolveCaseAlert(next);
    this.changed();
    return next;
  }

  /** true once a real SMS/voice provider is wired for escalations (Twilio); otherwise steps are marked simulated */
  smsEnabled = false;

  acknowledgeAlert(id: string) {
    const a = this.state.alerts.find((x) => x.id === id);
    if (!a) return false;
    a.acknowledged_at ??= new Date().toISOString();
    this.changed();
    return true;
  }

  /** Urgent alerts nobody acknowledged in time → auto-escalate to the on-call doctor. Returns how many escalated. */
  escalateOverdue(nowMs = Date.now()): number {
    let n = 0;
    let moved = 0; // problem cases passed one owner up
    for (const a of this.state.alerts) {
      const e = overdueEscalation(a, nowMs, this.smsEnabled);
      if (e) {
        (a.escalations ??= []).push(e);
        n++;
      }
    }
    for (const c of this.state.cases) {
      const up = escalateCase(c, nowMs);
      if (!up) continue;
      this.putCase(up);
      moved++;
    }
    if (n || moved) this.changed();
    return n;
  }

  /** Family voice line: answer from approved content, else route to the nurse. Logs everything. */
  askLine(input: { patientId: string; transcript: string; lang: Lang; sessionKind?: SessionKind | 'line'; instructionId?: string }): {
    result: LineResult;
    question: OutOfPlanQuestion;
    case?: CareCase;
  } {
    const s = this.state;
    const result = answerFamilyQuestion(input.transcript, {
      patientId: input.patientId,
      lang: input.lang,
      instructions: s.instructions,
      answers: s.answers,
    });
    const question: OutOfPlanQuestion = {
      id: randomUUID(),
      patient_id: input.patientId,
      instruction_id: input.instructionId ?? (result.kind === 'plan' ? result.instruction.id : ''),
      session_kind: input.sessionKind ?? 'line',
      transcript: input.transcript,
      created_at: new Date().toISOString(),
      status: result.kind === 'nurse' ? 'open' : 'auto',
      answer_id: result.kind === 'approved' ? result.answer.id : undefined,
      reply: result.reply,
    };
    s.questions.push(question);
    if (result.kind === 'approved') result.answer.uses += 1;
    let opened: CareCase | undefined;
    if (result.kind === 'red_flag' || result.kind === 'nurse') {
      opened = this.openCase({
        patient_id: input.patientId,
        said: input.transcript,
        lang: input.lang,
        instruction_id: result.kind === 'nurse' ? input.instructionId : undefined,
      });
      opened.facts.question_id = question.id;
      // The family hears the case's own sentence: who has it now, and what not to do meanwhile.
      result.reply = opened.promise;
      question.reply = opened.promise;
    }
    this.changed();
    return { result, question, case: opened };
  }

  /** Nurse answers a family question once; the answer is then reused by voice for similar questions. */
  answerQuestion(questionId: string, input: { answer: string; keywords: string[]; scope: 'patient' | 'all'; approvedBy: string; lang: Lang }): ApprovedAnswer | null {
    const s = this.state;
    const q = s.questions.find((x) => x.id === questionId);
    if (!q || !input.answer.trim() || !input.keywords.length) return null;
    const rec: ApprovedAnswer = {
      id: randomUUID(),
      patient_id: input.scope === 'all' ? null : q.patient_id,
      keywords: input.keywords,
      question: q.transcript,
      answer: input.answer.trim(),
      lang: input.lang,
      approved_by: input.approvedBy,
      created_at: new Date().toISOString(),
      uses: 0,
    };
    s.answers.push(rec);
    q.status = 'answered';
    q.answer_id = rec.id;
    for (const a of s.alerts) if (a.kind === 'question' && a.instruction_id === q.id) a.resolved = true;
    const linked = s.cases.find((c) => c.facts.question_id === q.id && needsHospital(c));
    if (linked) this.answerCase(linked.id, rec.answer);
    this.changed();
    return rec;
  }

  /** A dose-reminder answer. Returns the log and whether it went to the nurse's call-back queue. */
  recordDose(input: { patientId: string; instructionId: string; slot: DoseSlot; transcript: string; atMs?: number }): { log: DoseLog; alert: Alert | null } | null {
    const s = this.state;
    const ins = s.instructions.find((i) => i.id === input.instructionId && i.patient_id === input.patientId);
    const dose = ins && doseSchedule([ins]).find((d) => d.slot === input.slot);
    if (!ins || !dose) return null;
    const at = input.atMs ?? Date.now();
    const log: DoseLog = {
      id: randomUUID(),
      patient_id: input.patientId,
      instruction_id: ins.id,
      medicine: dose.medicine,
      slot: input.slot,
      date: localDay(at),
      status: parseYesNo(input.transcript),
      transcript: input.transcript,
      created_at: new Date(at).toISOString(),
    };
    s.doses.push(log);
    const reason = doseNeedsCallback(log, s.doses.filter((d) => d.patient_id === input.patientId), ins.critical);
    const alert = reason
      ? this.addAlert({ patient_id: input.patientId, instruction_id: ins.id, kind: 'dose_missed', reason, transcript: input.transcript })
      : null;
    if (!alert) this.changed();
    return { log, alert };
  }

  /** Record the family's spoken consent answer (DPDP Act 2023). */
  setConsent(patientId: string, consent: ConsentRecord): Patient | null {
    const p = this.state.patients.find((x) => x.id === patientId);
    if (!p) return null;
    p.consent = consent;
    this.changed();
    return p;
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
    s.doses = s.doses.filter((a) => a.patient_id !== patientId);
    s.answers = s.answers.filter((a) => a.patient_id !== patientId);
    s.cases = s.cases.filter((c) => c.patient_id !== patientId);
    this.changed();
  }

  private uniquePatientId(baseName: string, preferredId?: string): string {
    const slug = (preferredId || baseName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28) || 'patient';
    if (!this.state.patients.some((p) => p.id === slug)) return slug;
    let n = 2;
    while (this.state.patients.some((p) => p.id === `${slug}-${n}`)) n++;
    return `${slug}-${n}`;
  }

  addPatient(
    input: Omit<Patient, 'id' | 'status' | 'active_session'> & { id?: string },
    planMode: 'template' | 'blank' = 'template',
  ): Patient {
    const id = this.uniquePatientId(input.name, input.id);
    const patient: Patient = {
      ...input,
      id,
      discharge_date: input.discharge_date || new Date().toISOString().slice(0, 10),
      status: 'not_started',
      active_session: null,
      plan_source: planMode === 'template' ? 'template' : 'nurse',
    };
    this.state.patients.push(patient);
    if (patient.cohort === 'field') {
      // a practice run with a volunteer, not a patient: the sample lesson is the point
      this.state.instructions.push(...buildInstructions(id));
      this.changed();
    } else {
      this.startWaiting(patient);
      const set = planMode === 'template' ? ORDER_SETS[0] : undefined;
      this.newDraft(id, set ? ordersFromLines(set.lines, 'order set') : [], set ? `Started from the order set “${set.label}”` : 'Started empty');
    }
    return patient;
  }

  /**
   * A judge who scanned the stage QR code: the standard cardiac plan cut down to its single most important
   * critical instruction (the blood thinner), so the whole teach-back takes about 30 seconds on a phone.
   */
  addJuryPatient(name: string, language: Lang): Patient {
    const id = this.uniquePatientId(`jury ${name}`);
    const patient: Patient = {
      id,
      name,
      age: 58,
      condition: 'Stent after heart attack (jury demo)',
      caregiver: name,
      caregiver_relation: 'judge',
      phone: '+91 90000 00000',
      language,
      discharge_date: new Date().toISOString().slice(0, 10),
      status: 'not_started',
      active_session: null,
      plan_source: 'template',
      cohort: 'jury',
    };
    const plan = buildInstructions(id)
      .filter((i) => i.stage === 'discharge')
      .sort((a, b) => Number(b.critical) - Number(a.critical) || a.position - b.position)
      .slice(0, 1);
    this.state.patients.push(patient);
    this.state.instructions.push(...plan);
    this.changed();
    return patient;
  }

  /** Deletes every patient in a cohort (and their plans, attempts and alerts). */
  removeCohort(cohort: 'field' | 'jury'): number {
    const ids = new Set(this.state.patients.filter((p) => p.cohort === cohort).map((p) => p.id));
    if (ids.size === 0) return 0;
    const s = this.state;
    s.patients = s.patients.filter((p) => !ids.has(p.id));
    s.instructions = s.instructions.filter((i) => !ids.has(i.patient_id));
    s.attempts = s.attempts.filter((a) => !ids.has(a.patient_id));
    s.alerts = s.alerts.filter((a) => !ids.has(a.patient_id));
    s.questions = s.questions.filter((q) => !ids.has(q.patient_id));
    s.doses = s.doses.filter((d) => !ids.has(d.patient_id));
    s.cases = s.cases.filter((c) => !ids.has(c.patient_id));
    s.plans = s.plans.filter((p) => !ids.has(p.patient_id));
    this.changed();
    return ids.size;
  }

  updatePatient(
    patientId: string,
    patch: Partial<Pick<Patient, 'name' | 'age' | 'condition' | 'caregiver' | 'caregiver_relation' | 'phone' | 'language' | 'discharge_date' | 'ehr_mrn'>>,
  ): Patient | null {
    const p = this.state.patients.find((x) => x.id === patientId);
    if (!p) return null;
    Object.assign(p, patch);
    this.changed();
    return p;
  }

  deletePatient(patientId: string): boolean {
    const before = this.state.patients.length;
    this.state.patients = this.state.patients.filter((p) => p.id !== patientId);
    if (this.state.patients.length === before) return false;
    this.state.instructions = this.state.instructions.filter((i) => i.patient_id !== patientId);
    this.state.attempts = this.state.attempts.filter((a) => a.patient_id !== patientId);
    this.state.alerts = this.state.alerts.filter((a) => a.patient_id !== patientId);
    this.state.questions = this.state.questions.filter((q) => q.patient_id !== patientId);
    this.state.doses = this.state.doses.filter((q) => q.patient_id !== patientId);
    this.state.answers = this.state.answers.filter((q) => q.patient_id !== patientId);
    this.state.cases = this.state.cases.filter((c) => c.patient_id !== patientId);
    this.state.plans = this.state.plans.filter((p) => p.patient_id !== patientId);
    this.changed();
    return true;
  }

  // ---------- plan versions (src/shared/rulebook): only a signed version reaches the family ----------
  private startWaiting(p: Patient) {
    p.plan = { version: 0, state: 'waiting', taught: [] };
    this.state.instructions.push(...emergencyOnly(p.id));
  }

  private log(p: PlanVersion, who: string, what: string) {
    p.events.push({ at: new Date().toISOString(), who, what });
  }

  currentPlan(patientId: string): PlanVersion | undefined {
    return this.state.plans.find((p) => p.patient_id === patientId && p.state === 'published');
  }

  draftPlan(patientId: string): PlanVersion | undefined {
    return this.state.plans.find((p) => p.patient_id === patientId && (p.state === 'draft' || p.state === 'checked'));
  }

  newDraft(patientId: string, orders: Order[], what: string): PlanVersion {
    const version = Math.max(0, ...this.state.plans.filter((p) => p.patient_id === patientId).map((p) => p.version)) + 1;
    const plan: PlanVersion = { id: `${patientId}-v${version}`, patient_id: patientId, version, rev: 1, state: 'draft', orders: structuredClone(orders), home_meds: [], rulebook: RULEBOOK.version, taught: [], events: [] };
    this.log(plan, 'Nurse', what);
    this.state.plans.push(plan);
    this.changed();
    return plan;
  }

  /** Any edit, even after the nurse's check, makes it a draft again. */
  editDraft(p: PlanVersion, orders: Order[], homeMeds: string[]): PlanVersion {
    if (p.state === 'checked') this.log(p, 'System', 'Edited after the check: needs checking again');
    Object.assign(p, { orders, home_meds: homeMeds, rev: p.rev + 1, state: 'draft', checked_by: undefined });
    this.changed();
    return p;
  }

  checkPlan(p: PlanVersion, who: string): PlanVersion {
    p.state = 'checked';
    p.checked_by = who;
    this.log(p, who, 'Checked against the prescription');
    this.changed();
    return p;
  }

  publishPlan(p: PlanVersion, who: string): PlanVersion {
    const before = this.currentPlan(p.patient_id);
    const mine = this.state.instructions.filter((i) => i.patient_id === p.patient_id);
    const { instructions, taught } = compilePlan(p, before, mine);
    if (before) {
      before.state = 'superseded';
      this.log(before, who, `Replaced by version ${p.version}`);
      // changes nobody had explained back yet are still owed
      const understood = new Set(this.state.attempts.filter((a) => a.verdict === 'understood').map((a) => a.instruction_id));
      for (const id of before.taught) if (!understood.has(id) && instructions.some((i) => i.id === id)) taught.push(id);
    }
    Object.assign(p, { state: 'published', signed_by: who, signed_at: new Date().toISOString(), taught });
    this.log(p, who, 'Signed and published');
    this.state.instructions = [...this.state.instructions.filter((i) => i.patient_id !== p.patient_id), ...instructions];
    const patient = this.state.patients.find((x) => x.id === p.patient_id)!;
    patient.plan = { version: p.version, state: 'published', signed_by: who, signed_at: p.signed_at, taught };
    this.changed();
    return p;
  }

  withdrawPlan(p: PlanVersion, who: string, reason: string): PlanVersion {
    Object.assign(p, { state: 'withdrawn', withdrawn_reason: reason });
    this.log(p, who, `Withdrawn: ${reason}`);
    this.state.instructions = [...this.state.instructions.filter((i) => i.patient_id !== p.patient_id), ...emergencyOnly(p.patient_id)];
    this.state.patients.find((x) => x.id === p.patient_id)!.plan = { version: p.version, state: 'withdrawn', taught: [] };
    this.changed();
    return p;
  }

  discardDraft(p: PlanVersion) {
    this.state.plans = this.state.plans.filter((x) => x !== p);
    this.changed();
  }

  /** An import only ever makes a draft. What the family follows today stays as it is until a doctor signs. */
  importEhr(rawPayload: string, targetPatientId?: string): { patient: Patient; plan: PlanVersion; format: string; warnings: string[] } {
    const parsed = parseEhrPayload(rawPayload);
    let patient = this.state.patients.find((p) => (targetPatientId ? p.id === targetPatientId : !!parsed.patient.ehr_mrn && p.ehr_mrn === parsed.patient.ehr_mrn));
    if (targetPatientId && !patient) throw new Error(`Unknown patient "${targetPatientId}"`);
    if (!patient) {
      patient = { ...parsed.patient, id: this.uniquePatientId(parsed.patient.name, parsed.patient.id), status: 'not_started', active_session: null, plan_source: 'ehr' };
      this.state.patients.push(patient);
      this.startWaiting(patient);
    }
    else if (patient.name.trim().toLowerCase() !== parsed.patient.name.trim().toLowerCase())
      parsed.warnings.push(`Check the patient: the import says “${parsed.patient.name}”, this chart is “${patient.name}”.`);
    const open = this.draftPlan(patient.id);
    if (open) this.state.plans = this.state.plans.filter((p) => p !== open);
    const plan = this.newDraft(patient.id, ordersFromLines(parsed.lines, 'import'), `Imported (${parsed.format})${open ? ', replacing the open draft' : ''}${parsed.warnings.length ? `. ${parsed.warnings.join(' ')}` : ''}`);
    return { patient, plan, format: parsed.format, warnings: parsed.warnings };
  }

  reviewAttempt(attemptId: string, nurseVerdict: Verdict, note = ''): Attempt | null {
    const att = this.state.attempts.find((a) => a.id === attemptId);
    if (!att) return null;
    const review: ClinicianReview = {
      nurse_verdict: nurseVerdict,
      agrees: att.verdict === nurseVerdict,
      note: note.trim(),
      reviewed_at: new Date().toISOString(),
    };
    att.clinician_review = review;
    this.changed();
    return att;
  }
}
