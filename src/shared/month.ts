import type { Daily, Gauge } from './analysis.ts';
export const moveMonth = (m: string, n: number) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
export const lastDay = (m: string) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
export const monthName = (m: string) => new Date(m + '-01').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
/** The days of a month in rows of seven that start on Sunday. The empty places at the start are null. */
export function grid(m: string): (string | null)[] {
  return [...Array<null>(new Date(m + '-01').getUTCDay()).fill(null), ...Array.from({ length: +lastDay(m).slice(8) }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)];
}
/** One tip of the gauge is 0.2 mm or less: smaller amounts are not rain. */
export const WET = 0.2;
/** Longest run of days without rain. A day without data ends the run: nobody knows if it rained. */
export function dryRun(days: string[], rain: (day: string) => number | null | undefined): number {
  let best = 0, now = 0;
  for (const d of days) { const v = rain(d); now = v != null && v < WET ? now + 1 : 0; best = Math.max(best, now); }
  return best;
}
/** How much of a stretch of days was recorded, in %, with 96 readings a day. Today and the days to come do not count: null when no day is over yet. */
export function complete(d: Pick<Daily, 'n'>[], from: string, to: string, today: string): number | null {
  const end = to < today ? to : new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10), days = Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 1;
  return days < 1 ? null : Math.min(100, Math.floor((d.reduce((a, r) => a + Math.min(96, r.n), 0) / (days * 96)) * 100));
}
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
/** "No rain for 6 days", or the last day with rain when today is wet. */
export function rainText(past: Daily[] | null, g: Gauge, day: string): string {
  const by = new Map(past?.map((r) => [r.day, r[g]]));
  if (by.get(day) == null) return '';
  let n = 0; for (let d = day; by.get(d) != null && by.get(d)! < WET; d = addDays(d, -1)) n++;
  if (n) return n >= 14 ? 'No rain for 2 weeks' : n === 1 ? 'No rain so far' : `No rain for ${n} days`;
  const y = by.get(addDays(day, -1)); return y == null ? '' : `Day before: ${y.toFixed(1)} mm`;
}
