// Natural-sounding Hindi speech.
//
// The approved Hindi content is stored in Roman script (readable on screen by nurses, judges and
// code-mixed families). But a Hindi TTS voice reads Roman letters with English phonetics, which
// sounds robotic and foreign. So before speaking, every approved Roman sentence is swapped for its
// Devanagari twin (same words, same meaning, reviewed by hand). Text we have no twin for (e.g. a
// nurse-written instruction) is spoken unchanged.

import { spellOut } from './rulebook/hindiWords';

export const HINDI_DEVANAGARI: Record<string, string> = {
  // ---- engine phrases ----
  'Namaste. Main aapse ghar ki dawaiyon ke baare mein kuch sawaal poochhunga. Apne shabdon mein jawab dijiye.':
    'नमस्ते। मैं आपसे घर की दवाइयों के बारे में कुछ सवाल पूछूँगा। अपने शब्दों में जवाब दीजिए।',
  'Namaste, main hospital se bol raha hoon. Ghar par papa kaise hain, yeh jaanne ke liye kuch sawaal.':
    'नमस्ते, मैं हॉस्पिटल से बोल रहा हूँ। घर पर पापा कैसे हैं, यह जानने के लिए कुछ सवाल।',
  'Bilkul sahi.': 'बिल्कुल सही।',
  'Koi baat nahi, main phir se samjhata hoon.': 'कोई बात नहीं, मैं फिर से समझाता हूँ।',
  'Is baare mein nurse aapse khud baat karengi.': 'इस बारे में नर्स आपसे ख़ुद बात करेंगी।',
  'Yeh main nurse ko bata deta hoon.': 'यह मैं नर्स को बता देता हूँ।',
  'Maaf kijiye, theek se sunai nahi diya. Phir se boliye.': 'माफ़ कीजिए, ठीक से सुनाई नहीं दिया। फिर से बोलिए।',
  'Phir se boliye.': 'फिर से बोलिए।',
  'Abhi 108 par call kijiye.': 'अभी एक सौ आठ पर कॉल कीजिए।',
  'Ek baar poora plan sun lijiye.': 'एक बार पूरा प्लान सुन लीजिए।',
  'Dhanyavaad. Apna aur papa ka khayal rakhiye.': 'धन्यवाद। अपना और पापा का ख़याल रखिए।',

  // ---- 1. Clopidogrel ----
  'Yeh khoon patla karne wali goli roz nashte ke baad leni hai, poore 12 mahine. Yeh goli roz leni hai, dard na ho tab bhi. Doctor bolein tabhi band karna.':
    'यह ख़ून पतला करने वाली गोली रोज़ नाश्ते के बाद लेनी है, पूरे बारह महीने। यह गोली रोज़ लेनी है, दर्द न हो तब भी। डॉक्टर बोलें तभी बंद करना।',
  'Ghar jaake yeh khoon patla karne wali goli kab tak loge?': 'घर जाकर यह ख़ून पतला करने वाली गोली कब तक लोगे?',
  'Yeh khoon patla karne wali goli din mein kab deni hai, aur kitne mahine tak?':
    'यह ख़ून पतला करने वाली गोली दिन में कब देनी है, और कितने महीने तक?',
  'Agar papa ko bilkul dard na ho, toh is goli ka kya karoge? Ise kab aur kaun band karwa sakta hai?':
    'अगर पापा को बिल्कुल दर्द न हो, तो इस गोली का क्या करोगे? इसे कब और कौन बंद करवा सकता है?',
  'Yeh goli din mein kis waqt deni hai?': 'यह गोली दिन में किस वक़्त देनी है?',
  'Yeh goli kitne mahine tak deni hai?': 'यह गोली कितने महीने तक देनी है?',
  'Yeh goli kab, aur kiske kehne par band ho sakti hai?': 'यह गोली कब, और किसके कहने पर बंद हो सकती है?',

  // ---- 2. Aspirin ----
  'Aspirin ki goli roz dopahar ke khane ke baad deni hai. Ek bhi din chhodna nahi.':
    'एस्पिरिन की गोली रोज़ दोपहर के खाने के बाद देनी है। एक भी दिन छोड़ना नहीं।',
  'Aspirin ki goli din mein kab doge?': 'एस्पिरिन की गोली दिन में कब दोगे?',
  'Aspirin wali goli kitne din aur khane ke kaun se time ke baad deni hai?':
    'एस्पिरिन वाली गोली कितने दिन और खाने के कौन से टाइम के बाद देनी है?',
  'Aspirin ki goli ke baare mein mujhe apne shabdon mein samjhaiye.': 'एस्पिरिन की गोली के बारे में मुझे अपने शब्दों में समझाइए।',
  'Aspirin kis kis din deni hai?': 'एस्पिरिन किस किस दिन देनी है?',
  'Aspirin din mein kis khane ke baad deni hai?': 'एस्पिरिन दिन में किस खाने के बाद देनी है?',

  // ---- 3. Atorvastatin ----
  'Atorvastatin, cholesterol wali goli, roz raat ko deni hai.': 'एटोरवास्टैटिन, कोलेस्ट्रॉल वाली गोली, रोज़ रात को देनी है।',
  'Cholesterol wali goli, Atorvastatin, kab deni hai?': 'कोलेस्ट्रॉल वाली गोली, एटोरवास्टैटिन, कब देनी है?',
  'Atorvastatin ki goli din ke kis samay deni hai?': 'एटोरवास्टैटिन की गोली दिन के किस समय देनी है?',
  'Atorvastatin ka samay apne shabdon mein bataiye.': 'एटोरवास्टैटिन का समय अपने शब्दों में बताइए।',

  // ---- 4. Metoprolol ----
  'Metoprolol ki goli din mein do baar deni hai, ek subah aur ek raat ko.': 'मेटोप्रोलोल की गोली दिन में दो बार देनी है, एक सुबह और एक रात को।',
  'Metoprolol ki goli kab kab deni hai?': 'मेटोप्रोलोल की गोली कब कब देनी है?',
  'Dhadkan wali goli, Metoprolol, din mein kitni baar aur kis samay deni hai?':
    'धड़कन वाली गोली, मेटोप्रोलोल, दिन में कितनी बार और किस समय देनी है?',
  'Metoprolol ka poora schedule apne shabdon mein bataiye.': 'मेटोप्रोलोल का पूरा शेड्यूल अपने शब्दों में बताइए।',
  'Raat ke alawa, Metoprolol aur kab deni hai?': 'रात के अलावा, मेटोप्रोलोल और कब देनी है?',
  'Subah ke alawa, Metoprolol aur kab deni hai?': 'सुबह के अलावा, मेटोप्रोलोल और कब देनी है?',

  // ---- 5. Emergency ----
  'Agar seene mein 15 minute se zyada dard ho, saans phoole, pasina aaye ya behoshi ho, toh turant 108 par call karke emergency aaiye. Ghar par mat rukiye.':
    'अगर सीने में पंद्रह मिनट से ज़्यादा दर्द हो, साँस फूले, पसीना आए या बेहोशी हो, तो तुरंत एक सौ आठ पर कॉल करके इमरजेंसी आइए। घर पर मत रुकिए।',
  'Ghar par agar papa ko seene mein dard ho ya saans phoole, toh aap kya karoge?':
    'घर पर अगर पापा को सीने में दर्द हो या साँस फूले, तो आप क्या करोगे?',
  'Kaun se lakshan dikhein toh turant madad leni hai, aur kahan call karoge?':
    'कौन से लक्षण दिखें तो तुरंत मदद लेनी है, और कहाँ कॉल करोगे?',
  'Emergency mein aapka plan kya hoga? Apne shabdon mein bataiye.': 'इमरजेंसी में आपका प्लान क्या होगा? अपने शब्दों में बताइए।',
  'Kaun si takleef ho toh turant 108 bulana hai?': 'कौन सी तकलीफ़ हो तो तुरंत एक सौ आठ बुलाना है?',
  'Aisa ho toh aap turant kya karoge, kise phone karoge?': 'ऐसा हो तो आप तुरंत क्या करोगे, किसे फ़ोन करोगे?',

  // ---- 6. Follow-up OPD ----
  'Saat din baad hospital ki cardiology OPD mein dikhane aana hai.': 'सात दिन बाद हॉस्पिटल की कार्डियोलॉजी ओपीडी में दिखाने आना है।',
  'Hospital dobara kab dikhane aana hai, aur kahan?': 'हॉस्पिटल दोबारा कब दिखाने आना है, और कहाँ?',
  'Agli checkup kitne din baad hai, aur kis vibhag mein?': 'अगली चेकअप कितने दिन बाद है, और किस विभाग में?',
  'Follow-up visit ke baare mein apne shabdon mein bataiye.': 'फ़ॉलो-अप विज़िट के बारे में अपने शब्दों में बताइए।',
  'Kitne din baad dikhane aana hai?': 'कितने दिन बाद दिखाने आना है?',
  'Hospital mein kahan, kis vibhag mein dikhana hai?': 'हॉस्पिटल में कहाँ, किस विभाग में दिखाना है?',

  // ---- Day-3 home call ----
  'Roz chaar goliyan: Clopidogrel nashte ke baad, Aspirin dopahar ke khane ke baad, Metoprolol subah aur raat, aur Atorvastatin raat ko.':
    'रोज़ चार गोलियाँ: क्लोपिडोग्रेल नाश्ते के बाद, एस्पिरिन दोपहर के खाने के बाद, मेटोप्रोलोल सुबह और रात, और एटोरवास्टैटिन रात को।',
  'Aaj kaunsi goliyan di?': 'आज कौन सी गोलियाँ दीं?',
  'Aaj subah se ab tak papa ko kaun kaun si dawai di hai?': 'आज सुबह से अब तक पापा को कौन कौन सी दवाई दी है?',
  'Aaj ki goliyon ke naam bataiye.': 'आज की गोलियों के नाम बताइए।',
  'Aspirin ke alawa aaj aur kaunsi goli di?': 'एस्पिरिन के अलावा आज और कौन सी गोली दी?',
  'Khoon patla karne wali goli ke alawa aaj aur kaunsi goli di?': 'ख़ून पतला करने वाली गोली के अलावा आज और कौन सी गोली दी?',
  'Saans phoole ya pairon mein soojan ho toh turant 108 par call kijiye.': 'साँस फूले या पैरों में सूजन हो तो तुरंत एक सौ आठ पर कॉल कीजिए।',
  'Saans phoolna ya pairon mein soojan?': 'साँस फूलना या पैरों में सूजन?',
  'Aaj papa ki tabiyat kaisi hai? Koi takleef?': 'आज पापा की तबीयत कैसी है? कोई तकलीफ़?',
  'Pichhle do din mein koi nayi pareshani hui?': 'पिछले दो दिन में कोई नई परेशानी हुई?',

  // ---- family voice line ----
  'Namaste, yeh hospital ki parivaar line hai. Ilaaj ke baare mein jo bhi sawaal ho, boliye.':
    'नमस्ते, यह हॉस्पिटल की परिवार लाइन है। इलाज के बारे में जो भी सवाल हो, बोलिए।',
  'Hospital ka jawab hai:': 'हॉस्पिटल का जवाब है:',
  'Aapke discharge plan mein likha hai:': 'आपके डिस्चार्ज प्लान में लिखा है:',
  'Yeh sawaal maine nurse ko bhej diya hai. Nurse aapko jald hi call karengi.':
    'यह सवाल मैंने नर्स को भेज दिया है। नर्स आपको जल्द ही कॉल करेंगी।',
  'Abhi 108 par call kijiye. Hospital ko khabar de di gayi hai.': 'अभी एक सौ आठ पर कॉल कीजिए। हॉस्पिटल को ख़बर दे दी गई है।',

  // ---- dose reminders ----
  'Dawai ka samay ho gaya hai.': 'दवाई का समय हो गया है।',
  'ki goli de di? Haan ya nahi boliye.': 'की गोली दे दी? हाँ या नहीं बोलिए।',
  'Bahut achha. Dhanyavaad.': 'बहुत अच्छा। धन्यवाद।',
  'Theek hai. Maine nurse ko bata diya hai, woh aapko call karengi.': 'ठीक है। मैंने नर्स को बता दिया है, वो आपको कॉल करेंगी।',
  'Samajh nahi aaya. Haan ya nahi boliye.': 'समझ नहीं आया। हाँ या नहीं बोलिए।',

  // ---- voice consent (DPDP Act 2023) ----
  'Agle tees din hospital aapko dawai aur tabiyat ke baare mein phone karega. Aapki baatein sirf ilaaj ke liye hospital ke paas rahengi. Kya aap raazi hain? Haan ya nahi boliye.':
    'अगले तीस दिन हॉस्पिटल आपको दवाई और तबीयत के बारे में फ़ोन करेगा। आपकी बातें सिर्फ़ इलाज के लिए हॉस्पिटल के पास रहेंगी। क्या आप राज़ी हैं? हाँ या नहीं बोलिए।',
  'Dhanyavaad. Aapki sahmati darj ho gayi hai.': 'धन्यवाद। आपकी सहमति दर्ज हो गई है।',
  'Theek hai, hum aapko phone nahi karenge. Nurse aapse baat karengi.': 'ठीक है, हम आपको फ़ोन नहीं करेंगे। नर्स आपसे बात करेंगी।',

  // ---- medicine names (also fixes them inside nurse-written answers) ----
  Clopidogrel: 'क्लोपिडोग्रेल',
  Aspirin: 'एस्पिरिन',
  Atorvastatin: 'एटोरवास्टैटिन',
  Metoprolol: 'मेटोप्रोलोल',
  Warfarin: 'वारफ़रिन',
  Furosemide: 'फ़्यूरोसेमाइड',
  // pill-strip check
  'Haan, yahi sahi goli hai.': 'हाँ, यही सही गोली है।',
  'Naam sahi hai, lekin is par taakat alag likhi hai. Nurse ise check karengi.':
    'नाम सही है, लेकिन इस पर ताक़त अलग लिखी है। नर्स इसे चेक करेंगी।',
  'Is patte mein ek se zyada dawai hai. Nurse aapko ise samjha dengi.':
    'इस पत्ते में एक से ज़्यादा दवाई है। नर्स आपको इसे समझा देंगी।',
  'Patta saaf nahi dikha. Koi baat nahi, aage badhte hain.': 'पत्ता साफ़ नहीं दिखा। कोई बात नहीं, आगे बढ़ते हैं।',

  // ---- problem cases (Aditya): see src/shared/cases/playbooks.ts ----
  'Yeh aaj hi doctor ko dikhana zaroori hai. Main abhi ward ko bata raha hoon.': 'यह आज ही डॉक्टर को दिखाना ज़रूरी है। मैं अभी वार्ड को बता रहा हूँ।',
  'Yeh goli apne aap band mat kijiye. Main aapke heart doctor se abhi poochh raha hoon.': 'यह गोली अपने आप बंद मत कीजिए। मैं आपके हार्ट डॉक्टर से अभी पूछ रहा हूँ।',
  'Nurse abhi aapko phone karengi. Tab tak koi aur goli mat dijiye.': 'नर्स अभी आपको फ़ोन करेंगी। तब तक कोई और गोली मत दीजिए।',
  'Yeh goli chhootni nahi chahiye. Main pharmacy se abhi baat karwa raha hoon.': 'यह गोली छूटनी नहीं चाहिए। मैं फ़ार्मेसी से अभी बात करवा रहा हूँ।',
  'Dono strip ek saath mat dijiye. Strip ki photo dikhaiye, pharmacist jaanch karenge.': 'दोनों स्ट्रिप एक साथ मत दीजिए। स्ट्रिप की फ़ोटो दिखाइए, फ़ार्मासिस्ट जाँच करेंगे।',
  'Main OPD desk ko bata raha hoon. Woh aane ka intezaam karwayenge.': 'मैं ओपीडी डेस्क को बता रहा हूँ। वो आने का इंतज़ाम करवाएँगे।',
  'Koi baat nahi. Hospital aapko naya kaagaz bhej dega.': 'कोई बात नहीं। हॉस्पिटल आपको नया काग़ज़ भेज देगा।',
  'Aapne bataya, yeh achha kiya. Nurse aaj hi aapse baat karengi.': 'आपने बताया, यह अच्छा किया। नर्स आज ही आपसे बात करेंगी।',
  'Aap akele nahi hain. Nurse abhi aapko phone karengi. Abhi baat karni ho toh 14416 par call kijiye, din raat muft.':
    'आप अकेले नहीं हैं। नर्स अभी आपको फ़ोन करेंगी। अभी बात करनी हो तो एक चार चार एक छह पर कॉल कीजिए, दिन रात मुफ़्त।',
  'Jahan se khoon aa raha hai, wahan saaf kapde se zor se dabaye rakhiye.': 'जहाँ से ख़ून आ रहा है, वहाँ साफ़ कपड़े से ज़ोर से दबाए रखिए।',
  'Toh ab aap kya karenge?': 'तो अब आप क्या करेंगे?',
  'Ek baar phir suniye.': 'एक बार फिर सुनिए।',
  'Bilkul sahi. Yeh baat suljh gayi.': 'बिल्कुल सही। यह बात सुलझ गई।',
  'Koi baat nahi. Nurse abhi aapko phone karengi.': 'कोई बात नहीं। नर्स अभी आपको फ़ोन करेंगी।',
  'Jawab aate hi main aapko bataunga.': 'जवाब आते ही मैं आपको बताऊँगा।',
  'Yeh baat nurse phone par khud samjhayengi.': 'यह बात नर्स फ़ोन पर ख़ुद समझाएँगी।',
  'Kya yeh baat suljh gayi? Haan ya nahi boliye.': 'क्या यह बात सुलझ गई? हाँ या नहीं बोलिए।',
  // family line on an ordinary phone (server/lineCall.ts)
  'Namaste, yeh hospital ki parivaar line hai. Boliye, kya pareshani hai?': 'नमस्ते, यह हॉस्पिटल की परिवार लाइन है। बोलिए, क्या परेशानी है?',
  'Aur kuch batana hai? Boliye, ya phone rakh dijiye.': 'और कुछ बताना है? बोलिए, या फ़ोन रख दीजिए।',
  'Dhanyavaad. Apna khayal rakhiye.': 'धन्यवाद। अपना ख़याल रखिए।',
  'Namaste, hospital se aapke liye jawab aaya hai.': 'नमस्ते, हॉस्पिटल से आपके लिए जवाब आया है।',
  'Yeh goli kyun nahi di? Boliye.': 'यह गोली क्यों नहीं दी? बोलिए।',
  'Doctor ne dawai badli hai. Yeh suniye.': 'डॉक्टर ने दवाई बदली है। यह सुनिए।',
  'Dawai ka plan abhi badal raha hai. Hospital se poochiye. Khatra lage toh 108 par call kijiye.': 'दवाई का प्लान अभी बदल रहा है। हॉस्पिटल से पूछिए। ख़तरा लगे तो एक सौ आठ पर कॉल कीजिए।',
  'Doctor dawai ka plan taiyaar kar rahe hain. Khatra lage toh 108 par call kijiye.': 'डॉक्टर दवाई का प्लान तैयार कर रहे हैं। ख़तरा लगे तो एक सौ आठ पर कॉल कीजिए।',
  // the sample answer used in the dentist story
  'Goli band mat kijiye, roz deni hai. Sirf heart doctor bole tabhi band karna.': 'गोली बंद मत कीजिए, रोज़ देनी है। सिर्फ़ हार्ट डॉक्टर बोलें तभी बंद करना।',
  // ---- Daivik: the dentist story on /story (src/components/story/script.ts) ----
  'Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo.':
    'डेंटिस्ट बोल रहा है दाँत निकालने के लिए ख़ून पतला वाली गोली बंद करो।',
  'Goli band mat kijiye. Stent ke baad yeh goli zaroori hai. Dentist se kahiye ki daant nikalne se pehle mujhse baat karein.':
    'गोली बंद मत कीजिए। स्टेंट के बाद यह गोली ज़रूरी है। डेंटिस्ट से कहिए कि दाँत निकालने से पहले मुझसे बात करें।',
  'Theek hai, kal se goli band.': 'ठीक है, कल से गोली बंद।',
  'Goli roz deni hai, doctor bole bina band nahi karni.': 'गोली रोज़ देनी है, डॉक्टर बोले बिना बंद नहीं करनी।',
};

/** Roman keys, longest first, so a sentence is never half-replaced by a shorter key inside it. */
const KEYS = Object.keys(HINDI_DEVANAGARI).sort((a, b) => b.length - a.length);

/**
 * Text to send to a Hindi voice. Every approved Roman sentence inside `text` (re-explanations and
 * summaries join several) is replaced by its Devanagari twin; anything else is left as written.
 */
export function toSpokenHindi(text: string): string {
  let out = text;
  for (const k of KEYS) if (out.includes(k)) out = out.split(k).join(HINDI_DEVANAGARI[k]);
  // sentences compiled by the rulebook: spelled word by word, and only if every word is known
  return /[A-Za-z]/.test(out) ? out.split(/(?<=[.?!।])\s+/).map((s) => (/[A-Za-z]/.test(s) ? spellOut(s) ?? s : s)).join(' ') : out;
}
