import { describe, expect, it } from 'vitest';
import { analyzeRedFlag, detectRedFlag, gradeRule, isOutOfPlanQuestion, normalize, parseAiVerdict, stricter } from './ruleGrader';
import { combineGrades } from './grade';
import { buildInstructions } from './seed';

const plan = buildInstructions('ramesh');
const i1 = plan.find((i) => i.id === 'ramesh-i1')!;
const byKey = (k: string) => plan.find((i) => i.id === `ramesh-${k}`)!;

describe('normalize', () => {
  it('lowercases, strips punctuation (incl. danda), collapses spaces', () => {
    expect(normalize('  Roz,  NASHTE ke baad!!  ')).toBe('roz nashte ke baad');
    expect(normalize('रोज़ नाश्ते के बाद।')).toBe('रोज नाश्ते के बाद');
  });
  it('maps Devanagari / Kannada digits to ASCII and unifies chandrabindu', () => {
    expect(normalize('१२ महीने')).toBe('12 महीने');
    expect(normalize('೧೦೮')).toBe('108');
    expect(normalize('साँस')).toBe(normalize('सांस'));
  });
});

describe('rule grader — instruction 1 (Clopidogrel), Roman', () => {
  it('understood: full answer', () => {
    expect(gradeRule(i1, 'Roz nashte ke baad, ek saal, doctor bole tabhi band').verdict).toBe('understood');
  });
  it('understood: 12 mahine + "dard na ho tab bhi"', () => {
    expect(gradeRule(i1, 'Roz nashte ke baad, 12 mahine, dard na ho tab bhi; doctor bolein tabhi band').verdict).toBe('understood');
  });
  it('partly: missing duration and stop rule', () => {
    const r = gradeRule(i1, 'Subah nashte ke baad ek goli');
    expect(r.verdict).toBe('partly');
    expect(r.missing).toEqual(['duration (12 months)', 'stop rule (only when doctor says)']);
  });
  it('wrong: danger phrase', () => {
    const r = gradeRule(i1, 'Jab tak chest pain hai, tab tak');
    expect(r.verdict).toBe('wrong');
    expect(r.danger).toBe('jab tak chest pain');
  });
  it('wrong: "Pata nahi"', () => {
    expect(gradeRule(i1, 'Pata nahi').verdict).toBe('wrong');
  });
  it('wrong: empty transcript', () => {
    expect(gradeRule(i1, '').verdict).toBe('wrong');
    expect(gradeRule(i1, '   ').verdict).toBe('wrong');
  });
  it('danger phrase wins even when every element is present', () => {
    expect(gradeRule(i1, 'nashte ke baad ek saal doctor, par theek lage toh band').verdict).toBe('wrong');
  });
});

describe('rule grader — instruction 1, Devanagari (what Chrome hi-IN returns)', () => {
  it('understood', () => {
    expect(gradeRule(i1, 'रोज़ नाश्ते के बाद, एक साल, डॉक्टर बोले तभी बंद').verdict).toBe('understood');
  });
  it('understood: 12 महीने / बारह महीने', () => {
    expect(gradeRule(i1, 'रोज़ नाश्ते के बाद, 12 महीने, दर्द ना हो तब भी; डॉक्टर बोलें तभी बंद').verdict).toBe('understood');
    expect(gradeRule(i1, 'रोज़ नाश्ते के बाद बारह महीने, डॉक्टर बोलें तभी बंद').verdict).toBe('understood');
    expect(gradeRule(i1, 'रोज़ नाश्ते के बाद १२ महीने, डॉक्टर बोलें तभी बंद').verdict).toBe('understood');
  });
  it('partly', () => {
    const r = gradeRule(i1, 'सुबह नाश्ते के बाद एक गोली');
    expect(r.verdict).toBe('partly');
    expect(r.missing).toHaveLength(2);
  });
  it('wrong: danger phrase', () => {
    expect(gradeRule(i1, 'जब तक चेस्ट पेन है, तब तक').verdict).toBe('wrong');
  });
  it('wrong: पता नहीं', () => {
    expect(gradeRule(i1, 'पता नहीं').verdict).toBe('wrong');
  });
});

describe('rule grader — code-mixed, Kannada and English', () => {
  it('code-mixed Roman + Devanagari', () => {
    expect(gradeRule(i1, 'breakfast ke baad, one year, डॉक्टर बोले तो बंद').verdict).toBe('understood');
  });
  it('Kannada script (kn-IN output)', () => {
    expect(gradeRule(i1, 'ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ ಒಂದು ವರ್ಷ, ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸುತ್ತೇವೆ').verdict).toBe('understood');
  });
  it('English', () => {
    expect(gradeRule(i1, 'After breakfast every day for twelve months, stop only if the doctor says').verdict).toBe('understood');
  });
  it('emergency instruction accepts "108" spoken as words', () => {
    expect(gradeRule(byKey('i5'), 'सीने में दर्द हो तो एक सौ आठ पर फोन करेंगे').verdict).toBe('understood');
    expect(gradeRule(byKey('i5'), 'dard ho toh ghar par rukenge, kal subah aayenge').verdict).toBe('wrong');
  });
  it('metoprolol "only once" is a danger phrase', () => {
    expect(gradeRule(byKey('i4'), 'subah aur raat').verdict).toBe('understood');
    expect(gradeRule(byKey('i4'), 'sirf ek baar subah').verdict).toBe('wrong');
  });
});

describe('day-3 red flags', () => {
  it('fires on breathlessness in Roman and Devanagari', () => {
    expect(detectRedFlag('Papa ki saans phool rahi hai')).toBeTruthy();
    expect(detectRedFlag('पापा की सांस फूल रही है')).toBeTruthy();
    expect(detectRedFlag('पापा की साँस फूल रही है')).toBeTruthy();
  });
  it('fires on chest pain / fainting / sweating / swelling', () => {
    expect(detectRedFlag('seene mein dard ho raha hai')).toBeTruthy();
    expect(detectRedFlag('सीने में दर्द')).toBeTruthy();
    expect(detectRedFlag('wo behosh ho gaye')).toBeTruthy();
    expect(detectRedFlag('bahut pasina aa raha hai')).toBeTruthy();
    expect(detectRedFlag('pairon mein soojan hai')).toBeTruthy();
    expect(detectRedFlag('ಎದೆ ನೋವು ಇದೆ')).toBeTruthy();
  });
  it('does not fire on a normal answer', () => {
    expect(detectRedFlag('Roz nashte ke baad, ek saal, doctor bole tabhi band')).toBeNull();
    expect(detectRedFlag('meri saas ne goli di')).toBeNull(); // saas = mother-in-law
    expect(detectRedFlag('')).toBeNull();
  });
  it('safely ignores explicitly negated red-flag symptoms (Roman, Devanagari, Kannada, English)', () => {
    expect(detectRedFlag('Nahi, saans bilkul theek hai, koi soojan nahi hai')).toBeNull();
    expect(detectRedFlag('Seene mein koi dard nahi hai')).toBeNull();
    expect(detectRedFlag('सीने में कोई दर्द नहीं है, सांस भी ठीक है')).toBeNull();
    expect(detectRedFlag('No chest pain, no breathlessness, no swelling')).toBeNull();
    expect(detectRedFlag('No chest pain or swelling')).toBeNull();
    expect(detectRedFlag('Saans aur soojan dono nahi hai')).toBeNull();
    expect(detectRedFlag('Na seene mein dard hai na saans phool rahi hai')).toBeNull();
    expect(detectRedFlag('ಎದೆ ನೋವು ಇಲ್ಲ, ಉಸಿರಾಟದ ತೊಂದರೆ ಇಲ್ಲ, ಕಾಲು ಊತ ಇಲ್ಲ')).toBeNull();
    expect(analyzeRedFlag('No chest pain, no swelling').negated.length).toBe(2);
  });
  it('still triggers on mixed, uncertain, or double-negative red flags', () => {
    expect(detectRedFlag('Chest pain nahi hai par saans phool rahi hai')).toBeTruthy();
    expect(detectRedFlag('Chest pain nahi hai aur saans phool rahi hai')).toBeTruthy();
    expect(detectRedFlag('Nahi, saans phool rahi hai')).toBeTruthy();
    expect(detectRedFlag('Nahi saans phool rahi hai')).toBeTruthy();
    expect(detectRedFlag('No, papa has chest pain')).toBeTruthy();
    expect(detectRedFlag('No papa has chest pain')).toBeTruthy();
    expect(detectRedFlag('Saans phoolna band nahi ho raha hai')).toBeTruthy();
    expect(detectRedFlag('Seene mein dard theek nahi ho raha')).toBeTruthy();
    expect(detectRedFlag('Shayad thoda chest pain hai')).toBeTruthy();
    expect(detectRedFlag('Seene mein dard hai aur dawai nahi hai')).toBeTruthy();
    expect(detectRedFlag('Seene mein dard hai na')).toBeTruthy();
  });
});

describe('out-of-plan questions', () => {
  it('detects a question that matches no key element', () => {
    expect(isOutOfPlanQuestion(i1, 'Kya papa chai pee sakte hain?')).toBe(true);
    expect(isOutOfPlanQuestion(i1, 'क्या पापा चाय पी सकते हैं')).toBe(true);
    expect(isOutOfPlanQuestion(i1, 'Can I give him paracetamol?')).toBe(true);
  });
  it('is not triggered by real answers', () => {
    expect(isOutOfPlanQuestion(i1, 'Kya bolun, nashte ke baad')).toBe(false);
    expect(isOutOfPlanQuestion(i1, 'Pata nahi')).toBe(false);
  });
});

describe('verdict merge — stricter wins', () => {
  it('orders wrong > partly > understood', () => {
    expect(stricter('understood', 'partly')).toBe('partly');
    expect(stricter('partly', 'understood')).toBe('partly');
    expect(stricter('understood', 'wrong')).toBe('wrong');
    expect(stricter('wrong', 'partly')).toBe('wrong');
    expect(stricter('understood', 'understood')).toBe('understood');
  });
  it('AI cannot upgrade a rule "wrong" (danger phrase)', () => {
    const rule = gradeRule(i1, 'Jab tak chest pain hai, tab tak');
    const g = combineGrades(rule, { verdict: 'understood', missing: '', confidence: 0.99, forced: false, note: '' }, 'on');
    expect(g.verdict).toBe('wrong');
  });
  it('AI can downgrade a rule "understood"', () => {
    const rule = gradeRule(i1, 'Roz nashte ke baad, ek saal, doctor bole tabhi band');
    const g = combineGrades(rule, { verdict: 'partly', missing: 'duration', confidence: 0.9, forced: false, note: '' }, 'on');
    expect(g.verdict).toBe('partly');
  });
  it('AI unavailable → rule verdict alone', () => {
    const rule = gradeRule(i1, 'Roz nashte ke baad, ek saal, doctor bole tabhi band');
    expect(combineGrades(rule, null, 'unavailable').verdict).toBe('understood');
  });
});

describe('AI reply parsing', () => {
  it('parses valid JSON (incl. code fences)', () => {
    expect(parseAiVerdict('{"verdict":"understood","missing":"","confidence":0.92}').verdict).toBe('understood');
    expect(parseAiVerdict('```json\n{"verdict":"partly","missing":"duration","confidence":0.8}\n```').verdict).toBe('partly');
  });
  it('invalid JSON → wrong', () => {
    const r = parseAiVerdict('Sure! The caregiver understood.');
    expect(r.verdict).toBe('wrong');
    expect(r.forced).toBe(true);
    expect(parseAiVerdict('{"verdict":"understood", confidence: }').verdict).toBe('wrong');
    expect(parseAiVerdict('').verdict).toBe('wrong');
  });
  it('confidence 0.6 → wrong', () => {
    const r = parseAiVerdict('{"verdict":"understood","missing":"","confidence":0.6}');
    expect(r.verdict).toBe('wrong');
    expect(r.forced).toBe(true);
  });
  it('unknown verdict or missing confidence → wrong', () => {
    expect(parseAiVerdict('{"verdict":"yes","confidence":0.9}').verdict).toBe('wrong');
    expect(parseAiVerdict('{"verdict":"understood"}').verdict).toBe('wrong');
  });
});
