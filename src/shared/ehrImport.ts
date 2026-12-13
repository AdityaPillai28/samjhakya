// Reads a discharge summary (HL7 FHIR R4, JSON, CSV or plain text) into a patient and the ORDER LINES exactly as
// written. It explains nothing and fills in nothing: the lines become a draft that a nurse checks and a doctor signs.

import type { Lang, Patient } from './types';

export interface ImportedEhrRecord {
  format: 'fhir_r4' | 'json' | 'csv' | 'text';
  patient: Omit<Patient, 'id' | 'status' | 'active_session'> & { id?: string };
  /** order lines, word for word */
  lines: string[];
  warnings: string[];
}

function normalizeLang(v: unknown): Lang {
  const s = String(v ?? '').toLowerCase();
  if (s.startsWith('kn') || s.includes('kannada')) return 'kn';
  if (s.startsWith('en') || s.includes('english')) return 'en';
  return 'hi';
}

function ageFromBirthDate(birthDate?: string): number {
  if (!birthDate) return 60;
  const year = Number(birthDate.slice(0, 4));
  if (!Number.isFinite(year) || year < 1900) return 60;
  const age = new Date().getFullYear() - year;
  return age > 0 && age < 120 ? age : 60;
}

function parseFhirBundle(bundle: any): ImportedEhrRecord {
  const entries: any[] = Array.isArray(bundle?.entry)
    ? bundle.entry.map((e: any) => e?.resource ?? e).filter(Boolean)
    : Array.isArray(bundle)
      ? bundle
      : [bundle];

  const warnings: string[] = [];
  const patRes = entries.find((r) => r?.resourceType === 'Patient');
  if (!patRes) warnings.push('No FHIR Patient resource found — using fallback demographics.');

  const nameObj = Array.isArray(patRes?.name) ? patRes.name[0] : patRes?.name;
  const patName =
    nameObj?.text ||
    [...(Array.isArray(nameObj?.given) ? nameObj.given : []), nameObj?.family].filter(Boolean).join(' ') ||
    'EHR Patient';

  const telecom = Array.isArray(patRes?.telecom) ? patRes.telecom.find((t: any) => t?.system === 'phone' || t?.value) : null;
  const contact = Array.isArray(patRes?.contact) ? patRes.contact[0] : null;
  const related = entries.find((r) => r?.resourceType === 'RelatedPerson');
  const caregiverName =
    contact?.name?.text ||
    [...(Array.isArray(contact?.name?.given) ? contact.name.given : []), contact?.name?.family].filter(Boolean).join(' ') ||
    related?.name?.[0]?.text ||
    'Family caregiver';
  const caregiverRelation =
    contact?.relationship?.[0]?.text ||
    contact?.relationship?.[0]?.coding?.[0]?.display ||
    related?.relationship?.[0]?.text ||
    'family';

  const comm = patRes?.communication?.[0]?.language;
  const lang = normalizeLang(comm?.coding?.[0]?.code ?? comm?.text);
  const mrn = patRes?.identifier?.[0]?.value ? String(patRes.identifier[0].value) : patRes?.id ? String(patRes.id) : undefined;

  const condRes = entries.find((r) => r?.resourceType === 'Condition');
  const condition = condRes?.code?.text || condRes?.code?.coding?.[0]?.display || 'Cardiac discharge';

  const drafts: string[] = [];

  for (const r of entries) {
    if (r?.resourceType === 'MedicationRequest') {
      const med = r.medicationCodeableConcept?.text || r.medicationCodeableConcept?.coding?.[0]?.display || 'Medication';
      // A stopped prescription is a stop order. One entered by mistake or already finished is nobody's order.
      if (r.status === 'entered-in-error' || r.status === 'completed' || r.status === 'draft') {
        warnings.push(`${med}: left out, its status is "${r.status}".`);
        continue;
      }
      if (r.doNotPerform === true || ['stopped', 'cancelled', 'on-hold'].includes(r.status)) {
        drafts.push(`Stop ${med}`);
        continue;
      }
      const dosage = (Array.isArray(r.dosageInstruction) ? r.dosageInstruction : []).map((d: any) => [d?.text, d?.asNeededBoolean && 'SOS'].filter(Boolean).join(' ')).filter(Boolean).join(', ');
      drafts.push(dosage ? `${med}: ${dosage}` : med);
    } else if (r?.resourceType === 'CarePlan' && Array.isArray(r.activity)) {
      for (const act of r.activity) {
        const desc = act?.detail?.description || act?.detail?.code?.text;
        if (!desc) continue;
        drafts.push(String(desc));
      }
    } else if (r?.resourceType === 'ServiceRequest' || r?.resourceType === 'Appointment') {
      const desc = r.code?.text || r.description || r.patientInstruction;
      if (desc) drafts.push(`Follow-up: ${desc}`);
    } else if (r?.resourceType === 'Flag' || r?.resourceType === 'DetectedIssue') {
      const desc = r.code?.text || r.detail;
      if (desc) drafts.push(String(desc));
    }
  }

  if (drafts.length === 0) warnings.push('No MedicationRequest or CarePlan instructions found in FHIR bundle.');

  return {
    format: 'fhir_r4',
    patient: {
      name: patName,
      age: ageFromBirthDate(patRes?.birthDate),
      condition,
      caregiver: caregiverName,
      caregiver_relation: caregiverRelation.toLowerCase(),
      phone: telecom?.value ? String(telecom.value) : '+91 90000 00000',
      language: lang,
      discharge_date: new Date().toISOString().slice(0, 10),
      ehr_mrn: mrn,
      plan_source: 'ehr',
    },
    lines: drafts,
    warnings,
  };
}

function parseStructuredJson(obj: any): ImportedEhrRecord {
  const p = obj.patient ?? obj;
  const rawList: any[] = Array.isArray(obj.instructions) ? obj.instructions : [];
  const drafts = rawList.map((item) => String((typeof item === 'string' ? item : item?.text) ?? '').trim()).filter(Boolean);

  return {
    format: 'json',
    patient: {
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : undefined,
      name: String(p.name || 'Imported Patient'),
      age: Number(p.age) || 60,
      condition: String(p.condition || 'Post-discharge care'),
      caregiver: String(p.caregiver || 'Family caregiver'),
      caregiver_relation: String(p.caregiver_relation || 'family'),
      phone: String(p.phone || '+91 90000 00000'),
      language: normalizeLang(p.language),
      discharge_date: String(p.discharge_date || new Date().toISOString().slice(0, 10)),
      ehr_mrn: p.ehr_mrn ? String(p.ehr_mrn) : undefined,
      plan_source: 'ehr',
    },
    lines: drafts,
    warnings: drafts.length === 0 ? ['No instructions found in JSON payload.'] : [],
  };
}

function splitCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvDischarge(raw: string): ImportedEhrRecord {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
  const idx = (names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const iPatient = idx(['patient']);
  const iAge = idx(['age']);
  const iCond = idx(['condition', 'diagnosis']);
  const iCaregiver = idx(['caregiver']);
  const iPhone = idx(['phone']);
  const iLang = idx(['lang']);
  const iText = idx(['instruction', 'medication', 'text']);

  let patientName = 'CSV Imported Patient';
  let age = 60;
  let condition = 'Cardiac discharge';
  let caregiver = 'Family caregiver';
  let phone = '+91 90000 00000';
  let language: Lang = 'hi';
  const drafts: string[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvRow(lines[r]);
    if (iPatient >= 0 && cols[iPatient]) patientName = cols[iPatient];
    if (iAge >= 0 && Number(cols[iAge])) age = Number(cols[iAge]);
    if (iCond >= 0 && cols[iCond]) condition = cols[iCond];
    if (iCaregiver >= 0 && cols[iCaregiver]) caregiver = cols[iCaregiver];
    if (iPhone >= 0 && cols[iPhone]) phone = cols[iPhone];
    if (iLang >= 0 && cols[iLang]) language = normalizeLang(cols[iLang]);

    const text = iText >= 0 ? cols[iText] : cols.join(' ');
    if (!text) continue;
    drafts.push(text);
  }

  return {
    format: 'csv',
    patient: {
      name: patientName,
      age,
      condition,
      caregiver,
      caregiver_relation: 'family',
      phone,
      language,
      discharge_date: new Date().toISOString().slice(0, 10),
      plan_source: 'ehr',
    },
    lines: drafts,
    warnings: drafts.length === 0 ? ['CSV contained headers but no instruction rows.'] : [],
  };
}

function parsePlainTextDischarge(raw: string): ImportedEhrRecord {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let name = 'Discharge Patient';
  let age = 60;
  let condition = 'Post-hospital discharge';
  let caregiver = 'Family caregiver';
  let caregiver_relation = 'family';
  let phone = '+91 90000 00000';
  let language: Lang = 'hi';
  let ehr_mrn: string | undefined;
  const drafts: string[] = [];

  for (const line of lines) {
    if (/^patient\s*:/i.test(line)) {
      const body = line.replace(/^patient\s*:/i, '').trim();
      const parts = body.split('|').map((s) => s.trim());
      for (const part of parts) {
        if (/^caregiver\s*:/i.test(part)) {
          const cg = part.replace(/^caregiver\s*:/i, '').trim();
          const m = cg.match(/^(.+?)\s*\(([^)]+)\)$/);
          if (m) {
            caregiver = m[1].trim();
            caregiver_relation = m[2].trim().toLowerCase();
          } else caregiver = cg;
        } else if (/^phone\s*:/i.test(part)) {
          phone = part.replace(/^phone\s*:/i, '').trim();
        } else if (/^(?:lang|language)\s*:/i.test(part)) {
          language = normalizeLang(part.replace(/^(?:lang|language)\s*:/i, '').trim());
        } else if (/^mrn\s*:/i.test(part)) {
          ehr_mrn = part.replace(/^mrn\s*:/i, '').trim();
        } else {
          const m = part.match(/^(.+?),\s*(\d{1,3})/);
          if (m) {
            name = m[1].trim();
            age = Number(m[2]);
          } else if (part) name = part;
        }
      }
      continue;
    }
    if (/^(?:diagnosis|condition)\s*:/i.test(line)) {
      condition = line.replace(/^(?:diagnosis|condition)\s*:/i, '').trim();
      continue;
    }
    if (/^(?:caregiver)\s*:/i.test(line)) {
      caregiver = line.replace(/^caregiver\s*:/i, '').trim();
      continue;
    }
    if (/^(?:language|lang)\s*:/i.test(line)) {
      language = normalizeLang(line.replace(/^(?:language|lang)\s*:/i, '').trim());
      continue;
    }

    const cleaned = line
      .replace(/^[-*\d.)\s]+/, '')
      .replace(/\[(?:critical|day-?3)\]/gi, '')
      .replace(/\(\s*critical\s*\)/gi, '')
      .replace(/⚠️?/g, '')
      .trim();
    if (!cleaned) continue;
    drafts.push(cleaned);
  }

  return {
    format: 'text',
    patient: {
      name,
      age,
      condition,
      caregiver,
      caregiver_relation,
      phone,
      language,
      discharge_date: new Date().toISOString().slice(0, 10),
      ehr_mrn,
      plan_source: 'ehr',
    },
    lines: drafts,
    warnings: drafts.length === 0 ? ['Could not find any discharge instruction lines in text.'] : [],
  };
}

export function parseEhrPayload(rawInput: string): ImportedEhrRecord {
  const raw = rawInput.trim();
  if (!raw) throw new Error('EHR payload is empty.');

  if (raw.startsWith('{') || raw.startsWith('[')) {
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Invalid JSON in EHR payload.');
    }
    if (
      parsed?.resourceType === 'Bundle' ||
      parsed?.resourceType === 'Patient' ||
      (Array.isArray(parsed) && parsed.some((x) => x?.resourceType))
    ) {
      return parseFhirBundle(parsed);
    }
    return parseStructuredJson(parsed);
  }

  const firstLine = raw.split(/\r?\n/)[0]?.toLowerCase() ?? '';
  if (firstLine.includes(',') && (firstLine.includes('instruction') || firstLine.includes('medication') || firstLine.includes('critical'))) {
    return parseCsvDischarge(raw);
  }
  return parsePlainTextDischarge(raw);
}

export const SAMPLE_FHIR_BUNDLE = JSON.stringify(
  {
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      {
        resource: {
          resourceType: 'Patient',
          id: 'MRN-2026-418',
          identifier: [{ value: 'MRN-2026-418' }],
          name: [{ text: 'Lakshmi Devi' }],
          birthDate: '1962-04-12',
          telecom: [{ system: 'phone', value: '+91 98450 11223' }],
          communication: [{ language: { coding: [{ code: 'kn', display: 'Kannada' }] } }],
          contact: [{ name: { text: 'Karthik' }, relationship: [{ text: 'son' }] }],
        },
      },
      {
        resource: {
          resourceType: 'Condition',
          code: { text: 'Heart failure with reduced EF (HFrEF), post-stabilization' },
        },
      },
      {
        resource: {
          resourceType: 'MedicationRequest',
          priority: 'urgent',
          medicationCodeableConcept: { text: 'Clopidogrel 75 mg' },
          dosageInstruction: [{ text: 'once daily after breakfast for 12 months. Never stop unless the doctor says.' }],
        },
      },
      {
        resource: {
          resourceType: 'MedicationRequest',
          medicationCodeableConcept: { text: 'Furosemide (Lasix) 40 mg' },
          dosageInstruction: [{ text: 'once daily in the morning after breakfast. Check weight daily.' }],
        },
      },
      {
        resource: {
          resourceType: 'Flag',
          code: { text: 'Chest pain over 15 minutes, breathlessness, swelling or fainting: call 108 immediately.' },
        },
      },
      {
        resource: {
          resourceType: 'ServiceRequest',
          code: { text: 'Cardiology OPD follow-up after 7 days' },
        },
      },
    ],
  },
  null,
  2,
);

export const SAMPLE_DISCHARGE_TEXT = `Patient: Anita Sharma, 58 | Caregiver: Priya (daughter) | Phone: +91 98111 22334 | Language: hi | MRN: MRN-8821
Diagnosis: Acute coronary syndrome, post-PCI stenting
[CRITICAL] Clopidogrel 75 mg: once daily after breakfast for 12 months. Never stop unless doctor says.
[CRITICAL] Aspirin 75 mg: once daily after lunch.
Metoprolol 25 mg: twice daily, morning and night.
[CRITICAL] Chest pain over 15 minutes, breathlessness, sweating or fainting: call 108 and come to emergency immediately.
Follow-up in Cardiology OPD after 7 days.`;
