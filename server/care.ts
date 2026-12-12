// Routes for the family's side: medicine cabinet, doctor card, family circle.
import { randomUUID } from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import { assessCabinet, identifyStrip, medName, needsPharmacist, refillDue } from '../src/shared/care/cabinet';
import type { CardReason, CareView, PublicCard, StripEntry } from '../src/shared/care/types';
import type { CareCase, OpenCaseInput } from '../src/shared/cases/types';
import type { Instruction } from '../src/shared/types';
import { CareStore, newToken } from './careStore';
import { decodeImageDataUrl, readStrip, savePillImage } from './pillVision';
import type { Store } from './store';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max).trim() : '');
const REASONS: Record<CardReason, string> = { tooth: 'a tooth extraction or dental work', surgery: 'an operation or procedure', bleeding: 'bleeding', other: 'another reason' };
const REFILL_CHECK_MS = 10 * 60_000;
/** The card button: at most this many requests per card, per hour. */
const CARD_LIMIT = 4;

export function registerCareRoutes(app: Express, deps: { store: Store; nurse: RequestHandler; openCase: (i: OpenCaseInput) => CareCase }) {
  const { store, nurse, openCase } = deps;
  const patientOf = (id: string) => store.snapshot.patients.find((p) => p.id === id);
  const care = new CareStore(store.dir, (id) => !!patientOf(id));
  const planOf = (id: string): Instruction[] => store.snapshot.instructions.filter((i) => i.patient_id === id);
  const view = (id: string) => {
    const rec = care.get(id);
    return rec && { rec, cabinet: assessCabinet(rec.strips, planOf(id)) };
  };

  /** Three days before a medicine runs out, the pharmacist gets a case. One shortage, one case. */
  const checkRefills = (id: string) => {
    const v = view(id);
    const patient = patientOf(id);
    if (!v || !patient) return;
    const due = refillDue(v.cabinet);
    let dirty = false;
    for (const key of Object.keys(v.rec.refills)) {
      if (!due.some((r) => r.instruction_id === key)) {
        delete v.rec.refills[key]; // refilled: the next shortage is a new one
        dirty = true;
      }
    }
    for (const r of due) {
      if (v.rec.refills[r.instruction_id]) continue;
      const when = r.days_left === 0 ? 'has run out' : `runs out in ${r.days_left} day${r.days_left === 1 ? '' : 's'}`;
      const c = openCase({
        patient_id: id,
        said: `Medicine cabinet: ${r.medicine}, ${r.tablets_left} tablets left.`,
        lang: patient.language,
        kind: 'medicine_supply',
        title: `${r.medicine} ${when}`,
        instruction_id: r.instruction_id,
        facts: { source: 'medicine cabinet', medicine: r.medicine.toLowerCase(), reason: 'running out', tablets_left: String(r.tablets_left), ...(r.critical && r.days_left <= 1 ? { critical: 'yes' } : {}) },
      });
      v.rec.refills[r.instruction_id] = c.id;
      dirty = true;
    }
    if (dirty) care.save();
  };
  const timer = setInterval(() => care.ids().forEach(checkRefills), REFILL_CHECK_MS);
  timer.unref?.();

  app.get('/api/care/:patientId', (req, res) => {
    const id = String(req.params.patientId);
    const v = view(id);
    if (!v) return res.status(404).json({ error: 'unknown patient' });
    // The family's own screens have no login yet, so this is readable by anyone who knows the patient's link.
    const out: CareView = { cabinet: v.cabinet, circle: v.rec.circle, card_token: v.rec.card.enabled ? v.rec.card.token : null, card_enabled: v.rec.card.enabled, card_facts: v.rec.card.facts };
    res.set('cache-control', 'no-store').json(out);
  });

  // ---------- medicine cabinet ----------
  // Photo → what the strip says. Nothing is saved until the family has set the number of tablets.
  const drafts = new Map<string, { patientId: string; at: number; strip: Omit<StripEntry, 'id' | 'tablets' | 'added_at'> }>();
  app.post('/api/pill/cabinet', async (req, res) => {
    const id = str(req.body?.patient_id, 100);
    if (!patientOf(id)) return res.status(404).json({ error: 'unknown patient' });
    const image = typeof req.body?.image === 'string' ? req.body.image.slice(0, 2_100_000) : '';
    const jpeg = decodeImageDataUrl(image);
    if (!jpeg) return res.status(400).json({ error: 'send a photo (JPEG or PNG, under 1.5 MB)' });
    const read = await readStrip(image);
    const reading = read ?? { text: str(req.body?.ocrText, 1000) };
    const meds = planOf(id).filter((i) => i.medication).map((i) => i.medication!);
    const found = identifyStrip(reading, meds);
    const strip = { ...found, source: read ? ('vision' as const) : ('ocr' as const), image_ref: found.generics.length ? savePillImage(store.dir, jpeg) : undefined };
    for (const [k, d] of drafts) if (Date.now() - d.at > 15 * 60_000) drafts.delete(k);
    const draftId = randomUUID();
    drafts.set(draftId, { patientId: id, at: Date.now(), strip });
    const preview = assessCabinet([...care.get(id)!.strips, { ...strip, id: draftId, tablets: 0, added_at: new Date().toISOString() }], planOf(id)).strips.find((s) => s.id === draftId)!;
    res.json({ draft_id: draftId, strip: preview });
  });

  app.post('/api/care/:patientId/strips', (req, res) => {
    const id = String(req.params.patientId);
    const draft = drafts.get(str(req.body?.draft_id, 60));
    const rec = care.get(id);
    if (!rec || !draft || draft.patientId !== id) return res.status(404).json({ error: 'take the photo again' });
    if (!draft.strip.generics.length) return res.status(400).json({ error: 'the strip could not be read' });
    const tablets = Math.round(Number(req.body?.tablets));
    if (!Number.isFinite(tablets) || tablets < 1 || tablets > 400) return res.status(400).json({ error: 'how many tablets? (1 to 400)' });
    drafts.delete(str(req.body?.draft_id, 60));
    const entry: StripEntry = { ...draft.strip, id: randomUUID(), tablets, added_at: new Date().toISOString() };
    rec.strips.push(entry);
    care.save();
    const strip = assessCabinet(rec.strips, planOf(id)).strips.find((s) => s.id === entry.id)!;
    let opened: CareCase | undefined;
    if (needsPharmacist(strip)) {
      opened = openCase({
        patient_id: id,
        said: `Medicine cabinet: ${strip.brand}${strip.strengths.length ? ` ${strip.strengths.join('/')} mg` : ''}.`,
        lang: patientOf(id)!.language,
        kind: 'medicine_mixup',
        title: strip.status === 'duplicate' ? `Same medicine twice: ${[strip.brand, ...(strip.with ?? [])].join(' + ')}` : strip.status === 'wrong_strength' ? `Wrong strength: ${strip.brand}` : `Not in the plan: ${strip.brand}`,
        instruction_id: strip.instruction_ids[0],
        facts: { source: 'medicine cabinet', medicine: strip.brand, finding: strip.note },
      });
    }
    checkRefills(id);
    res.json({ strip, case: opened });
  });

  app.delete('/api/care/:patientId/strips/:stripId', (req, res) => {
    const id = String(req.params.patientId);
    const rec = care.get(id);
    if (!rec) return res.status(404).json({ error: 'unknown patient' });
    rec.strips = rec.strips.filter((s) => s.id !== String(req.params.stripId));
    care.save();
    checkRefills(id);
    res.json({ ok: true });
  });

  /** Start a demo again: empties the cabinet and issues a new card. */
  app.post('/api/care/:patientId/clear', nurse, (req, res) => {
    care.clear(String(req.params.patientId));
    res.json({ ok: true });
  });

  // ---------- doctor card ----------
  app.post('/api/care/:patientId/card', nurse, (req, res) => {
    const rec = care.get(String(req.params.patientId));
    if (!rec) return res.status(404).json({ error: 'unknown patient' });
    if (req.body?.rotate === true) {
      rec.card.token = newToken();
      rec.card.enabled = true;
      rec.card.request = null;
    }
    if (typeof req.body?.enabled === 'boolean') rec.card.enabled = req.body.enabled;
    const f = req.body?.facts;
    if (f && typeof f === 'object') {
      for (const k of ['event', 'event_date', 'allergies', 'hospital_contact', 'treating_doctor'] as const) if (k in f) rec.card.facts[k] = str(f[k], 200) || null;
    }
    care.save();
    res.json({ card_token: rec.card.enabled ? rec.card.token : null, card_enabled: rec.card.enabled, card_facts: rec.card.facts });
  });

  const publicCard = (token: string): PublicCard | null => {
    const hit = care.byToken(token);
    if (!hit || !hit.record.card.enabled) return null;
    const p = patientOf(hit.patientId)!;
    const meds = planOf(p.id).filter((i) => i.stage === 'discharge' && i.medication);
    const isThinner = (i: Instruction) => /clopidogrel|aspirin|ticagrelor|prasugrel|warfarin|apixaban|rivaroxaban|dabigatran/i.test(`${i.medication!.generic} ${i.text}`);
    const label = (i: Instruction) => `${medName(i)}${i.medication!.strength ? ` ${i.medication!.strength}` : ''}`;
    const r = hit.record.card.request;
    const c = r && store.getCase(r.case_id);
    return {
      name: p.name,
      age: p.age,
      language: p.language,
      caregiver: hit.record.circle.find((m) => m.role === 'gives')?.name ?? p.caregiver.split(' ')[0],
      condition: p.condition,
      facts: hit.record.card.facts,
      thinners: meds.filter(isThinner).map((i) => ({ instruction_id: i.id, medicine: label(i), rule: i.text.split(':').slice(1).join(':').trim() })),
      others: meds.filter((i) => !isThinner(i)).map(label),
      request: r && c ? { medicine: r.medicine, reason: r.reason, at: r.at, status: c.answer ? 'answered' : c.status === 'taken' ? 'seen' : 'sent', answer: c.answer } : null,
    };
  };

  app.get('/api/card/:token', (req, res) => {
    const card = publicCard(String(req.params.token));
    res.set('cache-control', 'no-store').set('x-robots-tag', 'noindex');
    return card ? res.json(card) : res.status(404).json({ error: 'This card is no longer active. Ask the family for the current one.' });
  });

  const presses = new Map<string, number[]>();
  app.post('/api/card/:token/request', (req, res) => {
    const token = String(req.params.token);
    const hit = care.byToken(token);
    const card = publicCard(token);
    if (!hit || !card) return res.status(404).json({ error: 'This card is no longer active.' });
    const reason = Object.hasOwn(REASONS, String(req.body?.reason)) ? (req.body.reason as CardReason) : null;
    const med = card.thinners.find((t) => t.instruction_id === req.body?.instruction_id);
    if (!reason || (!med && reason !== 'bleeding')) return res.status(400).json({ error: 'choose a medicine and a reason' });
    const recent = (presses.get(token) ?? []).filter((t) => Date.now() - t < 3_600_000);
    if (recent.length >= CARD_LIMIT) return res.status(429).json({ error: 'Too many requests from this card. Please call the hospital.' });
    presses.set(token, [...recent, Date.now()]);

    const p = patientOf(hit.patientId)!;
    const bleeding = reason === 'bleeding';
    const c = openCase({
      patient_id: p.id,
      said: bleeding ? 'Outside doctor, from the card: the patient is bleeding.' : `Outside doctor, from the card: wants to change or stop ${med!.medicine} for ${REASONS[reason]}.`,
      lang: p.language,
      kind: bleeding ? 'emergency' : 'stop_medicine',
      title: bleeding ? 'Outside doctor reports bleeding' : `Outside doctor wants to stop ${med!.medicine}`,
      instruction_id: med?.instruction_id,
      facts: { source: 'outside doctor', reason: REASONS[reason], ...(med ? { medicine: med.medicine.split(' ')[0].toLowerCase() } : {}) },
    });
    hit.record.card.request = { case_id: c.id, medicine: med?.medicine ?? 'bleeding', reason, at: new Date().toISOString() };
    care.save();
    res.json(publicCard(token));
  });
}
