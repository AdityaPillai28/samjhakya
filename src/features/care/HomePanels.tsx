// The cards on the family's home: today's doses, the next visit, the 30 days, the people around the patient.
// Everything here is read from the discharge plan and what the family has said. Nothing is invented for show.
import { CalendarHeart, Check, MapPin, Moon, PhoneCall, Siren, Sun, Sunrise, Volume2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import { DOSE_PHRASES, SLOT_TIME, doseSchedule, latestDose, localDay, type ScheduledDose } from '../../shared/doses';
import { JOURNEY_DAYS, careJourney, type Touchpoint, type TouchpointKind } from '../../shared/journey';
import { DAY_MS, dischargeStartMs } from '../../shared/memory';
import type { DbState, DoseLog, DoseSlot, Instruction, Patient } from '../../shared/types';
import { useCare, type useVoice } from './hooks';
import type { TEXT, Words } from './text';

export interface Dose extends ScheduledDose {
  log?: DoseLog;
  ins: Instruction;
  /** its time has come today and nobody has said it was given */
  due: boolean;
}

/** Today, worked out once for every card. */
export function useDay(state: DbState, patient: Patient, now: number) {
  return useMemo(() => {
    const mine = <T extends { patient_id: string }>(xs: T[]) => xs.filter((x) => x.patient_id === patient.id);
    const items = mine(state.instructions);
    const logs = mine(state.doses);
    const attempts = mine(state.attempts);
    const today = localDay(now);
    const clock = new Date(now).toTimeString().slice(0, 5);
    const doses: Dose[] = doseSchedule(items).map((d) => {
      const log = latestDose(logs, today, d.instruction_id, d.slot);
      const known = log && log.status !== 'unclear' ? log : undefined;
      return { ...d, log: known, ins: items.find((i) => i.id === d.instruction_id)!, due: !known && clock >= d.time };
    });
    const start = dischargeStartMs(attempts, patient.discharge_date, now);
    // day 0 is the day they left the hospital, as the plan counts it
    const since = Math.max(0, Math.floor((now - start) / DAY_MS));
    const n = Math.min(JOURNEY_DAYS, Math.max(1, since));
    const journey = careJourney({ patient, items, attempts, alerts: mine(state.alerts), doses: logs, nowMs: now }).filter((t) => t.kind !== 'dose_calls');
    return { doses, given: doses.filter((d) => d.log?.status === 'taken').length, n, since, journey };
  }, [state, patient, now]);
}
export type Day = ReturnType<typeof useDay>;

interface Panel {
  w: Words;
  voice: ReturnType<typeof useVoice>;
  day: Day;
  patient: Patient;
}

const SLOT_ICON: Record<DoseSlot, typeof Sun> = { morning: Sunrise, afternoon: Sun, night: Moon };
const SLOTS: DoseSlot[] = ['morning', 'afternoon', 'night'];

/** One tap writes the dose down. A critical dose not given goes to the nurse, who phones. */
function useTick({ voice, patient }: Pick<Panel, 'voice' | 'patient'>) {
  return (d: Dose, given: boolean) =>
    voice.run(async () => {
      const r = await api.dose({ patient_id: patient.id, instruction_id: d.instruction_id, slot: d.slot, transcript: given ? 'Haan (button)' : 'Nahi (button)', self: true });
      if (given) await voice.say(DOSE_PHRASES.taken[patient.language]);
      else if (r.alert) await voice.say(DOSE_PHRASES.missed[patient.language]);
    });
}

const medicineOf = (d: Dose, p: Patient, w: Words) => {
  const m = w.medicine(d.ins.medication?.label[p.language] ?? d.name);
  const strip = m.strip || (m.name.toLowerCase() === d.name.toLowerCase() ? '' : d.name);
  return { name: m.name, strip: [strip, d.ins.medication?.strength ?? ''].filter(Boolean).join(' ') };
};

function Ring({ done, of }: { done: number; of: number }) {
  const c = 2 * Math.PI * 34;
  return (
    <svg viewBox="0 0 84 84" className="fam-ring" role="img" aria-label={`${done} / ${of}`}>
      <circle cx="42" cy="42" r="34" className="track" />
      {done > 0 && <circle cx="42" cy="42" r="34" className="fill" strokeDasharray={`${(done / of) * c} ${c}`} transform="rotate(-90 42 42)" />}
      <text x="42" y="49" textAnchor="middle">{done}/{of}</text>
    </svg>
  );
}

/** The one dose that matters next. */
export function DoseCard({ w, voice, day, patient }: Panel) {
  const tick = useTick({ voice, patient });
  const next = day.doses.find((d) => d.due) ?? day.doses.find((d) => !d.log);
  if (!day.doses.length) return null;
  const m = next && medicineOf(next, patient, w);
  return (
    <section className="fam-dose" aria-label={w.t('next_dose')}>
      <div className="fam-dose-top">
        <div>
          <p>{next ? w.t('next_dose') : w.t('today')}</p>
          <h2>{m ? m.name : w.t('all_given')}</h2>
          {next && m && (
            <p className="when">
              <b>{w.t(next.slot)} {next.time}</b>
              {m.strip && <span>{m.strip}</span>}
            </p>
          )}
        </div>
        <Ring done={day.given} of={day.doses.length} />
      </div>
      {next && (
        <>
          <button type="button" className="fam-hear" disabled={voice.busy} onClick={() => void voice.run(() => voice.say(next.ins.simple_text[patient.language]))}>
            <Volume2 size={26} aria-hidden /> {w.t('how')}
          </button>
          <div className="fam-yesno">
            <button type="button" className="fam-btn" disabled={voice.busy} onClick={() => void tick(next, true)}>{w.t('gave')}</button>
            <button type="button" className="fam-btn ghost" disabled={voice.busy} onClick={() => void tick(next, false)}>{w.t('not_given')}</button>
          </div>
        </>
      )}
    </section>
  );
}

/** Morning, afternoon, night: what to give, how to give it, and a tick when it is done. */
export function MedicineDay({ w, voice, day, patient }: Panel) {
  const tick = useTick({ voice, patient });
  return (
    <section>
      <div className="fam-head">
        <h2>{w.t('today')}</h2>
        <Ring done={day.given} of={day.doses.length} />
      </div>
      {SLOTS.map((slot) => {
        const list = day.doses.filter((d) => d.slot === slot);
        const Icon = SLOT_ICON[slot];
        return list.length ? (
          <div key={slot} className="fam-slot" data-slot={slot}>
            <h3>
              <Icon size={26} aria-hidden /> {w.t(slot)} <span>{SLOT_TIME[slot]}</span>
            </h3>
            {list.map((d) => {
              const m = medicineOf(d, patient, w);
              const given = d.log?.status === 'taken';
              return (
                <div key={d.instruction_id} className="fam-med">
                  <button type="button" className="ear" disabled={voice.busy} onClick={() => void voice.run(() => voice.say(d.ins.simple_text[patient.language]))} aria-label={`${w.t('how')}: ${m.name}`}>
                    <Volume2 size={24} aria-hidden />
                  </button>
                  <div>
                    <b>{m.name}</b>
                    <small>{m.strip}</small>
                    {!given && (d.log || d.due) && <em>{d.log ? w.t('missed') : w.t('due_now')}</em>}
                  </div>
                  <button type="button" className="tick" data-on={given || undefined} aria-pressed={given} disabled={voice.busy || given} onClick={() => void tick(d, true)} aria-label={`${w.t('gave')}: ${m.name}`}>
                    <Check size={30} strokeWidth={3} aria-hidden />
                  </button>
                </div>
              );
            })}
          </div>
        ) : null;
      })}
    </section>
  );
}

const KIND: Record<Exclude<TouchpointKind, 'dose_calls'>, { word: keyof typeof TEXT; icon: typeof Sun }> = {
  teachback: { word: 'j_learn', icon: Volume2 },
  recheck_call: { word: 'j_call', icon: PhoneCall },
  opd_reminder: { word: 'j_remind', icon: PhoneCall },
  opd_visit: { word: 'visit', icon: CalendarHeart },
  outcome_call: { word: 'j_end', icon: Check },
  emergency: { word: 'j_danger', icon: Siren },
};
const kindOf = (t: Touchpoint) => KIND[t.kind as keyof typeof KIND];
/** the touchpoint's square on the calendar: day 0 (the hospital) shares the first one */
const square = (t: Touchpoint) => Math.max(1, t.day);
const dateOf = (ms: number, lang: string) => new Date(ms).toLocaleDateString(lang === 'kn' ? 'kn-IN' : 'en-IN', { day: 'numeric', month: 'short' });

export function VisitCard({ w, day, patient, onOpen }: Panel & { onOpen: () => void }) {
  const visit = day.journey.find((t) => t.kind === 'opd_visit');
  if (!visit) return null;
  return (
    <button type="button" className="fam-tile visit" onClick={onOpen}>
      <CalendarHeart size={34} aria-hidden />
      <b>{w.t('visit')}</b>
      <span>{w.inDays(visit.day - day.since)} <b>{dateOf(visit.atMs, patient.language)}</b></span>
    </button>
  );
}

/** The first 30 days as a calendar. Tap a marked day to find what happens on it. */
export function DaysPanel({ w, day, patient }: Panel) {
  const [picked, setPicked] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const marks = new Map<number, Touchpoint[]>();
  for (const t of day.journey) marks.set(square(t), [...(marks.get(square(t)) ?? []), t]);
  const pick = (d: number) => {
    setPicked(d);
    list.current?.querySelector(`[data-day="${d}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  return (
    <section>
      <div className="fam-head">
        <h2>{w.t('plan_title')}</h2>
        <p className="fam-daynow">{w.t('day')} <b>{day.n}</b></p>
      </div>
      <div className="fam-month">
        {Array.from({ length: JOURNEY_DAYS }, (_, i) => i + 1).map((d) => {
          const t = marks.get(d)?.find((x) => x.kind === 'opd_visit') ?? marks.get(d)?.find((x) => x.kind !== 'teachback') ?? marks.get(d)?.[0];
          const Icon = t && kindOf(t).icon;
          const cls = [d < day.n && 'past', d === day.n && 'today', t && 'mark', picked === d && 'picked'].filter(Boolean).join(' ');
          return t && Icon ? (
            <button key={d} type="button" className={cls} onClick={() => pick(d)} aria-label={`${w.t('day')} ${d}: ${w.t(kindOf(t).word)}`}>
              <Icon size={20} aria-hidden /> {d}
            </button>
          ) : (
            <span key={d} className={cls}>{d}</span>
          );
        })}
      </div>
      <ol className="fam-plan" ref={list}>
        {day.journey.map((t) => {
          const { word, icon: Icon } = kindOf(t);
          const tag = t.status === 'done' ? w.t('done') : t.status === 'due' || t.status === 'attention' ? w.t('now') : t.status === 'missed' ? w.t('left_out') : '';
          return (
            <li key={t.id} data-day={square(t)} data-status={t.status} className={picked === square(t) ? 'picked' : ''}>
              <span className="ico"><Icon size={24} aria-hidden /></span>
              <div>
                <b>{w.t(word)}</b>
                <small>{t.day > 0 && `${w.t('day')} ${t.day}, `}{dateOf(t.atMs, patient.language)}</small>
              </div>
              {tag && <em>{tag}</em>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const ROLE: Record<string, keyof typeof TEXT> = { gives: 'role_gives', decides: 'role_decides', nearby: 'role_nearby' };

export function PeopleCard({ w, patient }: Panel) {
  const { care } = useCare(patient.id);
  if (!care?.circle.length) return null;
  return (
    <section>
      <h2>{w.t('people')}</h2>
      <ul className="fam-people">
        {care.circle.map((m) => (
          <li key={m.name}>
            <span aria-hidden>{m.role === 'nearby' ? <MapPin size={26} /> : m.name[0]}</span>
            <b>{m.name}</b>
            <small>{ROLE[m.role] ? w.t(ROLE[m.role]) : m.relation}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
