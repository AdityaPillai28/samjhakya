// Compiled sentences are built from a small closed set of words, so their Devanagari is built the same way: word by
// word, and only when EVERY word of the sentence is in this list. One unknown word and the sentence is left alone.
const WORDS = Object.fromEntries(
  `dhyaan ध्यान|dijiye दीजिए|yeh यह|goli गोली|goliyan गोलियाँ|badli बदली|badla बदला|hai है|hain हैं|mg एमजी|roz रोज़|subah सुबह|dopahar दोपहर|raat रात|ko को|ke के|ki की|ka का|khane खाने|nashte नाश्ते
baad बाद|se से|pehle पहले|khaali ख़ाली|pet पेट|aur और|aadhi आधी|ek एक|dedh डेढ़|do दो|teen तीन|deni देनी|poore पूरे|tak तक|din दिन|hafte हफ़्ते|mahine महीने|chalti चलती|rahegi रहेगी|jab जब|doctor डॉक्टर
na न|rokein रोकें|theek ठीक|lage लगे|tab तब|bhi भी|bolein बोलें|tabhi तभी|band बंद|karna करना|ab अब|nahi नहीं|ghar घर|par पर|bachi बची|ho हो|toh तो|alag अलग|rakh रख|kahein कहें|dobara दोबारा|shuru शुरू
khoon ख़ून|patla पतला|karne करने|cholesterol कोलेस्ट्रॉल|dhadkan धड़कन|bp बीपी|peshab पेशाब|gas गैस|sugar शुगर|hospital हॉस्पिटल|cardiology कार्डियोलॉजी|opd ओपीडी|mein में|dikhane दिखाने|aana आना
wazan वज़न|dekhna देखना|likhna लिखना|namak नमक|kam कम|rakhna रखना|kya क्या|kis किस|kisi किसी|cheez चीज़|waqt वक़्त|kab कब|kitne कितने|kiske किसके|kehne कहने|sakti सकती|is इस|karoge करोगे|doge दोगे|kaise कैसे
baare बारे|ne ने|apne अपने|shabdon शब्दों|bataiye बताइए|agar अगर|bilkul बिल्कुल|dhyan ध्यान|khana खाना|kaisa कैसा|banana बनाना|aaj आज|dawai दवाई|sab सब|de दे|di दी
clopidogrel क्लोपिडोग्रेल|aspirin एस्पिरिन|ticagrelor टिकाग्रेलोर|prasugrel प्रासुग्रेल|warfarin वारफ़ेरिन|apixaban एपिक्साबैन|atorvastatin एटोरवास्टैटिन|rosuvastatin रोसुवास्टैटिन|metoprolol मेटोप्रोलोल
bisoprolol बिसोप्रोलोल|carvedilol कार्वेडिलोल|ramipril रैमिप्रिल|enalapril एनालाप्रिल|telmisartan टेल्मिसार्टन|losartan लोसार्टन|amlodipine एम्लोडिपिन|furosemide फ़्यूरोसेमाइड|torsemide टॉरसेमाइड
spironolactone स्पाइरोनोलैक्टोन|pantoprazole पैंटोप्राज़ोल|metformin मेटफ़ॉर्मिन`
    .split(/[|\n]/)
    .map((p) => p.trim().split(' ') as [string, string]),
);

/** Devanagari for a sentence made only of rulebook words, or null. */
export function spellOut(sentence: string): string | null {
  let ok = true;
  const out = sentence.replace(/[A-Za-z]+/g, (w) => {
    const d = WORDS[w.toLowerCase()];
    if (!d) ok = false;
    return d ?? w;
  });
  return ok ? out.replace(/\.(?=\s|$)/g, '।') : null;
}
