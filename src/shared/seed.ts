// Sample data for demonstration — NOT medical advice.
// Ramesh Kumar's plan matches the submitted idea exactly; the other two
// patients reuse the same post-MI template so the dashboard looks real.

import type { Attempt, DbState, Instruction, Lang, Patient } from './types';

type PlanTemplate = Omit<Instruction, 'id' | 'patient_id'> & { key: string };

const DOCTOR = ['doctor', 'docter', 'daktar', 'dactor', 'डॉक्टर', 'डाक्टर', 'डॉक्टर्स', 'ಡಾಕ್ಟರ್', 'ವೈದ್ಯ', 'vaidya'];
const NIGHT = ['raat', 'rat ko', 'night', 'bedtime', 'sone se pehle', 'रात', 'सोने से पहले', 'ರಾತ್ರಿ', 'ratri', 'raatri'];
const MORNING = ['subah', 'subha', 'morning', 'savere', 'सुबह', 'सवेरे', 'ಬೆಳಿಗ್ಗೆ', 'ಬೆಳಗ್ಗೆ', 'beligge'];
const DAILY = ['roz', 'rozana', 'har din', 'daily', 'every day', 'everyday', 'रोज', 'रोजाना', 'हर दिन', 'ಪ್ರತಿದಿನ', 'ದಿನಾ', 'dina'];
const HOSPITAL = ['hospital', 'aspatal', 'haspatal', 'अस्पताल', 'हॉस्पिटल', 'हस्पताल', 'ಆಸ್ಪತ್ರೆ'];

export const PLAN_TEMPLATE: PlanTemplate[] = [
  {
    key: 'i1',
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
        phrases: ['nashte ke baad', 'nashta ke baad', 'naashte ke baad', 'nashte ke bad', 'breakfast', 'नाश्ते के बाद', 'नाश्ता के बाद', 'नाश्ते के बात', 'ब्रेकफास्ट', 'tindi', 'ತಿಂಡಿ'],
      },
      {
        name: 'duration (12 months)',
        phrases: ['saal', 'ek saal', '12 mahine', '12 mahina', 'barah mahine', 'baarah mahine', '12 month', 'twelve month', 'year', 'साल', '12 महीने', 'बारह महीने', '12 महीना', '12 मंथ', 'ವರ್ಷ', 'varsha', '12 ತಿಂಗಳು', 'ಹನ್ನೆರಡು ತಿಂಗಳು'],
      },
      { name: 'stop rule (only when doctor says)', phrases: DOCTOR },
    ],
    danger_phrases: [
      'jab tak dard', 'jab tak chest pain', 'theek lage toh band', 'theek lage to band', 'thik lage to band', 'dard khatam', 'dard band ho',
      'जब तक दर्द', 'जब तक चेस्ट पेन', 'ठीक लगे तो बंद', 'दर्द खत्म', 'दर्द बंद हो',
      'until the pain', 'till the pain', 'stop when he feels better', 'only when pain',
      'ನೋವು ಇರುವವರೆಗೆ', 'ನೋವು ಇರೋವರೆಗೆ', 'ಸರಿ ಆದ ಮೇಲೆ ನಿಲ್ಲಿಸ',
    ],
  },
  {
    key: 'i2',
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
      { name: 'every day', phrases: DAILY },
      { name: 'after lunch', phrases: ['dopahar', 'dophar', 'lunch', 'दोपहर', 'लंच', 'ಮಧ್ಯಾಹ್ನ', 'madhyahna'] },
    ],
    danger_phrases: ['khali pet', 'khaali pet', 'खाली पेट', 'empty stomach', 'jab dard ho', 'जब दर्द हो', 'only when pain', 'ಖಾಲಿ ಹೊಟ್ಟೆ'],
  },
  {
    key: 'i3',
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
    key_elements: [{ name: 'at night', phrases: NIGHT }],
    danger_phrases: [],
  },
  {
    key: 'i4',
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
      { name: 'morning', phrases: MORNING },
      { name: 'night', phrases: NIGHT },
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
      caregiver: 'Suresh',
      caregiver_relation: 'son',
      phone: '+91 90000 00001',
      language: 'hi',
      discharge_date: '',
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
    },
  },
];

export function buildInstructions(patientId: string): Instruction[] {
  return PLAN_TEMPLATE.map(({ key, ...rest }) => ({ ...rest, id: `${patientId}-${key}`, patient_id: patientId }));
}

export function seedState(now = new Date()): DbState {
  const today = now.toISOString().slice(0, 10);
  const patients: Patient[] = PATIENTS.map(({ patient }) => ({
    ...patient,
    discharge_date: today,
    status: 'not_started',
    active_session: null,
  }));
  const instructions = patients.flatMap((p) => buildInstructions(p.id));

  // Joseph's family already finished the check correctly → "All clear".
  const attempts: Attempt[] = [];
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

  return { patients, instructions, attempts, alerts: [], questions: [] };
}

export function patientLangLabel(l: Lang): string {
  return { hi: 'Hindi', kn: 'Kannada', en: 'English' }[l];
}
