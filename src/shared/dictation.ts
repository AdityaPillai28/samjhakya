// Turns a nurse's dictated discharge orders into the plain-text format the EHR importer parses.

/** Spoken punctuation and number words that matter in medication orders. */
export function tidyDictation(raw: string): string {
  return raw
    .replace(/\s*\b(new line|next line|full stop|period)\b\s*/gi, '\n')
    .replace(/\bmilligrams?\b/gi, 'mg')
    .replace(/\b(\d+)\s*mg\b/gi, '$1 mg')
    .replace(/\bone oh eight\b/gi, '108')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.charAt(0).toUpperCase() + l.slice(1))
    .map((l) =>
      l
        // "critical clopidogrel …" → "[CRITICAL] Clopidogrel …"
        .replace(/^critical\s+(.)/i, (_m, c: string) => `[CRITICAL] ${c.toUpperCase()}`)
        // "patient Ramesh Kumar 62" → "Patient: Ramesh Kumar, 62"
        .replace(/^patient\s+(?:name\s+)?([^\d,]+?)\s*,?\s*(?:age\s*)?(\d{1,3})\b/i, (_m, n: string, a: string) => `Patient: ${n.trim()}, ${a}`)
        .replace(/^(diagnosis|condition)\s+(?!:)/i, (_m, k: string) => `${k.charAt(0).toUpperCase()}${k.slice(1).toLowerCase()}: `)
        // "Clopidogrel 75 mg once daily…" → "Clopidogrel 75 mg: once daily…" (the parser expects "drug dose: directions")
        .replace(/^((?:\[CRITICAL\] )?[A-Za-z][\w-]*(?: [A-Za-z][\w-]*)? \d+(?:\.\d+)? (?:mg|mcg|ml|units?))\s+(?!:)/i, '$1: '),
    )
    .join('\n');
}
