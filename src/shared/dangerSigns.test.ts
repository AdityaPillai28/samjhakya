import { describe, expect, it } from 'vitest';
import { detectRedFlag, detectUrgentSymptom, isSiteBleeding } from './ruleGrader';

// Real sentences families say in the first week home. Each of these was missed before 12 Dec 2026.
const EMERGENCY = [
  // chest pain in everyday word order
  'Papa ke seene mein bahut dard ho raha hai',
  'seene mein subah se thoda thoda dard hai',
  'dard ho raha hai seene mein',
  'chhaati mein bahut tez dard hai',
  'पापा के सीने में बहुत दर्द हो रहा है',
  'ಅಪ್ಪನ ಎದೆಯಲ್ಲಿ ತುಂಬಾ ನೋವು ಇದೆ',
  'he has a lot of pain in his chest',
  // breathlessness the way speech recognition often spells it
  'papa ko saas lene mein dikkat ho rahi hai',
  'dam ghut raha hai',
  'papa saans nahi le pa rahe',
  'पापा सांस नहीं ले पा रहे',
  'saans nahi aa rahi',
  'he is having trouble breathing',
  'ಉಸಿರಾಡಲು ಕಷ್ಟ ಆಗ್ತಿದೆ',
  'seena jakad gaya hai',
  // bleeding at the puncture site, heavy, or not stopping
  'Jahan se pipe daala tha wahan se khoon aa raha hai, ruk nahi raha',
  'kalai se khoon nikal raha hai',
  'khoon ruk nahi raha',
  'khoon nahi ruk raha hai',
  'bahut khoon beh raha hai',
  'khoon ki ulti hui',
  'taanke se khoon ris raha hai',
  'जहाँ से पाइप डाला था वहाँ से खून आ रहा है',
  'ರಕ್ತ ನಿಲ್ಲುತ್ತಿಲ್ಲ',
  'the wound is bleeding and it is not stopping',
  // stroke
  'Papa ka muh tedha ho gaya hai aur haath nahi uth raha',
  'ek haath sunn ho gaya hai aur bol nahi pa rahe',
  'zubaan ladkhada rahi hai',
  'right haath mein jaan nahi hai',
  'unka daaya haath kaam nahi kar raha',
  'पापा का मुँह टेढ़ा हो गया है',
  'ಬಾಯಿ ಸೊಟ್ಟಾಗಿದೆ',
  'his face is drooping',
  'he cannot lift his arm',
  // not waking
  'papa uth nahi rahe, hosh mein nahi hain',
];

const TODAY = [
  'Papa ki potty kaali aa rahi hai',
  'kaale rang ki latrine ho rahi hai',
  'पापा की पॉटी काली आ रही है',
  'his stool is black',
  'Papa ko bahut chakkar aa raha hai',
  'Papa ko bahut chakkar aa raha hai, BP ki goli ke baad',
  'पापा को चक्कर आ रहे हैं',
  'ಅಪ್ಪನಿಗೆ ತಲೆ ಸುತ್ತುತ್ತಿದೆ',
  'masoodon se khoon aata hai',
  'peshab mein khoon aa raha hai',
  'do din se ulti ho rahi hai',
  'aankhon ke aage andhera aa raha hai',
  'chhaati mein jalan ho rahi hai',
];

const NOT_DANGER = [
  'khoon patla karne wali goli de di',
  'khoon patla karne wali goli band nahi karni',
  'Khoon patla karne wali goli khatam ho gayi, chemist ke paas nahi hai',
  'Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo',
  'खून पतला करने वाली गोली दे दी',
  'khoon ki jaanch kab hai',
  'blood thinner is finished',
  'blood pressure is normal',
  'blood test kab karana hai',
  'haath dho ke goli di',
  'haath nahi dhoya',
  'seene mein dard nahi hai',
  'seene mein bilkul dard nahi hai',
  'seene mein dard na ho tab bhi goli deni hai',
  'potty normal hai',
  'potty kaali nahi hai',
  'chakkar nahi aa raha',
  'hospital ke chakkar laga laga ke thak gaye',
  'khoon aana band ho gaya hai',
  'khoon nahi aa raha',
  'no bleeding and no chest pain',
  'muh tedha nahi hai',
  'kaali chai de sakte hain kya',
  'phone nahi uth raha tha',
  'meri saas ne goli di',
  'saas nahi aayi aaj',
  'ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆ ಕೊಟ್ಟೆ',
  'ರಕ್ತ ಪರೀಕ್ಷೆ ಯಾವಾಗ',
];

describe('danger signs after a stent', () => {
  it.each(EMERGENCY)('108 now: %s', (t) => expect(detectRedFlag(t)).toBeTruthy());
  it.each(TODAY)('doctor today, not 108: %s', (t) => {
    expect(detectRedFlag(t)).toBeNull();
    expect(detectUrgentSymptom(t)).toBeTruthy();
  });
  it.each(NOT_DANGER)('no alarm: %s', (t) => {
    expect(detectRedFlag(t)).toBeNull();
    expect(detectUrgentSymptom(t)).toBeNull();
  });
  it('knows when bleeding is at the puncture site (so the pressure advice fits)', () => {
    expect(isSiteBleeding('Jahan se pipe daala tha wahan se khoon aa raha hai')).toBe(true);
    expect(isSiteBleeding('khoon ki ulti hui')).toBe(false);
  });
});
