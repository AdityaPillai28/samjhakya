import { useState } from 'react';
import { api } from '../api';
import { DictateButton } from './DictateButton';
import { SAMPLE_DISCHARGE_TEXT, SAMPLE_FHIR_BUNDLE, type ImportedEhrRecord } from '../shared/ehrImport';
import type { Lang, Patient } from '../shared/types';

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
                {preview.lines.length} order lines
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
              {preview.lines.map((l, i) => <li key={i} className="text-xs text-slate-800">{l}</li>)}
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
            {busy ? 'Importing…' : 'Import as a draft'}
          </button>
        </div>
      </div>
    </div>
  );
}
