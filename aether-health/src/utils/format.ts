import { format, formatDistanceToNowStrict, isToday, isYesterday, differenceInMinutes } from 'date-fns';

const nf = new Intl.NumberFormat('en-IN');
export const fmtNum = (n: number) => nf.format(n);
export const fmtPct = (n: number, digits = 0) => `${n.toFixed(digits)}%`;
export const fmtSigned = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}`;
export const fmtINR = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

export const fmtTime = (d: string | Date) => format(new Date(d), 'HH:mm');
export const fmtDate = (d: string | Date) => format(new Date(d), 'd MMM yyyy');
export const fmtShortDate = (d: string | Date) => format(new Date(d), 'd MMM');
export const fmtDateTime = (d: string | Date) => format(new Date(d), 'd MMM, HH:mm');

/** "12 min ago", "Yesterday 14:20", "3 Dec 09:10" */
export function fmtRelative(d: string | Date): string {
  const date = new Date(d);
  const mins = differenceInMinutes(new Date(), date);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (isToday(date)) return `${formatDistanceToNowStrict(date)} ago`;
  if (isYesterday(date)) return `Yesterday ${format(date, 'HH:mm')}`;
  return format(date, 'd MMM, HH:mm');
}

export const initialsOf = (name: string) =>
  name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
