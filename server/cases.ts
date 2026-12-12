// HTTP routes for problem cases. The hospital takes and answers (nurse sign-in); the family confirms.
import type { Express, RequestHandler } from 'express';
import { checkPoints, closingQuestion } from '../src/shared/cases/engine';
import type { CaseOwner } from '../src/shared/cases/types';
import type { Store } from './store';

const OWNERS: CaseOwner[] = ['nurse', 'doctor', 'pharmacist', 'opd_desk', 'asha'];
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export function registerCaseRoutes(app: Express, { store, nurse }: { store: Store; nurse: RequestHandler }) {
  app.post('/api/cases/:id/take', nurse, (req, res) => {
    const owner = OWNERS.includes(req.body?.owner) ? (req.body.owner as CaseOwner) : undefined;
    const c = store.takeCase(String(req.params.id), owner);
    return c ? res.json(c) : res.status(404).json({ error: 'unknown case' });
  });

  // say_back: names of the points the family must explain back. Left out = only what the answer itself says.
  app.post('/api/cases/:id/answer', nurse, (req, res) => {
    const id = String(req.params.id);
    const current = store.getCase(id);
    if (!current) return res.status(404).json({ error: 'unknown case' });
    if (current.status === 'solved') return res.status(409).json({ error: 'this case is already solved' });
    const text = str(req.body?.text, 1000).trim();
    if (!text) return res.status(400).json({ error: 'write or dictate an answer first' });
    const allowed = checkPoints(current);
    const raw = req.body?.say_back;
    const sayBack = Array.isArray(raw) ? raw.map(String).filter((n) => allowed.includes(n)) : undefined;
    res.json(store.answerCase(id, text, sayBack));
  });

  // Family side: no sign-in. The reply is what the voice says next.
  app.post('/api/cases/:id/confirm', (req, res) => {
    const r = store.confirmCase(String(req.params.id), str(req.body?.transcript, 600));
    return r ? res.json(r) : res.status(404).json({ error: 'unknown case' });
  });

  // For cases the app may not close itself: a clinician phones and writes down the family's own words.
  app.post('/api/cases/:id/confirm-by-phone', nurse, (req, res) => {
    const id = String(req.params.id);
    if (!store.getCase(id)) return res.status(404).json({ error: 'unknown case' });
    const c = store.confirmCaseByPhone(id, str(req.body?.transcript, 600));
    return c ? res.json(c) : res.status(400).json({ error: 'write what the family said in their own words' });
  });

  // What the desk needs to draw the reply box: the points that can be ticked, and the question the family will be asked.
  app.get('/api/cases/:id/check', (req, res) => {
    const c = store.getCase(String(req.params.id));
    return c ? res.json({ points: checkPoints(c), question: closingQuestion(c) }) : res.status(404).json({ error: 'unknown case' });
  });
}
