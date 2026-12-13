// /plan/:id — the one place a plan is made. Speak the orders, see exactly what the family will hear, check, sign.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Link2, Lock, Mic, Plus, Trash2, Volume2 } from 'lucide-react';
import { api, useStore } from '../api';
import { NurseShell } from '../components/common';
import { useVoice } from '../features/care/hooks';
import { diffOf, durationText, orderKey, staffLine, familySentence, orderBlocks, orderWarnings, planBlocks, type Diff } from '../shared/rulebook/compile';
import { MEDICINES, nameOf, ORDER_SETS } from '../shared/rulebook/library';
import { parseOrder, splitOrders } from '../shared/rulebook/parse';
import type { Duration, Order, PlanVersion } from '../shared/rulebook/types';
import { fill, nextTurn, yesNo } from '../shared/rulebook/voiceOrder';
import type { DoseSlot, Lang, Patient } from '../shared/types';

type Act = (fn: () => Promise<unknown>) => Promise<unknown>;
const DIFF: Record<Diff, [string, string]> = {
  same: ['No change', 'bg-paper-200 text-ink-500'],
  new: ['New', 'bg-med-50 text-med-800'],
  changed: ['Changed', 'bg-amber-50 text-amber-800'],
  stopped: ['Stopped', 'bg-ember-50 text-ember-700'],
};
const STEPS = ['draft', 'checked', 'published'];
const STEP_LABEL = ['Orders', 'Nurse checked', 'Doctor signed'];
const DURATIONS: Duration[] = [{ n: 5, unit: 'day' }, { n: 7, unit: 'day' }, { n: 2, unit: 'week' }, { n: 1, unit: 'month' }, { n: 3, unit: 'month' }, { n: 6, unit: 'month' }, { n: 12, unit: 'month' }, 'ongoing'];
const SLOTS: [DoseSlot, string][] = [['morning', 'Morning'], ['afternoon', 'Noon'], ['night', 'Night']];
const field = 'h-9 rounded-lg border border-paper-300 bg-white px-2 text-sm text-ink';
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function PlanPage() {
  const { id = '' } = useParams();
  const { state } = useStore();
  const patient = state?.patients.find((p) => p.id === id);
  return (
    <NurseShell>
      {patient ? <Plan key={id} patient={patient} plans={state!.plans.filter((p) => p.patient_id === id)} /> : <p className="p-8 text-ink-500">{state ? 'No such patient.' : 'Loading…'}</p>}
    </NurseShell>
  );
}

function Plan({ patient, plans }: { patient: Patient; plans: PlanVersion[] }) {
  const current = plans.find((p) => p.state === 'published');
  const draft = plans.find((p) => p.state === 'draft' || p.state === 'checked');
  const shown = draft ?? current ?? plans.at(-1);
  const voice = useVoice('en');
  const family = useVoice(patient.language);
  const [lang, setLang] = useState<Lang>(patient.language);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  const [link, setLink] = useState('');
  const [chat, setChat] = useState<{ who: 'App' | 'You'; text: string }[]>([]);
  // Every save carries the revision it was made from, so a voice turn must not use a stale copy.
  const live = useRef(draft);
  useEffect(() => {
    if (!draft || live.current?.id !== draft.id || draft.rev >= live.current.rev) live.current = draft;
  }, [draft]);

  const act: Act = (fn) => {
    setErr('');
    return fn().catch((e: Error) => setErr(e.message));
  };
  const save = async (orders: Order[], home = live.current!.home_meds) => {
    live.current = await api.savePlan({ ...live.current!, orders, home_meds: home });
  };
  const put = (i: number, o: Order) => void act(() => save(live.current!.orders.map((x, j) => (j === i ? o : x))));
  const addLines = (lines: string[], source: Order['source']) => save([...live.current!.orders, ...lines.map((l) => parseOrder(l, 'new', source))]);

  /** Speak, fill the gaps one by one, hear it read back, say yes. Only then does it join the draft. */
  const dictate = () =>
    voice.run(async () => {
      setErr('');
      setChat([]);
      const tell = async (text: string) => {
        setChat((c) => [...c, { who: 'App', text }]);
        await voice.say(text);
      };
      const listen = async () => {
        const t = await voice.hear();
        setChat((c) => [...c, { who: 'You', text: t || '(nothing heard)' }]);
        return t;
      };
      const keep = (o: Order) => save([...live.current!.orders, o]);
      const first = await listen();
      if (!first) return tell('I did not hear an order. Tap and say it again.');
      for (const line of splitOrders(first)) {
        let o = parseOrder(line, 'new', 'voice');
        let misses = 0;
        for (;;) {
          const turn = nextTurn(o);
          if (turn.need === 'screen') {
            await keep(o);
            await tell('This one needs your eyes. It is on the screen, marked red.');
            break;
          }
          await tell(turn.say);
          const reply = await listen();
          if (turn.need === 'confirm') {
            const yn = yesNo(reply);
            if (yn === 'yes') {
              // an order given in pieces is written down whole, if reading it again gives the same order
              const whole = staffLine(o).replace(/ \(.*?\)/, '').replace(' Never stop unless the doctor says.', '');
              const again = parseOrder(whole, 'new', 'voice');
              await keep(!again.leftover.length && orderKey(again) === orderKey(o) && o.action !== 'stop' ? { ...o, source_line: whole } : o);
            }
            if (yn) {
              await tell(yn === 'yes' ? 'Added.' : 'Dropped. Say the order again.');
              break;
            }
          } else {
            const next = fill(o, turn.need, reply);
            if (next) {
              o = next;
              continue;
            }
          }
          if (++misses === 2) {
            await tell('I will not guess. Nothing was added. Please type this one.');
            break;
          }
        }
      }
    });

  const copyLink = () =>
    act(async () => {
      const url = location.origin + (await api.familyLink(patient.id)).path;
      setLink(url);
      await navigator.clipboard?.writeText(url).catch(() => {});
    });
  const start = (label: string) => <button type="button" className="btn-primary" onClick={() => void act(() => api.startPlan(patient.id))}>{label}</button>;
  const blocks = draft ? planBlocks(draft, current) : [];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 space-y-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <h1 className="font-display text-3xl text-ink">{patient.name}: medicine plan</h1>
        <Link to={`/patient/${patient.id}`} className="text-sm font-semibold text-med-700">Back to chart</Link>
        <Link to="/rulebook" className="text-sm font-semibold text-med-700">Rulebook</Link>
      </div>
      {!shown ? <div className="card p-8">{start('Start the plan')}</div> : (
        <div className="card p-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="max-w-md">
            <p className="font-display text-xl text-ink">Version {shown.version}</p>
            <p className="text-sm text-ink-500">
              {draft ? (current ? `The family follows version ${current.version} until this is signed.` : 'The family hears none of this until a doctor signs.') : shown.state === 'withdrawn' ? `Withdrawn: ${shown.withdrawn_reason}` : `Signed by ${shown.signed_by}, ${when(shown.signed_at!)}. A signed plan is never edited.`}
            </p>
          </div>
          <ol className="flex flex-wrap gap-2 text-sm lg:ml-auto">
            {STEPS.map((s, i) => <li key={s} className={`rounded-full px-3 py-1 font-semibold ${STEPS.indexOf(shown.state) >= i ? 'bg-med-700 text-white' : 'bg-paper-200 text-ink-500'}`}>{STEP_LABEL[i]}</li>)}
          </ol>
          {!draft && start(current ? 'Change the plan' : 'Start a new version')}
          {current && <button type="button" className="btn-secondary" onClick={copyLink}><Link2 size={16} /> Copy family link</button>}
          {link && <p className="w-full text-xs text-ink-500 break-all">Private to this family, works for 90 days: {link}</p>}
        </div>
      )}

      {err && <p role="alert" className="rounded-xl bg-ember-50 text-ember-700 px-4 py-3 text-sm font-semibold">{err}</p>}

      {draft && (
        <section className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-primary" onClick={() => (voice.busy ? voice.finish() : void dictate())}>
              <Mic size={18} /> {voice.state === 'listening' ? 'Done speaking' : voice.state === 'speaking' ? 'Skip' : 'Speak an order'}
            </button>
            <form className="flex flex-1 min-w-[260px] gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) void act(() => addLines(splitOrders(typed), 'typed')).then(() => setTyped('')); }}>
              <input aria-label="Type or paste orders" className={`${field} flex-1 min-w-0 !h-11`} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="or type: Aspirin 75 mg at night for 2 weeks" />
              <button className="btn-secondary"><Plus size={16} /> Add</button>
            </form>
            {!draft.orders.length && ORDER_SETS.map((s) => <button key={s.id} type="button" className="btn-secondary" onClick={() => void act(() => addLines(s.lines, 'order set'))}>{s.label}</button>)}
          </div>
          {voice.problem && <p className="text-sm text-ember-700">{voice.problem === 'mic' ? 'The microphone is blocked.' : 'The voice service did not answer.'} Type the order instead.</p>}
          {(chat.length > 0 || voice.state === 'listening') && (
            <div className="rounded-xl bg-paper-100 p-3 space-y-1 text-sm" aria-live="polite">
              {chat.map((c, i) => <p key={i} className={c.who === 'App' ? 'text-med-800' : 'text-ink'}><b>{c.who}:</b> {c.text}</p>)}
              {voice.state === 'listening' && <p className="text-ink-500">{voice.interim || 'Listening…'}</p>}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-500">
            Already taking at home:
            {draft.home_meds.map((h) => <button key={h} type="button" aria-label={`Remove ${nameOf(h)}`} className="rounded-full bg-paper-200 px-3 py-1 text-ink" onClick={() => void act(() => save(live.current!.orders, draft.home_meds.filter((x) => x !== h)))}>{nameOf(h)} ×</button>)}
            <select aria-label="Add a home medicine" className={field} value="" onChange={(e) => void act(() => save(live.current!.orders, [...draft.home_meds, e.target.value]))}>
              <option value="">Add a medicine</option>
              {MEDICINES.filter((m) => !draft.home_meds.includes(m.generic)).map((m) => <option key={m.generic} value={m.generic}>{nameOf(m.generic)}</option>)}
            </select>
          </div>
        </section>
      )}

      {blocks.filter((b) => !b.order_id && b.code !== 'empty').map((b) => <p key={b.message} className="rounded-xl bg-ember-50 text-ember-700 px-4 py-3 text-sm font-semibold">{b.message}</p>)}

      {!!shown?.orders.length && (
        <section className="card overflow-hidden">
          <header className="flex lg:grid grid-cols-[1fr_1.15fr_1.3fr] gap-5 px-5 py-3 border-b border-paper-300 text-sm font-bold text-ink items-center">
            <span className="hidden lg:block">What was ordered</span>
            <span className="hidden lg:block">What we understood</span>
            <span className="flex flex-1 items-center gap-2">What the family will hear
              <select aria-label="Language" className={`${field} ml-auto font-normal`} value={lang} onChange={(e) => setLang(e.target.value as Lang)}><option value="hi">Hindi</option><option value="kn">Kannada</option><option value="en">English</option></select>
            </span>
          </header>
          <ol className="divide-y divide-paper-300">
            {shown.orders.map((o, i) => {
              const own = orderBlocks(o);
              const bad = draft ? blocks.filter((b) => b.order_id === o.id) : [];
              const diff = diffOf(o, draft && current);
              const ready = !own.length && !o.in_person;
              return (
                <li key={o.id} className={`grid lg:grid-cols-[1fr_1.15fr_1.3fr] gap-3 lg:gap-5 px-5 py-4 ${bad.length ? 'bg-ember-50/60 shadow-[inset_4px_0_0_#b91c1c]' : ''}`}>
                  <div className="min-w-0">
                    <p className="text-ink break-words">{o.source_line}</p>
                    <p className="mt-1 flex items-center gap-2 text-xs text-ink-500">{o.source}
                      {draft && current && <span className={`rounded-full px-2 py-0.5 font-semibold ${DIFF[diff][1]}`}>{DIFF[diff][0]}</span>}
                      {draft && <button type="button" aria-label="Remove this line" className="p-2 text-ink-400 hover:text-ember-700" onClick={() => void act(() => save(live.current!.orders.filter((_, j) => j !== i)))}><Trash2 size={15} /></button>}
                    </p>
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Understood o={o} edit={draft ? (n) => put(i, n) : undefined} />
                    {bad.map((b) => (
                      <div key={b.code} className="text-sm text-ember-700">
                        <p>{b.message}</p>
                        {b.code === 'confirm_name' && o.guesses?.map((g) => <button key={g} type="button" className="btn-secondary !min-h-[34px] text-xs mr-2 mt-1" onClick={() => put(i, { ...o, drug: g })}>{nameOf(g)}</button>)}
                        {b.code === 'leftover' && <button type="button" className="underline text-xs" onClick={() => put(i, { ...o, set_aside: [...(o.set_aside ?? []), ...o.leftover] })}>These words change nothing (the doctor will see this)</button>}
                        {(b.code === 'no_sentence' || b.code === 'unknown_medicine') && <button type="button" className="underline text-xs" onClick={() => put(i, { ...o, in_person: true })}>The nurse explains this in person</button>}
                      </div>
                    ))}
                    {orderWarnings(o).map((x) => <p key={x} className="text-sm text-amber-800">{x}</p>)}
                  </div>
                  <div className="min-w-0">
                    {ready ? (
                      <div className="flex items-start gap-3">
                        <button type="button" aria-label="Play what the family hears" disabled={family.busy} onClick={() => void family.run(() => family.say(familySentence(o, diff)[patient.language]))} className="shrink-0 grid place-items-center h-11 w-11 rounded-full bg-med-50 text-med-800 disabled:opacity-40"><Volume2 size={18} /></button>
                        <p className={o.action === 'stop' ? 'text-ember-700 font-medium' : 'text-ink'}>{familySentence(o, diff)[lang]}</p>
                      </div>
                    ) : <p className="text-sm text-ink-500 flex items-center gap-2"><Lock size={15} /> {o.in_person ? 'Not spoken. The nurse explains it.' : 'Nothing is spoken until this is settled.'}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {!!draft?.orders.length && <SignBox key={draft.state} plan={draft} blocks={blocks.length} changed={draft.orders.filter((o) => !o.in_person && diffOf(o, current) !== 'same').length} act={act} />}
      {current && !draft && <Withdraw plan={current} act={act} />}

      <details className="card p-5">
        <summary className="cursor-pointer font-semibold text-ink">History: who did what</summary>
        <ul className="mt-3 space-y-2 text-sm text-ink-700">
          {[...plans].reverse().flatMap((p) => [...p.events].reverse().map((e, i) => <li key={p.id + i}><b>Version {p.version}</b>, {when(e.at)}. {e.who}: {e.what}</li>))}
        </ul>
      </details>
    </main>
  );
}

function Understood({ o, edit }: { o: Order; edit?: (o: Order) => void }) {
  if (o.kind === 'unknown') return <p className="text-sm text-ink">Not in the rulebook</p>;
  if (o.kind === 'advice') return <p className="text-sm text-ink">Standard advice</p>;
  if (o.kind === 'visit')
    return (
      <p className="text-sm text-ink">Visit after {edit ? <input aria-label="Days until the visit" type="number" min={1} max={365} className={`${field} w-20`} defaultValue={o.visit_days ?? ''} onBlur={(e) => Number(e.target.value) !== (o.visit_days ?? 0) && edit({ ...o, visit_days: Number(e.target.value) || null })} /> : o.visit_days} days</p>
    );
  if (o.action === 'stop') return <p className="text-sm font-semibold text-ember-700">STOP {o.drug ? nameOf(o.drug) : o.heard}{o.reason ? ` (${o.reason})` : ''}</p>;
  if (!edit) return <p className="text-sm text-ink">{nameOf(o.drug!)} {o.strength} mg, {o.slots.join(' and ')}, {durationText(o.duration)}</p>;
  const set = (p: Partial<Order>) => edit({ ...o, ...p });
  const strengths = [...new Set([...(MEDICINES.find((m) => m.generic === o.drug)?.strengths ?? []), ...(o.strength ? [o.strength] : [])])];
  const durations = DURATIONS.some((d) => durationText(d) === durationText(o.duration)) || !o.duration ? DURATIONS : [...DURATIONS, o.duration];
  return (
    <div className="flex flex-wrap gap-2">
      <select aria-label="Medicine" className={field} value={o.drug ?? ''} onChange={(e) => set({ drug: e.target.value || null })}><option value="">Medicine?</option>{MEDICINES.map((m) => <option key={m.generic} value={m.generic}>{nameOf(m.generic)}</option>)}</select>
      <select aria-label="Strength" className={field} value={o.strength ?? ''} onChange={(e) => set({ strength: Number(e.target.value) || null })}><option value="">mg?</option>{strengths.map((s) => <option key={s} value={s}>{s} mg</option>)}</select>
      <div className="flex rounded-lg border border-paper-300 overflow-hidden" role="group" aria-label="Time of day">
        {SLOTS.map(([s, l]) => <button key={s} type="button" aria-pressed={o.slots.includes(s)} className={`h-9 px-2.5 text-sm ${o.slots.includes(s) ? 'bg-med-700 text-white font-semibold' : 'bg-white text-ink-500'}`} onClick={() => set({ slots: SLOTS.map((x) => x[0]).filter((x) => o.slots.includes(x) !== (x === s)) })}>{l}</button>)}
      </div>
      <select aria-label="Food" className={field} value={o.food ?? ''} onChange={(e) => set({ food: (e.target.value || null) as Order['food'] })}><option value="">food: not said</option><option value="after">after food</option><option value="before">before food</option></select>
      <select aria-label="For how long" className={field} value={durationText(o.duration)} onChange={(e) => set({ duration: durations.find((d) => durationText(d) === e.target.value) ?? null })}><option value="">How long?</option>{durations.map((d) => <option key={durationText(d)}>{durationText(d)}</option>)}</select>
    </div>
  );
}

function SignBox({ plan, blocks, changed, act }: { plan: PlanVersion; blocks: number; changed: number; act: Act }) {
  const { signing } = useStore();
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const checked = plan.state === 'checked';
  let body: ReactNode = null;
  if (!blocks && checked && !signing) body = <p className="text-sm text-ember-700">Signing is off: no doctor PIN is set on this server (DOCTOR_PIN).</p>;
  else if (!blocks)
    body = (
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void act(() => (checked ? api.signPlan(plan, name, pin) : api.checkPlan(plan, name))); }}>
        <input aria-label={checked ? 'Doctor’s name' : 'Nurse’s name'} placeholder={checked ? 'Doctor’s name' : 'Nurse’s name'} className={`${field} !h-11 w-56`} value={name} onChange={(e) => setName(e.target.value)} required />
        {checked && <input aria-label="Doctor PIN" placeholder="Doctor PIN" type="password" inputMode="numeric" autoComplete="off" className={`${field} !h-11 w-36`} value={pin} onChange={(e) => setPin(e.target.value)} required />}
        <button className="btn-primary">{checked ? 'Sign and publish' : 'I have checked it'}</button>
      </form>
    );
  return (
    <section className="card p-5 space-y-3">
      <h2 className="font-display text-xl text-ink">{blocks ? `${blocks} thing${blocks > 1 ? 's' : ''} to settle before anyone can sign` : checked ? 'Doctor: read the sentences above, then sign' : 'Nurse: check against the prescription'}</h2>
      {!blocks && <p className="text-sm text-ink-500">{checked && `Checked by ${plan.checked_by}. `}The family will be taught {changed} item{changed === 1 ? '' : 's'}. What has not changed is not repeated.</p>}
      {body}
      <button type="button" className="text-sm text-ink-500 underline" onClick={() => confirm('Throw this draft away?') && void act(() => api.discardPlan(plan.id))}>Discard draft</button>
    </section>
  );
}

function Withdraw({ plan, act }: { plan: PlanVersion; act: Act }) {
  const [f, setF] = useState({ name: '', pin: '', reason: '' });
  const input = (k: keyof typeof f, label: string, type = 'text') => <input aria-label={label} placeholder={label} type={type} required autoComplete="off" className={`${field} !h-11`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  return (
    <details className="card p-5">
      <summary className="cursor-pointer font-semibold text-ink">Withdraw this plan</summary>
      <p className="mt-2 text-sm text-ink-500">The app stops speaking these medicines at once. The family keeps the danger signs and 108, and is told to ask the hospital.</p>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void act(() => api.withdrawPlan(plan.id, f)); }}>
        {input('reason', 'Why')}{input('name', 'Doctor’s name')}{input('pin', 'Doctor PIN', 'password')}
        <button className="btn-secondary">Withdraw</button>
      </form>
    </details>
  );
}
