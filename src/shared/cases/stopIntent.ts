// "Will this family stop the medicine?" The one question a blood-thinner case must never get wrong.
//
//   "kal se goli band"                         -> stopping (danger)
//   "dentist bole toh band kar denge"          -> stopping (danger): the wrong person decides
//   "doctor bole bina band nahi karni"         -> not stopping
//   "doctor bole tabhi band karenge"           -> not stopping: the treating doctor decides
//   "nahi goli band kar denge" (no comma)      -> stopping: the leading "nahi" answers us, it does not deny the stop
//
// Anything ambiguous counts as stopping: explaining once more is cheap, a clotted stent is not.
import { clausesOf, normalize } from '../ruleGrader';

const STOP = ['band', 'bandh', 'rok', 'ruk', 'chhod', 'chod', 'chhor', 'stop', 'skip', 'बंद', 'बन्द', 'रोक', 'छोड', 'ನಿಲ್ಲಿಸ', 'ಬಿಟ್ಟು', 'ಬಿಡು', 'ಬಿಡ್ತ', 'nillis'];
/** Words a clinician uses for the same thing. */
const STOP_CLINICAL = ['hold', 'withhold', 'discontinue', 'pause', 'interrupt', 'omit', 'cease'];
const NEG = [
  'nahi', 'nahin', 'nai', 'mat', 'na', 'never', 'not', 'dont', 'don', 'wont', 'won', 'no', 'without', 'kabhi',
  'नहीं', 'नही', 'मत', 'ना', 'न', 'ಇಲ್ಲ', 'ಬೇಡ', 'ಬೇಡಿ', 'ಬಾರದು', 'ಕೂಡದು', 'beda', 'baradu',
];
/** Kannada carries the "not" inside the verb: ನಿಲ್ಲಿಸುವುದಿಲ್ಲ, ನಿಲ್ಲಿಸಬಾರದು, ನಿಲ್ಲಿಸಲ್ಲ. */
const NEG_SUFFIX = /(ಿಲ್ಲ|ಬಾರದು|ಲ್ಲ|ಬೇಡ|ಕೂಡದು)/;

const DOCTOR = ['doctor', 'docter', 'daktar', 'dactor', 'cardiologist', 'hospital', 'डॉक्टर', 'डाक्टर', 'अस्पताल', 'ಡಾಕ್ಟರ್', 'ವೈದ್ಯ', 'ಆಸ್ಪತ್ರೆ'];
const ONLY_THEN = [
  'tabhi', 'tab hi', 'jab', 'bole', 'bolein', 'bolenge', 'kahe', 'kahein', 'kahenge', 'pooch', 'puch', 'se pehle', 'only', 'unless', 'until', 'ask', 'says', 'say',
  'तभी', 'जब', 'बोले', 'कहे', 'पूछ', 'से पहले', 'ಹೇಳಿದ', 'ಕೇಳಿ',
];
const WRONG_PERSON = ['dentist', 'daant wale', 'dant wale', 'chemist', 'padosi', 'डेंटिस्ट', 'दांत वाले', 'दाँत वाले', 'केमिस्ट', 'ದಂತ'];
const NO_ASKING = ['bina pooche', 'bina puche', 'bina poochhe', 'poochhe bina', 'pooche bina', 'puche bina', 'without asking', 'बिना पूछे', 'पूछे बिना', 'ಕೇಳದೆ'];

const has = (clause: string, terms: string[]) => terms.some((t) => ` ${clause}`.includes(` ${normalize(t)}`));

/** Returns the clause that says the medicine will be stopped, or null. */
export function findStopIntent(text: string, clinical = false): string | null {
  const stems = (clinical ? [...STOP, ...STOP_CLINICAL] : STOP).map(normalize);
  for (const clause of clausesOf(text)) {
    const tokens = clause.split(' ');
    for (let i = 0; i < tokens.length; i++) {
      const stem = stems.find((s) => tokens[i].startsWith(s));
      if (!stem) continue;
      if (NEG_SUFFIX.test(tokens[i].slice(stem.length))) continue;
      const denied = tokens.some((t, k) => {
        if (!NEG.includes(t) || k === i) return false;
        if (k > i) return k - i <= 2;
        // a leading "nahi …" usually answers our question; it only denies the stop when it is right next to it
        return k === 0 && i > 1 && !['never', 'dont', 'don', 'not', 'mat', 'kabhi', 'मत'].includes(t) ? false : i - k <= 3;
      });
      if (denied) continue;
      if (has(clause, DOCTOR) && has(clause, ONLY_THEN) && !has(clause, WRONG_PERSON) && !has(clause, NO_ASKING)) continue;
      return clause;
    }
  }
  return null;
}
