// Voice consent (Digital Personal Data Protection Act, 2023): before the first home call, the
// family hears in their language what will happen with their data and answers yes or no. The
// answer is stored verbatim with the consent text version, and "no" stops every automated call.
import { parseYesNo } from './doses';
import type { ConsentRecord, Localized } from './types';

export const CONSENT_VERSION = 'v1-2026-12';

export const CONSENT_PROMPT: Localized = {
  hi: 'Agle tees din hospital aapko dawai aur tabiyat ke baare mein phone karega. Aapki baatein sirf ilaaj ke liye hospital ke paas rahengi. Kya aap raazi hain? Haan ya nahi boliye.',
  en: 'For the next thirty days the hospital will call you about the medicines and health. What you say stays with the hospital, only for treatment. Do you agree? Please say yes or no.',
  kn: 'ಮುಂದಿನ ಮೂವತ್ತು ದಿನ ಆಸ್ಪತ್ರೆ ಔಷಧಿ ಮತ್ತು ಆರೋಗ್ಯದ ಬಗ್ಗೆ ನಿಮಗೆ ಕರೆ ಮಾಡುತ್ತದೆ. ನೀವು ಹೇಳಿದ್ದು ಚಿಕಿತ್ಸೆಗೆ ಮಾತ್ರ ಆಸ್ಪತ್ರೆಯಲ್ಲಿ ಇರುತ್ತದೆ. ನೀವು ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
};

export const CONSENT_REPLY: Record<'yes' | 'no' | 'unclear', Localized> = {
  yes: { hi: 'Dhanyavaad. Aapki sahmati darj ho gayi hai.', en: 'Thank you. Your consent is recorded.', kn: 'ಧನ್ಯವಾದ. ನಿಮ್ಮ ಒಪ್ಪಿಗೆ ದಾಖಲಾಗಿದೆ.' },
  no: {
    hi: 'Theek hai, hum aapko phone nahi karenge. Nurse aapse baat karengi.',
    en: 'All right, we will not call you. The nurse will talk to you.',
    kn: 'ಸರಿ, ನಾವು ಕರೆ ಮಾಡುವುದಿಲ್ಲ. ನರ್ಸ್ ನಿಮ್ಮ ಜೊತೆ ಮಾತನಾಡುತ್ತಾರೆ.',
  },
  unclear: { hi: 'Samajh nahi aaya. Haan ya nahi boliye.', en: "Sorry, I didn't get that. Please say yes or no.", kn: 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.' },
};

/** A consent record from a spoken answer; null when the answer was unclear (ask again). */
export function consentFromAnswer(transcript: string, atIso: string): ConsentRecord | null {
  const v = parseYesNo(transcript);
  if (v === 'unclear') return null;
  return { granted: v === 'taken', at: atIso, method: 'voice', transcript, version: CONSENT_VERSION };
}

/** Automated calls are allowed only with recorded consent. */
export function mayCall(consent: ConsentRecord | undefined): boolean {
  return !!consent?.granted;
}
