// Parses hospital discharge summaries from HL7 FHIR R4 Bundles, structured JSON,
// CSV, or plain-text discharge notes into a Patient + per-patient Instruction[].

import { buildInstructionFromDraft, inferCritical, matchKnownTemplate, type DraftInstructionInput } from './planBuilder';
import { PLAN_TEMPLATE } from './seed';
import type { Instruction, Lang, Patient } from './types';

export interface ImportedEhrRecord {
  format: 'fhir_r4' | 'json' | 'csv' | 'text';
  patient: Omit<Patient, 'id' | 'status' | 'active_session'> & { id?: string };
  instructions: DraftInstructionInput[];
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

function buildInstructionDraftFromText(text: string, opts?: Partial<DraftInstructionInput>): DraftInstructionInput {
  const tpl = matchKnownTemplate(text);
  if (tpl && !opts?.simple_text && !opts?.key_elements?.length) {
    return {
      text: text.trim(),
      stage: opts?.stage ?? tpl.stage,
      critical: opts?.critical ?? tpl.critical,
      simple_text: { ...tpl.simple_text },
      questions: { hi: [...tpl.questions.hi], en: [...tpl.questions.en], kn: [...tpl.questions.kn] },
      key_elements: tpl.key_elements.map((k) => ({ name: k.name, phrases: [...k.phrases] })),
      danger_phrases: [...tpl.danger_phrases],
      source: 'ehr',
    };
  }
  return {
    text: text.trim(),
    stage: opts?.stage ?? 'discharge',
    critical: opts?.critical ?? inferCritical(text),
    simple_text: opts?.simple_text,
    questions: opts?.questions,
    key_elements: opts?.key_elements,
    danger_phrases: opts?.danger_phrases,
    source: 'ehr',
  };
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

  const drafts: DraftInstructionInput[] = [];

  for (const r of entries) {
    if (r?.resourceType === 'MedicationRequest') {
      const med = r.medicationCodeableConcept?.text || r.medicationCodeableConcept?.coding?.[0]?.display || 'Medication';
      const dosage = r.dosageInstruction?.[0]?.text || '';
      const text = dosage ? `${med}: ${dosage}` : med;
      const isCrit =
        r.priority === 'stat' ||
        r.priority === 'urgent' ||
        r.category?.some?.((c: any) => String(c?.text ?? '').toLowerCase().includes('critical')) ||
        inferCritical(text);
      drafts.push(buildInstructionDraftFromText(text, { critical: isCrit, stage: 'discharge' }));
    } else if (r?.resourceType === 'CarePlan' && Array.isArray(r.activity)) {
      for (const act of r.activity) {
        const desc = act?.detail?.description || act?.detail?.code?.text;
        if (!desc) continue;
        const stage = String(act?.detail?.kind ?? '').toLowerCase().includes('day3') ? 'day3' : 'discharge';
        drafts.push(buildInstructionDraftFromText(desc, { stage }));
      }
    } else if (r?.resourceType === 'ServiceRequest' || r?.resourceType === 'Appointment') {
      const desc = r.code?.text || r.description || r.patientInstruction;
      if (desc) drafts.push(buildInstructionDraftFromText(`Follow-up: ${desc}`, { stage: 'discharge', critical: false }));
    } else if (r?.resourceType === 'Flag' || r?.resourceType === 'DetectedIssue') {
      const desc = r.code?.text || r.detail;
      if (desc) drafts.push(buildInstructionDraftFromText(desc, { stage: 'discharge', critical: true }));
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
    instructions: drafts,
    warnings,
  };
}

function parseStructuredJson(obj: any): ImportedEhrRecord {
  const p = obj.patient ?? obj;
  const rawList: any[] = Array.isArray(obj.instructions) ? obj.instructions : [];
  const drafts: DraftInstructionInput[] = rawList
    .map((item) => {
      if (typeof item === 'string') return buildInstructionDraftFromText(item);
      if (!item?.text) return null;
      return buildInstructionDraftFromText(String(item.text), {
        stage: item.stage === 'day3' ? 'day3' : 'discharge',
        critical: typeof item.critical === 'boolean' ? item.critical : undefined,
        simple_text: item.simple_text,
        questions: item.questions,
        key_elements: Array.isArray(item.key_elements) ? item.key_elements : undefined,
        danger_phrases: Array.isArray(item.danger_phrases) ? item.danger_phrases : undefined,
      });
    })
    .filter(Boolean) as DraftInstructionInput[];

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
    instructions: drafts,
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
  const iStage = idx(['stage', 'type']);
  const iCrit = idx(['critical']);
  const iText = idx(['instruction', 'medication', 'text']);
  const iSimple = idx(['simple']);

  let patientName = 'CSV Imported Patient';
  let age = 60;
  let condition = 'Cardiac discharge';
  let caregiver = 'Family caregiver';
  let phone = '+91 90000 00000';
  let language: Lang = 'hi';
  const drafts: DraftInstructionInput[] = [];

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
    const critRaw = iCrit >= 0 ? cols[iCrit].toLowerCase() : '';
    const critical = critRaw ? ['true', 'yes', '1', 'critical'].includes(critRaw) : inferCritical(text);
    const stage = iStage >= 0 && cols[iStage].toLowerCase().includes('day3') ? 'day3' : 'discharge';
    const simple = iSimple >= 0 && cols[iSimple] ? { [language]: cols[iSimple], en: cols[iSimple] } : undefined;
    drafts.push(buildInstructionDraftFromText(text, { critical, stage, simple_text: simple }));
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
    instructions: drafts,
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
  const drafts: DraftInstructionInput[] = [];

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

    const isDay3 = /\[day-?3\]/i.test(line);
    const hasCritTag = /\[critical\]|\(\s*critical\s*\)|⚠️?/i.test(line);
    const cleaned = line
      .replace(/^[-*\d.)\s]+/, '')
      .replace(/\[(?:critical|day-?3)\]/gi, '')
      .replace(/\(\s*critical\s*\)/gi, '')
      .replace(/⚠️?/g, '')
      .trim();
    if (!cleaned) continue;
    drafts.push(
      buildInstructionDraftFromText(cleaned, {
        stage: isDay3 ? 'day3' : 'discharge',
        critical: hasCritTag || inferCritical(cleaned),
      }),
    );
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
    instructions: drafts,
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

export function materializeImportedInstructions(patientId: string, drafts: DraftInstructionInput[]): Instruction[] {
  let dischargePos = 1;
  let day3Pos = 101;
  const out = drafts.map((d, idx) => {
    const stage = d.stage ?? 'discharge';
    const pos = stage === 'day3' ? day3Pos++ : dischargePos++;
    return buildInstructionFromDraft(patientId, `${patientId}-ehr-${idx + 1}`, pos, d);
  });

  // Ensure day-3 call always has standard home-safety follow-up items if none were explicitly imported
  const hasDay3 = out.some((i) => i.stage === 'day3');
  if (!hasDay3) {
    for (const tpl of PLAN_TEMPLATE.filter((t) => t.stage === 'day3')) {
      const { key, ...rest } = tpl;
      out.push({ ...rest, id: `${patientId}-${key}`, patient_id: patientId, source: 'template' });
    }
  }
  return out;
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
