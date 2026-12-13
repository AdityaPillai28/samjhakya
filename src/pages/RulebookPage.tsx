// /rulebook — who sets the rules, what they are, and a line to try them on. Read from the code that enforces them.
import { useState } from 'react';
import { NurseShell } from '../components/common';
import { BLOCK_RULES, familySentence, orderBlocks, orderWarnings } from '../shared/rulebook/compile';
import { MEDICINES, nameOf, RULEBOOK } from '../shared/rulebook/library';
import { parseOrder } from '../shared/rulebook/parse';

const LAYERS = [
  ['The hospital library', 'Medicines, strengths and every sentence a family can hear.', 'A cardiologist, a pharmacist and a language reviewer approve each version.'],
  ['This patient’s orders', 'What the doctor said for this discharge, as fields.', 'Given by voice, typing or import. A nurse checks, a doctor signs.'],
  ['What the family hears', 'Put together by fixed code from the two layers above.', 'Nobody writes it and no AI does. The same order always gives the same sentence.'],
];
const TRY = ['Stop Clopidogrel 75 mg due to bleeding', 'Aspirin 75 mg at night for 2 weeks', 'Clopidogrel 750 mg after breakfast for 12 months', 'Warfarin 3 mg at night ongoing except Sunday', 'Metaprolol 25 mg morning and night ongoing'];
const MAY = ['Turn speech into text', 'Read the print on a medicine strip', 'Make a grade stricter, or a problem more urgent', 'Draft a note for staff'];
const MAY_NOT = ['Write, change or publish an order', 'Write advice a family hears', 'Pass an answer the rules failed', 'Make a problem less urgent'];
const List = ({ items }: { items: string[] }) => <ul className="mt-2 space-y-1.5 text-sm text-ink-700 list-disc pl-5">{items.map((r) => <li key={r}>{r}</li>)}</ul>;

export default function RulebookPage() {
  const [line, setLine] = useState(TRY[0]);
  const o = parseOrder(line, 'try', 'typed');
  const blocks = line.trim() ? orderBlocks(o) : [];
  const say = line.trim() && !blocks.length ? familySentence(o) : null;
  const h2 = 'font-display text-xl text-ink';
  return (
    <NurseShell>
      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-5">
        <div>
          <h1 className="font-display text-3xl text-ink">Rulebook</h1>
          <p className="mt-1 text-ink-500">If a rule here is not met, the app stays silent and asks a person.</p>
        </div>

        <section className="card p-5 space-y-3">
          <h2 className={h2}>Try to break it</h2>
          <input aria-label="An order to try" className="w-full h-12 rounded-xl border border-paper-300 px-4 text-ink" value={line} onChange={(e) => setLine(e.target.value)} />
          <div className="flex flex-wrap gap-2">{TRY.map((t) => <button key={t} type="button" className="rounded-full bg-paper-200 px-3 py-1.5 text-sm text-ink-700 text-left" onClick={() => setLine(t)}>{t}</button>)}</div>
          {blocks.map((b) => <p key={b.code} className="rounded-xl bg-ember-50 text-ember-700 px-4 py-3 text-sm font-semibold">Blocked. {b.message}</p>)}
          {say && <div className="rounded-xl bg-med-50 px-4 py-3 space-y-1.5 text-ink"><p>{say.hi}</p><p>{say.kn}</p><p className="text-ink-500">{say.en}</p></div>}
          {orderWarnings(o).map((w) => <p key={w} className="text-sm text-amber-800">{w}</p>)}
        </section>

        <section className="card divide-y divide-paper-300">
          {LAYERS.map(([t, what, who]) => <div key={t} className="grid sm:grid-cols-[1fr_1.4fr_1.6fr] gap-1 sm:gap-5 px-5 py-4"><h3 className="font-bold text-ink">{t}</h3><p className="text-ink-700">{what}</p><p className="text-ink-500">{who}</p></div>)}
        </section>

        <section className="card p-5">
          <h2 className={h2}>Approvals for version {RULEBOOK.version}</h2>
          <p className="mt-1 text-sm font-semibold text-ember-700">Sample content written by the team. Nobody clinical has approved it, so it must not be used for a real patient.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 text-sm text-ink-700">{RULEBOOK.approvals.map((a) => <li key={a.role}><b className="text-ink">{a.role}</b>: {a.checks}. <span className="text-ink-500">{a.by ?? 'Not signed yet'}</span></li>)}</ul>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <section className="card p-5"><h2 className={h2}>What stops a plan</h2><List items={Object.values(BLOCK_RULES)} /></section>
          <section className="card p-5 space-y-4">
            <div><h2 className={h2}>AI may</h2><List items={MAY} /></div>
            <div><h2 className={h2}>AI may not</h2><List items={MAY_NOT} /></div>
            <div><h2 className={h2}>Not covered</h2><p className="mt-2 text-sm text-ink-700">Drug interactions, allergies, kidney doses and insulin stay with the doctor and pharmacist.</p></div>
          </section>
        </div>

        <details className="card p-5">
          <summary className="cursor-pointer font-semibold text-ink">All {MEDICINES.length} medicines in the library</summary>
          <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 text-sm text-ink-700">{MEDICINES.map((m) => <li key={m.generic}><b className="text-ink">{nameOf(m.generic)}</b> {m.strengths.join(', ')} mg. {m.purpose.hi}. <span className="text-ink-500">{m.brands.join(', ')}</span></li>)}</ul>
        </details>
      </main>
    </NurseShell>
  );
}
