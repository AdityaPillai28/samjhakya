// Plan versions over HTTP. Nurse sign-in to draft and check; the doctor's own PIN, entered at that moment, to sign.
import type { Express, RequestHandler } from 'express';
import { planBlocks } from '../src/shared/rulebook/compile';
import { ADVICE, medicine, ORDER_SETS } from '../src/shared/rulebook/library';
import { blankOrder, parseOrder } from '../src/shared/rulebook/parse';
import type { Duration, Order, PlanVersion } from '../src/shared/rulebook/types';
import type { NurseAuth } from './auth';
import type { Store } from './store';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max).trim() : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.slice(0, 20).map((x) => str(x, 200)).filter(Boolean) : []);
const SOURCES = ['voice', 'typed', 'import', 'order set', 'sample'] as const;

/** Lines → draft orders. The standard 108 sentence is always taught, so a bare "call 108" line is not repeated. */
export const ordersFromLines = (lines: string[], source: Order['source']): Order[] =>
  lines.map((l, i) => parseOrder(l, `o${i + 1}`, source)).filter((o) => !(o.kind === 'unknown' && !o.heard && /\b108\b/.test(o.source_line)));

/** Takes only known fields in known shapes from the browser. What the words mean is re-read here, not trusted. */
function cleanOrder(v: any, i: number): Order {
  const o = blankOrder(`o${i + 1}`, str(v?.source_line, 300), SOURCES.includes(v?.source) ? v.source : 'typed');
  const read = parseOrder(o.source_line, o.id, o.source);
  o.kind = ['medicine', 'visit', 'advice'].includes(v?.kind) ? v.kind : 'unknown';
  o.drug = medicine(v?.drug)?.generic ?? null;
  if (!o.drug) Object.assign(o, { heard: read.heard, guesses: read.guesses });
  o.action = ['new', 'continue', 'change', 'stop'].includes(v?.action) ? v.action : 'new';
  o.strength = Number(v?.strength) > 0 ? Number(v.strength) : null;
  o.tablets = [0.5, 1, 1.5, 2, 3].includes(Number(v?.tablets)) ? Number(v.tablets) : 1;
  o.slots = (['morning', 'afternoon', 'night'] as const).filter((s) => Array.isArray(v?.slots) && v.slots.includes(s));
  o.food = v?.food === 'before' || v?.food === 'after' ? v.food : null;
  const d = v?.duration;
  o.duration = d === 'ongoing' ? d : d && Number.isInteger(d.n) && d.n > 0 && d.n <= 400 && ['day', 'week', 'month'].includes(d.unit) ? ({ n: d.n, unit: d.unit } as Duration) : null;
  o.reason = read.reason;
  o.visit_days = Number.isInteger(v?.visit_days) && v.visit_days > 0 && v.visit_days <= 365 ? v.visit_days : null;
  o.advice = v?.advice && Object.hasOwn(ADVICE, v.advice) ? v.advice : undefined;
  if (o.kind === 'advice' && !o.advice) o.kind = 'unknown';
  // Words nobody understood stay on the order until a person sets them aside, and then the doctor sees that.
  const aside = strs(v?.set_aside);
  o.leftover = read.leftover.filter((w) => !aside.includes(w) || w.includes('combination') || w.startsWith('more than one medicine'));
  const set = read.leftover.filter((w) => !o.leftover.includes(w));
  if (set.length) o.set_aside = set;
  if (v?.in_person === true) o.in_person = true;
  return o;
}

export function registerPlanRoutes(app: Express, { store, auth, nurse }: { store: Store; auth: NurseAuth; nurse: RequestHandler }) {
  /** Starts a draft: a copy of the current plan, an order set, or empty. An open draft is returned as it is. */
  app.post('/api/patients/:id/plan', nurse, (req, res) => {
    const id = String(req.params.id);
    if (!store.snapshot.patients.some((p) => p.id === id)) return res.status(404).json({ error: 'unknown patient' });
    const open = store.draftPlan(id);
    if (open) return res.json(open);
    const set = ORDER_SETS.find((s) => s.id === req.body?.set);
    const orders = set ? ordersFromLines(set.lines, 'order set') : store.currentPlan(id)?.orders ?? [];
    res.json(store.newDraft(id, orders, set ? `Started from the order set “${set.label}”` : orders.length ? 'Started from the current plan' : 'Started empty'));
  });

  const find = (id: unknown) => store.snapshot.plans.find((p) => p.id === id);
  const isOpen = (p?: PlanVersion) => p?.state === 'draft' || p?.state === 'checked';
  /** null when fine, otherwise the reason the step cannot happen now */
  const stale = (p: PlanVersion, rev: unknown) => (p.rev === Number(rev) ? null : 'The plan changed while you were looking at it. Read it again.');

  app.put('/api/plans/:id', nurse, (req, res) => {
    const p = find(req.params.id);
    if (!p) return res.status(404).json({ error: 'unknown plan' });
    if (!isOpen(p)) return res.status(409).json({ error: 'A signed plan is never edited. Start a new version.' });
    const why = stale(p, req.body?.rev);
    if (why) return res.status(409).json({ error: why });
    const orders = (Array.isArray(req.body?.orders) ? req.body.orders : []).slice(0, 40).map(cleanOrder);
    const home = strs(req.body?.home_meds).map((g) => medicine(g)?.generic).filter((g): g is string => !!g);
    res.json(store.editDraft(p, orders, [...new Set(home)]));
  });

  app.post('/api/plans/:id/check', nurse, (req, res) => {
    const p = find(req.params.id);
    const name = str(req.body?.name, 80);
    if (!p) return res.status(404).json({ error: 'unknown plan' });
    if (p.state !== 'draft') return res.status(409).json({ error: 'Only a draft can be checked.' });
    if (!name) return res.status(400).json({ error: 'Write your name.' });
    const blocks = planBlocks(p, store.currentPlan(p.patient_id));
    const why = stale(p, req.body?.rev) ?? blocks[0]?.message;
    if (why) return res.status(409).json({ error: why });
    res.json(store.checkPlan(p, name));
  });

  /** The doctor types name and PIN for this one act; a nurse token alone can never publish. */
  const doctor = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]): string | null => {
    const ip = `doctor ${req.ip || 'unknown'}`;
    const name = str(req.body?.name, 80);
    const fail = (code: number, error: string) => (res.status(code).json({ error }), null);
    if (!auth.canSign) return fail(503, 'Signing is off: no doctor PIN is set on this server (DOCTOR_PIN).');
    if (auth.isLockedOut(ip)) return fail(429, 'Too many wrong PINs. Wait 5 minutes.');
    if (!name) return fail(400, 'Write the doctor’s name.');
    if (!auth.checkDoctorPin(str(req.body?.pin, 32), ip)) return fail(403, 'Wrong doctor PIN.');
    return name;
  };

  app.post('/api/plans/:id/sign', nurse, (req, res) => {
    const p = find(req.params.id);
    if (!p) return res.status(404).json({ error: 'unknown plan' });
    if (p.state !== 'checked') return res.status(409).json({ error: 'A nurse checks the plan before the doctor signs it.' });
    const why = stale(p, req.body?.rev) ?? planBlocks(p, store.currentPlan(p.patient_id))[0]?.message;
    if (why) return res.status(409).json({ error: why });
    const name = doctor(req, res);
    if (!name) return;
    if (name.toLowerCase() === p.checked_by!.toLowerCase()) return res.status(400).json({ error: 'The person who checked the plan cannot also sign it.' });
    res.json(store.publishPlan(p, name));
  });

  app.post('/api/plans/:id/withdraw', nurse, (req, res) => {
    const p = find(req.params.id);
    if (!p) return res.status(404).json({ error: 'unknown plan' });
    if (p.state !== 'published') return res.status(409).json({ error: 'Only the published plan can be withdrawn.' });
    const reason = str(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ error: 'Write why.' });
    const name = doctor(req, res);
    if (name) res.json(store.withdrawPlan(p, name, reason));
  });

  app.delete('/api/plans/:id', nurse, (req, res) => {
    const p = find(req.params.id);
    if (!p || !isOpen(p)) return res.status(404).json({ error: 'no such draft' });
    store.discardDraft(p);
    res.json({ ok: true });
  });
}
