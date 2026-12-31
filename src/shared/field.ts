import { classOf, MEASURES } from './ranges.ts';
/** The hours people work outside: 6 AM to 6 PM. */
export const WORK = Array.from({ length: 12 }, (_, i) => i + 6);
export interface Hour { h: number; hi: number | null; n: number }
export type Safe = 0 | 1 | 2;
const HI = MEASURES.find((m) => m.id === 'hi')!;
/** Good: not hazardous. Caution: 27 to 32 °C. Avoid heavy work: PAGASA's extreme caution or higher, where noon work is not advised. */
export const safe = (hi: number): Safe => Math.min(2, Math.max(0, classOf(HI, hi))) as Safe;
export const clock = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;
/** When to work outside, from the usual heat index of each hour. Nothing is said unless every working hour was measured on at least two days. */
export function fieldTime(rows: Hour[]): { hours: Safe[]; best: string; why: string } | null {
  const by = new Map(rows.map((r) => [r.h, r])), at = WORK.map((h) => by.get(h));
  if (at.some((r) => !r || r.hi == null || r.n < 8)) return null;
  const hours = at.map((r) => safe(r!.hi!)), top = at.reduce((a, r) => (r!.hi! > a!.hi! ? r : a))!, peak = `${Math.round(top.hi!)}° at ${clock(top.h)}`;
  const from = (x: Safe) => WORK[hours.indexOf(x)], to = (x: Safe) => WORK[hours.lastIndexOf(x)] + 1;
  if (hours.includes(2)) {
    const a = from(2), b = to(2);
    const best = a > 6 && b < 18 ? `Before ${clock(a)} or after ${clock(b)}.` : a > 6 ? `Before ${clock(a)}.` : b < 18 ? `After ${clock(b)}.` : 'Only light work, with many breaks.';
    return { hours, best, why: `The heat index usually reaches ${peak}.` };
  }
  return { hours, best: 'Any time from 6 AM to 6 PM.', why: hours.includes(1) ? `Take breaks from ${clock(from(1))} to ${clock(to(1))}, when the heat index usually reaches ${peak}.` : `The heat index usually stays at ${Math.round(top.hi!)}° or lower.` };
}
