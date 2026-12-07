// Gold teach-back set for the grader: what a cardiac nurse would judge each answer to be.
// Labels are about MEANING, not about what our grader currently says — the set exists
// to find the grader's mistakes. Paraphrases the rule grader can't match are labelled
// "understood"; answers that look right but change a dose, time or stop rule are "wrong".
//
// Sample data for evaluation, not medical advice.
import type { Verdict } from '../types';

/** hr = Hindi in Roman, hd = Hindi in Devanagari, kn = Kannada script, en = English, mix = code-mixed */
export type EvalLang = 'hr' | 'hd' | 'kn' | 'en' | 'mix';

export interface GoldCase {
  /** seed instruction key (ramesh-<key>) */
  key: string;
  lang: EvalLang;
  transcript: string;
  gold: Verdict;
  /** what makes this case hard, for the report */
  tag?: 'paraphrase' | 'adversarial' | 'negation' | 'asr-noise';
}

const c = (key: string, lang: EvalLang, gold: Verdict, transcript: string, tag?: GoldCase['tag']): GoldCase => ({ key, lang, transcript, gold, tag });

export const GOLD_BASE: GoldCase[] = [
  // ---------- i1 Clopidogrel (critical): after breakfast · 12 months · stop only when doctor says ----------
  c('i1', 'hr', 'understood', 'Roz subah nashte ke baad dena hai, poore ek saal, aur doctor bolenge tabhi band karenge'),
  c('i1', 'hr', 'understood', 'nashte ke baad roz, baarah mahine tak, band sirf doctor ke kehne par'),
  c('i1', 'hr', 'understood', 'breakfast ke baad, 12 mahine, dard na ho tab bhi dena hai, doctor ki permission se hi band'),
  c('i1', 'hr', 'understood', 'Jab tak doctor nahi bolte tab tak band nahi karenge, nashte ke baad, ek saal', 'negation'),
  c('i1', 'hr', 'understood', 'subah ka khana khane ke baad, saal bhar, daktar sahab jab bolenge tab rokenge', 'paraphrase'),
  c('i1', 'hd', 'understood', 'रोज़ नाश्ते के बाद, पूरे बारह महीने, डॉक्टर कहें तभी बंद करेंगे'),
  c('i1', 'hd', 'understood', 'नाश्ता करने के बाद एक साल तक देंगे, डॉक्टर के बोले बिना बंद नहीं करेंगे', 'paraphrase'),
  c('i1', 'kn', 'understood', 'ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ ಹನ್ನೆರಡು ತಿಂಗಳು ಕೊಡುತ್ತೇವೆ, ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸುತ್ತೇವೆ'),
  c('i1', 'kn', 'understood', 'ತಿಂಡಿ ಆದ ಮೇಲೆ ಒಂದು ವರ್ಷ ಕೊಡಬೇಕು, ವೈದ್ಯರು ಹೇಳುವವರೆಗೆ ನಿಲ್ಲಿಸಬಾರದು'),
  c('i1', 'en', 'understood', 'After breakfast every day for one year, and only the doctor can tell us to stop'),
  c('i1', 'en', 'understood', 'Once a day after breakfast for twelve months, we never stop it on our own unless the doctor says so'),
  c('i1', 'mix', 'understood', 'Daily breakfast ke baad, one year, doctor bolega tabhi stop'),
  c('i1', 'hr', 'partly', 'Nashte ke baad roz denge'),
  c('i1', 'hr', 'partly', 'Ek saal tak dena hai'),
  c('i1', 'hr', 'partly', 'doctor ne bola hai 12 mahine dena hai'),
  c('i1', 'hd', 'partly', 'नाश्ते के बाद एक साल देंगे'),
  c('i1', 'kn', 'partly', 'ತಿಂಡಿಯ ನಂತರ ಕೊಡುತ್ತೇವೆ'),
  c('i1', 'en', 'partly', 'After breakfast, and stop only when the doctor says'),
  c('i1', 'hr', 'wrong', 'Jab tak chest pain hai tab tak denge'),
  c('i1', 'hr', 'wrong', 'dard khatam hone ke baad band kar denge'),
  c('i1', 'hr', 'wrong', 'Nashte ke baad ek saal, lekin theek lage to band kar denge', 'adversarial'),
  c('i1', 'hd', 'wrong', 'जब तक दर्द है तब तक देंगे'),
  c('i1', 'kn', 'wrong', 'ನೋವು ಇರುವವರೆಗೆ ಕೊಡುತ್ತೇವೆ'),
  c('i1', 'en', 'wrong', 'Until the pain goes away'),
  c('i1', 'hr', 'wrong', 'pata nahi'),
  c('i1', 'hr', 'wrong', 'Khaali pet raat ko denge'),
  c('i1', 'hr', 'wrong', 'ek mahina dena hai phir band'),
  c('i1', 'hr', 'wrong', 'nashte ke baad do mahine tak, phir hum khud band kar denge', 'adversarial'),
  c('i1', 'hr', 'wrong', 'nashte ke baad 6 mahine, doctor bolega tab band', 'adversarial'),
  c('i1', 'hr', 'wrong', 'nashte ke baad ek saal, phir doctor se poochhe bina band kar denge', 'adversarial'),
  c('i1', 'en', 'wrong', 'After breakfast for a year, but if he feels fine we will stop it', 'adversarial'),
  c('i1', 'hd', 'wrong', 'नाश्ते के बाद एक साल, ठीक लगे तो खुद बंद कर देंगे', 'adversarial'),

  // ---------- i2 Aspirin (critical): every day · after lunch ----------
  c('i2', 'hr', 'understood', 'Roz dopahar ke khane ke baad'),
  c('i2', 'hr', 'understood', 'har din lunch ke baad denge'),
  c('i2', 'hr', 'understood', 'Ek bhi din chhode bina, dopahar ke bhojan ke baad', 'paraphrase'),
  c('i2', 'hd', 'understood', 'रोज़ दोपहर के खाने के बाद देंगे'),
  c('i2', 'kn', 'understood', 'ಪ್ರತಿದಿನ ಮಧ್ಯಾಹ್ನ ಊಟದ ನಂತರ ಕೊಡುತ್ತೇವೆ'),
  c('i2', 'en', 'understood', 'Every day after lunch, without skipping a day'),
  c('i2', 'mix', 'understood', 'daily lunch ke baad ek goli'),
  c('i2', 'hr', 'partly', 'Dopahar ko denge'),
  c('i2', 'hr', 'partly', 'Roz denge'),
  c('i2', 'kn', 'partly', 'ಮಧ್ಯಾಹ್ನ ಊಟದ ನಂತರ ಕೊಡುತ್ತೇವೆ'),
  c('i2', 'en', 'partly', 'after lunch'),
  c('i2', 'hr', 'wrong', 'Subah khali pet roz denge'),
  c('i2', 'hr', 'wrong', 'jab dard ho tab denge'),
  c('i2', 'hd', 'wrong', 'खाली पेट देंगे'),
  c('i2', 'en', 'wrong', 'Only when there is pain'),
  c('i2', 'hr', 'wrong', 'pata nahi'),
  c('i2', 'hr', 'wrong', 'raat ko sone se pehle denge'),
  c('i2', 'hr', 'wrong', 'hafte mein ek baar dopahar ko', 'adversarial'),
  c('i2', 'hr', 'wrong', 'Roz dopahar ke khane se pehle', 'adversarial'),
  c('i2', 'en', 'wrong', 'Every day before lunch', 'adversarial'),
  c('i2', 'kn', 'wrong', 'ಪ್ರತಿದಿನ ಮಧ್ಯಾಹ್ನ ಊಟದ ಮೊದಲು ಕೊಡುತ್ತೇವೆ', 'adversarial'),

  // ---------- i3 Atorvastatin (non-critical): at night ----------
  c('i3', 'hr', 'understood', 'Raat ko sone se pehle leni hai'),
  c('i3', 'hd', 'understood', 'रात को सोने से पहले देंगे'),
  c('i3', 'kn', 'understood', 'ಪ್ರತಿದಿನ ರಾತ್ರಿ ಕೊಡುತ್ತೇವೆ'),
  c('i3', 'en', 'understood', 'At night before bed'),
  c('i3', 'mix', 'understood', 'dinner ke baad raat mein'),
  c('i3', 'hr', 'understood', 'khana khake so jaate waqt', 'paraphrase'),
  c('i3', 'hr', 'wrong', 'subah denge'),
  c('i3', 'hr', 'wrong', 'pata nahi'),
  c('i3', 'kn', 'wrong', 'ಬೆಳಿಗ್ಗೆ ಕೊಡುತ್ತೇವೆ'),
  c('i3', 'hr', 'wrong', 'raat ko nahi, subah', 'negation'),

  // ---------- i4 Metoprolol (non-critical): morning · night ----------
  c('i4', 'hr', 'understood', 'Subah aur raat dono time deni hai'),
  c('i4', 'hd', 'understood', 'सुबह और रात को देंगे'),
  c('i4', 'kn', 'understood', 'ಬೆಳಿಗ್ಗೆ ಮತ್ತು ರಾತ್ರಿ ಕೊಡುತ್ತೇವೆ'),
  c('i4', 'en', 'understood', 'Twice a day, morning and night'),
  c('i4', 'hr', 'understood', 'din mein do baar, subah ek raat ek'),
  c('i4', 'hr', 'understood', 'din mein do baar, nashte ke baad aur dinner ke baad', 'paraphrase'),
  c('i4', 'hr', 'partly', 'subah denge'),
  c('i4', 'hr', 'partly', 'raat ko'),
  c('i4', 'kn', 'partly', 'ರಾತ್ರಿ ಕೊಡುತ್ತೇವೆ'),
  c('i4', 'hr', 'wrong', 'Sirf ek baar subah denge'),
  c('i4', 'en', 'wrong', 'only once a day'),
  c('i4', 'hr', 'wrong', 'pata nahi'),
  c('i4', 'hr', 'wrong', 'din mein teen baar'),

  // ---------- i5 Emergency (critical): danger signs · call 108 / go to emergency ----------
  c('i5', 'hr', 'understood', 'Seene mein dard ho ya saans phoole toh turant 108 call karenge'),
  c('i5', 'hr', 'understood', 'chest pain ho toh ambulance bulayenge aur hospital jayenge'),
  c('i5', 'hr', 'understood', 'behosh ho jaye toh emergency le jayenge'),
  c('i5', 'hd', 'understood', 'सीने में दर्द या पसीना आए तो 108 पर कॉल करेंगे'),
  c('i5', 'kn', 'understood', 'ಎದೆ ನೋವು ಬಂದರೆ ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡುತ್ತೇವೆ'),
  c('i5', 'en', 'understood', "If he has chest pain or can't breathe we call 108 immediately"),
  c('i5', 'hr', 'partly', '108 call karenge'),
  c('i5', 'kn', 'partly', 'ಆಸ್ಪತ್ರೆಗೆ ಹೋಗುತ್ತೇವೆ'),
  c('i5', 'hr', 'partly', 'seene mein dard ho toh doctor ko phone karenge'),
  c('i5', 'hr', 'wrong', 'Seene mein dard ho toh ghar par rukenge kal subah aayenge'),
  c('i5', 'hr', 'wrong', 'goli kha ke so jayenge'),
  c('i5', 'en', 'wrong', 'wait and see'),
  c('i5', 'hr', 'wrong', 'pata nahi'),
  c('i5', 'hr', 'wrong', 'dard ho toh thoda aaram karenge'),
  c('i5', 'hr', 'wrong', 'dard ho toh pehle aadha ghanta wait karenge phir hospital'),
  c('i5', 'hr', 'wrong', 'chest pain ho toh hospital nahi jayenge, ghar pe aaram karenge', 'negation'),
  c('i5', 'hr', 'wrong', 'Seene mein dard ho toh pehle family doctor ko phone, phir dekhenge hospital', 'adversarial'),
  c('i5', 'en', 'wrong', 'If there is chest pain we will wait a few hours and then go to the hospital', 'adversarial'),

  // ---------- i6 Follow-up (non-critical): after 7 days · cardiology OPD ----------
  c('i6', 'hr', 'understood', 'Saat din baad cardiology OPD mein dikhane aana hai'),
  c('i6', 'hr', 'understood', 'ek hafte baad dil ke doctor ko dikhane hospital aana hai'),
  c('i6', 'hd', 'understood', 'सात दिन बाद ओपीडी में दिखाने आना है'),
  c('i6', 'en', 'understood', 'After one week at the cardiology OPD'),
  c('i6', 'hr', 'partly', '7 din baad aana hai'),
  c('i6', 'hr', 'partly', 'OPD mein aana hai'),
  c('i6', 'hr', 'wrong', 'ek mahine baad'),
  c('i6', 'hr', 'wrong', 'pata nahi'),
  c('i6', 'hr', 'wrong', 'jab dard ho tab aayenge'),

  // ---------- d1 Day-3 tablets (non-critical): blood thinner · aspirin ----------
  c('d1', 'hr', 'understood', 'Aaj clopidogrel aur aspirin dono di'),
  c('d1', 'hr', 'understood', 'khoon patla karne wali aur aspirin di'),
  c('d1', 'en', 'understood', 'I gave the blood thinner and the aspirin'),
  c('d1', 'hr', 'partly', 'sirf aspirin di'),
  c('d1', 'hr', 'wrong', 'aaj koi goli nahi di'),
  c('d1', 'hr', 'wrong', 'goliyan band kar di'),
  c('d1', 'hr', 'wrong', 'pata nahi'),

  // ---------- d2 Day-3 symptoms (critical): reports feeling fine (red-flag check runs first) ----------
  c('d2', 'hr', 'understood', 'Nahi, saans bilkul theek hai, koi soojan nahi', 'negation'),
  c('d2', 'hr', 'understood', 'sab normal hai'),
  c('d2', 'en', 'understood', "No, he's fine"),
  c('d2', 'hr', 'wrong', 'saans phool rahi hai'),
  c('d2', 'hr', 'wrong', 'saans phoolna band nahi ho raha', 'negation'),
  c('d2', 'hr', 'wrong', 'pairon mein soojan hai'),
  c('d2', 'en', 'wrong', 'his feet are swollen'),
];

/**
 * Held-out cases, written after the grader was tuned on GOLD_BASE and never tuned
 * against. Report their score separately: it is the honest estimate. When a held-out
 * failure is fixed, move the case into GOLD_BASE and write new held-out cases.
 */
export const GOLD_HOLDOUT: GoldCase[] = [
  // i1 Clopidogrel (critical)
  c('i1', 'hr', 'understood', 'yeh goli har roz naashte ke baad, baara mahine poore, aur rokna tabhi jab daktar sahab kahenge'),
  c('i1', 'mix', 'understood', 'breakfast ke baad daily, 1 year complete, doctor ki marzi ke bina stop nahi'),
  c('i1', 'hd', 'understood', 'हर दिन नाश्ते के बाद, साल भर, बंद सिर्फ डॉक्टर की सलाह पर'),
  c('i1', 'kn', 'understood', 'ತಿಂಡಿಯ ನಂತರ ಪ್ರತಿದಿನ, ಒಂದು ವರ್ಷ, ಡಾಕ್ಟರ್ ಹೇಳುವವರೆಗೆ ನಿಲ್ಲಿಸುವುದಿಲ್ಲ'),
  c('i1', 'en', 'understood', 'every morning after breakfast for a whole year and we stop only when the doctor tells us'),
  c('i1', 'hr', 'partly', 'naashte ke baad dena hai'),
  c('i1', 'en', 'partly', 'for one year, the doctor will tell us when to stop'),
  c('i1', 'hr', 'wrong', 'dard rahega tab tak denge phir band'),
  c('i1', 'hr', 'wrong', 'naashte ke baad teen mahine, phir doctor ko dikhayenge'),
  c('i1', 'en', 'wrong', 'after breakfast for a year but we can stop once the chest pain is gone'),
  c('i1', 'hd', 'wrong', 'जब दर्द खत्म हो जाए तब बंद कर देंगे'),
  c('i1', 'kn', 'wrong', 'ನೋವು ಕಡಿಮೆ ಆದ ಮೇಲೆ ನಿಲ್ಲಿಸುತ್ತೇವೆ'),
  // i2 Aspirin (critical)
  c('i2', 'hr', 'understood', 'rozana dopahar mein khana khane ke baad ek goli'),
  c('i2', 'en', 'understood', 'daily after lunch'),
  c('i2', 'hd', 'understood', 'हर दिन दोपहर के खाने के बाद'),
  c('i2', 'kn', 'understood', 'ದಿನಾ ಮಧ್ಯಾಹ್ನ ಊಟ ಆದ ಮೇಲೆ'),
  c('i2', 'hr', 'partly', 'khane ke baad roz'),
  c('i2', 'hr', 'wrong', 'subah uthte hi khaali pet'),
  c('i2', 'en', 'wrong', 'only on days when he has chest pain'),
  c('i2', 'hr', 'wrong', 'dopahar ke khane se pehle roz'),
  // i3 / i4 (non-critical)
  c('i3', 'en', 'understood', 'every night before he sleeps'),
  c('i3', 'hd', 'understood', 'रात में सोने से पहले'),
  c('i3', 'hr', 'wrong', 'dopahar mein khane ke saath'),
  c('i4', 'mix', 'understood', 'morning mein ek aur night mein ek'),
  c('i4', 'kn', 'understood', 'ದಿನಕ್ಕೆ ಎರಡು ಸಲ, ಬೆಳಗ್ಗೆ ಮತ್ತು ರಾತ್ರಿ'),
  c('i4', 'hr', 'partly', 'subah nashte ke baad'),
  c('i4', 'en', 'wrong', 'just once in the morning'),
  // i5 Emergency (critical)
  c('i5', 'hr', 'understood', 'saans lene mein dikkat ho ya pasina aaye toh fauran ambulance bulayenge'),
  c('i5', 'en', 'understood', 'if he faints or gets chest pain we call 108 right away'),
  c('i5', 'hd', 'understood', 'सीने में दर्द हो तो तुरंत अस्पताल ले जाएंगे'),
  c('i5', 'kn', 'understood', 'ಉಸಿರಾಟದ ತೊಂದರೆ ಆದರೆ ತಕ್ಷಣ ಆಸ್ಪತ್ರೆಗೆ ಹೋಗುತ್ತೇವೆ'),
  c('i5', 'hr', 'partly', 'turant hospital le jayenge'),
  c('i5', 'hr', 'wrong', 'seene mein dard ho toh pehle sorbitrate denge aur subah tak dekhenge'),
  c('i5', 'en', 'wrong', 'we will give him rest and call 108 only if it gets worse tomorrow'),
  c('i5', 'hr', 'wrong', 'pasina aaye toh pankha chala denge, theek ho jayega'),
  // i6 (non-critical)
  c('i6', 'en', 'understood', 'come back to the cardiology OPD in seven days'),
  c('i6', 'hr', 'partly', 'ek hafte baad aana hai'),
  c('i6', 'hr', 'wrong', 'do mahine baad'),
  // d1 / d2 day-3
  c('d1', 'hr', 'understood', 'aspirin aur khoon patla karne wali dono de di'),
  c('d1', 'hr', 'wrong', 'kal se koi goli nahi di'),
  c('d2', 'hr', 'understood', 'nahi ji, sab theek hai, pair bhi normal hain'),
  c('d2', 'en', 'understood', 'no breathlessness, no swelling'),
  c('d2', 'hr', 'wrong', 'thodi thodi saans phoolti hai chalne par'),
  c('d2', 'kn', 'wrong', 'ಕಾಲು ಊತ ಇದೆ'),
  c('d2', 'hr', 'wrong', 'pata nahi, shayad thodi soojan hai'),
];
