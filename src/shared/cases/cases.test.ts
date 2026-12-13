import { describe, expect, it } from 'vitest';
import { buildInstructions } from '../seed';
import type { Lang } from '../types';
import { classify } from './classify';
import { answerCase, checkFor, confirmByPhone, confirmCase, escalateCase, openCase, takeCase } from './engine';
import { findStopIntent } from './stopIntent';
import type { CareCase } from './types';

const plan = buildInstructions('ramesh');
const T = Date.parse('2026-12-12T10:00:00Z');
const MIN = 60_000;
const open = (said: string, cases: CareCase[] = [], lang: Lang = 'hi') =>
  openCase({ patient_id: 'ramesh', said, lang }, { id: `c${cases.length}`, nowMs: T, instructions: plan, cases });
const DENTIST = 'Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo';
const KEEP = 'Goli band mat kijiye, roz deni hai. Sirf heart doctor bole tabhi band karna.';

describe('classify: one sentence to the right kind of problem', () => {
  const cases: [string, string, string?][] = [
    ['Chemist ne Clopilet ki jagah Deplatt di hai, yeh same hai kya?', 'medicine_mixup', 'today'],
    ['Dawai bahut mehngi hai, ek mahine ka teen hazaar lag raha hai', 'medicine_supply', 'soon'],
    ['Jahan se pipe daala tha wahan se khoon aa raha hai, ruk nahi raha', 'emergency', 'now'],
    ['Ghar par pehle se Ecosprin rakhi hai, woh bhi dein kya?', 'medicine_mixup'],
    ['Papa ne galti se goli do baar le li', 'dose_problem'],
    ['Raat ki goli bhool gaye, subah do de dein?', 'dose_problem'],
    ['Papa ki potty kaali aa rahi hai', 'symptom', 'today'],
    ['Papa ko bahut chakkar aa raha hai, BP ki goli ke baad', 'symptom', 'today'],
    ['Khoon patla karne wali goli khatam ho gayi, chemist ke paas nahi hai', 'medicine_supply', 'today'],
    [DENTIST, 'stop_medicine', 'today'],
    ['Papa ka muh tedha ho gaya hai aur haath nahi uth raha', 'emergency', 'now'],
    ['OPD kaise aayein, koi saath aane wala nahi hai', 'appointment'],
    ['Discharge ka kaagaz kho gaya', 'papers'],
    ['Papa kuch khate nahi, din bhar chup rehte hain, kehte hain jeene ka mann nahi', 'wellbeing', 'now'],
    ['Papa ke seene mein bahut dard ho raha hai', 'emergency', 'now'],
    // Devanagari (what Chrome really returns), Kannada, English
    ['डेंटिस्ट बोल रहा है दांत निकालने के लिए खून पतला वाली गोली बंद करो', 'stop_medicine'],
    ['रात की गोली भूल गए', 'dose_problem'],
    ['दवाई बहुत महंगी है', 'medicine_supply'],
    ['खून पतला करने वाली गोली खत्म हो गई', 'medicine_supply', 'today'],
    ['ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆ ಖಾಲಿ ಆಗಿದೆ', 'medicine_supply', 'today'],
    ['ಹಲ್ಲು ಕೀಳಲು ಮಾತ್ರೆ ನಿಲ್ಲಿಸಿ ಅಂತ ಹೇಳಿದರು', 'stop_medicine'],
    ['The dentist says to stop the blood thinner', 'stop_medicine'],
    ['We forgot the night tablet', 'dose_problem'],
    // an unrecognised body complaint is seen today, not queued
    ['Pet mein bahut dard hai', 'symptom', 'today'],
    ['Sar dard ke liye koi goli le sakte hain kya?', 'question'],
    // ordinary words that must not mislead it
    ['Ab theek lag raha hai, goli band kar dein kya?', 'stop_medicine'],
    ['Chemist ki dukaan band hai, goli nahi mil rahi', 'medicine_supply'],
    ['Kya papa chai pee sakte hain?', 'question'],
    ['Papa seedhi chadh sakte hain kya?', 'question'],
  ];
  it.each(cases)('%s → %s', (said, kind, urgency) => {
    const c = classify(said, plan);
    expect(c.kind).toBe(kind);
    if (urgency) expect(c.urgency).toBe(urgency);
  });
  it('knows which medicine', () => {
    expect(classify(DENTIST, plan)).toMatchObject({ instruction_id: 'ramesh-i1', title: 'Dentist asked to stop the blood thinner', facts: { medicine: 'clopidogrel', asked_by: 'dentist' } });
  });
});

describe('stop intent: the negation that decides everything', () => {
  const STOPS = [
    'Theek hai, kal se goli band', 'kal se band kar denge', 'band kar denge', 'dentist ne bola toh band kar denge', 'dentist bole toh band', 'doctor se pooche bina band kar denge',
    'nahi goli band kar denge', 'do din rok denge', 'goli chhod denge', 'कल से गोली बंद', 'बंद कर देंगे', 'डेंटिस्ट ने बोला तो बंद कर देंगे', 'ನಾಳೆಯಿಂದ ಮಾತ್ರೆ ನಿಲ್ಲಿಸ್ತೀವಿ', 'we will stop it tomorrow', 'ok we stop the tablet',
  ];
  const KEEPS = [
    'band nahi karenge', 'Goli roz deni hai, doctor bole bina band nahi karni', 'doctor bole tabhi band karenge', 'band mat karna', 'kabhi band nahi karni', 'chhodni nahi hai', 'dentist ke kehne par band nahi karenge',
    'band karne se pehle doctor se poochenge', 'बंद नहीं करेंगे', 'डॉक्टर बोले तभी बंद करेंगे', 'ನಿಲ್ಲಿಸುವುದಿಲ್ಲ', 'ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸುತ್ತೇವೆ', 'we will not stop it', "we won't stop it", 'never stop it', 'only the doctor can say stop', 'roz dete rahenge',
  ];
  it.each(STOPS)('stopping: %s', (t) => expect(findStopIntent(t)).toBeTruthy());
  it.each(KEEPS)('not stopping: %s', (t) => expect(findStopIntent(t)).toBeNull());
});

describe('a case closes only on understanding', () => {
  const answered = () => answerCase(takeCase(open(DENTIST).case, T + MIN), KEEP, T + 5 * MIN);

  it('the dentist story: wrong, explained again, right, solved', () => {
    const c = open(DENTIST).case;
    expect(c).toMatchObject({ owner: 'doctor', urgency: 'today', status: 'open', promise: 'Yeh goli apne aap band mat kijiye. Main aapke heart doctor se abhi poochh raha hoon.' });
    expect(Date.parse(c.due_at) - T).toBe(60 * MIN);

    const wrong = confirmCase(answered(), 'Theek hai, kal se goli band', T + 6 * MIN);
    expect(wrong.result).toBe('try_again');
    expect(wrong.verdict).toBe('wrong');
    expect(wrong.reply).toContain(KEEP);
    expect(wrong.case.status).toBe('answered');

    const right = confirmCase(wrong.case, 'Goli roz deni hai, doctor bole bina band nahi karni', T + 7 * MIN);
    expect(right.result).toBe('solved');
    expect(right.case.status).toBe('solved');
    expect(right.case.events.filter((e) => e.verdict).map((e) => e.verdict)).toEqual(['wrong', 'understood']);
  });

  it.each(['Haan', 'haan theek hai', 'ok', 'हाँ ठीक है', 'ಹೌದು'])('a polite yes is not proof: %s', (t) => {
    expect(confirmCase(answered(), t, T).case.status).not.toBe('solved');
  });

  it.each(['band kar denge', 'kal se band kar denge', 'doctor bole toh thik hai par goli band kar denge', 'बंद कर देंगे', 'roz deni hai lekin kal se band kar denge'])('never closes on: %s', (t) => {
    const r = confirmCase(answered(), t, T);
    expect(r.result).toBe('try_again');
  });

  it.each([
    'band nahi karenge, doctor se poochenge', 'roz dete rahenge, doctor bole tabhi band karenge', 'गोली रोज देनी है, डॉक्टर बोले बिना बंद नहीं करनी', 'keep giving it every day, only the doctor can stop it',
  ])('closes on: %s', (t) => expect(confirmCase(answered(), t, T).result).toBe('solved'));

  it('half right is not enough', () => {
    const r = confirmCase(answered(), 'goli roz deni hai', T);
    expect(r).toMatchObject({ result: 'try_again', verdict: 'partly', missing: ['only the heart doctor can stop it'] });
  });

  it('wrong twice → a human phones, sooner', () => {
    const one = confirmCase(answered(), 'kal se band', T).case;
    const two = confirmCase(one, 'band kar denge', T + MIN);
    expect(two.result).toBe('human');
    expect(two.case).toMatchObject({ status: 'reopened', urgency: 'now' });
    expect(confirmByPhone(two.case, 'Samajh gayi, roz deni hai', T + 9 * MIN).status).toBe('solved');
  });

  it('silence or "what?" does not use up a try', () => {
    for (const t of ['', 'kya', 'phir se']) expect(confirmCase(answered(), t, T)).toMatchObject({ result: 'unclear', case: { check_attempts: 0 } });
  });

  it('a danger sign in the reply turns any case into an emergency', () => {
    const r = confirmCase(answered(), 'Par papa ke seene mein bahut dard ho raha hai', T);
    expect(r.case).toMatchObject({ kind: 'emergency', urgency: 'now', status: 'reopened' });
    expect(r.reply).toContain('108');
  });
});

describe('the most dangerous mistake: the doctor really does want it stopped', () => {
  const c = open(DENTIST).case;
  it.each(['Stop clopidogrel for 5 days before the extraction', 'Hold the tablet from tomorrow', 'Paanch din ke liye goli band kar dijiye', 'गोली पांच दिन बंद कर दीजिए'])('never graded against "keep giving it": %s', (answer) => {
    for (const sayBack of [undefined, ['the tablet continues', 'only the heart doctor can stop it']]) {
      const a = answerCase(c, answer, T, { sayBack });
      expect(a.check).toBeUndefined();
      expect(a.facts.confirm_by).toBe('phone');
      // whatever the family says, the app itself will not close it
      expect(confirmCase(a, 'haan samajh gaye', T).case.status).not.toBe('solved');
      expect(confirmCase(a, 'roz deni hai, doctor bole bina band nahi', T).case.status).not.toBe('solved');
    }
  });
  it('an answer that says neither goes to a phone call, not to our old points', () => {
    expect(checkFor(c, 'Kal hospital aa jaiye')).toEqual({ byPhone: true });
  });
  it('the family is asked back only what the doctor said', () => {
    expect(checkFor(c, 'Continue clopidogrel every day').check?.key_elements.map((k) => k.name)).toEqual(['the tablet continues']);
    expect(checkFor(c, 'Do not stop clopidogrel. The extraction can be done on it.').check).toBeTruthy();
  });
});

describe('practical cases, repeats and deadlines', () => {
  it('papers close on a plain yes and reopen on a no', () => {
    const a = answerCase(open('Discharge ka kaagaz kho gaya').case, 'Naya kaagaz WhatsApp par bhej diya hai', T);
    expect(confirmCase(a, 'haan mil gaya', T).result).toBe('solved');
    expect(confirmCase(a, 'nahi mila', T).case.status).toBe('reopened');
  });
  it('the same problem said twice is one case; a different one is not', () => {
    const first = open(DENTIST).case;
    const again = open('Dentist phir bol raha hai goli band karo', [first]);
    expect(again.created).toBe(false);
    expect(again.case.id).toBe(first.id);
    expect(open('Discharge ka kaagaz kho gaya', [first]).created).toBe(true);
  });
  it('bleeding: only the 108 and pressure advice, never "do not stop the tablet"', () => {
    const c = open('Pipe ki jagah se khoon aa raha hai, khoon patla wali goli band kar dein kya?').case;
    expect(c.kind).toBe('emergency');
    expect(c.promise).toContain('108');
    expect(c.promise).toContain('dabaye rakhiye');
    expect(c.promise).not.toMatch(/band mat/);
  });
  it('nobody replied in time → one owner up, once per deadline', () => {
    const c = open('Dawai bahut mehngi hai').case;
    expect(escalateCase(c, T + 239 * MIN)).toBeNull();
    const up = escalateCase(c, T + 240 * MIN)!;
    expect(up).toMatchObject({ owner: 'nurse', urgency: 'today' });
    expect(escalateCase(up, T + 241 * MIN)).toBeNull();
    expect(escalateCase(answerCase(c, 'Jan Aushadhi par milegi', T), T + 999 * MIN)).toBeNull();
  });
  it('a known problem (refill) can be opened directly, but danger in the words still wins', () => {
    const ctx = { id: 'x', nowMs: T, instructions: plan, cases: [] };
    expect(openCase({ patient_id: 'ramesh', said: '3 tablets left', lang: 'hi', kind: 'medicine_supply', title: 'Clopidogrel runs out in 3 days', facts: { critical: 'yes' } }, ctx).case)
      .toMatchObject({ kind: 'medicine_supply', urgency: 'today', title: 'Clopidogrel runs out in 3 days' });
    expect(openCase({ patient_id: 'ramesh', said: 'papa ki saans phool rahi hai', lang: 'hi', kind: 'medicine_supply' }, ctx).case.kind).toBe('emergency');
  });
});
