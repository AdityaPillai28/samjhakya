import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  BellOff,
  Check,
  Expand,
  FlaskConical,
  Minimize,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Unplug,
  WifiOff,
  Clock,
  BellRing,
} from 'lucide-react';
import type { Patient } from '@/types';
import { Waveform } from '@/components/monitoring/Waveform';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu';
import { Checkbox } from '@/components/ui/controls';
import { useHospital } from '@/store/hospital';
import { useUi } from '@/store/ui';
import { latest, riskFor, vitalsFor } from '@/data/clinical';
import { cn } from '@/utils/cn';
import { rng } from '@/utils/random';

const COLORS = { ecg: '#3BE08E', spo2: '#35D0E8', resp: '#F2B544', bp: '#E6EEF3', temp: '#C9B6F2' };

interface Numerics {
  hr: number;
  spo2: number;
  rr: number;
  sys: number;
  dia: number;
  temp: number;
}
type Param = keyof Omit<Numerics, 'dia'>;
const LIMITS: Record<Param, [number, number]> = { hr: [50, 120], spo2: [90, 100], rr: [8, 25], sys: [90, 180], temp: [35.5, 38.5] };
const PARAM_LABEL: Record<Param, string> = { hr: 'Heart rate', spo2: 'SpO₂', rr: 'Resp. rate', sys: 'Systolic BP', temp: 'Temperature' };
const PARAM_UNIT: Record<Param, string> = { hr: 'bpm', spo2: '%', rr: '/min', sys: 'mmHg', temp: '°C' };

type Link_ = 'ok' | 'stale' | 'lost' | 'reconnecting';
interface Alarm {
  id: string;
  at: Date;
  patientId: string;
  bed: string;
  name: string;
  param: Param;
  value: number;
  ack?: Date;
  /** already out of range when the bed joined the wall */
  known?: boolean;
}

function baseNumerics(p: Patient): Numerics {
  const v = Object.fromEntries(vitalsFor(p).map((s) => [s.key, latest(s)]));
  return {
    hr: v.hr?.value ?? 82,
    spo2: v.spo2?.value ?? 97,
    rr: v.rr?.value ?? 16,
    sys: v.bp?.value ?? 122,
    dia: v.bp?.value2 ?? 78,
    temp: v.temp?.value ?? 37,
  };
}

const outOf = (param: Param, v: number) => v < LIMITS[param][0] || v > LIMITS[param][1];

export default function Monitoring() {
  const patients = useHospital((s) => s.patients);
  const beds = useHospital((s) => s.beds);
  const columns = useUi((s) => s.monitorColumns);
  const setUi = useUi((s) => s.set);

  const candidates = useMemo(
    () =>
      patients
        .filter((p) => p.status !== 'discharged' && (p.departmentId === 'icu' || p.status === 'critical'))
        .map((p) => ({ p, score: riskFor(p).score }))
        .sort((a, b) => b.score - a.score),
    [patients],
  );
  const [selected, setSelected] = useState<string[]>(() => candidates.slice(0, 6).map((c) => c.p.id));
  const shown = selected.map((id) => patients.find((p) => p.id === id)).filter((p): p is Patient => !!p && p.status !== 'discharged');

  const [paused, setPaused] = useState(false);
  const [links, setLinks] = useState<Record<string, Link_>>(() => (selected[3] ? { [selected[3]]: 'stale' } : {}));
  const [nums, setNums] = useState<Record<string, Numerics>>({});
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const [silenced, setSilenced] = useState(false);
  const wall = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const bedOf = useCallback((p: Patient) => beds.find((b) => b.id === p.bedId)?.label ?? '—', [beds]);

  // Numerics tick every 2 s (simulated drift around the patient's last charted values).
  useEffect(() => {
    if (paused) return;
    let tick = 0;
    const r = rng(Date.now());
    const step = () => {
      tick++;
      setNums((prev) => {
        const next: Record<string, Numerics> = {};
        for (const p of shown) {
          const b = baseNumerics(p);
          const lk = links[p.id] ?? 'ok';
          if ((lk !== 'ok' && prev[p.id]) || (lk === 'stale' && prev[p.id])) {
            next[p.id] = prev[p.id];
            continue;
          }
          next[p.id] = {
            hr: Math.round(b.hr + r.normal(0, 1.6)),
            spo2: Math.min(100, Math.round(b.spo2 + r.normal(0, 0.5))),
            rr: Math.max(4, Math.round(b.rr + r.normal(0, 0.8))),
            sys: Math.round(b.sys + r.normal(0, 2.5)),
            dia: Math.round(b.dia + r.normal(0, 1.8)),
            temp: Math.round((b.temp + r.normal(0, 0.03)) * 10) / 10,
          };
        }
        return next;
      });
    };
    step();
    const iv = window.setInterval(step, 2000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, shown.map((p) => p.id).join(), links]);

  // Alarms fire when a numeric newly crosses a limit. Values already out of range when a bed joins the wall
  // are logged as known and acknowledged at handover, so the wall does not open with a wall of alarms.
  const prevNums = useRef<Record<string, Numerics>>({});
  useEffect(() => {
    const fresh: Alarm[] = [];
    for (const p of shown) {
      const n = nums[p.id];
      if (!n || (links[p.id] ?? 'ok') !== 'ok') continue;
      const before = prevNums.current[p.id];
      (Object.keys(LIMITS) as Param[]).forEach((k) => {
        if (!outOf(k, n[k])) return;
        if (!before) {
          const at = new Date(Date.now() - (20 + ((p.id.charCodeAt(p.id.length - 1) * 7) % 90)) * 60000);
          fresh.push({ id: `${p.id}-${k}-base`, at, patientId: p.id, bed: bedOf(p), name: p.name, param: k, value: n[k], ack: new Date(at.getTime() + 4 * 60000), known: true });
        } else if (!outOf(k, before[k]) && !alarms.some((a) => a.patientId === p.id && a.param === k && !a.ack)) {
          fresh.push({ id: `${p.id}-${k}-${Date.now()}`, at: new Date(), patientId: p.id, bed: bedOf(p), name: p.name, param: k, value: n[k] });
        }
      });
      prevNums.current[p.id] = n;
    }
    if (fresh.length) setAlarms((a) => [...fresh.filter((f) => !f.known), ...a, ...fresh.filter((f) => f.known)].slice(0, 80));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nums]);

  // Fullscreen
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === wall.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else wall.current?.requestFullscreen?.().catch(() => toast.error('Fullscreen is not available in this browser'));
  };

  // Space pauses (ignored while typing or when a button has focus, so it never steals a click).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(t.tagName) || t.isContentEditable) return;
      e.preventDefault();
      setPaused((v) => !v);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const setLink = (id: string, l: Link_) => setLinks((s) => ({ ...s, [id]: l }));
  const reconnect = (id: string) => {
    setLink(id, 'reconnecting');
    window.setTimeout(() => setLink(id, 'ok'), 1600);
  };
  const ack = (id: string) => setAlarms((a) => a.map((x) => (x.id === id ? { ...x, ack: new Date() } : x)));
  const active = alarms.filter((a) => !a.ack);

  return (
    <div ref={wall} className={cn('min-h-[calc(100vh-56px)] bg-mon-bg px-4 pb-10 pt-6 text-mon-text sm:px-6 lg:px-8', full && 'h-screen overflow-auto')}>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-3 font-display text-[24px] font-semibold tracking-[-0.02em]">
            Live monitoring
            <span className="inline-flex h-6 items-center gap-1.5 rounded border border-dashed border-mon-dim/50 px-2 font-sans text-2xs font-medium uppercase tracking-[0.08em] text-mon-dim">
              <FlaskConical className="size-3" /> Simulated signals · not for clinical use
            </span>
          </h1>
          <p className="mt-1 text-sm text-mon-dim">
            {shown.length} beds · waveforms are synthetic and illustrative · numerics drift around each patient’s last charted values
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn('inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-sm', paused ? 'bg-[#2A2410] text-mon-resp' : 'bg-mon-surface text-mon-ecg')} aria-live="polite">
            <span className={cn('size-2 rounded-full', paused ? 'bg-mon-resp' : 'bg-mon-ecg motion-safe:animate-pulse')} />
            {paused ? 'Paused' : 'Live'} · <span className="mono">{format(new Date(), 'HH:mm')}</span>
          </span>
          <MonButton onClick={() => setPaused((v) => !v)} title="Pause or resume (Space)">
            {paused ? <Play /> : <Pause />} {paused ? 'Resume' : 'Pause'}
          </MonButton>
          <Popover>
            <PopoverTrigger asChild>
              <MonButton>
                <SlidersHorizontal /> Beds <span className="mono text-mon-dim">{shown.length}</span>
              </MonButton>
            </PopoverTrigger>
            <PopoverContent className="w-[320px] p-0">
              <div className="border-b border-line px-3.5 py-2.5 text-sm font-medium text-ink">Choose beds to monitor</div>
              <ul className="max-h-[320px] overflow-y-auto p-1.5">
                {candidates.map(({ p, score }) => {
                  const on = selected.includes(p.id);
                  return (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-sunken">
                        <Checkbox
                          ariaLabel={p.name}
                          checked={on}
                          onCheckedChange={(c) => setSelected((s) => (c ? (s.length >= 12 ? s : [...s, p.id]) : s.filter((x) => x !== p.id)))}
                        />
                        <span className="mono w-16 text-xs text-ink-3">{bedOf(p)}</span>
                        <span className="min-w-0 flex-1 truncate text-ink">{p.name}</span>
                        <span className="num text-xs text-ink-3">risk {score}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="border-t border-line px-3.5 py-2 text-2xs text-ink-3">ICU and critical patients, highest simulated risk first. Up to 12 beds.</p>
            </PopoverContent>
          </Popover>
          <div role="radiogroup" aria-label="Grid columns" className="flex h-8 items-center rounded-md bg-mon-surface p-0.5">
            {([1, 2, 3] as const).map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={columns === c}
                title={`${c} column${c > 1 ? 's' : ''}`}
                onClick={() => setUi({ monitorColumns: c })}
                className={cn('mono h-7 w-7 rounded-[5px] text-xs transition-colors', columns === c ? 'bg-mon-line text-mon-text' : 'text-mon-dim hover:text-mon-text')}
              >
                {c}
              </button>
            ))}
          </div>
          <MonButton onClick={toggleFull} aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}>
            {full ? <Minimize /> : <Expand />}
          </MonButton>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_300px]">
        {shown.length === 0 ? (
          <div className="grid min-h-[320px] place-items-center rounded-xl border border-dashed border-mon-line text-center text-sm text-mon-dim">
            <div>
              <Unplug className="mx-auto mb-3 size-6" />
              No beds selected. Use <span className="text-mon-text">Beds</span> to add patients to the wall.
            </div>
          </div>
        ) : (
          <div className={cn('grid gap-4', columns === 1 ? 'grid-cols-1' : columns === 2 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3')}>
            {shown.map((p) => (
              <Tile
                key={p.id}
                p={p}
                bed={bedOf(p)}
                n={nums[p.id]}
                link={links[p.id] ?? 'ok'}
                paused={paused}
                onLink={(l) => (l === 'ok' ? reconnect(p.id) : setLink(p.id, l))}
                onRemove={() => setSelected((s) => s.filter((x) => x !== p.id))}
                alarming={active.some((a) => a.patientId === p.id)}
              />
            ))}
          </div>
        )}

        <aside className="h-fit rounded-xl bg-mon-surface xl:sticky xl:top-4" aria-label="Alarm history">
          <div className="flex items-center gap-2 border-b border-mon-line px-4 py-3">
            <BellRing className="size-4 text-mon-resp" />
            <h2 className="flex-1 text-sm font-semibold">Alarms</h2>
            <span className="mono text-xs text-mon-dim">{active.length} active</span>
            <button onClick={() => setSilenced((s) => !s)} className="grid size-7 place-items-center rounded text-mon-dim hover:bg-mon-line hover:text-mon-text" aria-label={silenced ? 'Unsilence alarm tone' : 'Silence alarm tone for 2 minutes'} title={silenced ? 'Silenced' : 'Silence'}>
              <BellOff className={cn('size-4', silenced && 'text-mon-resp')} />
            </button>
          </div>
          {alarms.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-mon-dim">No alarms this session.</p>
          ) : (
            <ol className="max-h-[560px] divide-y divide-mon-line overflow-y-auto">
              {alarms.map((a) => {
                const crit = a.param === 'spo2' || a.param === 'hr';
                return (
                  <li key={a.id} className={cn('px-4 py-3', a.ack && 'opacity-55')}>
                    <div className="flex items-start gap-2">
                      <span className={cn('mt-1 size-2 shrink-0 rounded-full', crit ? 'bg-[#FF6B6B]' : 'bg-mon-resp')} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          <span className="font-medium">
                            {PARAM_LABEL[a.param]} {a.value < LIMITS[a.param][0] ? 'low' : 'high'}
                          </span>{' '}
                          <span className="mono whitespace-nowrap text-mon-dim">
                            {a.value} {PARAM_UNIT[a.param]}
                          </span>
                        </p>
                        <p className="truncate text-xs text-mon-dim">
                          <span className="mono">{a.bed}</span> · {a.name} · <span className="mono">{format(a.at, 'HH:mm:ss')}</span>
                          {a.known ? ' · known at handover' : crit ? ' · high priority' : ' · medium priority'}
                        </p>
                      </div>
                      {a.ack ? (
                        <span className="inline-flex shrink-0 items-center gap-1 pt-0.5 text-2xs text-mon-dim" title={a.known ? 'Known at handover' : 'Acknowledged'}>
                          <Check className="size-3" /> <span className="mono">{format(a.ack, 'HH:mm')}</span>
                        </span>
                      ) : (
                        <button onClick={() => ack(a.id)} aria-label={`Acknowledge ${PARAM_LABEL[a.param]} alarm for ${a.name}`} title="Acknowledge" className="grid size-7 shrink-0 place-items-center rounded-md bg-mon-line text-mon-text hover:bg-[#244354]">
                          <Check className="size-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="border-t border-mon-line px-4 py-2.5 text-2xs leading-relaxed text-mon-dim">
            Limits: HR {LIMITS.hr.join('–')} bpm · SpO₂ ≥ {LIMITS.spo2[0]}% · RR {LIMITS.rr.join('–')}/min · SBP {LIMITS.sys.join('–')} mmHg. Demo limits, not clinical defaults.
          </p>
        </aside>
      </div>
    </div>
  );
}

function MonButton({ children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn('inline-flex h-8 items-center gap-1.5 rounded-md bg-mon-surface px-2.5 text-sm font-medium text-mon-text transition-colors hover:bg-mon-line [&_svg]:size-4', className)}
    >
      {children}
    </button>
  );
}

function Num({ label, value, unit, color, param, dim, small }: { label: string; value: string; unit: string; color: string; param?: Param; dim?: boolean; small?: boolean }) {
  return (
    <div className={cn('min-w-0', dim && 'opacity-45')}>
      <p className="flex items-center justify-between text-2xs font-medium uppercase tracking-[0.06em]" style={{ color }}>
        {label}
        {param && <span className="mono normal-case tracking-normal text-mon-dim">{LIMITS[param].join('–')}</span>}
      </p>
      <p className={cn('mono leading-none tracking-[-0.02em]', small ? 'mt-1 text-lg sm:text-xl' : 'mt-1 text-[30px] sm:text-[34px]')} style={{ color }}>
        {value}
        <span className="ml-1 font-sans text-2xs text-mon-dim">{unit}</span>
      </p>
    </div>
  );
}

function Tile({
  p,
  bed,
  n,
  link,
  paused,
  onLink,
  onRemove,
  alarming,
}: {
  p: Patient;
  bed: string;
  n?: Numerics;
  link: Link_;
  paused: boolean;
  onLink: (l: Link_) => void;
  onRemove: () => void;
  alarming: boolean;
}) {
  const down = link === 'lost' || link === 'reconnecting';
  const stale = link === 'stale';
  const frozen = paused || stale || down;
  const hr = n?.hr ?? 80;
  const rr = n?.rr ?? 16;
  const flag = (k: Param) => n && link === 'ok' && outOf(k, n[k]);
  return (
    <article
      className={cn('min-w-0 overflow-hidden rounded-xl bg-mon-surface ring-1 transition-shadow', alarming ? 'ring-[#FF6B6B]/70' : 'ring-mon-line')}
      aria-label={`${bed}, ${p.name}`}
    >
      <header className="flex items-center gap-3 border-b border-mon-line px-4 py-2.5">
        <span className="mono rounded bg-mon-line px-1.5 py-0.5 text-xs">{bed}</span>
        <Link to={`/patients/${p.id}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
          {p.name}
          <span className="ml-2 font-normal text-mon-dim">
            {p.age} {p.gender[0]}
          </span>
        </Link>
        {p.status === 'critical' && <span className="rounded bg-[#3A1A1E] px-1.5 py-0.5 text-2xs font-semibold uppercase tracking-[0.06em] text-[#FF8A8A]">Critical</span>}
        {stale && (
          <span className="inline-flex items-center gap-1 rounded bg-[#2A2410] px-1.5 py-0.5 text-2xs font-medium text-mon-resp">
            <Clock className="size-3" /> Stale · 3 min
          </span>
        )}
        {down && (
          <span className="inline-flex items-center gap-1 rounded bg-[#3A1A1E] px-1.5 py-0.5 text-2xs font-medium text-[#FF8A8A]">
            <WifiOff className="size-3" /> {link === 'reconnecting' ? 'Reconnecting…' : 'No signal'}
          </span>
        )}
        <Menu>
          <MenuTrigger asChild>
            <button className="grid size-7 place-items-center rounded text-mon-dim hover:bg-mon-line hover:text-mon-text" aria-label={`Options for ${bed}`}>
              <MoreHorizontal className="size-4" />
            </button>
          </MenuTrigger>
          <MenuContent className="w-56">
            {link === 'ok' ? (
              <>
                <MenuItem icon={<Clock />} onSelect={() => onLink('stale')}>
                  Simulate stale data
                </MenuItem>
                <MenuItem icon={<WifiOff />} onSelect={() => onLink('lost')}>
                  Simulate lost connection
                </MenuItem>
              </>
            ) : (
              <MenuItem icon={<RefreshCw />} onSelect={() => onLink('ok')}>
                Reconnect
              </MenuItem>
            )}
            <MenuItem icon={<Unplug />} onSelect={onRemove}>
              Remove from wall
            </MenuItem>
          </MenuContent>
        </Menu>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_132px] sm:grid-cols-[minmax(0,1fr)_156px]">
        <div className={cn('relative space-y-1 py-2 pl-3', stale && 'opacity-45')}>
          {(
            [
              ['ecg', 'II', COLORS.ecg, hr, 'ECG lead II'],
              ['pleth', 'Pleth', COLORS.spo2, hr, 'Plethysmograph'],
              ['resp', 'Resp', COLORS.resp, rr, 'Respiration'],
            ] as const
          ).map(([kind, label, color, rate, aria]) => (
            <div key={kind} className="relative">
              <span className="absolute left-1 top-0.5 z-[1] text-2xs font-medium" style={{ color }}>
                {label}
              </span>
              <Waveform kind={kind} color={color} rate={rate} paused={frozen} lost={down} label={`${aria} waveform, simulated${down ? ', no signal' : ''}`} speed={kind === 'resp' ? 40 : 90} />
            </div>
          ))}
          {down && (
            <div className="absolute inset-0 grid place-items-center bg-mon-surface/70">
              <div className="text-center">
                <WifiOff className="mx-auto size-5 text-[#FF8A8A]" />
                <p className="mt-2 text-sm font-medium">{link === 'reconnecting' ? 'Reconnecting to bedside monitor…' : 'Connection to bedside monitor lost'}</p>
                {link === 'lost' && (
                  <button onClick={() => onLink('ok')} className="mt-2 rounded bg-mon-line px-2.5 py-1 text-xs font-medium hover:bg-[#244354]">
                    Retry now
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-col justify-between gap-2 border-l border-mon-line px-3 py-2.5">
          <Num label="HR" param="hr" value={n && !down ? String(n.hr) : '--'} unit="bpm" color={flag('hr') ? '#FF8A8A' : COLORS.ecg} dim={stale} />
          <Num label="SpO₂" param="spo2" value={n && !down ? String(n.spo2) : '--'} unit="%" color={flag('spo2') ? '#FF8A8A' : COLORS.spo2} dim={stale} />
          <div className="grid grid-cols-2 gap-2">
            <Num small label="RR" value={n && !down ? String(n.rr) : '--'} unit="/min" color={flag('rr') ? '#FF8A8A' : COLORS.resp} dim={stale} />
            <Num small label="Temp" value={n && !down ? n.temp.toFixed(1) : '--'} unit="°C" color={COLORS.temp} dim={stale} />
          </div>
          <Num small label="NIBP" value={n && !down ? `${n.sys}/${n.dia}` : '--/--'} unit="mmHg" color={flag('sys') ? '#FF8A8A' : COLORS.bp} dim={stale} />
        </div>
      </div>
    </article>
  );
}
