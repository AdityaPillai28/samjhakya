// Sample data for demonstration — NOT medical advice.
// Ramesh Kumar's plan matches the submitted idea exactly; the other two
// patients reuse the same post-MI template so the dashboard looks real.

import { openCase } from './cases/engine';
import type { CareCase } from './cases/types';
import { CONSENT_VERSION } from './consent';
import type { AdmissionInfo, ConsentRecord, Alert, Attempt, DbState, DoseLog, Instruction, Lang, Localized, OutOfPlanQuestion, Patient } from './types';
import { buildInstructionFromDraft } from './planBuilder';

type PlanTemplate = Omit<Instruction, 'id' | 'patient_id'> & { key: string };

export const DOCTOR = ['doctor', 'docter', 'daktar', 'dactor', 'डॉक्टर', 'डाक्टर', 'डॉक्टर्स', 'ಡಾಕ್ಟರ್', 'ವೈದ್ಯ', 'vaidya'];
export const NIGHT = ['raat', 'rat ko', 'night', 'bedtime', 'sone se pehle', 'रात', 'सोने से पहले', 'ರಾತ್ರಿ', 'ratri', 'raatri'];
export const MORNING = ['subah', 'subha', 'morning', 'savere', 'सुबह', 'सवेरे', 'ಬೆಳಿಗ್ಗೆ', 'ಬೆಳಗ್ಗೆ', 'beligge'];
export const DAILY = ['roz', 'rozana', 'har din', 'daily', 'every day', 'everyday', 'रोज', 'रोजाना', 'हर दिन', 'ಪ್ರತಿದಿನ', 'ದಿನಾ', 'dina'];
const HOSPITAL = ['hospital', 'aspatal', 'haspatal', 'अस्पताल', 'हॉस्पिटल', 'हस्पताल', 'ಆಸ್ಪತ್ರೆ'];

export const PLAN_TEMPLATE: PlanTemplate[] = [
  {
    key: 'i1',
    medication: {
      generic: 'clopidogrel',
      brand_aliases: ['Clopilet', 'Deplatt', 'Clopitab', 'Plavix', 'Clavix', 'Noklot', 'Ceruvin'],
      strength: '75 mg',
      label: { hi: 'khoon patla karne wali goli (Clopidogrel)', en: 'blood thinner (clopidogrel)', kn: 'ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆ (ಕ್ಲೋಪಿಡೋಗ್ರೆಲ್)' },
    },
    position: 1,
    stage: 'discharge',
    critical: true,
    text: 'Clopidogrel 75 mg (blood thinner): once daily after breakfast for 12 months. Never stop unless the doctor says.',
    simple_text: {
      hi: 'Yeh khoon patla karne wali goli roz nashte ke baad leni hai, poore 12 mahine. Yeh goli roz leni hai, dard na ho tab bhi. Doctor bolein tabhi band karna.',
      en: 'Give this blood thinner every day after breakfast, for a full 12 months. Give it even when there is no pain. Stop it only when the doctor says.',
      kn: 'ಈ ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆಯನ್ನು ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ, ಪೂರ್ತಿ ಹನ್ನೆರಡು ತಿಂಗಳು ಕೊಡಿ. ನೋವು ಇಲ್ಲದಿದ್ದರೂ ಕೊಡಿ. ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸಿ.',
    },
    questions: {
      hi: [
        'Ghar jaake yeh khoon patla karne wali goli kab tak loge?',
        'Yeh khoon patla karne wali goli din mein kab deni hai, aur kitne mahine tak?',
        'Agar papa ko bilkul dard na ho, toh is goli ka kya karoge? Ise kab aur kaun band karwa sakta hai?',
      ],
      en: [
        'After going home, how long will you keep giving this blood thinner?',
        'Tell me when in the day this blood thinner is given, and for how many months.',
        'If there is no pain at all, what will you do with this tablet? Who decides when it stops?',
      ],
      kn: [
        'ಮನೆಗೆ ಹೋದ ಮೇಲೆ ಈ ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆಯನ್ನು ಎಷ್ಟು ಕಾಲ ಕೊಡುತ್ತೀರಿ?',
        'ಈ ಮಾತ್ರೆಯನ್ನು ದಿನದಲ್ಲಿ ಯಾವಾಗ, ಎಷ್ಟು ತಿಂಗಳು ಕೊಡಬೇಕು?',
        'ನೋವು ಇಲ್ಲದಿದ್ದರೆ ಈ ಮಾತ್ರೆಯನ್ನು ಏನು ಮಾಡುತ್ತೀರಿ? ಯಾವಾಗ, ಯಾರು ಹೇಳಿದಾಗ ನಿಲ್ಲಿಸಬಹುದು?',
      ],
    },
    key_elements: [
      {
        name: 'timing (after breakfast)',
        phrases: ['nashta karne ke baad', 'nashta karke', 'subah ka khana', 'subah khane ke baad', 'नाश्ता करने के बाद', 'नाश्ता करके', 'after breakfast','nashte ke baad', 'nashta ke baad', 'naashte ke baad', 'nashte ke bad', 'breakfast', 'नाश्ते के बाद', 'नाश्ता के बाद', 'नाश्ते के बात', 'ब्रेकफास्ट', 'tindi', 'ತಿಂಡಿ'],
      },
      {
        name: 'duration (12 months)',
        phrases: ['saal', 'ek saal', '12 mahine', '12 mahina', 'barah mahine', 'baarah mahine', 'bara mahine', 'baara mahine', '12 month', 'twelve month', 'year', 'साल', '12 महीने', 'बारह महीने', '12 महीना', '12 मंथ', 'ವರ್ಷ', 'varsha', '12 ತಿಂಗಳು', 'ಹನ್ನೆರಡು ತಿಂಗಳು'],
      },
      { name: 'stop rule (only when doctor says)', phrases: DOCTOR },
    ],
    danger_phrases: [
      'jab tak dard', 'jab tak chest pain', 'theek lage toh band', 'theek lage to band', 'thik lage to band', 'dard khatam', 'dard band ho',
      'जब तक दर्द', 'जब तक चेस्ट पेन', 'ठीक लगे तो बंद', 'दर्द खत्म', 'दर्द बंद हो',
      'until the pain', 'till the pain', 'stop when he feels better', 'only when pain',
      'ನೋವು ಇರುವವರೆಗೆ', 'ನೋವು ಇರೋವರೆಗೆ', 'ಸರಿ ಆದ ಮೇಲೆ ನಿಲ್ಲಿಸ',
      // a duration shorter than 12 months
      'ek mahina', 'ek mahine', '1 mahina', '1 mahine', 'do mahine', '2 mahine', 'teen mahine', '3 mahine', 'chhe mahine', 'chhah mahine', '6 mahine',
      'एक महीना', 'एक महीने', 'दो महीने', 'तीन महीने', 'छह महीने', '6 महीने',
      'one month', 'two months', 'three months', 'six months', '6 months',
      'ಒಂದು ತಿಂಗಳು', 'ಆರು ತಿಂಗಳು', '6 ತಿಂಗಳು',
    ],
  },
  {
    key: 'i2',
    medication: {
      generic: 'aspirin',
      brand_aliases: ['Ecosprin', 'Loprin', 'Delisprin', 'Aspicot', 'Colsprin'],
      strength: '75 mg',
      label: { hi: 'Aspirin', en: 'aspirin', kn: 'ಆಸ್ಪಿರಿನ್' },
    },
    position: 2,
    stage: 'discharge',
    critical: true,
    text: 'Aspirin 75 mg: once daily after lunch.',
    simple_text: {
      hi: 'Aspirin ki goli roz dopahar ke khane ke baad deni hai. Ek bhi din chhodna nahi.',
      en: 'Give the aspirin tablet every day after lunch. Do not skip a single day.',
      kn: 'ಆಸ್ಪಿರಿನ್ ಮಾತ್ರೆಯನ್ನು ಪ್ರತಿದಿನ ಮಧ್ಯಾಹ್ನದ ಊಟದ ನಂತರ ಕೊಡಿ. ಒಂದು ದಿನವೂ ಬಿಡಬೇಡಿ.',
    },
    questions: {
      hi: [
        'Aspirin ki goli din mein kab doge?',
        'Aspirin wali goli kitne din aur khane ke kaun se time ke baad deni hai?',
        'Aspirin ki goli ke baare mein mujhe apne shabdon mein samjhaiye.',
      ],
      en: [
        'When in the day will you give the aspirin tablet?',
        'How often is aspirin given, and after which meal?',
        'Explain the aspirin tablet to me in your own words.',
      ],
      kn: [
        'ಆಸ್ಪಿರಿನ್ ಮಾತ್ರೆಯನ್ನು ದಿನದಲ್ಲಿ ಯಾವಾಗ ಕೊಡುತ್ತೀರಿ?',
        'ಆಸ್ಪಿರಿನ್ ಅನ್ನು ಎಷ್ಟು ಬಾರಿ, ಯಾವ ಊಟದ ನಂತರ ಕೊಡಬೇಕು?',
        'ಆಸ್ಪಿರಿನ್ ಮಾತ್ರೆಯ ಬಗ್ಗೆ ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.',
      ],
    },
    key_elements: [
      { name: 'every day', phrases: [...DAILY, 'chhode bina', 'bina chhode', 'ek bhi din chhod', 'without skipping', 'छोड़े बिना', 'बिना छोड़े'] },
      { name: 'after lunch', phrases: ['dopahar', 'dophar', 'lunch', 'दोपहर', 'लंच', 'ಮಧ್ಯಾಹ್ನ', 'madhyahna'] },
    ],
    danger_phrases: [
      'khali pet', 'khaali pet', 'खाली पेट', 'empty stomach', 'jab dard ho', 'जब दर्द हो', 'only when pain', 'ಖಾಲಿ ಹೊಟ್ಟೆ',
      // before instead of after the meal
      'khane se pehle', 'khana khane se pehle', 'bhojan se pehle', 'lunch se pehle', 'before lunch', 'before food', 'before eating',
      'खाने से पहले', 'भोजन से पहले', 'ಊಟದ ಮೊದಲು', 'ಊಟಕ್ಕೆ ಮೊದಲು',
      // not daily
      'hafte mein ek', 'hafte me ek', 'once a week', 'हफ्ते में एक', 'kabhi kabhi', 'sometimes',
    ],
  },
  {
    key: 'i3',
    medication: {
      generic: 'atorvastatin',
      brand_aliases: ['Atorva', 'Storvas', 'Lipitor', 'Atocor', 'Aztor', 'Tonact', 'Atorlip'],
      strength: '40 mg',
      label: { hi: 'cholesterol wali goli (Atorvastatin)', en: 'cholesterol tablet (atorvastatin)', kn: 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಮಾತ್ರೆ (ಅಟೊರ್ವಾಸ್ಟಾಟಿನ್)' },
    },
    position: 3,
    stage: 'discharge',
    critical: false,
    text: 'Atorvastatin 40 mg: once daily at night.',
    simple_text: {
      hi: 'Atorvastatin, cholesterol wali goli, roz raat ko deni hai.',
      en: 'Give the atorvastatin cholesterol tablet every night.',
      kn: 'ಅಟೊರ್ವಾಸ್ಟಾಟಿನ್ ಕೊಲೆಸ್ಟ್ರಾಲ್ ಮಾತ್ರೆಯನ್ನು ಪ್ರತಿದಿನ ರಾತ್ರಿ ಕೊಡಿ.',
    },
    questions: {
      hi: [
        'Cholesterol wali goli, Atorvastatin, kab deni hai?',
        'Atorvastatin ki goli din ke kis samay deni hai?',
        'Atorvastatin ka samay apne shabdon mein bataiye.',
      ],
      en: [
        'When is the cholesterol tablet, atorvastatin, given?',
        'At what time of day will you give atorvastatin?',
        'Tell me the timing of atorvastatin in your own words.',
      ],
      kn: [
        'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಮಾತ್ರೆ ಅಟೊರ್ವಾಸ್ಟಾಟಿನ್ ಅನ್ನು ಯಾವಾಗ ಕೊಡಬೇಕು?',
        'ಅಟೊರ್ವಾಸ್ಟಾಟಿನ್ ಅನ್ನು ದಿನದ ಯಾವ ಸಮಯದಲ್ಲಿ ಕೊಡುತ್ತೀರಿ?',
        'ಅಟೊರ್ವಾಸ್ಟಾಟಿನ್ ಸಮಯವನ್ನು ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.',
      ],
    },
    key_elements: [{ name: 'at night', phrases: [...NIGHT, 'dinner', 'raat ka khana', 'so jaate', 'sote waqt', 'sone ke time', 'रात का खाना', 'सोते समय', 'ರಾತ್ರಿ ಊಟ'] }],
    danger_phrases: [],
  },
  {
    key: 'i4',
    medication: {
      generic: 'metoprolol',
      brand_aliases: ['Met XL', 'Metolar', 'Seloken', 'Betaloc', 'Starpress', 'Revelol'],
      strength: '25 mg',
      label: { hi: 'dhadkan wali goli (Metoprolol)', en: 'heart-rate tablet (metoprolol)', kn: 'ಹೃದಯ ಬಡಿತದ ಮಾತ್ರೆ (ಮೆಟೊಪ್ರೊಲೊಲ್)' },
    },
    position: 4,
    stage: 'discharge',
    critical: false,
    text: 'Metoprolol 25 mg: twice daily, morning and night.',
    simple_text: {
      hi: 'Metoprolol ki goli din mein do baar deni hai, ek subah aur ek raat ko.',
      en: 'Give metoprolol twice a day, one in the morning and one at night.',
      kn: 'ಮೆಟೊಪ್ರೊಲೊಲ್ ಮಾತ್ರೆಯನ್ನು ದಿನಕ್ಕೆ ಎರಡು ಬಾರಿ ಕೊಡಿ, ಒಂದು ಬೆಳಿಗ್ಗೆ ಮತ್ತು ಒಂದು ರಾತ್ರಿ.',
    },
    questions: {
      hi: [
        'Metoprolol ki goli kab kab deni hai?',
        'Dhadkan wali goli, Metoprolol, din mein kitni baar aur kis samay deni hai?',
        'Metoprolol ka poora schedule apne shabdon mein bataiye.',
      ],
      en: [
        'When all will you give metoprolol?',
        'How many times a day is the heart-rate tablet, metoprolol, given, and at what times?',
        'Tell me the full metoprolol schedule in your own words.',
      ],
      kn: [
        'ಮೆಟೊಪ್ರೊಲೊಲ್ ಮಾತ್ರೆಯನ್ನು ಯಾವಾಗ ಯಾವಾಗ ಕೊಡಬೇಕು?',
        'ಮೆಟೊಪ್ರೊಲೊಲ್ ಅನ್ನು ದಿನಕ್ಕೆ ಎಷ್ಟು ಬಾರಿ, ಯಾವ ಸಮಯದಲ್ಲಿ ಕೊಡುತ್ತೀರಿ?',
        'ಮೆಟೊಪ್ರೊಲೊಲ್ ವೇಳಾಪಟ್ಟಿಯನ್ನು ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.',
      ],
    },
    key_elements: [
      { name: 'morning', phrases: [...MORNING, 'nashte ke baad', 'breakfast', 'नाश्ते के बाद', 'ತಿಂಡಿ'] },
      { name: 'night', phrases: [...NIGHT, 'dinner', 'raat ka khana', 'रात का खाना', 'ರಾತ್ರಿ ಊಟ'] },
    ],
    danger_phrases: ['sirf ek baar', 'ek hi baar', 'सिर्फ एक बार', 'एक ही बार', 'only once', 'ಒಂದೇ ಬಾರಿ'],
  },
  {
    key: 'i5',
    position: 5,
    stage: 'discharge',
    critical: true,
    text: 'Chest pain over 15 minutes, breathlessness, sweating or fainting: call 108 and come to emergency immediately.',
    simple_text: {
      hi: 'Agar seene mein 15 minute se zyada dard ho, saans phoole, pasina aaye ya behoshi ho, toh turant 108 par call karke emergency aaiye. Ghar par mat rukiye.',
      en: 'If chest pain lasts more than 15 minutes, or there is breathlessness, sweating or fainting, call 108 at once and come to emergency. Do not wait at home.',
      kn: 'ಎದೆ ನೋವು 15 ನಿಮಿಷಕ್ಕಿಂತ ಹೆಚ್ಚು ಇದ್ದರೆ, ಉಸಿರಾಟದ ತೊಂದರೆ, ಬೆವರು ಅಥವಾ ಪ್ರಜ್ಞೆ ತಪ್ಪಿದರೆ, ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡಿ ತುರ್ತು ವಿಭಾಗಕ್ಕೆ ಬನ್ನಿ. ಮನೆಯಲ್ಲಿ ಕಾಯಬೇಡಿ.',
    },
    questions: {
      hi: [
        'Ghar par agar papa ko seene mein dard ho ya saans phoole, toh aap kya karoge?',
        'Kaun se lakshan dikhein toh turant madad leni hai, aur kahan call karoge?',
        'Emergency mein aapka plan kya hoga? Apne shabdon mein bataiye.',
      ],
      en: [
        'At home, if he gets chest pain or breathlessness, what will you do?',
        'Which signs mean you must get help at once, and whom will you call?',
        'What is your emergency plan? Tell me in your own words.',
      ],
      kn: [
        'ಮನೆಯಲ್ಲಿ ಎದೆ ನೋವು ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಆದರೆ ನೀವು ಏನು ಮಾಡುತ್ತೀರಿ?',
        'ಯಾವ ಲಕ್ಷಣಗಳು ಕಂಡರೆ ತಕ್ಷಣ ಸಹಾಯ ಪಡೆಯಬೇಕು, ಯಾರಿಗೆ ಕರೆ ಮಾಡುತ್ತೀರಿ?',
        'ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ ನಿಮ್ಮ ಯೋಜನೆ ಏನು? ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.',
      ],
    },
    key_elements: [
      {
        name: 'danger signs (chest pain / breathlessness / sweating / fainting)',
        phrases: [
          'seene', 'sine', 'chest', 'dard', 'pain', 'saans', 'pasina', 'paseena', 'behosh', 'breath', 'sweat', 'faint',
          'सीने', 'सीना', 'छाती', 'चेस्ट', 'दर्द', 'सांस', 'पसीना', 'बेहोश', 'ಎದೆ', 'ನೋವು', 'ಉಸಿರ', 'ಬೆವರು', 'ಪ್ರಜ್ಞೆ',
        ],
      },
      {
        name: 'call 108 / go to emergency',
        phrases: ['108', 'ek sau aath', 'एक सौ आठ', 'one zero eight', 'ambulance', 'एम्बुलेंस', 'एंबुलेंस', 'emergency', 'इमरजेंसी', 'एमरजेंसी', 'ಆಂಬುಲೆನ್ಸ್', 'ತುರ್ತು', ...HOSPITAL],
      },
    ],
    danger_phrases: [
      'wait karenge', 'wait karte', 'ghar par rukenge', 'ghar pe rukenge', 'kal subah', 'so jao', 'goli kha ke so',
      'घर पर रुक', 'कल सुबह', 'सो जाओ', 'wait till morning', 'wait and see', 'ಬೆಳಿಗ್ಗೆ ತನಕ ಕಾಯ', 'ಕಾಯುತ್ತೇವೆ',
      // delaying: "we'll see", resting first, waiting hours
      'phir dekhenge', 'dekh lenge', 'dekhte hain', 'aaram karenge', 'aaram karega', 'thoda aaram', 'rest karenge',
      'ghante baad', 'ghanta wait', 'intezaar', 'फिर देखेंगे', 'देख लेंगे', 'आराम करेंगे', 'इंतज़ार', 'घंटे बाद',
      'will wait', 'we wait', 'wait a few', 'few hours', 'will rest', 'see how he is', 'ವಿಶ್ರಾಂತಿ',
    ],
  },
  {
    key: 'i6',
    position: 6,
    stage: 'discharge',
    critical: false,
    text: 'Follow-up in Cardiology OPD after 7 days.',
    simple_text: {
      hi: 'Saat din baad hospital ki cardiology OPD mein dikhane aana hai.',
      en: 'Come back to the hospital cardiology OPD after seven days.',
      kn: 'ಏಳು ದಿನಗಳ ನಂತರ ಆಸ್ಪತ್ರೆಯ ಕಾರ್ಡಿಯಾಲಜಿ ಒಪಿಡಿಗೆ ತೋರಿಸಲು ಬನ್ನಿ.',
    },
    questions: {
      hi: [
        'Hospital dobara kab dikhane aana hai, aur kahan?',
        'Agli checkup kitne din baad hai, aur kis vibhag mein?',
        'Follow-up visit ke baare mein apne shabdon mein bataiye.',
      ],
      en: [
        'When do you come back to the hospital, and to which clinic?',
        'How many days from now is the next check-up, and where?',
        'Tell me about the follow-up visit in your own words.',
      ],
      kn: [
        'ಮತ್ತೆ ಆಸ್ಪತ್ರೆಗೆ ಯಾವಾಗ, ಎಲ್ಲಿಗೆ ಬರಬೇಕು?',
        'ಮುಂದಿನ ತಪಾಸಣೆ ಎಷ್ಟು ದಿನದ ನಂತರ, ಯಾವ ವಿಭಾಗದಲ್ಲಿ?',
        'ಮುಂದಿನ ಭೇಟಿಯ ಬಗ್ಗೆ ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.',
      ],
    },
    key_elements: [
      {
        name: 'after 7 days',
        phrases: ['7 din', 'saat din', 'sat din', 'hafte', 'hafta', 'week', '7 day', 'seven day', 'सात दिन', '7 दिन', 'हफ्ते', 'हफ्ता', 'ಏಳು ದಿನ', '7 ದಿನ', 'ವಾರ'],
      },
      {
        name: 'cardiology OPD',
        phrases: ['opd', 'o p d', 'ओपीडी', 'cardiology', 'cardio', 'कार्डियोलॉजी', 'checkup', 'check up', 'चेकअप', 'dikhane', 'dikhana', 'दिखाने', 'दिखाना', 'ಒಪಿಡಿ', 'ಕಾರ್ಡಿಯಾಲಜಿ', ...HOSPITAL, ...DOCTOR],
      },
    ],
    danger_phrases: [],
  },
  // ---------- Day-3 home-call only ----------
  {
    key: 'd1',
    position: 101,
    stage: 'day3',
    critical: false,
    text: 'Day-3 check: which tablets were given today.',
    simple_text: {
      hi: 'Roz chaar goliyan: Clopidogrel nashte ke baad, Aspirin dopahar ke khane ke baad, Metoprolol subah aur raat, aur Atorvastatin raat ko.',
      en: 'Four tablets every day: clopidogrel after breakfast, aspirin after lunch, metoprolol morning and night, and atorvastatin at night.',
      kn: 'ಪ್ರತಿದಿನ ನಾಲ್ಕು ಮಾತ್ರೆಗಳು: ತಿಂಡಿಯ ನಂತರ ಕ್ಲೋಪಿಡೋಗ್ರೆಲ್, ಮಧ್ಯಾಹ್ನ ಊಟದ ನಂತರ ಆಸ್ಪಿರಿನ್, ಬೆಳಿಗ್ಗೆ ಮತ್ತು ರಾತ್ರಿ ಮೆಟೊಪ್ರೊಲೊಲ್, ರಾತ್ರಿ ಅಟೊರ್ವಾಸ್ಟಾಟಿನ್.',
    },
    questions: {
      hi: ['Aaj kaunsi goliyan di?', 'Aaj subah se ab tak papa ko kaun kaun si dawai di hai?', 'Aaj ki goliyon ke naam bataiye.'],
      en: ['Which tablets did you give today?', 'Since this morning, which medicines has he had?', 'Tell me the names of today’s tablets.'],
      kn: ['ಇವತ್ತು ಯಾವ ಮಾತ್ರೆಗಳನ್ನು ಕೊಟ್ಟಿರಿ?', 'ಬೆಳಿಗ್ಗೆಯಿಂದ ಯಾವ ಯಾವ ಔಷಧಿ ಕೊಟ್ಟಿದ್ದೀರಿ?', 'ಇವತ್ತಿನ ಮಾತ್ರೆಗಳ ಹೆಸರು ಹೇಳಿ.'],
    },
    key_elements: [
      { name: 'blood thinner (clopidogrel)', phrases: ['clopidogrel', 'clopi', 'khoon patla', 'khun patla', 'blood thinner', 'क्लोपिडोग्रेल', 'क्लोपी', 'खून पतला', 'ಕ್ಲೋಪಿಡೋಗ್ರೆಲ್', 'ರಕ್ತ ತೆಳು'] },
      { name: 'aspirin', phrases: ['aspirin', 'asprin', 'एस्पिरिन', 'ऐस्पिरिन', 'एस्प्रिन', 'ಆಸ್ಪಿರಿನ್'] },
    ],
    danger_phrases: ['koi goli nahi', 'band kar di', 'बंद कर दी', 'कोई गोली नहीं', 'stopped', 'ನಿಲ್ಲಿಸಿದ್ದೇವೆ'],
  },
  {
    key: 'd2',
    position: 102,
    stage: 'day3',
    critical: true,
    text: 'Day-3 check: any breathlessness or swelling of the feet?',
    simple_text: {
      hi: 'Saans phoole ya pairon mein soojan ho toh turant 108 par call kijiye.',
      en: 'If there is breathlessness or swelling of the feet, call 108 at once.',
      kn: 'ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ಕಾಲು ಊತ ಇದ್ದರೆ ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡಿ.',
    },
    questions: {
      hi: ['Saans phoolna ya pairon mein soojan?', 'Aaj papa ki tabiyat kaisi hai? Koi takleef?', 'Pichhle do din mein koi nayi pareshani hui?'],
      en: ['Any breathlessness or swelling of the feet?', 'How is he feeling today? Any trouble?', 'Any new problem in the last two days?'],
      kn: ['ಉಸಿರಾಟದ ತೊಂದರೆ ಅಥವಾ ಕಾಲು ಊತ ಇದೆಯಾ?', 'ಇವತ್ತು ಅವರು ಹೇಗಿದ್ದಾರೆ? ಏನಾದರೂ ತೊಂದರೆ?', 'ಕಳೆದ ಎರಡು ದಿನಗಳಲ್ಲಿ ಹೊಸ ತೊಂದರೆ ಏನಾದರೂ?'],
    },
    key_elements: [
      { name: 'reports feeling fine', phrases: ['nahi', 'nahin', 'nai', 'theek', 'thik', 'fine', 'normal', 'no problem', 'nothing', 'नहीं', 'नही', 'ठीक', 'नॉर्मल', 'ಇಲ್ಲ', 'ಚೆನ್ನಾಗಿ', 'ಸರಿ'] },
    ],
    danger_phrases: [],
  },
];

interface PatientSeed {
  patient: Omit<Patient, 'status' | 'active_session'>;
}

const PATIENTS: PatientSeed[] = [
  {
    patient: {
      id: 'ramesh',
      name: 'Ramesh Kumar',
      age: 62,
      condition: 'Heart attack (STEMI), angioplasty done',
      caregiver: 'Savitri',
      caregiver_relation: 'wife',
      phone: '+91 90000 00001',
      language: 'hi',
      discharge_date: '',
      plan_source: 'template',
    },
  },
  {
    patient: {
      id: 'manjunath',
      name: 'Manjunath Gowda',
      age: 58,
      condition: 'Heart attack (NSTEMI)',
      caregiver: 'Kavya',
      caregiver_relation: 'daughter',
      phone: '+91 90000 00002',
      language: 'kn',
      discharge_date: '',
      plan_source: 'template',
    },
  },
  {
    patient: {
      id: 'joseph',
      name: 'Joseph D’Souza',
      age: 70,
      condition: 'Heart attack, medically managed',
      caregiver: 'Maria',
      caregiver_relation: 'wife',
      phone: '+91 90000 00003',
      language: 'en',
      discharge_date: '',
      plan_source: 'template',
    },
  },
  {
    patient: {
      id: 'sunita',
      name: 'Sunita Verma',
      age: 54,
      condition: 'Post-CABG bypass surgery, dual antiplatelet',
      caregiver: 'Rohan',
      caregiver_relation: 'husband',
      phone: '+91 98102 44110',
      language: 'hi',
      discharge_date: '',
      plan_source: 'nurse',
    },
  },
  {
    patient: {
      id: 'lakshmi',
      name: 'Lakshmi Narayanan',
      age: 66,
      condition: 'Heart failure (HFrEF), fluid management',
      caregiver: 'Karthik',
      caregiver_relation: 'son',
      phone: '+91 98451 77820',
      language: 'kn',
      discharge_date: '',
      plan_source: 'ehr',
      ehr_mrn: 'MRN-2026-418',
    },
  },
  {
    patient: {
      id: 'arvind',
      name: 'Arvind Deshmukh',
      age: 64,
      condition: 'Unstable angina, single-vessel stent',
      caregiver: 'Neha',
      caregiver_relation: 'daughter',
      phone: '+91 98204 55901',
      language: 'hi',
      discharge_date: '',
      plan_source: 'ehr',
      ehr_mrn: 'MRN-2026-502',
    },
  },
  {
    patient: {
      id: 'fatima',
      name: 'Fatima Begum',
      age: 61,
      condition: 'Atrial fibrillation + CAD (anticoagulation)',
      caregiver: 'Imran',
      caregiver_relation: 'son',
      phone: '+91 97390 11842',
      language: 'en',
      discharge_date: '',
      plan_source: 'nurse',
    },
  },
  {
    patient: {
      id: 'venkatesh',
      name: 'Venkatesh Murthy',
      age: 72,
      condition: 'Post-MI with hypertension & diabetes',
      caregiver: 'Deepa',
      caregiver_relation: 'daughter-in-law',
      phone: '+91 99001 34819',
      language: 'kn',
      discharge_date: '',
      plan_source: 'ehr',
      ehr_mrn: 'MRN-2026-619',
    },
  },
];

/**
 * Follow-up questions per key element: asked after a "partly" answer that missed it.
 * Open-ended and never yes/no; they point at the gap without giving the answer away.
 */
export const FOLLOWUPS: Record<string, Record<string, Localized>> = {
  i1: {
    'timing (after breakfast)': {
      hi: 'Yeh goli din mein kis waqt deni hai?',
      en: 'At what time of day is this tablet given?',
      kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ದಿನದ ಯಾವ ಸಮಯದಲ್ಲಿ ಕೊಡಬೇಕು?',
    },
    'duration (12 months)': {
      hi: 'Yeh goli kitne mahine tak deni hai?',
      en: 'For how many months will you give this tablet?',
      kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ಎಷ್ಟು ತಿಂಗಳು ಕೊಡಬೇಕು?',
    },
    'stop rule (only when doctor says)': {
      hi: 'Yeh goli kab, aur kiske kehne par band ho sakti hai?',
      en: 'When can this tablet be stopped, and who decides that?',
      kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ಯಾವಾಗ, ಯಾರು ಹೇಳಿದಾಗ ನಿಲ್ಲಿಸಬಹುದು?',
    },
  },
  i2: {
    'every day': {
      hi: 'Aspirin kis kis din deni hai?',
      en: 'On which days will you give the aspirin?',
      kn: 'ಆಸ್ಪಿರಿನ್ ಅನ್ನು ಯಾವ ಯಾವ ದಿನ ಕೊಡುತ್ತೀರಿ?',
    },
    'after lunch': {
      hi: 'Aspirin din mein kis khane ke baad deni hai?',
      en: 'After which meal of the day is the aspirin given?',
      kn: 'ಆಸ್ಪಿರಿನ್ ಅನ್ನು ಯಾವ ಊಟದ ನಂತರ ಕೊಡಬೇಕು?',
    },
  },
  i4: {
    morning: {
      hi: 'Raat ke alawa, Metoprolol aur kab deni hai?',
      en: 'Apart from night, when else is Metoprolol given?',
      kn: 'ರಾತ್ರಿ ಅಲ್ಲದೆ, ಮೆಟೊಪ್ರೊಲೋಲ್ ಅನ್ನು ಇನ್ನೂ ಯಾವಾಗ ಕೊಡಬೇಕು?',
    },
    night: {
      hi: 'Subah ke alawa, Metoprolol aur kab deni hai?',
      en: 'Apart from the morning, when else is Metoprolol given?',
      kn: 'ಬೆಳಿಗ್ಗೆ ಅಲ್ಲದೆ, ಮೆಟೊಪ್ರೊಲೋಲ್ ಅನ್ನು ಇನ್ನೂ ಯಾವಾಗ ಕೊಡಬೇಕು?',
    },
  },
  i5: {
    'danger signs (chest pain / breathlessness / sweating / fainting)': {
      hi: 'Kaun si takleef ho toh turant 108 bulana hai?',
      en: 'Which symptoms mean you must call 108 at once?',
      kn: 'ಯಾವ ತೊಂದರೆ ಆದರೆ ತಕ್ಷಣ 108 ಗೆ ಕರೆ ಮಾಡಬೇಕು?',
    },
    'call 108 / go to emergency': {
      hi: 'Aisa ho toh aap turant kya karoge, kise phone karoge?',
      en: 'If that happens, what exactly will you do, and whom will you call?',
      kn: 'ಹಾಗಾದರೆ ನೀವು ತಕ್ಷಣ ಏನು ಮಾಡುತ್ತೀರಿ, ಯಾರಿಗೆ ಕರೆ ಮಾಡುತ್ತೀರಿ?',
    },
  },
  i6: {
    'after 7 days': {
      hi: 'Kitne din baad dikhane aana hai?',
      en: 'How many days from now is the check-up?',
      kn: 'ಎಷ್ಟು ದಿನದ ನಂತರ ತೋರಿಸಲು ಬರಬೇಕು?',
    },
    'cardiology OPD': {
      hi: 'Hospital mein kahan, kis vibhag mein dikhana hai?',
      en: 'Where in the hospital is the check-up, which department?',
      kn: 'ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ಯಾವ ವಿಭಾಗದಲ್ಲಿ ತೋರಿಸಬೇಕು?',
    },
  },
  d1: {
    'blood thinner (clopidogrel)': {
      hi: 'Aspirin ke alawa aaj aur kaunsi goli di?',
      en: 'Besides the aspirin, which other tablet did you give today?',
      kn: 'ಆಸ್ಪಿರಿನ್ ಜೊತೆಗೆ ಇಂದು ಇನ್ನೂ ಯಾವ ಮಾತ್ರೆ ಕೊಟ್ಟಿರಿ?',
    },
    aspirin: {
      hi: 'Khoon patla karne wali goli ke alawa aaj aur kaunsi goli di?',
      en: 'Besides the blood thinner, which other tablet did you give today?',
      kn: 'ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆಯ ಜೊತೆಗೆ ಇಂದು ಇನ್ನೂ ಯಾವ ಮಾತ್ರೆ ಕೊಟ್ಟಿರಿ?',
    },
  },
};

export function buildInstructions(patientId: string): Instruction[] {
  return PLAN_TEMPLATE.map(({ key, ...rest }) => ({
    ...rest,
    key_elements: rest.key_elements.map((el) => (FOLLOWUPS[key]?.[el.name] ? { ...el, followup: FOLLOWUPS[key][el.name] } : el)),
    id: `${patientId}-${key}`,
    patient_id: patientId,
    template_key: key,
  }));
}

/** Sample ASHA (community health worker) contacts, alerted on a home emergency. Fictional. */
const ASHA: Record<string, Patient['asha']> = {
  ramesh: { name: 'Kamla Devi', phone: '+91 90000 10001', area: 'Ward 12, Old Hubballi' },
  sunita: { name: 'Rekha Yadav', phone: '+91 90000 10002', area: 'Gokul Road' },
  arvind: { name: 'Meena Patil', phone: '+91 90000 10003', area: 'Vidyanagar' },
  manjunath: { name: 'Shobha Hiremath', phone: '+91 90000 10004', area: 'Keshwapur' },
  lakshmi: { name: 'Geeta Kulkarni', phone: '+91 90000 10005', area: 'Navanagar' },
  venkatesh: { name: 'Savitri Naik', phone: '+91 90000 10006', area: 'Unkal' },
  fatima: { name: 'Shabana Shaikh', phone: '+91 90000 10007', area: 'Old Hubballi' },
  joseph: { name: 'Mary D’Costa', phone: '+91 90000 10008', area: 'Deshpande Nagar' },
};

/** Index admission for the LACE readmission baseline. Fictional sample data. */
const ADMISSION: Record<string, AdmissionInfo> = {
  ramesh: { los_days: 5, emergent: true, charlson: 2, ed_visits_6m: 1 },
  manjunath: { los_days: 4, emergent: true, charlson: 1, ed_visits_6m: 0 },
  joseph: { los_days: 3, emergent: false, charlson: 3, ed_visits_6m: 0 },
  sunita: { los_days: 6, emergent: true, charlson: 2, ed_visits_6m: 2 },
  lakshmi: { los_days: 8, emergent: true, charlson: 4, ed_visits_6m: 1 },
  arvind: { los_days: 4, emergent: true, charlson: 1, ed_visits_6m: 0 },
  fatima: { los_days: 3, emergent: true, charlson: 2, ed_visits_6m: 1 },
  venkatesh: { los_days: 7, emergent: true, charlson: 3, ed_visits_6m: 2 },
};

/** Families who already gave voice consent (Ramesh's family has not: the demo captures it live). */
const CONSENTED: Record<string, (now: Date) => ConsentRecord> = {
  joseph: (now) => ({ granted: true, at: new Date(now.getTime() - 3 * 3_600_000).toISOString(), method: 'voice', transcript: 'Yes, that is fine', version: CONSENT_VERSION }),
  arvind: (now) => ({ granted: true, at: new Date(now.getTime() - 3 * 86_400_000).toISOString(), method: 'voice', transcript: 'Haan, theek hai', version: CONSENT_VERSION }),
};

/** Arvind went home earlier: two days of dose-reminder answers (one missed night dose). */
function seedDoses(now: Date): DoseLog[] {
  const out: DoseLog[] = [];
  const meds: [string, string, DoseLog['slot']][] = [
    ['i1', 'Clopidogrel 75 mg', 'morning'],
    ['i4', 'Metoprolol 25 mg', 'morning'],
    ['i2', 'Aspirin 75 mg', 'afternoon'],
    ['i3', 'Atorvastatin 40 mg', 'night'],
    ['i4', 'Metoprolol 25 mg', 'night'],
  ];
  const at: Record<DoseLog['slot'], number> = { morning: 8.5, afternoon: 13.5, night: 21 };
  for (const back of [2, 1]) {
    const day = new Date(now.getTime() - back * 86_400_000);
    const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    meds.forEach(([key, medicine, slot]) => {
      const missed = back === 1 && slot === 'night' && key === 'i4';
      const t = new Date(day);
      t.setHours(Math.floor(at[slot]), (at[slot] % 1) * 60 + 2, 0, 0);
      out.push({
        id: `seed-dose-arvind-${back}-${key}-${slot}`,
        patient_id: 'arvind',
        instruction_id: `arvind-${key}`,
        medicine,
        slot,
        date,
        status: missed ? 'missed' : 'taken',
        transcript: missed ? 'Nahi, raat wali bhool gaye' : 'Haan de di',
        created_at: t.toISOString(),
      });
    });
  }
  return out;
}

/** Three everyday problems from other families, opened by the real engine so the desk is not empty. Fictional. */
function seedCases(now: Date, instructions: Instruction[]): CareCase[] {
  const samples: { patient_id: string; said: string; lang: Lang; agoMin: number }[] = [
    { patient_id: 'arvind', said: 'Dawai bahut mehngi hai, koi sasti mil sakti hai kya?', lang: 'hi', agoMin: 35 },
    { patient_id: 'lakshmi', said: 'ಡಿಸ್ಚಾರ್ಜ್ ಕಾಗದ ಕಳೆದು ಹೋಗಿದೆ', lang: 'kn', agoMin: 80 },
    { patient_id: 'fatima', said: 'How do we come to the OPD, nobody can come along with ammi', lang: 'en', agoMin: 50 },
  ];
  const cases: CareCase[] = [];
  for (const { agoMin, ...input } of samples) {
    cases.push(
      openCase(input, {
        id: `seed-case-${input.patient_id}`,
        nowMs: now.getTime() - agoMin * 60_000,
        instructions: instructions.filter((i) => i.patient_id === input.patient_id),
        cases,
      }).case,
    );
  }
  return cases;
}

export function seedState(now = new Date()): DbState {
  const today = now.toISOString().slice(0, 10);
  const patients: Patient[] = PATIENTS.map(({ patient }) => ({
    ...patient,
    sample: true,
    discharge_date: today,
    status: 'not_started',
    active_session: null,
    asha: ASHA[patient.id],
    admission: ADMISSION[patient.id],
    consent: CONSENTED[patient.id]?.(now),
  }));
  const instructions = patients.flatMap((p) => {
    const base = buildInstructions(p.id);
    if (p.id === 'lakshmi') {
      base.push(
        buildInstructionFromDraft('lakshmi', 'lakshmi-custom-1', 7, {
          text: 'Furosemide (Lasix) 40 mg: once daily after breakfast; check weight daily.',
          stage: 'discharge',
          critical: false,
          simple_text: {
            hi: 'Furosemide goli roz subah nashte ke baad deni hai aur roz subah wazan check karna hai.',
            en: 'Give furosemide every morning after breakfast and check weight every day.',
            kn: 'ಫ್ಯೂರೋಸೆಮೈಡ್ ಮಾತ್ರೆಯನ್ನು ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ ಕೊಡಿ ಮತ್ತು ಪ್ರತಿದಿನ ತೂಕ ಪರೀಕ್ಷಿಸಿ.',
          },
          source: 'ehr',
        }),
      );
      base[base.length - 1].medication = {
        generic: 'furosemide',
        brand_aliases: ['Lasix', 'Frusemide', 'Frusenex'],
        strength: '40 mg',
        label: { hi: 'peshab wali goli (Furosemide)', en: 'water tablet (furosemide)', kn: 'ಮೂತ್ರದ ಮಾತ್ರೆ (ಫ್ಯೂರೋಸೆಮೈಡ್)' },
      };
    }
    if (p.id === 'fatima') {
      base[0] = buildInstructionFromDraft('fatima', 'fatima-i1', 1, {
        text: 'Warfarin 5 mg (blood thinner): once daily at night. Never stop unless the doctor says.',
        stage: 'discharge',
        critical: true,
        simple_text: {
          hi: 'Warfarin khoon patla karne wali goli roz raat ko leni hai. Doctor bolein tabhi band karna.',
          en: 'Give warfarin blood thinner every night. Stop only when the doctor says.',
          kn: 'ವಾರ್ಫರಿನ್ ಮಾತ್ರೆಯನ್ನು ಪ್ರತಿದಿನ ರಾತ್ರಿ ಕೊಡಿ. ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸಿ.',
        },
        source: 'nurse',
      });
      base[0].medication = {
        generic: 'warfarin',
        brand_aliases: ['Warf', 'Uniwarfin', 'Coumadin', 'Warfin'],
        strength: '5 mg',
        label: { hi: 'Warfarin (khoon patla karne wali goli)', en: 'warfarin (blood thinner)', kn: 'ವಾರ್ಫರಿನ್ (ರಕ್ತ ತೆಳುವಾಗಿಸುವ ಮಾತ್ರೆ)' },
      };
    }
    return base;
  });

  // Joseph's family already finished the check correctly → "All clear" (kept first for validation tests).
  const attempts: Attempt[] = [];
  const alerts: Alert[] = [];
  const questions: OutOfPlanQuestion[] = [];
  const answers: Record<string, string> = {
    i1: 'Every day after breakfast for a full year, and only the doctor can stop it',
    i2: 'Aspirin daily after lunch',
    i3: 'Atorvastatin at night',
    i4: 'Metoprolol morning and night',
    i5: 'If chest pain or breathlessness we call 108 and go to emergency',
    i6: 'Cardiology OPD after 7 days',
  };
  const t0 = now.getTime() - 60 * 60 * 1000;
  Object.entries(answers).forEach(([key, transcript], i) => {
    attempts.push({
      id: `seed-joseph-${key}`,
      patient_id: 'joseph',
      instruction_id: `joseph-${key}`,
      session_kind: 'discharge',
      attempt_no: 1,
      transcript,
      verdict: 'understood',
      missing: [],
      grader_detail: 'seed data',
      demo: false,
      created_at: new Date(t0 + i * 40_000).toISOString(),
    });
  });

  // Arvind's family also completed Hindi teach-back → "All clear"
  const arvindAnswers: Record<string, string> = {
    i1: 'Roz nashte ke baad ek saal tak, doctor bole tabhi band',
    i2: 'Aspirin roz dopahar ke khane ke baad',
    i3: 'Atorvastatin roz raat ko',
    i4: 'Metoprolol subah aur raat',
    i5: 'Seene mein dard ya saans phoole toh 108 par call karenge',
    i6: 'Saat din baad cardiology OPD mein dikhana hai',
  };
  Object.entries(arvindAnswers).forEach(([key, transcript], i) => {
    attempts.push({
      id: `seed-arvind-${key}`,
      patient_id: 'arvind',
      instruction_id: `arvind-${key}`,
      session_kind: 'discharge',
      attempt_no: 1,
      transcript,
      verdict: 'understood',
      missing: [],
      grader_detail: 'rule=understood; ai=off (key not set); final=understood',
      demo: false,
      created_at: new Date(t0 - 1_800_000 + i * 35_000).toISOString(),
    });
  });

  // Sunita's caregiver answered dangerously 3× on Clopidogrel → active "ALERT"
  ['Jab tak chest pain hai, tab tak', 'Dard kam ho gaya toh band kar denge', 'Pata nahi, theek lage toh band'].forEach((transcript, i) => {
    attempts.push({
      id: `seed-sunita-i1-${i + 1}`,
      patient_id: 'sunita',
      instruction_id: 'sunita-i1',
      session_kind: 'discharge',
      attempt_no: i + 1,
      transcript,
      verdict: 'wrong',
      missing: ['timing (after breakfast)', 'duration (12 months)', 'stop rule (only when doctor says)'],
      grader_detail: 'rule=wrong (danger phrase); ai=off (key not set); final=wrong',
      demo: false,
      created_at: new Date(t0 + 900_000 + i * 30_000).toISOString(),
    });
  });
  alerts.push({
    id: 'seed-alert-sunita-i1',
    patient_id: 'sunita',
    instruction_id: 'sunita-i1',
    kind: 'not_understood',
    reason: 'Critical instruction still "wrong" after 2 retries',
    transcript: 'Pata nahi, theek lage toh band',
    resolved: false,
    created_at: new Date(t0 + 995_000).toISOString(),
  });

  // Lakshmi (Kannada) completed 2 of 3 critical items → "In progress"
  attempts.push(
    {
      id: 'seed-lakshmi-i1',
      patient_id: 'lakshmi',
      instruction_id: 'lakshmi-i1',
      session_kind: 'discharge',
      attempt_no: 1,
      transcript: 'ಪ್ರತಿದಿನ ತಿಂಡಿಯ ನಂತರ 12 ತಿಂಗಳು ಡಾಕ್ಟರ್ ಹೇಳಿದಾಗ ಮಾತ್ರ ನಿಲ್ಲಿಸಿ',
      verdict: 'understood',
      missing: [],
      grader_detail: 'rule=understood; ai=off (key not set); final=understood',
      demo: false,
      created_at: new Date(t0 + 1_200_000).toISOString(),
    },
    {
      id: 'seed-lakshmi-i2',
      patient_id: 'lakshmi',
      instruction_id: 'lakshmi-i2',
      session_kind: 'discharge',
      attempt_no: 1,
      transcript: 'ಪ್ರತಿದಿನ ಮಧ್ಯಾಹ್ನದ ಊಟದ ನಂತರ',
      verdict: 'understood',
      missing: [],
      grader_detail: 'rule=understood; ai=off (key not set); final=understood',
      demo: false,
      created_at: new Date(t0 + 1_240_000).toISOString(),
    },
  );

  // Fatima (English) completed 1 of 3 critical items + 1 out-of-plan question → "In progress"
  attempts.push({
    id: 'seed-fatima-i1',
    patient_id: 'fatima',
    instruction_id: 'fatima-i1',
    session_kind: 'discharge',
    attempt_no: 1,
    transcript: 'Every day at night, stop only when doctor says',
    verdict: 'understood',
    missing: [],
    grader_detail: 'rule=understood; ai=off (key not set); final=understood',
    demo: false,
    created_at: new Date(t0 + 1_500_000).toISOString(),
  });
  questions.push({
    id: 'seed-q-fatima-1',
    patient_id: 'fatima',
    instruction_id: 'fatima-i1',
    session_kind: 'discharge',
    transcript: 'Can ammi drink green tea or eat palak while taking warfarin?',
    created_at: new Date(t0 + 1_470_000).toISOString(),
  });

  return { patients, instructions, attempts, alerts, questions, variants: [], history: [], answers: [], doses: seedDoses(now), cases: seedCases(now, instructions), plans: [] };
}

export function patientLangLabel(l: Lang): string {
  return { hi: 'Hindi', kn: 'Kannada', en: 'English' }[l];
}
