// Every word on the family's screens. Hindi has two scripts: Roman (how many people text) and Devanagari
// (how many older readers read). The family picks; spoken Hindi always uses Devanagari.
import { toSpokenHindi } from '../../shared/hindiSpeech';
import type { CaseOwner } from '../../shared/cases/types';
import type { Lang } from '../../shared/types';

export type Script = 'roman' | 'dev';
interface T {
  hi: string;
  dev: string;
  en: string;
  kn: string;
}

export const TEXT = {
  ask: { hi: 'Kya pareshani hai?', dev: 'क्या परेशानी है?', en: 'What is the problem?', kn: 'ಏನು ತೊಂದರೆ?' },
  press: { hi: 'Dabaiye aur boliye', dev: 'दबाइए और बोलिए', en: 'Press and speak', kn: 'ಒತ್ತಿ ಮಾತನಾಡಿ' },
  listening: { hi: 'Sun raha hoon…', dev: 'सुन रहा हूँ…', en: 'Listening…', kn: 'ಕೇಳುತ್ತಿದ್ದೇನೆ…' },
  thinking: { hi: 'Ek minute…', dev: 'एक मिनट…', en: 'One moment…', kn: 'ಒಂದು ನಿಮಿಷ…' },
  speaking: { hi: 'Suniye…', dev: 'सुनिए…', en: 'Please listen…', kn: 'ಕೇಳಿ…' },
  another: { hi: 'Aur kuch batana hai', dev: 'और कुछ बताना है', en: 'Tell us something else', kn: 'ಇನ್ನೇನಾದರೂ ಹೇಳಬೇಕು' },
  sent: { hi: 'Bheja gaya', dev: 'भेजा गया', en: 'Sent', kn: 'ಕಳುಹಿಸಲಾಗಿದೆ' },
  looking: { hi: 'Dekh rahe hain', dev: 'देख रहे हैं', en: 'Being looked at', kn: 'ನೋಡುತ್ತಿದ್ದಾರೆ' },
  answered: { hi: 'Jawab aa gaya', dev: 'जवाब आ गया', en: 'Answer is here', kn: 'ಉತ್ತರ ಬಂದಿದೆ' },
  understood: { hi: 'Samajh aa gaya', dev: 'समझ आ गया', en: 'Understood', kn: 'ಅರ್ಥವಾಯಿತು' },
  solved: { hi: 'Suljh gaya', dev: 'सुलझ गया', en: 'Solved', kn: 'ಬಗೆಹರಿಯಿತು' },
  your_words: { hi: 'Aapne kaha', dev: 'आपने कहा', en: 'You said', kn: 'ನೀವು ಹೇಳಿದ್ದು' },
  says: { hi: 'ka jawab', dev: 'का जवाब', en: "'s answer", kn: ' ಉತ್ತರ' },
  play: { hi: 'Jawab suniye', dev: 'जवाब सुनिए', en: 'Hear the answer', kn: 'ಉತ್ತರ ಕೇಳಿ' },
  again: { hi: 'Phir se suniye', dev: 'फिर से सुनिए', en: 'Hear it again', kn: 'ಮತ್ತೆ ಕೇಳಿ' },
  once_more: { hi: 'Yeh reh gaya', dev: 'यह रह गया', en: 'This was missing', kn: 'ಇದು ಉಳಿದಿದೆ' },
  speak: { hi: 'Boliye', dev: 'बोलिए', en: 'Speak', kn: 'ಮಾತನಾಡಿ' },
  yes: { hi: 'Haan', dev: 'हाँ', en: 'Yes', kn: 'ಹೌದು' },
  no: { hi: 'Nahi', dev: 'नहीं', en: 'No', kn: 'ಇಲ್ಲ' },
  will_call: { hi: 'Aapko phone aayega', dev: 'आपको फ़ोन आएगा', en: 'They will phone you', kn: 'ನಿಮಗೆ ಕರೆ ಬರುತ್ತದೆ' },
  open: { hi: 'Aapki baatein', dev: 'आपकी बातें', en: 'Your problems', kn: 'ನಿಮ್ಮ ವಿಷಯಗಳು' },
  today: { hi: 'Aaj ki dawai', dev: 'आज की दवाई', en: "Today's medicines", kn: 'ಇಂದಿನ ಔಷಧಿ' },
  given: { hi: 'De di', dev: 'दे दी', en: 'Given', kn: 'ಕೊಟ್ಟಿದೆ' },
  missed: { hi: 'Chhoot gayi', dev: 'छूट गई', en: 'Missed', kn: 'ತಪ್ಪಿದೆ' },
  cabinet: { hi: 'Ghar ki dawaiyan', dev: 'घर की दवाइयाँ', en: 'Medicines at home', kn: 'ಮನೆಯಲ್ಲಿರುವ ಔಷಧಿ' },
  card: { hi: 'Doctor ko dikhane ka card', dev: 'डॉक्टर को दिखाने का कार्ड', en: 'Card for any doctor', kn: 'ಡಾಕ್ಟರ್‌ಗೆ ತೋರಿಸುವ ಕಾರ್ಡ್' },
  card_help: {
    hi: 'Dentist ya koi bhi doctor ise phone se scan kare. Unhe stent aur dawai ka pata chal jayega.',
    dev: 'डेंटिस्ट या कोई भी डॉक्टर इसे फ़ोन से स्कैन करे। उन्हें स्टेंट और दवाई का पता चल जाएगा।',
    en: 'Let a dentist or any doctor scan this. They will see the stent and the medicines.',
    kn: 'ದಂತವೈದ್ಯರು ಅಥವಾ ಯಾವುದೇ ಡಾಕ್ಟರ್ ಇದನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡಲಿ. ಅವರಿಗೆ ಸ್ಟೆಂಟ್ ಮತ್ತು ಔಷಧಿ ತಿಳಿಯುತ್ತದೆ.',
  },
  open_card: { hi: 'Card kholiye', dev: 'कार्ड खोलिए', en: 'Open the card', kn: 'ಕಾರ್ಡ್ ತೆರೆಯಿರಿ' },
  family: { hi: 'Parivaar', dev: 'परिवार', en: 'Family', kn: 'ಕುಟುಂಬ' },
  photo: { hi: 'Strip ki photo lijiye', dev: 'स्ट्रिप की फ़ोटो लीजिए', en: 'Take a photo of the strip', kn: 'ಸ್ಟ್ರಿಪ್ ಫೋಟೋ ತೆಗೆಯಿರಿ' },
  reading: { hi: 'Strip padh raha hoon…', dev: 'स्ट्रिप पढ़ रहा हूँ…', en: 'Reading the strip…', kn: 'ಸ್ಟ್ರಿಪ್ ಓದುತ್ತಿದ್ದೇನೆ…' },
  how_many: { hi: 'Kitni goliyan hain?', dev: 'कितनी गोलियाँ हैं?', en: 'How many tablets?', kn: 'ಎಷ್ಟು ಮಾತ್ರೆ ಇವೆ?' },
  add: { hi: 'Theek hai, jodiye', dev: 'ठीक है, जोड़िए', en: 'Add it', kn: 'ಸರಿ, ಸೇರಿಸಿ' },
  cancel: { hi: 'Rehne dijiye', dev: 'रहने दीजिए', en: 'Cancel', kn: 'ಬೇಡ' },
  empty_cabinet: {
    hi: 'Ghar mein jitni strip hain, sabki photo lijiye. Purani wali bhi.',
    dev: 'घर में जितनी स्ट्रिप हैं, सबकी फ़ोटो लीजिए। पुरानी वाली भी।',
    en: 'Take a photo of every strip in the house. The old ones too.',
    kn: 'ಮನೆಯಲ್ಲಿರುವ ಎಲ್ಲಾ ಸ್ಟ್ರಿಪ್‌ಗಳ ಫೋಟೋ ತೆಗೆಯಿರಿ. ಹಳೆಯವೂ ಸಹ.',
  },
  right_strip: { hi: 'Sahi goli', dev: 'सही गोली', en: 'Right medicine', kn: 'ಸರಿಯಾದ ಮಾತ್ರೆ' },
  same_medicine: { hi: 'Wahi dawai hai jo plan mein hai', dev: 'वही दवाई है जो प्लान में है', en: 'The same medicine as in the plan', kn: 'ಯೋಜನೆಯಲ್ಲಿರುವ ಅದೇ ಔಷಧಿ' },
  ask_pharmacist: { hi: 'Pharmacist jaanch karenge', dev: 'फ़ार्मासिस्ट जाँच करेंगे', en: 'The pharmacist will check', kn: 'ಫಾರ್ಮಸಿಸ್ಟ್ ಪರಿಶೀಲಿಸುತ್ತಾರೆ' },
  twice: { hi: 'Ek hi dawai do strip mein hai', dev: 'एक ही दवाई दो स्ट्रिप में है', en: 'The same medicine is in two strips', kn: 'ಒಂದೇ ಔಷಧಿ ಎರಡು ಸ್ಟ್ರಿಪ್‌ನಲ್ಲಿದೆ' },
  other_strength: { hi: 'Taakat plan se alag hai', dev: 'ताक़त प्लान से अलग है', en: 'The strength differs from the plan', kn: 'ಶಕ್ತಿ ಯೋಜನೆಗಿಂತ ಬೇರೆ' },
  not_in_plan: { hi: 'Yeh plan mein nahi hai', dev: 'यह प्लान में नहीं है', en: 'This is not in the plan', kn: 'ಇದು ಯೋಜನೆಯಲ್ಲಿಲ್ಲ' },
  unreadable: { hi: 'Naam saaf nahi dikha. Roshni mein phir se lijiye.', dev: 'नाम साफ़ नहीं दिखा। रोशनी में फिर से लीजिए।', en: 'The name was not clear. Try again in better light.', kn: 'ಹೆಸರು ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ಬೆಳಕಿನಲ್ಲಿ ಮತ್ತೆ ತೆಗೆಯಿರಿ.' },
  not_home: { hi: 'Yeh abhi ghar mein nahi hai', dev: 'यह अभी घर में नहीं है', en: 'Not in the house yet', kn: 'ಇದು ಇನ್ನೂ ಮನೆಯಲ್ಲಿಲ್ಲ' },
  days_left: { hi: 'din ki bachi hai', dev: 'दिन की बची है', en: 'days left', kn: 'ದಿನಕ್ಕೆ ಇದೆ' },
  tablets: { hi: 'goliyan', dev: 'गोलियाँ', en: 'tablets', kn: 'ಮಾತ್ರೆ' },
  remove: { hi: 'Hataiye', dev: 'हटाइए', en: 'Remove', kn: 'ತೆಗೆಯಿರಿ' },
  call108: { hi: 'Abhi dabaiye', dev: 'अभी दबाइए', en: 'Press to call', kn: 'ಈಗಲೇ ಒತ್ತಿ' },
  no_mic: { hi: 'Mic band hai. Phone ki setting mein mic chalu kijiye.', dev: 'माइक बंद है। फ़ोन की सेटिंग में माइक चालू कीजिए।', en: 'The microphone is off. Turn it on in the phone settings.', kn: 'ಮೈಕ್ ಆಫ್ ಆಗಿದೆ. ಫೋನ್ ಸೆಟ್ಟಿಂಗ್‌ನಲ್ಲಿ ಆನ್ ಮಾಡಿ.' },
  no_net: { hi: 'Network nahi hai. Thodi der mein phir se boliye.', dev: 'नेटवर्क नहीं है। थोड़ी देर में फिर से बोलिए।', en: 'No network. Please try again in a moment.', kn: 'ನೆಟ್‌ವರ್ಕ್ ಇಲ್ಲ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಹೇಳಿ.' },
  not_heard: { hi: 'Sunai nahi diya. Phir se boliye.', dev: 'सुनाई नहीं दिया। फिर से बोलिए।', en: 'I did not hear that. Please say it again.', kn: 'ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೆ ಹೇಳಿ.' },
  ok: { hi: 'Theek hai', dev: 'ठीक है', en: 'OK', kn: 'ಸರಿ' },
  namaste: { hi: 'Namaste', dev: 'नमस्ते', en: 'Hello', kn: 'ನಮಸ್ಕಾರ' },
  day: { hi: 'Din', dev: 'दिन', en: 'Day', kn: 'ದಿನ' },
  tab_home: { hi: 'Ghar', dev: 'घर', en: 'Home', kn: 'ಮನೆ' },
  tab_med: { hi: 'Dawai', dev: 'दवाई', en: 'Medicines', kn: 'ಔಷಧಿ' },
  tab_days: { hi: '30 din', dev: '30 दिन', en: '30 days', kn: '30 ದಿನ' },
  tab_card: { hi: 'Card', dev: 'कार्ड', en: 'Card', kn: 'ಕಾರ್ಡ್' },
  morning: { hi: 'Subah', dev: 'सुबह', en: 'Morning', kn: 'ಬೆಳಿಗ್ಗೆ' },
  afternoon: { hi: 'Dopahar', dev: 'दोपहर', en: 'Afternoon', kn: 'ಮಧ್ಯಾಹ್ನ' },
  night: { hi: 'Raat', dev: 'रात', en: 'Night', kn: 'ರಾತ್ರಿ' },
  next_dose: { hi: 'Agli dawai', dev: 'अगली दवाई', en: 'Next medicine', kn: 'ಮುಂದಿನ ಔಷಧಿ' },
  gave: { hi: 'Haan, de di', dev: 'हाँ, दे दी', en: 'Yes, given', kn: 'ಹೌದು, ಕೊಟ್ಟೆ' },
  not_given: { hi: 'Nahi di', dev: 'नहीं दी', en: 'Not given', kn: 'ಕೊಟ್ಟಿಲ್ಲ' },
  how: { hi: 'Suniye kaise deni hai', dev: 'सुनिए कैसे देनी है', en: 'Hear how to give it', kn: 'ಹೇಗೆ ಕೊಡಬೇಕು ಕೇಳಿ' },
  all_given: { hi: 'Aaj ki saari dawai ho gayi', dev: 'आज की सारी दवाई हो गई', en: 'All of today’s medicines are done', kn: 'ಇಂದಿನ ಎಲ್ಲಾ ಔಷಧಿ ಆಯಿತು' },
  due_now: { hi: 'Samay ho gaya', dev: 'समय हो गया', en: 'Time now', kn: 'ಸಮಯವಾಗಿದೆ' },
  visit: { hi: 'Doctor ko dikhana hai', dev: 'डॉक्टर को दिखाना है', en: 'Doctor visit', kn: 'ಡಾಕ್ಟರ್ ಭೇಟಿ' },
  j_learn: { hi: 'Dawai samajhna', dev: 'दवाई समझना', en: 'Learning the medicines', kn: 'ಔಷಧಿ ತಿಳಿಯುವುದು' },
  j_call: { hi: 'Hospital ka phone', dev: 'हॉस्पिटल का फ़ोन', en: 'Call from the hospital', kn: 'ಆಸ್ಪತ್ರೆಯಿಂದ ಕರೆ' },
  j_remind: { hi: 'Yaad dilane ka phone', dev: 'याद दिलाने का फ़ोन', en: 'Reminder call', kn: 'ನೆನಪಿನ ಕರೆ' },
  j_end: { hi: '30 din poore', dev: '30 दिन पूरे', en: '30 days complete', kn: '30 ದಿನ ಪೂರ್ಣ' },
  j_danger: { hi: 'Khatre ka nishaan bataya', dev: 'ख़तरे का निशान बताया', en: 'Danger sign reported', kn: 'ಅಪಾಯದ ಲಕ್ಷಣ ತಿಳಿಸಲಾಗಿದೆ' },
  now: { hi: 'Abhi', dev: 'अभी', en: 'Now', kn: 'ಈಗ' },
  done: { hi: 'Ho gaya', dev: 'हो गया', en: 'Done', kn: 'ಆಯಿತು' },
  left_out: { hi: 'Reh gaya', dev: 'रह गया', en: 'Not done yet', kn: 'ಉಳಿದಿದೆ' },
  plan_title: { hi: 'Ghar ke pehle 30 din', dev: 'घर के पहले 30 दिन', en: 'The first 30 days at home', kn: 'ಮನೆಯಲ್ಲಿ ಮೊದಲ 30 ದಿನ' },
  people: { hi: 'Aapke saath', dev: 'आपके साथ', en: 'With you', kn: 'ನಿಮ್ಮ ಜೊತೆ' },
  role_gives: { hi: 'Dawai ki zimmedari', dev: 'दवाई की ज़िम्मेदारी', en: 'Gives the medicines', kn: 'ಔಷಧಿ ಕೊಡುವವರು' },
  role_decides: { hi: 'Faisle mein saath', dev: 'फ़ैसले में साथ', en: 'Helps decide', kn: 'ನಿರ್ಧಾರದಲ್ಲಿ ಜೊತೆ' },
  role_nearby: { hi: 'Paas mein', dev: 'पास में', en: 'Lives nearby', kn: 'ಹತ್ತಿರದಲ್ಲಿದ್ದಾರೆ' },
} satisfies Record<string, T>;

const OWNERS: Record<CaseOwner, T> = {
  doctor: { hi: 'Heart doctor', dev: 'हार्ट डॉक्टर', en: 'Heart doctor', kn: 'ಹೃದಯದ ಡಾಕ್ಟರ್' },
  nurse: { hi: 'Nurse', dev: 'नर्स', en: 'Nurse', kn: 'ನರ್ಸ್' },
  pharmacist: { hi: 'Pharmacist', dev: 'फ़ार्मासिस्ट', en: 'Pharmacist', kn: 'ಫಾರ್ಮಸಿಸ್ಟ್' },
  opd_desk: { hi: 'OPD desk', dev: 'ओपीडी डेस्क', en: 'OPD desk', kn: 'ಒಪಿಡಿ ಡೆಸ್ಕ್' },
  asha: { hi: 'ASHA didi', dev: 'आशा दीदी', en: 'ASHA worker', kn: 'ಆಶಾ ಕಾರ್ಯಕರ್ತೆ' },
  family: { hi: 'Aap', dev: 'आप', en: 'You', kn: 'ನೀವು' },
};

/** Grader point names (English, for the ward) in the family's words. */
const POINTS: Record<string, T> = {
  'the tablet continues': { hi: 'Goli roz deni hai', dev: 'गोली रोज़ देनी है', en: 'The tablet continues every day', kn: 'ಮಾತ್ರೆ ಪ್ರತಿದಿನ ಕೊಡಬೇಕು' },
  'only the heart doctor can stop it': { hi: 'Sirf heart doctor ise band kar sakte hain', dev: 'सिर्फ़ हार्ट डॉक्टर इसे बंद कर सकते हैं', en: 'Only the heart doctor can stop it', kn: 'ಹೃದಯದ ಡಾಕ್ಟರ್ ಮಾತ್ರ ನಿಲ್ಲಿಸಬಹುದು' },
  'see a doctor today': { hi: 'Aaj hi doctor ko dikhana hai', dev: 'आज ही डॉक्टर को दिखाना है', en: 'See a doctor today', kn: 'ಇಂದೇ ಡಾಕ್ಟರ್‌ಗೆ ತೋರಿಸಬೇಕು' },
  'never two doses together': { hi: 'Do goli ek saath nahi deni', dev: 'दो गोली एक साथ नहीं देनी', en: 'Never two doses together', kn: 'ಎರಡು ಮಾತ್ರೆ ಒಟ್ಟಿಗೆ ಕೊಡಬಾರದು' },
  'give only one of the two': { hi: 'Dono mein se sirf ek deni hai', dev: 'दोनों में से सिर्फ़ एक देनी है', en: 'Give only one of the two', kn: 'ಎರಡರಲ್ಲಿ ಒಂದನ್ನು ಮಾತ್ರ ಕೊಡಬೇಕು' },
};

/** Everyday medicine names as the plan writes them, in Devanagari. */
const MEDICINE_DEV: Record<string, string> = {
  'khoon patla karne wali goli': 'ख़ून पतला करने वाली गोली',
  'cholesterol wali goli': 'कोलेस्ट्रॉल वाली गोली',
  'dhadkan wali goli': 'धड़कन वाली गोली',
  aspirin: 'एस्पिरिन',
};

export interface Words {
  /** "blood thinner (clopidogrel)" -> the everyday name, then the name on the strip */
  medicine: (label: string) => { name: string; strip: string };
  /** "6 din baad" */
  inDays: (n: number) => string;
  t: (k: keyof typeof TEXT) => string;
  owner: (o: CaseOwner) => string;
  point: (name: string) => string;
  /** an app sentence (promise, reply) in the chosen script */
  line: (s: string) => string;
  /** "52 minute mein" / "1 ghante mein" */
  within: (ms: number) => string;
}

export function words(lang: Lang, script: Script): Words {
  const pick = (x: T) => (lang === 'hi' ? (script === 'dev' ? x.dev : x.hi) : x[lang]);
  return {
    t: (k) => pick(TEXT[k]),
    owner: (o) => pick(OWNERS[o]),
    point: (n) => (POINTS[n] ? pick(POINTS[n]) : n),
    medicine: (label) => {
      const m = label.match(/^(.*?)\s*\((.*)\)\s*$/);
      const name = m ? m[1] : label;
      return { name: (lang === 'hi' && script === 'dev' && MEDICINE_DEV[name.toLowerCase()]) || name, strip: m ? m[2] : '' };
    },
    inDays: (n) => (n <= 0 ? pick(TEXT.now) : pick({ hi: `${n} din baad`, dev: `${n} दिन बाद`, en: `in ${n} day${n === 1 ? '' : 's'}`, kn: `${n} ದಿನಗಳ ನಂತರ` })),
    line: (s) => (lang === 'hi' && script === 'dev' ? toSpokenHindi(s) : s),
    within: (ms) => {
      const min = Math.max(1, Math.round(ms / 60_000));
      const h = Math.round(min / 60);
      if (min < 60 && min < 59) return pick({ hi: `${min} minute mein`, dev: `${min} मिनट में`, en: `within ${min} min`, kn: `${min} ನಿಮಿಷದಲ್ಲಿ` });
      return pick({ hi: `${h} ghante mein`, dev: `${h} घंटे में`, en: `within ${h} hour${h === 1 ? '' : 's'}`, kn: `${h} ಗಂಟೆಯಲ್ಲಿ` });
    },
  };
}
