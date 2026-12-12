// One spoken sentence -> what kind of problem it is. Rules only: no network, no AI, same answer every time.
// Order matters and is a safety order: danger first, then the problems that can hurt someone today,
// then practical ones. Anything not recognised is a 'question' and goes to a human.
import { itemNames } from '../careLine';
import { COMBINATION_BRANDS, COMMON_OTHER_DRUGS } from '../pillMatch';
import { detectRedFlag, detectUrgentSymptom, isSiteBleeding, normalize } from '../ruleGrader';
import type { Instruction } from '../types';
import { PLAYBOOKS } from './playbooks';
import { findStopIntent } from './stopIntent';
import type { CaseKind, CaseUrgency } from './types';

export interface Classified {
  kind: CaseKind;
  urgency: CaseUrgency;
  facts: Record<string, string>;
  instruction_id?: string;
  /** Short English title for the ward, more specific than the playbook's when we know more. */
  title: string;
}

/** Terms match from the start of a word; "$" at the end means the whole word. */
function has(text: string, terms: string[]): boolean {
  const padded = ` ${text} `;
  return terms.some((t) => {
    const whole = t.endsWith('$');
    const n = normalize(whole ? t.slice(0, -1) : t);
    return n !== '' && padded.includes(` ${n}${whole ? ' ' : ''}`);
  });
}

const MEDICINE = [
  'goli', 'goliy', 'dawai', 'dava', 'dawa$', 'dawaiy', 'tablet', 'medicine', 'capsule', 'strip', 'patta$', 'patte$', 'khoon patl', 'khun patl', 'blood thinner', 'dose',
  'गोली', 'गोलिय', 'दवाई', 'दवा', 'टैबलेट', 'पत्ता', 'स्ट्रिप', 'खून पतल', 'ಮಾತ್ರೆ', 'ಔಷಧ', 'ಗುಳಿಗೆ', 'matre',
];
const THINNER = ['khoon patl', 'khun patl', 'blood thinner', 'खून पतल', 'ರಕ್ತ ತೆಳು'];

const CRISIS = [
  'jeene ka mann nahi', 'jeene ka man nahi', 'jeena nahi', 'nahi jeena', 'jeene ki ichha nahi', 'jeene ki iccha nahi', 'mar jaana', 'mar jana', 'marna chah', 'mar jaun', 'mar jau', 'mar jaye', 'khud ko khatam', 'khudkushi', 'suicide', 'aatmahatya',
  'want to die', 'end my life', 'end his life', 'kill myself', 'kill himself', 'no point in living', 'don t want to live', 'doesn t want to live', 'does not want to live',
  'जीने का मन नहीं', 'जीना नहीं', 'नहीं जीना', 'मर जाना', 'मरना चाह', 'मर जाऊ', 'आत्महत्या', 'खुदकुशी',
  'ಬದುಕಲು ಇಷ್ಟವಿಲ್ಲ', 'ಬದುಕೋಕೆ ಇಷ್ಟ ಇಲ್ಲ', 'ಸಾಯಬೇಕು', 'ಆತ್ಮಹತ್ಯೆ',
];
const OVERDOSE = ['poori strip', 'puri strip', 'poora patta', 'pura patta', 'poore patte', 'overdose', 'whole strip', 'entire strip', 'पूरी स्ट्रिप', 'पूरा पत्ता', 'ಇಡೀ ಸ್ಟ್ರಿಪ್'];

const OUTSIDER = [
  'dentist', 'daant', 'dant$', 'dusre doctor', 'doosre doctor', 'dusra doctor', 'doosra doctor', 'gaon ke doctor', 'local doctor', 'other doctor', 'another doctor', 'family doctor', 'vaid', 'hakeem', 'hakim', 'ayurved', 'homeopath',
  'operation', 'surgery', 'extraction', 'tooth', 'teeth', 'डेंटिस्ट', 'दांत', 'दूसरे डॉक्टर', 'गांव के डॉक्टर', 'वैद्य', 'ऑपरेशन', 'ಹಲ್ಲು', 'ಹಲ್ಲಿನ', 'ದಂತ', 'ಬೇರೆ ಡಾಕ್ಟರ್', 'ಆಪರೇಷನ್',
];
const DOUBLE = [
  'do baar', 'do bar$', 'dobara de', 'dubara de', 'double', 'do goli le', 'do goli de', 'do goliyan', 'do de dein', 'do de de', 'dugna', 'dugni', 'galti se', 'zyada goli', 'ek zyada', 'extra',
  'twice', 'two tablets', 'दो बार', 'डबल', 'दो गोली', 'गलती से', 'ज्यादा गोली', 'ಎರಡು ಸಲ', 'ಎರಡು ಬಾರಿ', 'ಎರಡು ಮಾತ್ರೆ', 'ತಪ್ಪಿ',
];
const MISSED = ['bhool', 'bhul', 'chhoot gay', 'chhut gay', 'chhoot ga', 'reh gay', 'miss ho', 'missed', 'forgot', 'nahi di', 'nahi li', 'भूल', 'छूट', 'रह गई', 'नहीं दी', 'नहीं ली', 'ಮರೆತ', 'ತಪ್ಪಿ ಹೋಯ್ತು', 'ಕೊಟ್ಟಿಲ್ಲ'];
const DOSE_TIME = ['raat ki', 'raat wali', 'subah ki', 'subah wali', 'dopahar ki', 'kal ki', 'रात की', 'सुबह की', 'दोपहर की', 'कल की', 'ರಾತ್ರಿ', 'ಬೆಳಿಗ್ಗೆ'];
const MIXUP = [
  'ki jagah', 'doosri company', 'dusri company', 'alag company', 'alag naam', 'doosra naam', 'dusra naam', 'alag rang', 'doosra rang', 'doosri goli', 'dusri goli', 'alag goli', 'alag hai', 'same hai', 'ek hi hai kya', 'wahi hai',
  'badal', 'pehle se', 'pehle wali', 'purani', 'purane', 'ghar par rakhi', 'ghar mein rakhi', 'substitute', 'different brand', 'another brand', 'different company', 'same medicine', 'same tablet', 'old tablets', 'old strip', 'instead of',
  'की जगह', 'दूसरी कंपनी', 'अलग कंपनी', 'अलग नाम', 'दूसरी गोली', 'एक ही है', 'सेम है', 'बदल', 'पहले से', 'पुरानी', 'ಬದಲು', 'ಬದಲಿಗೆ', 'ಬೇರೆ ಕಂಪನಿ', 'ಒಂದೇನಾ', 'ಹಳೆಯ', 'ಮೊದಲೇ ಇದೆ',
];
const OUT = [
  'khatam', 'khatm', 'khtm', 'nahi mil', 'nahin mil', 'mil nahi', 'nahi hai chemist', 'stock', 'available nahi', 'paas nahi hai', 'kahin nahi', 'bachi nahi', 'bachi hain', 'bachi hai', 'ran out', 'run out', 'finished', 'not available', 'can t find', 'cannot find', 'can t get',
  'खत्म', 'नहीं मिल', 'मिल नहीं', 'स्टॉक', 'पास नहीं है', 'ಖಾಲಿ', 'ಮುಗಿದ', 'ಸಿಗುತ್ತಿಲ್ಲ', 'ಸಿಗ್ತಿಲ್ಲ', 'ಇಲ್ಲ ಅಂದ್ರು',
];
const COST = [
  'mehng', 'mahang', 'mehang', 'paise nahi', 'paisa nahi', 'itne paise', 'kharch', 'kharid nahi', 'sasti', 'saste', 'sasta', 'hazaar', 'hazar', 'expensive', 'costly', 'afford', 'cheaper', 'too much money',
  'महंग', 'मंहग', 'पैसे नहीं', 'खर्च', 'सस्ती', 'सस्ता', 'हजार', 'ದುಬಾರಿ', 'ಕಾಸ್ಟ್ಲಿ', 'ಹಣ ಇಲ್ಲ', 'ಅಗ್ಗ',
];
const PAPER = [
  'kaagaz', 'kagaz', 'kagaj', 'kaagaj', 'parchi', 'parcha', 'discharge summary', 'discharge card', 'report', 'file$', 'bill$', 'prescription', 'certificate', 'paper',
  'कागज', 'पर्ची', 'पर्चा', 'रिपोर्ट', 'फाइल', 'बिल$', 'ಕಾಗದ', 'ಚೀಟಿ', 'ರಿಪೋರ್ಟ್', 'ಬಿಲ್',
];
const INSURANCE = ['insurance', 'claim', 'ayushman', 'cashless', 'bima$', 'इंश्योरेंस', 'क्लेम', 'आयुष्मान', 'बीमा', 'ವಿಮೆ', 'ಕ್ಲೈಮ್'];
const VISIT = [
  'opd', 'appointment', 'checkup', 'check up', 'follow up', 'doctor se milna', 'doctor ko dikhana', 'dikhane aana', 'dikhane kaise', 'hospital kaise', 'kaise aayein', 'kaise aaye', 'saath aane wala', 'saath mein koi', 'le jaane wala', 'gaadi nahi', 'gaadi chahiye', 'gaadi ka intezaam', 'ambulance chahiye', 'date badal', 'tareekh', 'visit',
  'ओपीडी', 'अपॉइंटमेंट', 'चेकअप', 'दिखाने आना', 'कैसे आए', 'साथ आने वाला', 'गाड़ी नहीं', 'गाड़ी चाहिए', 'तारीख', 'ಒಪಿಡಿ', 'ಅಪಾಯಿಂಟ್ಮೆಂಟ್', 'ಹೇಗೆ ಬರೋದು', 'ಜೊತೆ ಯಾರೂ', 'ತೋರಿಸೋಕೆ',
];
const LOW = [
  'udaas', 'udas$', 'chup rehte', 'chup rehti', 'chup chap', 'chupchap', 'rote rehte', 'rote hain', 'roti rehti', 'ro rahe', 'bhookh nahi', 'bhukh nahi', 'kuch khate nahi', 'khana nahi kha', 'kha nahi rahe', 'khate nahi', 'khaate nahi', 'neend nahi', 'so nahi pa', 'ghabra', 'tension', 'akela', 'akeli', 'thak gayi', 'thak gaya', 'himmat nahi', 'pareshan ho gay', 'sambhal nahi',
  'sad$', 'depress', 'crying', 'not eating', 'not sleeping', 'can t sleep', 'lonely', 'exhausted', 'anxious', 'worried all',
  'उदास', 'चुप रहते', 'रोते रहते', 'भूख नहीं', 'खाते नहीं', 'खाना नहीं खा', 'नींद नहीं', 'घबरा', 'टेंशन', 'अकेल', 'थक गई', 'थक गया', 'ಬೇಜಾರ', 'ಊಟ ಮಾಡ್ತಿಲ್ಲ', 'ಊಟ ಮಾಡುತ್ತಿಲ್ಲ', 'ನಿದ್ದೆ ಬರ', 'ಅಳ್ತ', 'ಸುಸ್ತ',
];

const BODY = [
  'pet', 'sar$', 'sir$', 'kamar', 'peeth', 'gala$', 'gale$', 'kandha', 'kandhe', 'jabda', 'jabde', 'haath', 'pair$', 'aankh', 'seena', 'seene', 'badan', 'sharir', 'stomach', 'head$', 'back$', 'jaw', 'shoulder', 'arm$', 'leg$', 'eyes', 'body',
  'पेट', 'सर$', 'सिर', 'कमर', 'पीठ', 'गला', 'गले', 'कंधे', 'जबड़े', 'हाथ', 'पैर', 'आंख', 'सीने', 'शरीर', 'ಹೊಟ್ಟೆ', 'ತಲೆ', 'ಬೆನ್ನು', 'ಕೈ', 'ಕಾಲು', 'ಕಣ್ಣು', 'ದವಡೆ',
];
const TROUBLE = ['dard', 'takleef', 'taklif', 'dikkat', 'jalan', 'kaanp', 'kamzor', 'kharab', 'neela', 'pain', 'hurts', 'hurting', 'swell', 'weak', 'shaking', 'दर्द', 'तकलीफ', 'दिक्कत', 'जलन', 'कमजोर', 'नीला', 'ನೋವು', 'ಉರಿ', 'ತೊಂದರೆ'];

const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The plan medicine (or a known household one) the family named, by generic, brand or everyday name. */
export function medicineIn(text: string, instructions: Instruction[]): { instruction?: Instruction; name: string }[] {
  const t = normalize(text);
  const out: { instruction?: Instruction; name: string; at: number }[] = [];
  const at = (names: string[]) => {
    const hits = names.map((n) => ({ n, i: ` ${t}`.indexOf(` ${normalize(n)}`) })).filter((h) => h.i >= 0);
    return hits.sort((a, b) => a.i - b.i)[0];
  };
  for (const ins of instructions.filter((i) => i.stage === 'discharge' && i.medication)) {
    const hit = at([...itemNames(ins), ins.medication!.generic, ...ins.medication!.brand_aliases]);
    if (hit) out.push({ instruction: ins, name: ins.medication!.generic, at: hit.i });
  }
  for (const m of COMMON_OTHER_DRUGS) {
    const hit = at([m.generic, ...m.brand_aliases.filter((b) => b.length > 3)]);
    if (hit) out.push({ name: m.generic, at: hit.i });
  }
  return out.sort((a, b) => a.at - b.at).map(({ instruction, name }) => ({ instruction, name }));
}

export function classify(transcript: string, instructions: Instruction[] = []): Classified {
  const t = normalize(transcript);
  const make = (kind: CaseKind, over: Partial<Omit<Classified, 'kind'>> = {}): Classified => ({
    kind,
    urgency: over.urgency ?? PLAYBOOKS[kind].urgency,
    title: over.title ?? PLAYBOOKS[kind].title,
    facts: over.facts ?? {},
    instruction_id: over.instruction_id,
  });

  // 1. Danger
  const flag = detectRedFlag(transcript);
  if (flag) {
    const site = flag === 'bleeding' && isSiteBleeding(transcript);
    return make('emergency', {
      title: `Danger sign at home: ${flag}`,
      facts: { sign: flag, ...(site ? { bleeding_site: 'yes' } : {}) },
    });
  }
  if (has(t, CRISIS)) return make('wellbeing', { urgency: 'now', title: 'Says they do not want to live', facts: { crisis: 'yes' } });
  if (has(t, OVERDOSE)) return make('emergency', { title: 'Danger sign at home: possible overdose', facts: { sign: 'possible overdose' } });

  // 2. A symptom that needs a doctor today
  const symptom = detectUrgentSymptom(transcript);
  if (symptom) return make('symptom', { title: `${title(symptom)}: needs a doctor today`, facts: { symptom } });

  const meds = medicineIn(transcript, instructions);
  const known = meds.find((m) => m.instruction);
  const brands = Object.keys(COMBINATION_BRANDS).some((b) => ` ${t}`.includes(` ${b}`));
  const chemist = has(t, ['chemist', 'medical store', 'pharmacy', 'pharmacist', 'केमिस्ट', 'मेडिकल स्टोर', 'फार्मेसी', 'ಮೆಡಿಕಲ್', 'ಕೆಮಿಸ್ಟ್']);
  const medicine = meds.length > 0 || brands || chemist || has(t, MEDICINE);
  const thinner = instructions.find((i) => i.stage === 'discharge' && /blood thinner/i.test(i.text));
  const ins = known?.instruction ?? (has(t, THINNER) ? thinner : undefined);
  const medName = known?.name ?? meds[0]?.name ?? (ins ? ins.medication?.generic : undefined);
  const facts: Record<string, string> = medName ? { medicine: medName } : {};
  const isThinner = !!ins && (ins.id === thinner?.id || /clopidogrel|aspirin|ticagrelor|prasugrel|warfarin/i.test(ins.text));

  const doubled = has(t, DOUBLE);
  const missed = has(t, MISSED);
  const out = has(t, OUT);
  const outsider = has(t, OUTSIDER);

  // 3. Someone wants to stop a medicine, or a procedure is planned while on one
  const stopping = findStopIntent(transcript);
  const shopShut = /(?:dukaan|dukan|shop|chemist|medical|दुकान|ಅಂಗಡಿ) (?:\S+ ){0,2}(?:band|closed|बंद|ಮುಚ್ಚ)/.test(t);
  if ((stopping && (medicine || outsider) && !shopShut) || (outsider && has(t, ['dentist', 'daant', 'dant$', 'operation', 'surgery', 'extraction', 'tooth', 'दांत', 'डेंटिस्ट', 'ऑपरेशन', 'ಹಲ್ಲು', 'ಹಲ್ಲಿನ', 'ಆಪರೇಷನ್']))) {
    const who = has(t, ['dentist', 'daant', 'dant$', 'tooth', 'teeth', 'extraction', 'दांत', 'डेंटिस्ट', 'ಹಲ್ಲು', 'ಹಲ್ಲಿನ', 'ದಂತ']) ? 'Dentist' : outsider ? 'Another doctor' : null;
    const what = isThinner || has(t, THINNER) ? 'the blood thinner' : medName ?? 'a medicine';
    const target = ins ?? (who === 'Dentist' ? thinner : undefined);
    return make('stop_medicine', {
      title: stopping ? (who ? `${who} asked to stop ${what}` : `Family wants to stop ${what}`) : 'Procedure planned while on a blood thinner',
      facts: { ...facts, ...(target?.medication && !facts.medicine ? { medicine: target.medication.generic } : {}), ...(who ? { asked_by: who.toLowerCase() } : {}) },
      instruction_id: target?.id,
    });
  }

  // 4. Papers, when the sentence is about a document rather than a tablet
  if (has(t, INSURANCE) || (has(t, PAPER) && !doubled)) return make('papers', { title: has(t, INSURANCE) ? 'Help with insurance papers' : PLAYBOOKS.papers.title });

  // 5. Supply before dose problems: "goli khatam ho gayi" is not a missed dose
  if (medicine && out && !doubled) {
    const critical = !!ins?.critical;
    return make('medicine_supply', {
      urgency: critical ? 'today' : 'soon',
      title: `${title(medName ?? 'medicine')} has run out or is not in stock`,
      facts: { ...facts, reason: 'out of stock', ...(critical ? { critical: 'yes' } : {}) },
      instruction_id: ins?.id,
    });
  }

  // 6. Wrong, double or missed doses
  if ((doubled && (medicine || has(t, DOSE_TIME))) || (missed && (medicine || has(t, DOSE_TIME)))) {
    const twice = doubled && !missed;
    return make('dose_problem', {
      title: `${twice ? 'Dose given twice' : 'Missed dose'}${medName ? `: ${medName}` : ''}`,
      facts: { ...facts, problem: twice ? 'double dose' : 'missed dose' },
      instruction_id: ins?.id,
    });
  }

  // 7. Which strip is right
  if (has(t, MIXUP) && medicine) {
    return make('medicine_mixup', {
      title: `Which strip is right?${medName ? ` (${medName})` : ''}`,
      facts: { ...facts, ...(meds[1] ? { other_medicine: meds[1].name } : {}) },
      instruction_id: ins?.id,
    });
  }
  if (has(t, COST) && (medicine || has(t, ['mahine', 'mahina', 'महीने', 'month', 'ತಿಂಗಳ']))) {
    return make('medicine_supply', { title: 'Medicine is too expensive', facts: { ...facts, reason: 'cost' }, instruction_id: ins?.id });
  }

  // 8. Practical help, then mood
  if (has(t, VISIT)) return make('appointment');
  if (has(t, LOW)) return make('wellbeing');

  // 9. Safety net: an unrecognised complaint about the body is seen today, not queued as a question.
  if (!medicine && has(t, BODY) && has(t, TROUBLE) && !/ (?:nahi|nahin|नहीं|not|no|ಇಲ್ಲ)(?: |$)/.test(` ${t}`)) {
    return make('symptom', { title: 'New complaint: needs a doctor today', facts: { symptom: 'not recognised' } });
  }
  return make('question', { facts });
}
