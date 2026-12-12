// Time series for analytics and forecasts. Shapes follow real hospital rhythms (morning outpatient
// peak, weekday/weekend pattern, monsoon-season respiratory rise) rather than random noise.
import { addDays, addHours, format, startOfDay, subDays, subHours, subMonths } from 'date-fns';
import { rng } from '@/utils/random';

export type FlowRange = 'day' | 'week' | 'month' | 'year';
export interface FlowPoint {
  label: string;
  admissions: number;
  discharges: number;
  outpatient: number;
  prevAdmissions: number;
  prevDischarges: number;
  prevOutpatient: number;
}

const hourShape = (h: number) => {
  // Outpatient clinic hours 8–20 with a late-morning peak; admissions peak afternoon/evening via ER.
  const op = h < 8 || h > 20 ? 0.04 : Math.exp(-((h - 11) ** 2) / 10) + 0.55 * Math.exp(-((h - 17) ** 2) / 6);
  const adm = 0.35 + 0.65 * Math.exp(-((h - 18) ** 2) / 18);
  const dis = h < 9 || h > 19 ? 0.05 : Math.exp(-((h - 13) ** 2) / 8);
  return { op, adm, dis };
};

const weekShape = (dow: number) => [0.55, 1.12, 1.05, 1.02, 1.0, 0.97, 0.7][dow];
// Each stream has its own weekly rhythm (index 0 = Sunday): ER-driven admissions barely dip at weekends,
// discharges bunch up before the weekend, and outpatient clinics are nearly closed on Sunday.
const ADM_WEEK = [0.86, 1.09, 1.03, 0.99, 0.97, 1.01, 0.92];
const DIS_WEEK = [0.46, 0.93, 1.0, 1.03, 1.06, 1.2, 0.74];
const OP_WEEK = [0.2, 1.16, 1.09, 1.05, 1.02, 0.97, 0.6];
const seasonShape = (month: number) => [0.94, 0.92, 0.95, 0.98, 1.0, 1.06, 1.12, 1.14, 1.08, 1.03, 1.0, 0.98][month];

export function patientFlow(range: FlowRange, now = new Date()): FlowPoint[] {
  const r = rng(`flow-${range}-${format(now, 'yyyy-MM-dd')}`);
  const pts: FlowPoint[] = [];
  const j = (v: number, sd: number) => Math.max(0, Math.round(v + r.normal(0, sd)));
  if (range === 'day') {
    const start = startOfDay(now);
    for (let h = 0; h < 24; h++) {
      const s = hourShape(h);
      const at = addHours(start, h);
      const future = at > now;
      pts.push({
        label: format(at, 'HH:00'),
        admissions: future ? NaN : j(s.adm * 4.2, 0.6),
        discharges: future ? NaN : j(s.dis * 5.5, 0.7),
        outpatient: future ? NaN : j(s.op * 28, 2.5),
        prevAdmissions: j(s.adm * 4, 0.6),
        prevDischarges: j(s.dis * 5.2, 0.7),
        prevOutpatient: j(s.op * 26, 2.5),
      });
    }
  } else if (range === 'week' || range === 'month') {
    const days = range === 'week' ? 7 : 30;
    for (let i = days - 1; i >= 0; i--) {
      const d = subDays(now, i);
      const dow = d.getDay();
      pts.push({
        label: format(d, range === 'week' ? 'EEE' : 'd MMM'),
        admissions: j(46 * ADM_WEEK[dow], 3.5),
        discharges: j(44 * DIS_WEEK[dow], 3.5),
        outpatient: j(186 * OP_WEEK[dow], 10),
        prevAdmissions: j(42 * ADM_WEEK[dow], 3.5),
        prevDischarges: j(41 * DIS_WEEK[dow], 3.5),
        prevOutpatient: j(170 * OP_WEEK[dow], 10),
      });
    }
  } else {
    for (let i = 11; i >= 0; i--) {
      const d = subMonths(now, i);
      const s = seasonShape(d.getMonth());
      const growth = 1 + (11 - i) * 0.008;
      pts.push({
        label: format(d, 'MMM'),
        admissions: j(1290 * s * growth, 30),
        discharges: j(1250 * s * growth, 30),
        outpatient: j(4900 * s * growth, 90),
        prevAdmissions: j(1180 * s, 30),
        prevDischarges: j(1150 * s, 30),
        prevOutpatient: j(4500 * s, 90),
      });
    }
  }
  return pts;
}

export interface ForecastPoint {
  label: string;
  actual: number | null;
  forecast: number | null;
  band: [number, number] | null;
}

/** ICU beds needed, last 48 h actual + next 72 h forecast (simulated model). */
export function icuDemandForecast(currentOccupied: number, capacity: number, now = new Date()): ForecastPoint[] {
  const r = rng(`icu-${format(now, 'yyyy-MM-dd')}`);
  const out: ForecastPoint[] = [];
  let v = currentOccupied - 3;
  for (let h = -48; h <= 72; h += 4) {
    const at = h <= 0 ? subHours(now, -h) : addHours(now, h);
    const label = format(at, h % 24 === 0 ? 'EEE HH:mm' : 'HH:mm');
    if (h < 0) {
      v = Math.min(capacity, Math.max(20, v + r.normal(0.07, 0.9)));
      out.push({ label, actual: Math.round(v), forecast: null, band: null });
    } else if (h === 0) {
      out.push({ label: 'Now', actual: currentOccupied, forecast: currentOccupied, band: [currentOccupied, currentOccupied] });
    } else {
      const f = currentOccupied + 2.6 * Math.sin((h / 72) * Math.PI) + h * 0.012;
      const w = 0.8 + h * 0.06;
      out.push({ label, actual: null, forecast: Math.round(f * 10) / 10, band: [Math.round((f - w) * 10) / 10, Math.round(Math.min(capacity + 4, f + w) * 10) / 10] });
    }
  }
  return out;
}

/** Hospital occupancy %, last 14 days actual + next 14 days forecast. */
export function occupancyForecast(currentPct: number, now = new Date()): ForecastPoint[] {
  const r = rng(`occ-${format(now, 'yyyy-MM-dd')}`);
  const out: ForecastPoint[] = [];
  for (let d = -14; d <= 14; d++) {
    const at = addDays(startOfDay(now), d);
    const w = (weekShape(at.getDay()) - 1) * 8;
    if (d < 0) out.push({ label: format(at, 'd MMM'), actual: Math.round((currentPct - 2 + w * 0.6 + r.normal(0, 1.2)) * 10) / 10, forecast: null, band: null });
    else if (d === 0) out.push({ label: 'Today', actual: currentPct, forecast: currentPct, band: [currentPct, currentPct] });
    else {
      const f = currentPct + w * 0.6 + d * 0.18;
      const width = 1.5 + d * 0.45;
      out.push({ label: format(at, 'd MMM'), actual: null, forecast: Math.round(f * 10) / 10, band: [Math.round((f - width) * 10) / 10, Math.round((f + width) * 10) / 10] });
    }
  }
  return out;
}

/** Emergency arrivals per day, last 21 days + next 7 days forecast. */
export function arrivalsForecast(now = new Date()): ForecastPoint[] {
  const r = rng(`arr-${format(now, 'yyyy-MM-dd')}`);
  const out: ForecastPoint[] = [];
  for (let d = -21; d <= 7; d++) {
    const at = addDays(startOfDay(now), d);
    const base = 118 * (0.85 + 0.15 * weekShape(at.getDay())) * seasonShape(at.getMonth());
    if (d <= 0) out.push({ label: format(at, 'd MMM'), actual: Math.round(base + r.normal(0, 7)), forecast: d === 0 ? Math.round(base) : null, band: d === 0 ? [Math.round(base), Math.round(base)] : null });
    else out.push({ label: format(at, 'd MMM'), actual: null, forecast: Math.round(base), band: [Math.round(base - 6 - d * 1.5), Math.round(base + 6 + d * 1.5)] });
  }
  return out;
}

export function sparkline(seed: string, n = 14, base = 100, drift = 0.6, sd = 3): number[] {
  const r = rng(seed);
  let v = base - drift * n;
  return Array.from({ length: n }, () => (v = v + drift + r.normal(0, sd)));
}
