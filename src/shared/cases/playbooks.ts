// SAMPLE: needs cardiologist sign-off.
// Every medical sentence the resolution engine can say on its own lives in this one file, so a
// doctor can read and correct it in five minutes. Nothing here is written by an AI at run time.
// Who decides and how fast is also here: owner, deadline, and what the family must explain back.
import type { Localized } from '../types';
import type { CaseCheck, CaseKind, CaseOwner, CaseUrgency } from './types';

export const SIGN_OFF = 'SAMPLE: needs cardiologist sign-off';

export interface PlaybookCheck {
  question: Localized;
  key_elements: CaseCheck['key_elements'];
  danger_phrases: string[];
}

export interface Playbook {
  owner: CaseOwner;
  urgency: CaseUrgency;
  /** minutes until the owner must have replied */
  due_min: number;
  title: string;
  next_step: string;
  promise: Localized;
  check?: PlaybookCheck;
}

const WHAT_NOW: Localized = { hi: 'Toh ab aap kya karenge?', en: 'So what will you do now?', kn: 'ಹಾಗಾದರೆ ಈಗ ನೀವು ಏನು ಮಾಡುತ್ತೀರಿ?' };

export const PLAYBOOKS: Record<CaseKind, Playbook> = {
  emergency: {
    owner: 'doctor',
    urgency: 'now',
    due_min: 10,
    title: 'Danger sign at home',
    next_step: 'Call the family now. Check that 108 is on the way.',
    promise: {
      hi: 'Abhi 108 par call kijiye. Hospital ko khabar de di gayi hai.',
      en: 'Call 108 right now. The hospital has been alerted.',
      kn: 'ಈಗಲೇ 108 ಗೆ ಕರೆ ಮಾಡಿ. ಆಸ್ಪತ್ರೆಗೆ ತಿಳಿಸಲಾಗಿದೆ.',
    },
  },
  symptom: {
    owner: 'doctor',
    urgency: 'today',
    due_min: 60,
    title: 'New symptom: needs a doctor today',
    next_step: 'Decide: come in today, or adjust the plan. Tell the family exactly what to do.',
    promise: {
      hi: 'Yeh aaj hi doctor ko dikhana zaroori hai. Main abhi ward ko bata raha hoon.',
      en: 'A doctor needs to see this today. I am telling the ward now.',
      kn: 'ಇದನ್ನು ಇಂದೇ ಡಾಕ್ಟರ್‌ಗೆ ತೋರಿಸಬೇಕು. ನಾನು ಈಗಲೇ ವಾರ್ಡ್‌ಗೆ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ.',
    },
    check: {
      question: WHAT_NOW,
      key_elements: [
        {
          name: 'see a doctor today',
          phrases: [
            'hospital', 'aspatal', 'doctor ko dikha', 'doctor ke paas', 'emergency', 'aaj hi', 'opd', 'see a doctor', 'go to the doctor', 'come in today', 'today',
            'अस्पताल', 'हॉस्पिटल', 'डॉक्टर को दिखा', 'डॉक्टर के पास', 'इमरजेंसी', 'आज ही', 'ಆಸ್ಪತ್ರೆ', 'ಡಾಕ್ಟರ್ ಹತ್ತಿರ', 'ಇಂದೇ', 'ಇವತ್ತೇ',
          ],
        },
      ],
      danger_phrases: ['kal dekh', 'baad mein dekh', 'apne aap theek', 'rehne do', 'wait and see', 'कल देख', 'बाद में देख', 'अपने आप ठीक', 'ನಾಳೆ ನೋಡ'],
    },
  },
  stop_medicine: {
    owner: 'doctor',
    urgency: 'today',
    due_min: 60,
    title: 'Someone wants to stop a medicine',
    next_step: 'Decide whether the medicine continues. Speak to the outside doctor if a procedure is planned.',
    promise: {
      hi: 'Yeh goli apne aap band mat kijiye. Main aapke heart doctor se abhi poochh raha hoon.',
      en: 'Do not stop this tablet on your own. I am asking your heart doctor right now.',
      kn: 'ಈ ಮಾತ್ರೆಯನ್ನು ನೀವಾಗಿಯೇ ನಿಲ್ಲಿಸಬೇಡಿ. ನಿಮ್ಮ ಹೃದಯದ ಡಾಕ್ಟರ್ ಅವರನ್ನು ಈಗಲೇ ಕೇಳುತ್ತಿದ್ದೇನೆ.',
    },
    check: {
      question: WHAT_NOW,
      key_elements: [
        {
          name: 'the tablet continues',
          phrases: [
            'roz deni', 'roz dena', 'roz leni', 'roz lena', 'roz denge', 'roz dete', 'roz dungi', 'roz doongi', 'roz dunga', 'deni hai', 'dete rahenge', 'deti rahungi', 'deta rahunga',
            'dete rahna', 'lete rahenge', 'chalu rakh', 'jaari rakh', 'jari rakh', 'chalti rahegi', 'deni chahiye', 'har din deni',
            'band nahi', 'nahi band', 'band nahin', 'band mat', 'chhodni nahi', 'nahi chhod', 'rokni nahi', 'nahi rok',
            'continue', 'keep giving', 'keep taking', 'give it every day', 'will not stop', 'won t stop', 'not stop', 'never stop', 'do not stop', 'don t stop',
            'रोज देनी', 'रोज देना', 'रोज लेनी', 'रोज देंगे', 'रोज दूंगी', 'देनी है', 'देते रहेंगे', 'देती रहूंगी', 'चालू रख', 'जारी रख', 'बंद नहीं', 'नहीं बंद', 'बंद मत', 'छोड़नी नहीं', 'नहीं रोक',
            'ದಿನಾ ಕೊಡ', 'ಪ್ರತಿದಿನ ಕೊಡ', 'ಮುಂದುವರಿಸ', 'ಕೊಡ್ತೀನಿ', 'ಕೊಡುತ್ತೇನೆ', 'ಕೊಡ್ತಾ ಇರ್ತೀವಿ', 'ನಿಲ್ಲಿಸುವುದಿಲ್ಲ', 'ನಿಲ್ಲಿಸಲ್ಲ', 'ನಿಲ್ಲಿಸಬಾರದು',
          ],
        },
        {
          name: 'only the heart doctor can stop it',
          phrases: [
            'doctor bole', 'doctor bolein', 'doctor ke bole', 'doctor kahe', 'doctor ke kehne', 'doctor se pooch', 'doctor se puch', 'doctor se poochh', 'doctor hi', 'doctor bata', 'doctor ke bina', 'doctor ki',
            'heart doctor', 'dil ke doctor', 'cardiologist', 'hospital se pooch', 'hospital bole', 'doctor says', 'doctor tells', 'doctor decides', 'ask the doctor', 'ask doctor', 'ask our doctor',
            'ask the heart', 'ask you first', 'the doctor can',
            'डॉक्टर बोले', 'डॉक्टर के बोले', 'डॉक्टर कहे', 'डॉक्टर के कहने', 'डॉक्टर से पूछ', 'डॉक्टर ही', 'डॉक्टर बता', 'हार्ट डॉक्टर', 'दिल के डॉक्टर', 'अस्पताल से पूछ',
            'ಡಾಕ್ಟರ್ ಹೇಳ', 'ಡಾಕ್ಟರ್ ಕೇಳ', 'ಡಾಕ್ಟರನ್ನು ಕೇಳ', 'ಡಾಕ್ಟರ್ ಅವರನ್ನು ಕೇಳ', 'ಹೃದಯದ ಡಾಕ್ಟರ್',
          ],
        },
      ],
      // The stop/not-stop decision itself is made by stopIntent.ts, which understands "band NAHI karenge".
      danger_phrases: ['band kar denge', 'kal se band', 'dentist ne bola toh band', 'बंद कर देंगे', 'कल से बंद', 'ನಿಲ್ಲಿಸ್ತೀವಿ', 'ನಾಳೆಯಿಂದ ನಿಲ್ಲಿಸ', 'we will stop'],
    },
  },
  dose_problem: {
    owner: 'nurse',
    urgency: 'today',
    due_min: 30,
    title: 'Dose missed or given twice',
    next_step: 'Phone the family now. Tell them what to do with the next dose.',
    promise: {
      hi: 'Nurse abhi aapko phone karengi. Tab tak koi aur goli mat dijiye.',
      en: 'The nurse will phone you now. Until then, do not give any other tablet.',
      kn: 'ನರ್ಸ್ ಈಗಲೇ ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತಾರೆ. ಅಲ್ಲಿಯವರೆಗೆ ಬೇರೆ ಮಾತ್ರೆ ಕೊಡಬೇಡಿ.',
    },
    check: {
      question: WHAT_NOW,
      key_elements: [
        {
          name: 'never two doses together',
          phrases: [
            'ek hi goli', 'ek hi deni', 'ek goli', 'sirf ek', 'do nahi', 'double nahi', 'do goli nahi', 'ek saath nahi', 'only one', 'just one', 'not double', 'not two', 'do not double', 'one tablet',
            'एक ही गोली', 'एक ही देनी', 'एक गोली', 'सिर्फ एक', 'दो नहीं', 'डबल नहीं', 'ಒಂದೇ ಮಾತ್ರೆ', 'ಒಂದೇ', 'ಎರಡು ಬೇಡ', 'ಎರಡು ಕೊಡಲ್ಲ',
          ],
        },
      ],
      danger_phrases: ['do goli de denge', 'do goli denge', 'double de denge', 'dono de denge', 'give two', 'दो गोली दे देंगे', 'दो गोली देंगे', 'डबल दे देंगे', 'ಎರಡು ಕೊಡ್ತೀವಿ', 'ಎರಡು ಕೊಡುತ್ತೇವೆ'],
    },
  },
  medicine_supply: {
    owner: 'pharmacist',
    urgency: 'soon',
    due_min: 240,
    title: 'Cannot get the medicine',
    next_step: 'Find stock or a lower-cost version of the same medicine. Tell the family where to get it.',
    promise: {
      hi: 'Yeh goli chhootni nahi chahiye. Main pharmacy se abhi baat karwa raha hoon.',
      en: 'This tablet must not be missed. I am connecting you with the pharmacy now.',
      kn: 'ಈ ಮಾತ್ರೆ ತಪ್ಪಬಾರದು. ನಾನು ಈಗಲೇ ಫಾರ್ಮಸಿಗೆ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ.',
    },
  },
  medicine_mixup: {
    owner: 'pharmacist',
    urgency: 'today',
    due_min: 120,
    title: 'Which strip is right?',
    next_step: 'Check the strip photo. Say which one to give and what to do with the other.',
    promise: {
      hi: 'Dono strip ek saath mat dijiye. Strip ki photo dikhaiye, pharmacist jaanch karenge.',
      en: 'Do not give both strips together. Show a photo of the strip and the pharmacist will check it.',
      kn: 'ಎರಡೂ ಸ್ಟ್ರಿಪ್ ಒಟ್ಟಿಗೆ ಕೊಡಬೇಡಿ. ಸ್ಟ್ರಿಪ್ ಫೋಟೋ ತೋರಿಸಿ, ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲಿಸುತ್ತಾರೆ.',
    },
    check: {
      question: WHAT_NOW,
      key_elements: [
        {
          name: 'give only one of the two',
          phrases: [
            'ek hi strip', 'ek hi goli', 'ek hi deni', 'sirf ek', 'dono nahi', 'dono saath nahi', 'dono mat', 'ek hi', 'only one', 'just one', 'not both', 'only the new', 'only this',
            'एक ही', 'सिर्फ एक', 'दोनों नहीं', 'दोनों साथ नहीं', 'दोनों मत', 'ಒಂದೇ', 'ಎರಡೂ ಬೇಡ', 'ಎರಡೂ ಕೊಡಲ್ಲ',
          ],
        },
      ],
      danger_phrases: ['dono de denge', 'dono denge', 'dono saath denge', 'give both', 'दोनों दे देंगे', 'दोनों देंगे', 'ಎರಡೂ ಕೊಡ್ತೀವಿ', 'ಎರಡೂ ಕೊಡುತ್ತೇವೆ'],
    },
  },
  appointment: {
    owner: 'opd_desk',
    urgency: 'soon',
    due_min: 24 * 60,
    title: 'Help with the OPD visit',
    next_step: 'Arrange the visit: new time, transport, or someone to go along.',
    promise: {
      hi: 'Main OPD desk ko bata raha hoon. Woh aane ka intezaam karwayenge.',
      en: 'I am telling the OPD desk. They will help arrange the visit.',
      kn: 'ನಾನು ಒಪಿಡಿ ಡೆಸ್ಕ್‌ಗೆ ತಿಳಿಸುತ್ತಿದ್ದೇನೆ. ಅವರು ಬರುವ ವ್ಯವಸ್ಥೆ ಮಾಡಿಸುತ್ತಾರೆ.',
    },
  },
  papers: {
    owner: 'opd_desk',
    urgency: 'soon',
    due_min: 24 * 60,
    title: 'Discharge papers needed',
    next_step: 'Send a fresh copy of the papers to the family.',
    promise: {
      hi: 'Koi baat nahi. Hospital aapko naya kaagaz bhej dega.',
      en: 'That is all right. The hospital will send you a new copy.',
      kn: 'ಪರವಾಗಿಲ್ಲ. ಆಸ್ಪತ್ರೆ ನಿಮಗೆ ಹೊಸ ಪ್ರತಿ ಕಳುಹಿಸುತ್ತದೆ.',
    },
  },
  wellbeing: {
    owner: 'nurse',
    urgency: 'today',
    due_min: 60,
    title: 'Family or patient is struggling',
    next_step: 'Call today. Listen first. Offer Tele-MANAS 14416.',
    promise: {
      hi: 'Aapne bataya, yeh achha kiya. Nurse aaj hi aapse baat karengi.',
      en: 'Thank you for telling us. The nurse will talk to you today.',
      kn: 'ನೀವು ಹೇಳಿದ್ದು ಒಳ್ಳೆಯದು. ನರ್ಸ್ ಇಂದೇ ನಿಮ್ಮ ಜೊತೆ ಮಾತನಾಡುತ್ತಾರೆ.',
    },
  },
  question: {
    owner: 'nurse',
    urgency: 'soon',
    due_min: 240,
    title: 'Family question',
    next_step: 'Answer the question. It can be reused for other families.',
    promise: {
      hi: 'Yeh sawaal maine nurse ko bhej diya hai. Nurse aapko jald hi call karengi.',
      en: 'I have sent this question to the nurse. The nurse will call you back soon.',
      kn: 'ಈ ಪ್ರಶ್ನೆಯನ್ನು ನರ್ಸ್‌ಗೆ ಕಳುಹಿಸಿದ್ದೇನೆ. ನರ್ಸ್ ಬೇಗ ಕರೆ ಮಾಡುತ್ತಾರೆ.',
    },
  },
};

/** Added to the 108 sentence only when the puncture site is bleeding. */
export const SITE_BLEED: Localized = {
  hi: 'Jahan se khoon aa raha hai, wahan saaf kapde se zor se dabaye rakhiye.',
  en: 'Press hard on the place that is bleeding with a clean cloth, and keep pressing.',
  kn: 'ರಕ್ತ ಬರುತ್ತಿರುವ ಜಾಗವನ್ನು ಶುಭ್ರ ಬಟ್ಟೆಯಿಂದ ಗಟ್ಟಿಯಾಗಿ ಒತ್ತಿ ಹಿಡಿಯಿರಿ.',
};

/** Words about not wanting to live. Tele-MANAS is the Government of India's free 24×7 mental-health line. */
export const CRISIS_PROMISE: Localized = {
  hi: 'Aap akele nahi hain. Nurse abhi aapko phone karengi. Abhi baat karni ho toh 14416 par call kijiye, din raat muft.',
  en: 'You are not alone. The nurse will phone you now. To talk to someone right away, call 14416, free, day and night.',
  kn: 'ನೀವು ಒಬ್ಬರೇ ಅಲ್ಲ. ನರ್ಸ್ ಈಗಲೇ ಕರೆ ಮಾಡುತ್ತಾರೆ. ಈಗಲೇ ಮಾತನಾಡಲು 14416 ಗೆ ಕರೆ ಮಾಡಿ, ಹಗಲು ರಾತ್ರಿ ಉಚಿತ.',
};

export const CASE_PHRASES: Record<'again' | 'solved' | 'human' | 'unclear' | 'waiting' | 'by_phone' | 'is_it_done', Localized> = {
  again: { hi: 'Ek baar phir suniye.', en: 'Let us go over it once more.', kn: 'ಇನ್ನೊಮ್ಮೆ ಕೇಳಿ.' },
  solved: { hi: 'Bilkul sahi. Yeh baat suljh gayi.', en: 'Exactly right. This is solved.', kn: 'ಸರಿಯಾಗಿದೆ. ಇದು ಬಗೆಹರಿಯಿತು.' },
  human: { hi: 'Koi baat nahi. Nurse abhi aapko phone karengi.', en: 'That is all right. The nurse will phone you now.', kn: 'ಪರವಾಗಿಲ್ಲ. ನರ್ಸ್ ಈಗಲೇ ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತಾರೆ.' },
  unclear: { hi: 'Maaf kijiye, theek se sunai nahi diya. Phir se boliye.', en: "Sorry, I didn't hear that clearly. Please say it again.", kn: 'ಕ್ಷಮಿಸಿ, ಸರಿಯಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ.' },
  waiting: { hi: 'Jawab aate hi main aapko bataunga.', en: 'I will tell you as soon as the answer comes.', kn: 'ಉತ್ತರ ಬಂದ ತಕ್ಷಣ ಹೇಳುತ್ತೇನೆ.' },
  by_phone: { hi: 'Yeh baat nurse phone par khud samjhayengi.', en: 'The nurse will explain this to you on the phone herself.', kn: 'ಇದನ್ನು ನರ್ಸ್ ಫೋನ್‌ನಲ್ಲಿ ತಾವೇ ವಿವರಿಸುತ್ತಾರೆ.' },
  is_it_done: { hi: 'Kya yeh baat suljh gayi? Haan ya nahi boliye.', en: 'Is this solved now? Please say yes or no.', kn: 'ಇದು ಬಗೆಹರಿಯಿತೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.' },
};
