import type { Photo } from './photos.ts';

/** What a weather station usually needs, with how often. A start: each protected area can change it. */
export const USUAL: readonly { name: string; months: number; bring: string }[] = [
  { name: 'Clean the rain gauge', months: 1, bring: 'a soft brush' },
  { name: 'Clean the solar panel', months: 1, bring: 'a clean cloth' },
  { name: 'Wipe the solar sensor', months: 3, bring: 'a clean cloth' },
  { name: 'Check that the station is level', months: 6, bring: 'a level' },
  { name: 'Check the cables, the mast and the logger box', months: 6, bring: 'cable ties' },
  { name: 'Cut the plants around the station', months: 1, bring: 'a bolo' },
];
export const EVERY: readonly [months: number, label: string][] = [[1, 'Every month'], [2, 'Every 2 months'], [3, 'Every 3 months'], [6, 'Every 6 months'], [12, 'Every year']];
export interface Task { id: number; name: string; months: number; next_on: string }
export interface Visit { id: number; date: string; done: string[]; note: string | null; by_name: string | null; /** everyone who joined */ people?: string | null; /** start and end of the work, as 08:30 */ t_from?: string | null; t_to?: string | null; photos?: Photo[] }
/** Cleaning the gauge also closes the "may be clogged" warning. */
export const isGauge = (name: string) => /gauge/i.test(name) && /clean/i.test(name);
/** The same day some months later. The 31st becomes the last day of a shorter month. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
export const SOON = 7;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const dueIn = (t: { next_on: string }, today: string) => days(today, t.next_on);
/** "Overdue by 3 days", "Due today", "Due in 5 days" */
export const dueText = (n: number) => (n < 0 ? `Overdue by ${-n} ${n === -1 ? 'day' : 'days'}` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`);
