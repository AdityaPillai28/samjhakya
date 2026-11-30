// Helpers for nurse-authored discharge instructions and EHR-derived plans.
// Guarantees every Instruction has non-empty simple_text, 3 open-ended questions
// per language, and multilingual key_elements so the rule grader always works.

import { normalize } from './ruleGrader';
import { PLAN_TEMPLATE } from './seed';
import type { Instruction, KeyElement, Lang, Localized, SessionKind } from './types';

export interface DraftInstructionInput {
  text: string;
  stage?: SessionKind;
  critical?: boolean;
  position?: number;
  simple_text?: Partial<Localized>;
  questions?: Partial<Record<Lang, string[]>>;
  key_elements?: KeyElement[];
  danger_phrases?: string[];
  source?: Instruction['source'];
}

const CRITICAL_MED_KEYWORDS = [
  'clopidogrel', 'ticagrelor', 'prasugrel', 'aspirin', 'ecosprin', 'warfarin', 'apixaban', 'rivaroxaban',
  'dabigatran', 'heparin', 'insulin', 'nitroglycerin', 'sorbitrate', '108', 'emergency', 'chest pain',
  'breathless', 'fainting', 'bleeding', 'red flag', 'never stop', 'blood thinner',
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'after', 'before', 'once', 'twice', 'thrice', 'daily', 'every', 'day',
  'days', 'week', 'weeks', 'month', 'months', 'year', 'years', 'tablet', 'tablets', 'tab', 'cap', 'mg',
  'mcg', 'ml', 'take', 'give', 'only', 'when', 'unless', 'doctor', 'says', 'never', 'stop', 'call',
  'follow', 'visit', 'clinic', 'hospital', 'opd', 'morning', 'night', 'evening', 'lunch', 'breakfast',
  'dinner', 'bedtime', 'meals', 'food', 'empty', 'stomach', 'hours', 'minutes',
]);

interface PatternRule {
  test: RegExp;
  element: KeyElement;
  defaultDanger?: string[];
}

const CLINICAL_ELEMENT_RULES: PatternRule[] = [
  {
    test: /\bafter breakfast\b|\bwith breakfast\b|\bnashte ke baad\b/i,
    element: {
      name: 'timing (after breakfast)',
      phrases: ['nashte ke baad', 'nashta ke baad', 'breakfast', 'नाश्ते के बाद', 'ब्रेकफास्ट', 'ತಿಂಡಿ', 'tindi'],
    },
  },
  {
    test: /\bafter lunch\b|\bwith lunch\b|\bafternoon\b|\bdopahar\b/i,
    element: {
      name: 'timing (after lunch)',
      phrases: ['dopahar', 'dophar', 'lunch', 'दोपहर', 'लंच', 'ಮಧ್ಯಾಹ್ನ', 'madhyahna'],
    },
  },
  {
    test: /\bat night\b|\bbedtime\b|\bafter dinner\b|\braat\b|\bh\.?s\.?\b/i,
    element: {
      name: 'timing (at night)',
      phrases: ['raat', 'rat ko', 'night', 'bedtime', 'dinner', 'sone se pehle', 'रात', 'सोने से पहले', 'ರಾತ್ರಿ', 'ratri'],
    },
  },
  {
    test: /\bmorning\b|\bsubah\b|\bempty stomach\b|\bbefore breakfast\b/i,
    element: {
      name: 'timing (morning)',
      phrases: ['subah', 'subha', 'morning', 'savere', 'सुबह', 'सवेरे', 'ಬೆಳಿಗ್ಗೆ', 'ಬೆಳಗ್ಗೆ', 'beligge'],
    },
  },
  {
    test: /\btwice daily\b|\bb\.?i\.?d\.?\b|\bbd\b|\b2 times\b|\bmorning and night\b|\bdo baar\b/i,
    element: {
      name: 'twice daily',
      phrases: ['do baar', 'twice', 'two times', 'subah aur raat', 'morning and night', 'दो बार', 'सुबह और रात', 'ಎರಡು ಬಾರಿ', 'eradu bari'],
    },
    defaultDanger: ['sirf ek baar', 'ek hi baar', 'only once', 'सिर्फ एक बार', 'ಒಂದೇ ಬಾರಿ'],
  },
  {
    test: /\bonce daily\b|\bo\.?d\.?\b|\bevery day\b|\bdaily\b|\broz\b/i,
    element: {
      name: 'every day',
      phrases: ['roz', 'rozana', 'har din', 'daily', 'every day', 'everyday', 'रोज', 'रोजाना', 'ಪ್ರತಿದಿನ', 'ದಿನಾ'],
    },
  },
  {
    test: /\b12 months?\b|\b1 year\b|\bone year\b|\bek saal\b/i,
    element: {
      name: 'duration (12 months)',
      phrases: ['12 month', 'twelve month', '1 year', 'one year', 'year', 'ek saal', 'saal', '12 mahine', 'साल', '12 महीने', 'बारह महीने', 'ವರ್ಷ', '12 ತಿಂಗಳು'],
    },
  },
  {
    test: /\b7 days?\b|\bseven days?\b|\b1 week\b|\bone week\b|\bsaat din\b/i,
    element: {
      name: 'after 7 days',
      phrases: ['7 day', 'seven day', 'week', '7 din', 'saat din', 'hafte', 'hafta', '7 दिन', 'सात दिन', 'हफ्ते', '7 ದಿನ', 'ಏಳು ದಿನ', 'ವಾರ'],
    },
  },
  {
    test: /\bdoctor\b|\bnever stop\b|\bwithout asking\b/i,
    element: {
      name: 'stop rule (only when doctor says)',
      phrases: ['doctor', 'docter', 'daktar', 'डॉक्टर', 'डाक्टर', 'ಡಾಕ್ಟರ್', 'ವೈದ್ಯ'],
    },
    defaultDanger: ['jab tak dard', 'theek lage toh band', 'जब तक दर्द', 'ठीक लगे तो बंद', 'stop when he feels better'],
  },
  {
    test: /\b108\b|\bemergency\b|\bambulance\b/i,
    element: {
      name: 'call 108 / go to emergency',
      phrases: ['108', 'ek sau aath', 'एक सौ आठ', 'one zero eight', 'ambulance', 'emergency', 'hospital', 'एम्बुलेंस', 'इमरजेंसी', 'अस्पताल', 'ಆಂಬುಲೆನ್ಸ್', 'ತುರ್ತು', 'ಆಸ್ಪತ್ರೆ'],
    },
    defaultDanger: ['wait karenge', 'ghar par rukenge', 'kal subah', 'wait till morning', 'घर पर रुक'],
  },
  {
    test: /\bopd\b|\bcardiology\b|\bfollow[- ]?up\b|\bcheck[- ]?up\b/i,
    element: {
      name: 'follow-up clinic / OPD',
      phrases: ['opd', 'cardiology', 'cardio', 'checkup', 'check up', 'hospital', 'doctor', 'ओपीडी', 'कार्डियोलॉजी', 'अस्पताल', 'ಒಪಿಡಿ', 'ಕಾರ್ಡಿಯಾಲಜಿ', 'ಆಸ್ಪತ್ರೆ'],
    },
  },
  {
    test: /\bempty stomach\b|\bkhali pet\b|\bbefore breakfast\b/i,
    element: {
      name: 'empty stomach',
      phrases: ['khali pet', 'khaali pet', 'empty stomach', 'before breakfast', 'before food', 'खाली पेट', 'ಖಾಲಿ ಹೊಟ್ಟೆ'],
    },
  },
  {
    test: /\bweight\b|\bweigh\b/i,
    element: {
      name: 'check weight daily',
      phrases: ['weight', 'wazan', 'vajan', 'weigh', 'वजन', 'ತೂಕ'],
    },
  },
  {
    test: /\bsalt\b|\bfluid\b|\bwater\b|\bnamak\b|\bpani\b/i,
    element: {
      name: 'limit salt / fluids',
      phrases: ['kam namak', 'salt', 'fluid', 'pani', 'water', 'नमक', 'पानी', 'ಉಪ್ಪು', 'ನೀರು'],
    },
  },
];

export function extractTopicLabel(text: string): string {
  const clean = text.split(':')[0].split('(')[0].trim();
  if (clean.length > 0 && clean.length <= 55) return clean;
  return text.split(/\s+/).slice(0, 6).join(' ').trim() || 'this instruction';
}

export function inferCritical(text: string): boolean {
  const lower = text.toLowerCase();
  return CRITICAL_MED_KEYWORDS.some((kw) => lower.includes(kw));
}

export function inferKeyElements(text: string): { key_elements: KeyElement[]; danger_phrases: string[] } {
  const key_elements: KeyElement[] = [];
  const dangerSet = new Set<string>();

  for (const rule of CLINICAL_ELEMENT_RULES) {
    if (rule.test.test(text)) {
      key_elements.push({ name: rule.element.name, phrases: [...rule.element.phrases] });
      for (const d of rule.defaultDanger ?? []) dangerSet.add(d);
    }
  }

  // Extract a numeric duration/dose if not already covered (e.g., "14 days", "3 months", "5 days")
  const durMatch = text.match(/\b(\d+)\s*(days?|weeks?|months?)\b/i);
  if (durMatch && !key_elements.some((k) => k.name.includes('duration') || k.name.includes('7 days'))) {
    const n = durMatch[1];
    const unit = durMatch[2].toLowerCase().replace(/s$/, '');
    const hiUnit = unit === 'day' ? ['din', 'दिन'] : unit === 'week' ? ['hafte', 'hafta', 'हफ्ते'] : ['mahine', 'mahina', 'महीने'];
    const knUnit = unit === 'day' ? ['ದಿನ'] : unit === 'week' ? ['ವಾರ'] : ['ತಿಂಗಳು'];
    key_elements.push({
      name: `${n} ${durMatch[2].toLowerCase()}`,
      phrases: [`${n} ${unit}`, `${n} ${unit}s`, ...hiUnit.map((u) => `${n} ${u}`), ...knUnit.map((u) => `${n} ${u}`)],
    });
  }

  // Extract a meaningful medicine/subject keyword if no timing/action elements matched or as anchor
  if (key_elements.length === 0) {
    const tokens = normalize(text)
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t))
      .slice(0, 3);
    if (tokens.length > 0) {
      key_elements.push({ name: extractTopicLabel(text), phrases: tokens });
    } else {
      key_elements.push({ name: 'key instruction', phrases: [normalize(text).slice(0, 24)].filter(Boolean) });
    }
  }

  return { key_elements, danger_phrases: [...dangerSet] };
}

export function buildDefaultQuestions(text: string): Record<Lang, string[]> {
  const topic = extractTopicLabel(text);
  return {
    hi: [
      `${topic} ke baare mein ghar jaakar aap kya karoge?`,
      `${topic} kab aur kaise karna hai, apne shabdon mein bataiye.`,
      `${topic} ko lekar sabse zaroori baat kya dhyan rakhni hai?`,
    ],
    en: [
      `At home, how will you follow "${topic}"?`,
      `Tell me when and how "${topic}" should be done, in your own words.`,
      `What is the most important rule to remember about "${topic}"?`,
    ],
    kn: [
      `${topic} ಬಗ್ಗೆ ಮನೆಯಲ್ಲಿ ನೀವು ಹೇಗೆ ಅನುಸರಿಸುತ್ತೀರಿ?`,
      `${topic} ಯಾವಾಗ ಮತ್ತು ಹೇಗೆ ಮಾಡಬೇಕು ಎಂದು ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಹೇಳಿ.`,
      `${topic} ಬಗ್ಗೆ ನೆನಪಿಡಬೇಕಾದ ಮುಖ್ಯ ನಿಯಮ ಏನು?`,
    ],
  };
}

export function fillLocalized(partial: Partial<Localized> | undefined, fallbackText: string): Localized {
  const base = partial?.en?.trim() || partial?.hi?.trim() || partial?.kn?.trim() || fallbackText.trim();
  return {
    hi: partial?.hi?.trim() || base,
    en: partial?.en?.trim() || base,
    kn: partial?.kn?.trim() || base,
  };
}

export function matchKnownTemplate(text: string) {
  const lower = text.toLowerCase();
  if (lower.includes('clopidogrel') || lower.includes('blood thinner')) return PLAN_TEMPLATE.find((t) => t.key === 'i1') ?? null;
  if (lower.includes('aspirin') || lower.includes('ecosprin')) return PLAN_TEMPLATE.find((t) => t.key === 'i2') ?? null;
  if (lower.includes('atorvastatin') || lower.includes('rosuvastatin') || lower.includes('cholesterol'))
    return PLAN_TEMPLATE.find((t) => t.key === 'i3') ?? null;
  if (lower.includes('metoprolol') || lower.includes('bisoprolol') || lower.includes('carvedilol'))
    return PLAN_TEMPLATE.find((t) => t.key === 'i4') ?? null;
  if (lower.includes('108') || (lower.includes('chest pain') && lower.includes('emergency')))
    return PLAN_TEMPLATE.find((t) => t.key === 'i5') ?? null;
  if (lower.includes('cardiology') && (lower.includes('opd') || lower.includes('follow')))
    return PLAN_TEMPLATE.find((t) => t.key === 'i6') ?? null;
  return null;
}

export function buildInstructionFromDraft(
  patientId: string,
  id: string,
  position: number,
  draft: DraftInstructionInput,
): Instruction {
  const text = draft.text.trim();
  const inferred = inferKeyElements(text);
  const defQs = buildDefaultQuestions(text);
  const qs: Record<Lang, string[]> = {
    hi: draft.questions?.hi?.filter((s) => s.trim()).length ? draft.questions.hi.filter((s) => s.trim()) : defQs.hi,
    en: draft.questions?.en?.filter((s) => s.trim()).length ? draft.questions.en.filter((s) => s.trim()) : defQs.en,
    kn: draft.questions?.kn?.filter((s) => s.trim()).length ? draft.questions.kn.filter((s) => s.trim()) : defQs.kn,
  };

  return {
    id,
    patient_id: patientId,
    position,
    stage: draft.stage ?? 'discharge',
    text,
    simple_text: fillLocalized(draft.simple_text, text),
    questions: qs,
    critical: draft.critical ?? inferCritical(text),
    key_elements: draft.key_elements?.length ? draft.key_elements : inferred.key_elements,
    danger_phrases: draft.danger_phrases ?? inferred.danger_phrases,
    source: draft.source ?? 'nurse',
  };
}
