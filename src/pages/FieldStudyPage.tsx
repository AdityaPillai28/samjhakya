// /field — the "tested with real families" evidence: add real participants, run the check (bedside
// or over a real phone call), label every answer BLIND (the app's grade stays hidden until you label),
// then read off agreement, Cohen's κ and dangerous misunderstandings caught. "Slide" shows it full screen.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useStore } from '../api';
import { NurseShell, Spinner, StatusPill, VerdictPill } from '../components/common';
import { CallPhoneModal } from '../components/LiveCall';
import { MicSmallIcon, PhoneIcon, PlusIcon, DownloadIcon } from '../components/Icons';
import { fieldAttempts, fieldStudyStats, type FieldStudyStats } from '../shared/fieldStudy';
import { exportValidationCsv } from '../shared/validation';
import { patientLangLabel } from '../shared/seed';
import type { Attempt, Lang, Patient, Verdict } from '../shared/types';

const LANG_NAME: Record<Lang, string> = { hi: 'Hindi', kn: 'Kannada', en: 'English' };

export default function FieldStudyPage() {
  const { state } = useStore();
  const [slide, setSlide] = useState(false);
  const [calling, setCalling] = useState<Patient | null>(null);

  const stats = useMemo(() => (state ? fieldStudyStats(state) : null), [state]);
  if (!state || !stats) return <NurseShell><Spinner /></NurseShell>;
  if (slide) return <ResultsSlide stats={stats} onClose={() => setSlide(false)} />;

  const people = state.patients.filter((p) => p.cohort === 'field');
  const queue = fieldAttempts(state)
    .filter((a) => !a.clinician_review)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));

  const exportCsv = () => {
    const ids = new Set(people.map((p) => p.id));
    const csv = exportValidationCsv({ ...state, attempts: state.attempts.filter((a) => ids.has(a.patient_id) && !a.demo) });
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `samjhakya-field-study-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <NurseShell>
      <section className="flex flex-wrap items-end gap-4 mb-6">
        <div className="mr-auto">
          <h1 className="font-display text-[34px] leading-[1.04] sm:text-[52px]">Field study</h1>
          <p className="text-sm text-ink-500 mt-1.5 max-w-2xl">
            Real people, real microphones or real phone calls. Label each answer yourself before you see the app's grade, then quote the numbers.
            Sample discharge plan only, not medical advice; get spoken consent first.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={exportCsv} disabled={stats.answers === 0}>
            <DownloadIcon width={14} height={14} />
            <span>Export CSV</span>
          </button>
          <button className="btn-primary" onClick={() => setSlide(true)}>
            Show as slide
          </button>
        </div>
      </section>

      <ResultsTiles stats={stats} />

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="card p-5">
          <h2 className="text-lg font-semibold text-ink">Participants</h2>
          <AddParticipant />
          <ul className="mt-4 divide-y divide-paper-300">
            {people.length === 0 && <li className="py-6 text-sm text-ink-400 text-center">No participants yet. Add the first person above.</li>}
            {people.map((p) => {
              const n = state.attempts.filter((a) => a.patient_id === p.id && !a.demo).length;
              return (
                <li key={p.id} className="py-3 flex flex-wrap items-center gap-2">
                  <div className="mr-auto min-w-0">
                    <Link to={`/patient/${p.id}`} className="font-semibold text-ink hover:underline">
                      {p.caregiver}
                    </Link>
                    <p className="text-xs text-ink-500">
                      {patientLangLabel(p.language)} · {n} answer{n === 1 ? '' : 's'}
                    </p>
                  </div>
                  <StatusPill status={p.status} />
                  <Link className="btn-secondary !min-h-[34px] text-xs" to={`/session/${p.id}`}>
                    <MicSmallIcon width={13} height={13} />
                    <span>In person</span>
                  </Link>
                  <button className="btn-secondary !min-h-[34px] text-xs" onClick={() => setCalling(p)}>
                    <PhoneIcon width={13} height={13} />
                    <span>By phone</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-lg font-semibold text-ink">Label answers blind</h2>
            <span className="text-sm text-ink-500 tabular-nums">{queue.length} waiting</span>
          </div>
          <p className="text-xs text-ink-500 mt-1">
            Judge like a cardiac nurse: would this family give the medicine correctly? The app's grade is shown only after you choose.
          </p>
          {queue.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-400">Nothing to label. Run a check with a participant.</p>
          ) : (
            <LabelCard key={queue[0].id} attempt={queue[0]} />
          )}
        </section>
      </div>
      {calling && <CallPhoneModal patient={calling} onClose={() => setCalling(null)} />}
    </NurseShell>
  );
}

function AddParticipant() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState<Lang>('hi');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Name (or initials) is required.');
    setBusy(true);
    setErr('');
    try {
      await api.createPatient({
        name: `Field · ${name.trim()}`,
        age: 60,
        condition: 'Stent after heart attack (sample plan, field study)',
        caregiver: name.trim(),
        caregiver_relation: 'field participant',
        phone: phone.trim() || '+91 90000 00000',
        language,
        planMode: 'template',
        cohort: 'field',
      });
      setName('');
      setPhone('');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={add} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto] items-end">
      <label className="text-xs font-semibold text-ink-500">
        Name or initials
        <input className="mt-1 w-full glass-input px-3 py-2 text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mummy, R.K." />
      </label>
      <label className="text-xs font-semibold text-ink-500">
        Phone (for a call)
        <input className="mt-1 w-full glass-input px-3 py-2 text-sm font-mono" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91…" />
      </label>
      <label className="text-xs font-semibold text-ink-500">
        Language
        <select className="mt-1 w-full glass-input px-3 py-2 text-sm" value={language} onChange={(e) => setLanguage(e.target.value as Lang)}>
          <option value="hi">Hindi</option>
          <option value="kn">Kannada</option>
          <option value="en">English</option>
        </select>
      </label>
      <button className="btn-primary !min-h-[40px]" disabled={busy}>
        <PlusIcon width={14} height={14} />
        <span>Add</span>
      </button>
      {err && <p className="sm:col-span-4 text-xs text-ember-700 font-semibold">{err}</p>}
    </form>
  );
}

function LabelCard({ attempt }: { attempt: Attempt }) {
  const { state } = useStore();
  const [picked, setPicked] = useState<Verdict | null>(null);
  const [busy, setBusy] = useState(false);
  const ins = state?.instructions.find((i) => i.id === attempt.instruction_id);
  const who = state?.patients.find((p) => p.id === attempt.patient_id);

  const label = async (v: Verdict) => {
    setPicked(v);
    setBusy(true);
    try {
      // Wait a beat so the reveal is readable before the next answer slides in.
      await new Promise((r) => setTimeout(r, 1400));
      await api.reviewAttempt(attempt.id, v, 'field study, blind label');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 space-y-3 animate-panel">
      <div className="rounded-xl bg-paper-50 border border-paper-300 p-3">
        <p className="text-[14px] font-bold uppercase tracking-wider text-ink-400">
          Instruction {ins?.critical && <span className="text-ember-700">· critical</span>}
        </p>
        <p className="text-sm text-ink-700 mt-0.5">{ins?.text ?? 'Unknown instruction'}</p>
        {ins && (
          <p className="text-xs text-ink-500 mt-1">
            Must mention: {ins.key_elements.map((k) => k.name).join(' · ')}
          </p>
        )}
      </div>
      <div className="rounded-xl bg-ink text-white p-4">
        <p className="text-[14px] font-bold uppercase tracking-wider opacity-60">
          {who?.caregiver ?? 'Participant'} said ({attempt.session_kind === 'day3' ? 'follow-up' : 'teach-back'}, attempt {attempt.attempt_no})
        </p>
        <p className="text-lg mt-1 leading-snug">“{attempt.transcript || '(silence)'}”</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(['understood', 'partly', 'wrong'] as Verdict[]).map((v) => (
          <button
            key={v}
            disabled={busy}
            onClick={() => void label(v)}
            className={`rounded-xl border-2 py-3 text-sm font-bold capitalize ${
              picked === v ? 'border-med-600 bg-med-50 text-med-800' : 'border-paper-300 bg-white text-ink-700 hover:border-med-300'
            }`}
          >
            {v === 'partly' ? 'Partly' : v === 'understood' ? 'Understood' : 'Wrong'}
          </button>
        ))}
      </div>
      {picked && (
        <p className={`text-sm font-semibold flex items-center gap-2 ${picked === attempt.verdict ? 'text-sage' : 'text-ember-700'}`}>
          App said <VerdictPill verdict={attempt.verdict} /> {picked === attempt.verdict ? 'and agrees with you' : 'and disagrees with you'}
        </p>
      )}
    </div>
  );
}

function ResultsTiles({ stats: s }: { stats: FieldStudyStats }) {
  const tiles: { label: string; value: string; sub: string; tone?: 'good' | 'bad' }[] = [
    { label: 'Real people', value: String(s.active), sub: `${s.participants} enrolled · ${s.languages.map((l) => LANG_NAME[l]).join(', ') || 'no answers yet'}` },
    { label: 'Answers labelled', value: `${s.labelled}/${s.answers}`, sub: `${s.phoneAnswers} over a real phone call` },
    {
      label: 'App agrees with human',
      value: s.agreementPct === null ? '\u2013' : `${s.agreementPct}%`,
      sub: s.kappa === null ? 'κ after 5 labels' : `Cohen's κ ${s.kappa.toFixed(2)}`,
    },
    {
      label: 'Dangerous misunderstandings caught',
      value: `${s.criticalCaught}/${s.criticalMisunderstandings}`,
      sub: `${s.criticalFalsePasses} critical false pass${s.criticalFalsePasses === 1 ? '' : 'es'}`,
      tone: s.criticalFalsePasses > 0 ? 'bad' : s.criticalCaught > 0 ? 'good' : undefined,
    },
  ];
  return (
    <section className="grid overflow-hidden rounded-[28px] bg-white lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
      {[tiles[3], tiles[0], tiles[1], tiles[2]].map((t, i) => (
        <div key={t.label} className={`flex flex-col p-6 sm:p-7 ${i === 0 ? (t.tone === 'bad' ? 'bg-ember-600 text-white' : t.tone === 'good' ? 'bg-sage text-white' : 'bg-marigold') : ''}`}>
          <p className={`font-display leading-[0.85] tabular-nums ${i === 0 ? 'text-[80px]' : 'text-[46px] lg:mt-[34px]'}`}>{t.value}</p>
          <p className="mt-4 text-[19px] font-semibold leading-tight">{t.label}</p>
          <p className={`mt-1 text-[16px] leading-snug ${i === 0 ? 'opacity-85' : 'text-ink-500'}`}>{t.sub}</p>
        </div>
      ))}
    </section>
  );
}

/** Full-screen, projector-ready: the one slide titled "Tested with real families". */
function ResultsSlide({ stats: s, onClose }: { stats: FieldStudyStats; onClose: () => void }) {
  const big = (v: string, label: string, tone = 'text-white') => (
    <div>
      <p className={`text-[clamp(48px,9vw,120px)] font-display leading-none tabular-nums ${tone}`}>{v}</p>
      <p className="mt-3 text-[clamp(14px,1.6vw,22px)] text-white/70 max-w-[18ch]">{label}</p>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 bg-med-600 text-white p-[6vw] flex flex-col" onClick={onClose} role="dialog" aria-label="Field study results">
      <p className="text-[22px] font-semibold text-marigold">SamjhaKya field test, {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
      <h1 className="mt-3 font-display text-[clamp(40px,7vw,120px)] leading-[0.95]">Tested with real families</h1>
      <p className="mt-2 text-[clamp(14px,1.6vw,22px)] text-white/70">
        {s.active} people · {s.languages.map((l) => LANG_NAME[l]).join(' · ') || '\u2013'} · real microphones{s.phoneAnswers ? ' and real phone calls' : ''}
      </p>
      <div className="mt-auto grid grid-cols-2 lg:grid-cols-4 gap-[4vw]">
        {big(s.agreementPct === null ? '\u2013' : `${s.agreementPct}%`, `of answers graded the same as a human${s.kappa !== null ? ` (κ ${s.kappa.toFixed(2)})` : ''}`)}
        {big(`${s.criticalCaught}`, `dangerous misunderstandings caught${s.criticalMisunderstandings ? ` of ${s.criticalMisunderstandings}` : ''}`, 'text-marigold')}
        {big(`${s.criticalFalsePasses}`, 'dangerous answers wrongly passed', s.criticalFalsePasses ? 'text-marigold' : 'text-white')}
        {big(s.medianSessionMin === null ? '\u2013' : `${s.medianSessionMin}m`, 'median check length')}
      </div>
      <p className="mt-8 text-xs text-white/40">
        {s.labelled} answers labelled blind by the team before seeing the app's grade. A prototype with a sample plan, not a clinical trial. Click to close.
      </p>
    </div>
  );
}
