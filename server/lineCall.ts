// The family line on an ordinary phone. No app, no smartphone, no reading.
//
//   Family calls us:  "Boliye, kya pareshani hai?" -> same brain as the app -> the case's own sentence.
//   We call back:     the clinician's answer, then "Toh ab aap kya karenge?" -> closes only on understanding.
//
// Stateless: everything needed is in the case itself and in the callback URL, so a server restart
// in the middle of a call loses nothing.
import type { Express, Request, RequestHandler, Response } from 'express';
import { closingQuestion } from '../src/shared/cases/engine';
import { mayCall } from '../src/shared/consent';
import type { CareCase } from '../src/shared/cases/types';
import type { Lang, Localized, Patient } from '../src/shared/types';
import { escapeXml, ivrBaseUrl, ivrEnabled, type IvrManager, verifyTwilioSignature } from './ivr';
import type { Store } from './store';

export const LINE_CALL_PHRASES: Record<'hello' | 'more' | 'bye' | 'answer_here' | 'repeat', Localized> = {
  hello: {
    hi: 'Namaste, yeh hospital ki parivaar line hai. Boliye, kya pareshani hai?',
    en: 'Hello, this is the hospital family line. Please tell me, what is the problem?',
    kn: 'ನಮಸ್ಕಾರ, ಇದು ಆಸ್ಪತ್ರೆಯ ಕುಟುಂಬ ಸಹಾಯವಾಣಿ. ಹೇಳಿ, ಏನು ತೊಂದರೆ?',
  },
  more: { hi: 'Aur kuch batana hai? Boliye, ya phone rakh dijiye.', en: 'Is there anything else? Tell me, or you can hang up.', kn: 'ಇನ್ನೇನಾದರೂ ಹೇಳಬೇಕೇ? ಹೇಳಿ, ಅಥವಾ ಫೋನ್ ಇಡಬಹುದು.' },
  bye: { hi: 'Dhanyavaad. Apna khayal rakhiye.', en: 'Thank you. Take care.', kn: 'ಧನ್ಯವಾದಗಳು. ಕಾಳಜಿ ವಹಿಸಿ.' },
  answer_here: { hi: 'Namaste, hospital se aapke liye jawab aaya hai.', en: 'Hello, the hospital has an answer for you.', kn: 'ನಮಸ್ಕಾರ, ಆಸ್ಪತ್ರೆಯಿಂದ ನಿಮಗೆ ಉತ್ತರ ಬಂದಿದೆ.' },
  repeat: { hi: 'Phir se boliye.', en: 'Please say that again.', kn: 'ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.' },
};

const BCP47: Record<Lang, string> = { hi: 'hi-IN', kn: 'kn-IN', en: 'en-IN' };
const MAX_TURNS = 4;
/** Callers whose number is not on any chart reach this sample patient (fictional), so a judge can dial in. */
const DEMO_PATIENT = process.env.LINE_DEMO_PATIENT || 'ramesh';
const last10 = (n: string) => n.replace(/\D/g, '').slice(-10);

export function patientForCaller(patients: Patient[], from: string): { patient: Patient | undefined; known: boolean } {
  const n = last10(from);
  const hit = n.length === 10 ? patients.find((p) => p.cohort !== 'jury' && last10(p.phone) === n) : undefined;
  return hit ? { patient: hit, known: true } : { patient: patients.find((p) => p.id === DEMO_PATIENT), known: false };
}

export function registerLineCallRoutes(app: Express, { store, ivr, nurse, reqBaseUrl }: { store: Store; ivr: IvrManager; nurse: RequestHandler; reqBaseUrl: (req: Request) => string }) {
  const xml = (res: Response, body: string[]) =>
    res.type('text/xml').send(['<?xml version="1.0" encoding="UTF-8"?>', '<Response>', ...body, '</Response>'].join('\n'));
  const say = (lines: string[], lang: Lang, base: string) => Promise.all(lines.map((t) => ivr.renderPrompt(t, lang, base)));

  /** Speak, then listen; silence comes back to the same URL with empty=1. */
  const ask = async (res: Response, base: string, lang: Lang, lines: string[], next: string) => {
    const url = escapeXml(`${base}${next}`);
    xml(res, [
      `  <Gather input="speech" speechTimeout="2" timeout="8" language="${BCP47[lang]}" action="${url}" method="POST">`,
      ...(await say(lines, lang, base)).map((p) => `    ${p}`),
      '  </Gather>',
      `  <Redirect method="POST">${url}&amp;empty=1</Redirect>`,
    ]);
  };
  const hangUp = async (res: Response, base: string, lang: Lang, lines: string[]) =>
    xml(res, [...(await say(lines, lang, base)).map((p) => `  ${p}`), '  <Hangup/>']);

  /** Same signature rule as every other phone webhook. */
  const signed: RequestHandler = (req, res, next) => {
    const base = ivrBaseUrl(reqBaseUrl(req));
    if (!verifyTwilioSignature(`${base}${req.originalUrl}`, req.body ?? {}, String(req.get('x-twilio-signature') ?? ''))) {
      return res.status(403).send('Invalid Twilio signature');
    }
    next();
  };
  const heard = (req: Request) => (req.query.empty === '1' ? '' : String(req.body?.SpeechResult ?? '').slice(0, 600).trim());
  const base = (req: Request) => ivrBaseUrl(reqBaseUrl(req));

  // ---------- the family calls us ----------
  app.post('/api/ivr/inbound', signed, async (req, res) => {
    const { patient, known } = patientForCaller(store.snapshot.patients, String(req.body?.From ?? ''));
    if (!patient) return hangUp(res, base(req), 'en', ['Sorry, this line is not available.']);
    console.log(`[line-call] inbound: ${known ? patient.id : `unknown number, sample patient ${patient.id}`}`);
    const lang = patient.language;
    // An answer is already waiting for them: that comes first.
    const waiting = known ? store.snapshot.cases.find((c) => c.patient_id === patient.id && c.status === 'answered') : undefined;
    if (waiting) return ask(res, base(req), lang, [LINE_CALL_PHRASES.answer_here[lang], waiting.answer!, closingQuestion(waiting)], `/api/ivr/close?case=${encodeURIComponent(waiting.id)}&turn=1`);
    await ask(res, base(req), lang, [LINE_CALL_PHRASES.hello[lang]], `/api/ivr/line?patient=${encodeURIComponent(patient.id)}&turn=1`);
  });

  app.post('/api/ivr/line', signed, async (req, res) => {
    const patient = store.snapshot.patients.find((p) => p.id === String(req.query.patient ?? ''));
    if (!patient) return hangUp(res, base(req), 'en', ['Sorry, this line is not available.']);
    const lang = patient.language;
    const turn = Number(req.query.turn) || 1;
    const next = `/api/ivr/line?patient=${encodeURIComponent(patient.id)}&turn=${turn + 1}`;
    const words = heard(req);
    if (!words) return turn === 1 ? ask(res, base(req), lang, [LINE_CALL_PHRASES.repeat[lang]], next) : hangUp(res, base(req), lang, [LINE_CALL_PHRASES.bye[lang]]);
    const { result } = store.askLine({ patientId: patient.id, transcript: words, lang });
    // Emergency: say it twice and get off the line so they can dial 108.
    if (result.kind === 'red_flag') return hangUp(res, base(req), lang, [result.reply, result.reply]);
    if (turn >= MAX_TURNS) return hangUp(res, base(req), lang, [result.reply, LINE_CALL_PHRASES.bye[lang]]);
    await ask(res, base(req), lang, [result.reply, LINE_CALL_PHRASES.more[lang]], next);
  });

  // ---------- we call back with the answer ----------
  app.post('/api/ivr/close', signed, async (req, res) => {
    const c = store.getCase(String(req.query.case ?? ''));
    if (!c?.answer) return hangUp(res, base(req), 'en', ['Sorry, there is no answer to play.']);
    const lang = c.lang;
    const turn = Number(req.query.turn) || 0;
    const next = `/api/ivr/close?case=${encodeURIComponent(c.id)}&turn=${turn + 1}`;
    if (c.facts.confirm_by === 'phone') return hangUp(res, base(req), lang, [LINE_CALL_PHRASES.answer_here[lang], closingQuestion(c), LINE_CALL_PHRASES.bye[lang]]);
    if (turn === 0) return ask(res, base(req), lang, [LINE_CALL_PHRASES.answer_here[lang], c.answer, closingQuestion(c)], next);
    const words = heard(req);
    if (!words && turn >= MAX_TURNS) return hangUp(res, base(req), lang, [LINE_CALL_PHRASES.bye[lang]]);
    const r = store.confirmCase(c.id, words)!;
    if (r.result === 'solved') return hangUp(res, base(req), lang, [r.reply, LINE_CALL_PHRASES.bye[lang]]);
    if (r.result === 'human') return hangUp(res, base(req), lang, r.case.kind === 'emergency' ? [r.reply, r.reply] : [r.reply]);
    if (turn >= MAX_TURNS + 1) return hangUp(res, base(req), lang, [LINE_CALL_PHRASES.bye[lang]]);
    await ask(res, base(req), lang, [r.reply], next);
  });

  app.post('/api/cases/:id/call', nurse, async (req, res) => {
    const c: CareCase | undefined = store.getCase(String(req.params.id));
    const patient = c && store.snapshot.patients.find((p) => p.id === c.patient_id);
    if (!c || !patient) return res.status(404).json({ error: 'unknown case' });
    if (c.status !== 'answered') return res.status(409).json({ error: 'answer the case first, then call with the answer' });
    if (c.facts.confirm_by === 'phone') return res.status(409).json({ error: 'this answer changes a medicine: phone the family yourself' });
    if (!ivrEnabled) return res.json({ mode: 'simulated', message: 'Twilio is not set up: the family hears the answer in the app instead.' });
    if (!mayCall(patient.consent)) return res.status(409).json({ error: 'The family has not given consent to calls yet.' });
    try {
      const sid = await ivr.dial(patient.phone, `${base(req)}/api/ivr/close?case=${encodeURIComponent(c.id)}&turn=0`);
      res.json({ mode: 'twilio', sid });
    } catch (e) {
      res.status(400).json({ error: (e as Error).message });
    }
  });
}
