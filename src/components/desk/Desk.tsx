// The desk: every problem a family has said, the family's own words first, sorted by time left.
// Pick one, answer it (typed, dictated in the browser, or dictated with Wispr Flow straight into the box),
// say what the family must be able to say back, then watch them explain it back. Only then is it solved.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useStore } from '../../api';
import type { CareCase, CaseEvent } from '../../shared/cases/types';
import type { DbState, Patient } from '../../shared/types';
import { DictateButton } from '../DictateButton';
import { AlertIcon, CheckIcon } from '../Icons';
import { LiveCallSlot } from '../LiveCall';
import { playChime, Spinner } from '../common';
import {
  answerCase,
  byPhone,
  callWithAnswer,
  confirmByPhone,
  dayAtHome,
  DICTATE_LANG,
  factsFor,
  firstName,
  groupCases,
  KIND_LABEL,
  LANG_NAME,
  OWNER_LABEL,
  takeCase,
  timeLeft,
  useNow,
  type Bucket,
} from './cases';
import { checkPoints } from '../../shared/cases/engine';
import { findStopIntent } from '../../shared/cases/stopIntent';

const BUCKETS: { id: Bucket; heading: string }[] = [
  { id: 'now', heading: 'Needs you now' },
  { id: 'waiting', heading: 'Waiting' },
  { id: 'family', heading: 'With the family' },
  { id: 'solved', heading: 'Solved today' },
];

export function Desk() {
  const { state } = useStore();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const filter = (['now', 'waiting', 'family', 'solved'] as const).find((b) => b === params.get('show')) ?? null;
  const selectedId = params.get('case');
  const caseRef = useRef<HTMLDivElement>(null);

  const cases = useMemo(() => state?.cases ?? [], [state]);
  const groups = useMemo(() => groupCases(cases, now), [cases, now]);
  const ordered = useMemo(() => BUCKETS.flatMap((b) => (filter && filter !== b.id ? [] : groups[b.id])), [groups, filter]);
  const selected = ordered.find((c) => c.id === selectedId) ?? cases.find((c) => c.id === selectedId) ?? ordered[0];

  useNewUrgentChime(groups.now);

  // Pin the shown case in the URL, so answering it (which moves it to another group) never swaps the screen.
  useEffect(() => {
    if (selected && selected.id !== selectedId) {
      const p = new URLSearchParams(params);
      p.set('case', selected.id);
      setParams(p, { replace: true });
    }
  }, [selected?.id, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (next: { show?: Bucket | null; case?: string | null }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p, { replace: true });
  };
  const pick = (id: string) => {
    set({ case: id });
    if (window.matchMedia('(max-width: 1023px)').matches) requestAnimationFrame(() => caseRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  if (!state) return <Spinner label="Loading the desk…" />;

  return (
    <div>
      <LiveCallSlot />
      <Headline counts={{ now: groups.now.length, waiting: groups.waiting.length, solved: groups.solved.length }} filter={filter} onFilter={(b) => set({ show: filter === b ? null : b })} />

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(300px,2fr)_minmax(0,3fr)] items-start">
        <CaseList groups={groups} filter={filter} selectedId={selected?.id} onPick={pick} state={state} now={now} onClearFilter={() => set({ show: null })} />
        <div ref={caseRef} className="scroll-mt-20 lg:sticky lg:top-6">
          {selected ? <CasePanel key={selected.id} c={selected} state={state} now={now} /> : <NoCases />}
        </div>
      </div>
    </div>
  );
}

// ---------- the one sentence ----------
function Headline({
  counts,
  filter,
  onFilter,
}: {
  counts: { now: number; waiting: number; solved: number };
  filter: Bucket | null;
  onFilter: (b: Bucket) => void;
}) {
  const part = (b: Bucket, value: number, text: string, numTone: string) => (
    <button
      type="button"
      onClick={() => onFilter(b)}
      aria-pressed={filter === b}
      title={filter === b ? 'Show all' : 'Show only these'}
      className={`rounded-lg px-1.5 -mx-1.5 transition-colors hover:bg-paper-200 ${filter === b ? 'bg-med-50 ring-2 ring-med-200' : ''}`}
    >
      <span className={`tabular-nums ${numTone}`}>{value}</span> {text}
    </button>
  );
  return (
    <h1 className="font-display text-[26px] leading-[1.35] sm:text-[34px] sm:leading-[1.3] text-ink max-w-5xl">
      {part('now', counts.now, counts.now === 1 ? 'family needs you now.' : 'families need you now.', counts.now ? 'text-ember-600' : 'text-ink')}{' '}
      <span className="text-ink-500">
        {part('waiting', counts.waiting, counts.waiting === 1 ? 'is waiting.' : 'are waiting.', 'text-ink')}{' '}
        {part('solved', counts.solved, counts.solved === 1 ? 'was solved today.' : 'were solved today.', counts.solved ? 'text-sage' : 'text-ink')}
      </span>
    </h1>
  );
}

// ---------- the list ----------
function CaseList({
  groups,
  filter,
  selectedId,
  onPick,
  state,
  now,
  onClearFilter,
}: {
  groups: Record<Bucket, CareCase[]>;
  filter: Bucket | null;
  selectedId?: string;
  onPick: (id: string) => void;
  state: DbState;
  now: number;
  onClearFilter: () => void;
}) {
  const shown = BUCKETS.filter((b) => (filter ? b.id === filter : groups[b.id].length > 0));
  return (
    <nav aria-label="Cases" className="card overflow-hidden">
      {filter && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-paper-300 text-sm text-ink-500">
          <span>Showing only: {BUCKETS.find((b) => b.id === filter)!.heading.toLowerCase()}</span>
          <button className="font-semibold text-med-700 hover:underline" onClick={onClearFilter}>
            Show all
          </button>
        </div>
      )}
      {shown.every((b) => groups[b.id].length === 0) && <p className="px-5 py-8 text-sm text-ink-500">Nothing here.</p>}
      {shown.map((b) =>
        groups[b.id].length === 0 ? null : (
          <section key={b.id} aria-labelledby={`h-${b.id}`}>
            <h2 id={`h-${b.id}`} className="px-4 pt-4 pb-1.5 text-sm font-semibold text-ink-500">
              {b.heading} <span className="tabular-nums font-normal">· {groups[b.id].length}</span>
            </h2>
            <ul>
              {groups[b.id].map((c) => (
                <li key={c.id}>
                  <CaseRow c={c} p={state.patients.find((x) => x.id === c.patient_id)} selected={c.id === selectedId} onPick={onPick} now={now} />
                </li>
              ))}
            </ul>
          </section>
        ),
      )}
    </nav>
  );
}

function CaseRow({ c, p, selected, onPick, now }: { c: CareCase; p?: Patient; selected: boolean; onPick: (id: string) => void; now: number }) {
  const t = timeLeft(c.due_at, now);
  const solved = c.status === 'solved';
  const urgent = c.urgency === 'now' && !solved && c.status !== 'answered';
  const who = p ? `${firstName(p.caregiver)} for ${firstName(p.name)}` : 'Family';
  const when =
    solved && c.solved_at
      ? `solved ${new Date(c.solved_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : byPhone(c)
        ? 'phone them yourself'
        : c.status === 'answered'
        ? `waiting for ${p ? firstName(p.caregiver) : 'the family'} to ${c.check ? 'explain it back' : 'confirm it'}`
        : t.text;
  return (
    <button
      type="button"
      onClick={() => onPick(c.id)}
      aria-current={selected ? 'true' : undefined}
      className={`w-full text-left flex gap-3 px-4 py-3 border-l-[3px] transition-colors ${
        selected ? 'bg-med-50 border-l-med-600' : urgent ? 'border-l-ember-600 hover:bg-paper-50' : 'border-l-transparent hover:bg-paper-50'
      }`}
    >
      {solved && (
        <span className="mt-1 grid place-items-center h-5 w-5 rounded-full bg-sage text-white shrink-0" aria-label="Solved">
          <CheckIcon width={12} height={12} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span lang={c.lang} className={`block text-[15px] leading-snug line-clamp-2 ${solved ? 'text-ink-500' : 'text-ink font-medium'}`}>
          “{c.said}”
        </span>
        <span className="mt-1 flex flex-wrap gap-x-1.5 text-[13px] text-ink-500">
          <span>{who}</span>
          <span aria-hidden>·</span>
          <span className={urgent || t.overdue ? 'font-semibold ' + (urgent ? 'text-ember-700' : 'text-ink-700') : ''}>
            {urgent && !solved ? 'Urgent, ' : ''}
            {when}
          </span>
          {!solved && (
            <>
              <span aria-hidden>·</span>
              <span>{OWNER_LABEL[c.owner]}</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}

function NoCases() {
  return (
    <div className="card px-6 py-10">
      <p className="font-display text-xl text-ink">No family needs the hospital right now.</p>
      <p className="mt-2 text-sm text-ink-500">When a family says a problem on the voice line, it lands here with an owner and a deadline.</p>
    </div>
  );
}

// ---------- the open case ----------
function CasePanel({ c, state, now }: { c: CareCase; state: DbState; now: number }) {
  const p = state.patients.find((x) => x.id === c.patient_id);
  const t = timeLeft(c.due_at, now);
  const day = p ? dayAtHome(p, now) : null;
  const facts = factsFor(c, state);
  const solved = c.status === 'solved';
  const answered = c.status === 'answered';
  const active = !solved && !answered;
  const urgent = c.urgency === 'now' && active;

  return (
    <article className="card" aria-labelledby="case-words">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 sm:px-7 pt-5 text-sm">
        {urgent ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-ember-700">
            <AlertIcon width={15} height={15} /> Urgent
          </span>
        ) : null}
        <span className="text-ink-500">{KIND_LABEL[c.kind]}</span>
        <span className="text-ink-300" aria-hidden>
          ·
        </span>
        <span className="text-ink-500">For: {OWNER_LABEL[c.owner]}</span>
        {active && (
          <>
            <span className="text-ink-300" aria-hidden>
              ·
            </span>
            <span className={`font-semibold tabular-nums ${urgent || t.overdue ? 'text-ember-700' : 'text-ink'}`}>{t.text}</span>
          </>
        )}
        {c.status === 'reopened' && <span className="rounded-md bg-amber-50 border border-amber-300 px-2 py-0.5 text-xs font-semibold text-amber-900">Reopened</span>}
        <span className="ml-auto">
          <TakeButton c={c} />
        </span>
      </header>

      <blockquote id="case-words" lang={c.lang} className="px-5 sm:px-7 pt-4 font-display text-[26px] leading-[1.3] sm:text-[32px] sm:leading-[1.25] text-ink">
        “{c.said}”
      </blockquote>
      <p className="px-5 sm:px-7 mt-3 text-[15px] text-ink-500">
        {p ? (
          <>
            {p.caregiver}, {p.caregiver_relation} · {LANG_NAME[c.lang]}
            {day !== null && day > 0 ? ` · day ${day} at home` : ''} ·{' '}
            <Link to={`/patient/${p.id}`} className="font-medium text-med-700 hover:underline">
              {p.name}’s record
            </Link>
          </>
        ) : (
          LANG_NAME[c.lang]
        )}
      </p>

      <div className="mx-5 sm:mx-7 mt-5 grid gap-4 sm:grid-cols-2 border-t border-paper-300 pt-4">
        {facts.length > 0 && (
          <section className="sm:col-span-2">
            <h3 className="text-sm font-semibold text-ink">What matters</h3>
            <dl className="mt-1.5 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-500 first-letter:uppercase">{k}</dt>
                  <dd className="text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {c.promise && (
          <section className={c.next_step && active ? '' : 'sm:col-span-2'}>
            <h3 className="text-sm font-semibold text-ink">The family was told</h3>
            <p lang={c.lang} className="mt-1 text-sm text-ink-700">
              “{c.promise}”
            </p>
          </section>
        )}
        {c.next_step && active && (
          <section className={c.promise ? '' : 'sm:col-span-2'}>
            <h3 className="text-sm font-semibold text-ink">Next step</h3>
            <p className="mt-1 text-sm text-ink-700">{c.next_step}</p>
          </section>
        )}
      </div>

      {active && <ReplyBox c={c} p={p} />}
      {(byPhone(c) || (c.status === 'reopened' && c.check_attempts > 0)) && <PhoneConfirm c={c} p={p} />}
      {(answered || solved) && <AnsweredBlock c={c} p={p} />}
      {c.events.length > 0 && <Timeline events={c.events} lang={c.lang} />}
      <div className="h-5 sm:h-7" />
    </article>
  );
}

function TakeButton({ c }: { c: CareCase }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (c.status !== 'open') return c.status === 'taken' ? <span className="text-sm text-ink-500">Taken</span> : null;
  const run = async () => {
    setBusy(true);
    setErr('');
    try {
      await takeCase(c.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      {err && <span className="text-xs text-ember-700">{err}</span>}
      <button className="btn-secondary !min-h-[34px] text-xs" onClick={run} disabled={busy}>
        {busy ? 'Taking…' : 'Take it'}
      </button>
    </span>
  );
}

// ---------- the reply: the centre of the screen ----------
function ReplyBox({ c, p }: { c: CareCase; p?: Patient }) {
  // the playbook's points for this kind of problem; the engine keeps only the ones ticked
  const points = checkPoints(c);
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(points));
  const [checked, setChecked] = useState(false);
  const [changedAfterCheck, setChangedAfterCheck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const who = p ? firstName(p.caregiver) : 'the family';
  // Grading a family against "keep giving it" after the doctor said stop would be the worst mistake here.
  const stops = c.kind === 'stop_medicine' && !!findStopIntent(text, true);

  useEffect(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) box.current?.focus({ preventScroll: true });
  }, []);

  const edit = (v: string) => {
    setText(v);
    if (checked) {
      setChecked(false);
      setChangedAfterCheck(true);
    }
  };
  const toggle = (name: string) => {
    setTicked((s) => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });
    setChecked(false);
  };
  const needsCheck = points.length > 0 && !stops;
  const canSend = text.trim().length > 0 && (!needsCheck || checked) && !busy;

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    setErr('');
    try {
      await answerCase(c.id, text.trim(), points.filter((x) => ticked.has(x)));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <section className="mx-5 sm:mx-7 mt-6" aria-labelledby="reply-label">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label id="reply-label" htmlFor="reply" className="text-base font-semibold text-ink">
          Your answer to {who}
        </label>
        <DictateButton
          variant="secondary"
          label="Dictate in browser"
          title="Backup: the browser's own speech recognition."
          lang={DICTATE_LANG[c.lang]}
          onText={(line) => edit(text ? `${text.trimEnd()} ${line}` : line)}
        />
      </div>
      <p className="mt-1 text-sm text-ink-500">
        Spoken to the family exactly as written, in the language you write it. Using Wispr Flow? Click in the box and dictate.
      </p>
      <textarea
        id="reply"
        ref={box}
        value={text}
        onChange={(e) => edit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send();
        }}
        rows={4}
        lang={c.lang}
        placeholder={`Type or dictate your answer to ${who}…`}
        className="mt-2.5 block w-full rounded-xl border-2 border-paper-300 bg-white px-4 py-3 text-[17px] leading-relaxed text-ink placeholder:text-ink-400 focus:border-med-600 focus:outline-none focus:ring-4 focus:ring-med-100 transition"
      />

      {stops ? (
        <p role="status" className="mt-4 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3.5 text-[15px] text-ink">
          <b className="font-semibold">This answer stops or pauses the medicine.</b> SamjhaKya will not deliver or check it. After sending, phone {who} yourself and hear
          them explain it back.
        </p>
      ) : needsCheck ? (
        <fieldset className={`mt-4 rounded-xl border-2 px-4 py-3.5 ${checked ? 'border-med-200 bg-med-50/60' : 'border-amber-400 bg-amber-50'}`}>
          <legend className="px-1 text-sm font-semibold text-ink">They must be able to say back</legend>
          <p className="text-sm text-ink-700">
            Read these against your answer. If your answer changes the advice (for example, “stop the tablet”), untick the points that no longer fit.
          </p>
          <ul className="mt-2.5 space-y-1.5">
            {points.map((name) => (
              <li key={name}>
                <label className="inline-flex items-start gap-2.5 text-[15px] text-ink cursor-pointer">
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-med-600" checked={ticked.has(name)} onChange={() => toggle(name)} />
                  {name}
                </label>
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2.5 border-t border-amber-300/70 pt-3 text-[15px] font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-med-600"
              checked={checked}
              onChange={(e) => {
                setChecked(e.target.checked);
                if (e.target.checked) setChangedAfterCheck(false);
              }}
            />
            <span>
              I checked these against my answer
              {ticked.size === 0 && (
                <span className="block font-normal text-sm text-ink-500">
                  {c.kind === 'stop_medicine' ? `No points ticked: you will need to phone ${who} and hear it back.` : 'No points ticked: a plain yes from the family will close it.'}
                </span>
              )}
            </span>
          </label>
          {changedAfterCheck && !checked && <p className="mt-2 text-sm font-semibold text-amber-900">Your answer changed. Check the points again.</p>}
        </fieldset>
      ) : (
        <p className="mt-4 text-sm text-ink-500">
          No explain-back needed for this kind of case: it closes when the family confirms the fix.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn-primary !min-h-[44px] !px-5 text-[15px]" onClick={send} disabled={!canSend}>
          {busy ? 'Saving…' : stops ? 'Record this answer' : `Send to ${who}`}
        </button>
        <span className="text-xs text-ink-500">Ctrl or ⌘ + Enter</span>
        {err && (
          <span role="alert" className="text-sm font-semibold text-ember-700">
            {err}
          </span>
        )}
      </div>
    </section>
  );
}

/** For what the app may not close: a person phones, and the family's own words are the proof. */
function PhoneConfirm({ c, p }: { c: CareCase; p?: Patient }) {
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const who = p ? firstName(p.caregiver) : 'the family';
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await confirmByPhone(c.id, said);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <section className="mx-5 sm:mx-7 mt-6 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-4">
      <h3 className="text-lg font-semibold text-ink">Phone {who} yourself</h3>
      <p className="mt-1 text-sm text-ink-700">
        {byPhone(c) ? 'This answer changes a medicine, so the app will not deliver it.' : 'They could not explain it back to the app.'} Ask what they will do now, and write their words.
        {p && <> Number: <b className="font-semibold tabular-nums">{p.phone}</b></>}
      </p>
      <label htmlFor="phone-words" className="mt-3 block text-sm font-semibold text-ink">
        What {who} said
      </label>
      <textarea id="phone-words" rows={2} value={said} onChange={(e) => setSaid(e.target.value)} className="mt-1 block w-full rounded-xl border-2 border-paper-300 bg-white px-3 py-2 text-[16px]" />
      <button className="btn-primary mt-3" onClick={save} disabled={busy || !said.trim()}>
        They explained it correctly
      </button>
      {err && <p role="alert" className="mt-2 text-sm font-semibold text-ember-700">{err}</p>}
    </section>
  );
}

function CallButton({ c, who }: { c: CareCase; who: string }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const call = async () => {
    setBusy(true);
    try {
      const r = await callWithAnswer(c.id);
      setNote(r.mode === 'twilio' ? `Calling ${who} now.` : r.message ?? '');
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button className="btn-secondary" onClick={call} disabled={busy}>Phone {who} with this answer</button>
      {note && <span role="status" className="text-sm text-ink-700">{note}</span>}
    </div>
  );
}

function AnsweredBlock({ c, p }: { c: CareCase; p?: Patient }) {
  const who = p ? firstName(p.caregiver) : 'The family';
  const solved = c.status === 'solved';
  const explained = c.events.some((e) => e.verdict === 'understood');
  const phoned = c.next_step.includes('by phone');
  return (
    <section className="mx-5 sm:mx-7 mt-6" aria-live="polite">
      {solved ? (
        <div className="flex items-start gap-3 rounded-xl border-2 border-sage bg-sage-50 px-4 py-3.5">
          <span className="mt-0.5 grid place-items-center h-6 w-6 rounded-full bg-sage text-white shrink-0" aria-hidden>
            <CheckIcon width={14} height={14} />
          </span>
          <div>
            <p className="text-lg font-semibold text-sage">Solved. {phoned ? `${who} explained it back on the phone.` : explained ? `${who} explained it back correctly.` : `${who} confirmed it is done.`}</p>
            {c.solved_at && <p className="text-sm text-ink-700">{new Date(c.solved_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
          </div>
        </div>
      ) : byPhone(c) ? null : (
        <div className="rounded-xl border border-med-200 bg-med-50 px-4 py-3.5">
          <p className="text-lg font-semibold text-med-800">Answered. Waiting for {who === 'The family' ? 'the family' : who} to {c.check ? 'explain it back' : 'confirm it'}.</p>
          {c.check_attempts > 0 && (
            <p className="text-sm text-ink-700 mt-0.5">
              {c.check_attempts} {c.check_attempts === 1 ? 'try' : 'tries'} so far.
            </p>
          )}
          <CallButton c={c} who={who === 'The family' ? 'the family' : who} />
        </div>
      )}
      {c.answer && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-ink">The answer</h3>
          <p lang={c.lang} className="mt-1 text-[15px] text-ink-700">
            “{c.answer}”
          </p>
        </div>
      )}
      {c.check && c.check.key_elements.length > 0 && (
        <div className="mt-3">
          <h3 className="text-sm font-semibold text-ink">They must say back</h3>
          <ul className="mt-1 flex flex-wrap gap-2">
            {c.check.key_elements.map((k) => (
              <li key={k.name} className="rounded-md border border-paper-300 bg-white px-2 py-0.5 text-sm text-ink-700">
                {k.name}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const VERDICT_CHIP = {
  wrong: { text: 'Wrong', cls: 'bg-ember-50 text-ember-700 border-ember/30' },
  partly: { text: 'Partly right', cls: 'bg-amber-50 text-amber-900 border-amber-300' },
  understood: { text: 'Explained correctly', cls: 'bg-sage-50 text-sage border-sage/30' },
} as const;

function Timeline({ events, lang }: { events: CaseEvent[]; lang: string }) {
  return (
    <section className="mx-5 sm:mx-7 mt-6 border-t border-paper-300 pt-4" aria-labelledby="tl">
      <h3 id="tl" className="text-sm font-semibold text-ink">
        What happened
      </h3>
      <ol className="mt-2 space-y-3">
        {events.map((e, i) => {
          const fromFamily = e.who === 'family';
          return (
            <li key={i} className="grid grid-cols-[72px_1fr] gap-3 text-sm">
              <span className="text-ink-500 tabular-nums whitespace-nowrap pt-px">{new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              <div>
                <span className="text-ink-500">{OWNER_LABEL[e.who]}</span>
                {e.verdict && <span className={`ml-2 inline-flex rounded-md border px-1.5 py-px text-xs font-semibold ${VERDICT_CHIP[e.verdict].cls}`}>{VERDICT_CHIP[e.verdict].text}</span>}
                <p lang={fromFamily ? lang : undefined} className={`mt-0.5 ${fromFamily ? 'text-[15px] text-ink' : 'text-ink-700'}`}>
                  {fromFamily ? `“${e.text}”` : e.text}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Chime once for each new urgent case (not on first load). */
function useNewUrgentChime(urgent: CareCase[]) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(urgent.map((c) => c.id));
      return;
    }
    const fresh = urgent.filter((c) => !seen.current!.has(c.id));
    urgent.forEach((c) => seen.current!.add(c.id));
    if (fresh.length) playChime();
  }, [urgent]);
}

