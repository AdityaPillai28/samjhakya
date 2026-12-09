import { useState } from 'react';
import { api } from '../api';
import { DictateButton } from './DictateButton';
import { SAMPLE_DISCHARGE_TEXT, SAMPLE_FHIR_BUNDLE, type ImportedEhrRecord } from '../shared/ehrImport';
import type { Instruction, KeyElement, Lang, Patient, SessionKind } from '../shared/types';

export function AddPatientModal({ onClose, onCreated }: { onClose: () => void; onCreated: (p: Patient) => void }) {
  const [name, setName] = useState('');
  const [age, setAge] = useState('60');
  const [condition, setCondition] = useState('Post-MI discharge');
  const [caregiver, setCaregiver] = useState('');
  const [relation, setRelation] = useState('son');
  const [phone, setPhone] = useState('+91 90000 00000');
  const [language, setLanguage] = useState<Lang>('hi');
  const [planMode, setPlanMode] = useState<'template' | 'blank'>('template');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Patient name is required.');
    setBusy(true);
    setErr('');
    try {
      const p = await api.createPatient({
        name: name.trim(),
        age: Number(age) || 60,
        condition: condition.trim() || 'Post-discharge care',
        caregiver: caregiver.trim() || 'Family caregiver',
        caregiver_relation: relation.trim() || 'family',
        phone: phone.trim() || '+91 90000 00000',
        language,
        planMode,
      });
      onCreated(p);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm animate-backdrop flex p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Add patient">
      <form className="liquid-modal rounded-[24px] w-full max-w-lg p-6 space-y-4 m-auto animate-modal" onSubmit={submit}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900">Add discharge patient</h2>
          <button type="button" className="text-slate-400 hover:text-slate-800 font-bold px-2" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="sm:col-span-2 block text-sm font-semibold text-slate-700">
            Patient name
            <input className="mt-1 w-full glass-input px-3 py-2" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meena Kulkarni" required />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Age
            <input type="number" min={1} max={120} className="mt-1 w-full glass-input px-3 py-2" value={age} onChange={(e) => setAge(e.target.value)} />
          </label>
        </div>
        <label className="block text-sm font-semibold text-slate-700">
          Condition / diagnosis
          <input className="mt-1 w-full glass-input px-3 py-2" value={condition} onChange={(e) => setCondition(e.target.value)} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-sm font-semibold text-slate-700">
            Caregiver name
            <input className="mt-1 w-full glass-input px-3 py-2" value={caregiver} onChange={(e) => setCaregiver(e.target.value)} placeholder="e.g. Rahul" />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Relationship
            <input className="mt-1 w-full glass-input px-3 py-2" value={relation} onChange={(e) => setRelation(e.target.value)} placeholder="son / daughter / spouse" />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-sm font-semibold text-slate-700">
            Phone (for day-3 call)
            <input className="mt-1 w-full glass-input px-3 py-2" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Spoken language
            <select className="mt-1 w-full glass-input px-3 py-2" value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
              <option value="hi">Hindi (hi-IN)</option>
              <option value="kn">Kannada (kn-IN)</option>
              <option value="en">English (en-IN)</option>
            </select>
          </label>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold text-slate-700">Starting discharge plan</legend>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label className={`rounded-2xl border p-3 cursor-pointer transition ${planMode === 'template' ? 'border-slate-900 bg-slate-100/90' : 'border-slate-200 bg-white/60'}`}>
              <input type="radio" name="planMode" checked={planMode === 'template'} onChange={() => setPlanMode('template')} className="mr-2" />
              <b>Post-MI template</b>
              <span className="block text-xs text-slate-500 mt-0.5">6 discharge + 2 day-3 items (editable)</span>
            </label>
            <label className={`rounded-2xl border p-3 cursor-pointer transition ${planMode === 'blank' ? 'border-slate-900 bg-slate-100/90' : 'border-slate-200 bg-white/60'}`}>
              <input type="radio" name="planMode" checked={planMode === 'blank'} onChange={() => setPlanMode('blank')} className="mr-2" />
              <b>Blank custom plan</b>
              <span className="block text-xs text-slate-500 mt-0.5">Author every item from scratch</span>
            </label>
          </div>
        </fieldset>
        {err && <p className="text-sm text-rose-600 font-semibold">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Create patient'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function EditPatientModal({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const [name, setName] = useState(patient.name);
  const [age, setAge] = useState(String(patient.age));
  const [condition, setCondition] = useState(patient.condition);
  const [caregiver, setCaregiver] = useState(patient.caregiver);
  const [relation, setRelation] = useState(patient.caregiver_relation);
  const [phone, setPhone] = useState(patient.phone);
  const [language, setLanguage] = useState<Lang>(patient.language);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.updatePatient(patient.id, {
        name: name.trim(),
        age: Number(age) || patient.age,
        condition: condition.trim(),
        caregiver: caregiver.trim(),
        caregiver_relation: relation.trim(),
        phone: phone.trim(),
        language,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm animate-backdrop flex p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Edit patient">
      <form className="liquid-modal rounded-[24px] w-full max-w-lg p-6 space-y-3 m-auto animate-modal" onSubmit={save}>
        <h2 className="font-display text-xl font-bold text-slate-900">Edit patient details</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="sm:col-span-2 block text-sm font-semibold text-slate-700">
            Name
            <input className="mt-1 w-full glass-input px-3 py-2" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Age
            <input type="number" className="mt-1 w-full glass-input px-3 py-2" value={age} onChange={(e) => setAge(e.target.value)} />
          </label>
        </div>
        <label className="block text-sm font-semibold text-slate-700">
          Condition
          <input className="mt-1 w-full glass-input px-3 py-2" value={condition} onChange={(e) => setCondition(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-semibold text-slate-700">
            Caregiver
            <input className="mt-1 w-full glass-input px-3 py-2" value={caregiver} onChange={(e) => setCaregiver(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Relation
            <input className="mt-1 w-full glass-input px-3 py-2" value={relation} onChange={(e) => setRelation(e.target.value)} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-semibold text-slate-700">
            Phone
            <input className="mt-1 w-full glass-input px-3 py-2" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Language
            <select className="mt-1 w-full glass-input px-3 py-2" value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
              <option value="hi">Hindi</option>
              <option value="kn">Kannada</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function EhrImportModal({ onClose, onImported }: { onClose: () => void; onImported: (p: Patient) => void }) {
  const [payload, setPayload] = useState('');
  const [preview, setPreview] = useState<ImportedEhrRecord | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const runPreview = async (text = payload) => {
    setErr('');
    setPreview(null);
    if (!text.trim()) return setErr('Paste an EHR payload or load a sample first.');
    try {
      const res = await api.previewEhr(text);
      setPreview(res);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const loadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setPayload(text);
    void runPreview(text);
  };

  const doImport = async () => {
    setBusy(true);
    setErr('');
    try {
      const res = await api.importEhr(payload);
      onImported(res.patient);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm animate-backdrop flex p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Import from EHR">
      <div className="liquid-modal rounded-[24px] w-full max-w-2xl p-6 space-y-4 m-auto animate-modal">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">Import discharge summary from EHR</h2>
            <p className="text-sm text-slate-500">Supports HL7 FHIR R4 Bundles (JSON), structured JSON, CSV, or plain-text discharge notes.</p>
          </div>
          <button type="button" className="text-slate-400 hover:text-slate-800 font-bold px-2" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary !min-h-[38px] text-xs"
            onClick={() => {
              setPayload(SAMPLE_FHIR_BUNDLE);
              void runPreview(SAMPLE_FHIR_BUNDLE);
            }}
          >
            Load sample FHIR R4 Bundle
          </button>
          <button
            type="button"
            className="btn-secondary !min-h-[38px] text-xs"
            onClick={() => {
              setPayload(SAMPLE_DISCHARGE_TEXT);
              void runPreview(SAMPLE_DISCHARGE_TEXT);
            }}
          >
            Load sample Discharge Text
          </button>
          <label className="btn-secondary !min-h-[38px] text-xs cursor-pointer">
            Upload .json / .csv / .txt
            <input type="file" accept=".json,.csv,.txt" className="sr-only" onChange={loadFile} />
          </label>
        </div>

        <div className="flex flex-wrap items-start gap-3 rounded-xl border border-brand-200 bg-brand-50/60 px-3 py-2.5">
          <DictateButton
            onText={(line) => {
              setPreview(null);
              setPayload((prev) => (prev.trim() ? `${prev.trimEnd()}\n${line}` : line));
            }}
          />
          <p className="text-xs text-ink-500 flex-1 min-w-[200px]">
            <b className="text-ink-700">Voice for nurses too.</b> Say “patient Ramesh Kumar 62”, then one order per sentence, e.g. “critical clopidogrel
            75 milligrams once daily after breakfast for 12 months, never stop unless the doctor says”. Pause between orders, then press Preview.
          </p>
        </div>

        <textarea
          rows={7}
          className="w-full glass-input p-3 font-mono text-xs"
          placeholder="Dictate, or paste FHIR R4 Bundle JSON, CSV, or discharge summary lines…"
          value={payload}
          onChange={(e) => {
            setPayload(e.target.value);
            setPreview(null);
          }}
        />

        {err && <p className="text-sm text-rose-600 font-semibold">{err}</p>}

        {preview && (
          <div className="rounded-2xl bg-slate-100/85 border border-slate-200 p-4 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <p className="font-bold text-slate-900">
                Preview ({preview.format.toUpperCase()}): {preview.patient.name}, {preview.patient.age}
              </p>
              <span className="rounded-full bg-slate-900 text-white px-2.5 py-0.5 text-xs font-bold">
                {preview.instructions.length} instructions parsed
              </span>
            </div>
            <p className="text-slate-600">
              {preview.patient.condition} · Caregiver: {preview.patient.caregiver} ({preview.patient.caregiver_relation}) · Lang: {preview.patient.language.toUpperCase()}
              {preview.patient.ehr_mrn ? ` · MRN: ${preview.patient.ehr_mrn}` : ''}
            </p>
            {preview.warnings.map((w) => (
              <p key={w} className="text-rose-700 text-xs">
                {w}
              </p>
            ))}
            <ul className="space-y-1 max-h-40 overflow-y-auto">
              {preview.instructions.map((ins, i) => (
                <li key={i} className="flex items-center gap-2 text-xs text-slate-800">
                  {ins.critical && <span className="rounded-full border border-rose-300 bg-rose-50 text-rose-700 px-2 py-0.5 font-medium tracking-[0.14em]">CRITICAL</span>}
                  <span>{ins.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-secondary" onClick={() => void runPreview()}>
            Preview parse
          </button>
          <button type="button" className="btn-primary" disabled={busy || !payload.trim()} onClick={doImport}>
            {busy ? 'Importing…' : 'Import patient & plan'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function InstructionEditorModal({
  patient,
  existing,
  onClose,
}: {
  patient: Patient;
  existing?: Instruction | null;
  onClose: () => void;
}) {
  const lang = patient.language;
  const [text, setText] = useState(existing?.text ?? '');
  const [stage, setStage] = useState<SessionKind>(existing?.stage ?? 'discharge');
  const [critical, setCritical] = useState(existing?.critical ?? false);
  const [simpleHi, setSimpleHi] = useState(existing?.simple_text.hi ?? '');
  const [simpleEn, setSimpleEn] = useState(existing?.simple_text.en ?? '');
  const [simpleKn, setSimpleKn] = useState(existing?.simple_text.kn ?? '');
  const [questionsPrimary, setQuestionsPrimary] = useState((existing?.questions[lang] ?? ['', '', '']).join('\n'));
  const [keyRows, setKeyRows] = useState<{ name: string; phrases: string }[]>(
    existing?.key_elements.map((k) => ({ name: k.name, phrases: k.phrases.join(', ') })) ?? [{ name: '', phrases: '' }],
  );
  const [danger, setDanger] = useState((existing?.danger_phrases ?? []).join(', '));
  const [draftNote, setDraftNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  const autoDraft = async () => {
    if (!text.trim()) return;
    setSuggesting(true);
    setDraftNote('');
    try {
      const { draft, source } = await api.suggestInstruction(text.trim(), stage);
      setCritical(draft.critical);
      setSimpleHi(draft.simple_text.hi);
      setSimpleEn(draft.simple_text.en);
      setSimpleKn(draft.simple_text.kn);
      setQuestionsPrimary(draft.questions[lang].join('\n'));
      setKeyRows(draft.key_elements.map((k) => ({ name: k.name, phrases: k.phrases.join(', ') })));
      setDanger(draft.danger_phrases.join(', '));
      setDraftNote(source === 'ai' ? 'Drafted with AI + rule defaults — please review before saving.' : 'Auto-filled from clinical pattern rules — please review.');
    } finally {
      setSuggesting(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const key_elements: KeyElement[] = keyRows
        .map((r) => {
          // Keep an element's approved follow-up question across edits (matched by element name).
          const followup = existing?.key_elements.find((k) => k.name === r.name.trim())?.followup;
          return {
            name: r.name.trim(),
            phrases: r.phrases
              .split(',')
              .map((p) => p.trim())
              .filter(Boolean),
            ...(followup ? { followup } : {}),
          };
        })
        .filter((k) => k.name && k.phrases.length > 0);
      const qList = questionsPrimary
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      const danger_phrases = danger
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const primarySimple = (lang === 'hi' ? simpleHi : lang === 'kn' ? simpleKn : simpleEn).trim() || text.trim();
      const simple_text = {
        hi: simpleHi.trim() || primarySimple,
        en: simpleEn.trim() || primarySimple,
        kn: simpleKn.trim() || primarySimple,
      };
      const questions = {
        hi: existing?.questions.hi ?? (qList.length ? qList : [text.trim()]),
        en: existing?.questions.en ?? (qList.length ? qList : [text.trim()]),
        kn: existing?.questions.kn ?? (qList.length ? qList : [text.trim()]),
        [lang]: qList.length ? qList : [text.trim()],
      };

      if (existing) {
        await api.updateInstruction(existing.id, {
          text: text.trim(),
          stage,
          critical,
          simple_text,
          questions,
          key_elements: key_elements.length ? key_elements : existing.key_elements,
          danger_phrases,
        });
      } else {
        await api.addInstruction(patient.id, {
          text: text.trim(),
          stage,
          critical,
          simple_text,
          questions,
          key_elements,
          danger_phrases,
        });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm animate-backdrop flex p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Edit instruction">
      <form className="liquid-modal rounded-[24px] w-full max-w-2xl p-6 space-y-4 m-auto animate-modal" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-slate-900">{existing ? 'Edit instruction' : 'Add custom instruction'}</h2>
          <button type="button" className="text-slate-400 hover:text-slate-800 font-bold px-2" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <label className="block text-sm font-semibold text-slate-700">
          Doctor’s instruction (shown to nurse)
          <div className="flex gap-2 mt-1">
            <input
              className="flex-1 glass-input px-3 py-2"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. Furosemide 40 mg: once daily after breakfast; check weight daily."
              required
            />
            <button type="button" className="btn-secondary !min-h-[42px] text-xs shrink-0" onClick={autoDraft} disabled={suggesting || !text.trim()}>
              {suggesting ? 'Drafting…' : 'Auto-draft keys'}
            </button>
          </div>
        </label>
        {draftNote && <p className="text-xs text-slate-600 font-semibold">{draftNote}</p>}

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="font-semibold flex items-center gap-2 text-slate-700">
            Stage
            <select className="glass-input px-2.5 py-1.5" value={stage} onChange={(e) => setStage(e.target.value as SessionKind)}>
              <option value="discharge">Discharge (bedside)</option>
              <option value="day3">Day-3 home call</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-rose-700 cursor-pointer">
            <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} />
            Critical (raises nurse alert after 2 failed retries)
          </label>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700">
            Spoken re-explanation ({lang.toUpperCase()} — ONLY nurse-approved text spoken to family)
            <textarea
              rows={2}
              className="mt-1 w-full glass-input p-2.5 text-sm"
              value={lang === 'hi' ? simpleHi : lang === 'kn' ? simpleKn : simpleEn}
              onChange={(e) => (lang === 'hi' ? setSimpleHi(e.target.value) : lang === 'kn' ? setSimpleKn(e.target.value) : setSimpleEn(e.target.value))}
              placeholder="Plain-language explanation read aloud if family gets it wrong…"
            />
          </label>
          <details className="text-xs text-slate-600">
            <summary className="cursor-pointer font-semibold text-slate-700">Other language translations (HI / EN / KN)</summary>
            <div className="grid gap-2 mt-2">
              {lang !== 'hi' && (
                <label className="block">
                  Hindi (Roman)
                  <input className="mt-0.5 w-full glass-input px-2.5 py-1.5" value={simpleHi} onChange={(e) => setSimpleHi(e.target.value)} />
                </label>
              )}
              {lang !== 'en' && (
                <label className="block">
                  English
                  <input className="mt-0.5 w-full glass-input px-2.5 py-1.5" value={simpleEn} onChange={(e) => setSimpleEn(e.target.value)} />
                </label>
              )}
              {lang !== 'kn' && (
                <label className="block">
                  Kannada
                  <input className="mt-0.5 w-full glass-input px-2.5 py-1.5" value={simpleKn} onChange={(e) => setSimpleKn(e.target.value)} />
                </label>
              )}
            </div>
          </details>
        </div>

        <label className="block text-sm font-semibold text-slate-700">
          Open-ended question wordings ({lang.toUpperCase()}, 1 per line — never yes/no)
          <textarea
            rows={3}
            className="mt-1 w-full glass-input p-2.5 text-sm"
            value={questionsPrimary}
            onChange={(e) => setQuestionsPrimary(e.target.value)}
            placeholder="Up to 3 open-ended question wordings (one per line)"
          />
        </label>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-700">Key elements required for “Understood”</span>
            <button
              type="button"
              className="text-xs font-bold text-slate-900 hover:underline"
              onClick={() => setKeyRows((r) => [...r, { name: '', phrases: '' }])}
            >
              + Add element
            </button>
          </div>
          {keyRows.map((row, i) => (
            <div key={i} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-center">
              <input
                className="sm:col-span-2 glass-input px-2.5 py-1.5 text-xs"
                placeholder="Element name (e.g. after breakfast)"
                value={row.name}
                onChange={(e) => setKeyRows((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              />
              <input
                className="sm:col-span-3 glass-input px-2.5 py-1.5 text-xs"
                placeholder="Comma-separated phrases (Roman, Devanagari, Kannada)"
                value={row.phrases}
                onChange={(e) => setKeyRows((all) => all.map((x, j) => (j === i ? { ...x, phrases: e.target.value } : x)))}
              />
            </div>
          ))}
        </div>

        <label className="block text-sm font-semibold text-slate-700">
          Danger phrases (comma-separated — immediately forces “Wrong”)
          <input className="mt-1 w-full glass-input px-3 py-2 text-xs" value={danger} onChange={(e) => setDanger(e.target.value)} placeholder="e.g. empty stomach, stop when pain ends" />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? 'Saving…' : existing ? 'Save instruction' : 'Add to plan'}
          </button>
        </div>
      </form>
    </div>
  );
}
