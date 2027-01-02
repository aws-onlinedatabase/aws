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
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** A task is for a month, not for a day: it can be done on any day of it. */
export const isLeft = (t: Pick<Task, 'next_on'>, today: string) => t.next_on.slice(0, 7) <= today.slice(0, 7);
export type Cell = { day: string } | 'missed' | 'left' | '';
/** What the table shows for a task in a month, as 2026-10. Visits are the newest first. */
export function cellOf(t: Pick<Task, 'name' | 'months' | 'next_on'>, visits: Pick<Visit, 'date' | 'done'>[], month: string, today: string): Cell {
  const now = today.slice(0, 7), mine = visits.filter((v) => v.done.includes(t.name)), v = mine.find((x) => x.date.slice(0, 7) === month);
  if (v) return { day: v.date };
  if (month >= now) return month === now && isLeft(t, today) ? 'left' : '';
  // Counted from the last time before that month. The first visit to the station starts the count of a task that was never done.
  const last = mine.find((x) => x.date.slice(0, 7) < month)?.date, first = visits.at(-1)?.date, from = last ?? (first && addMonths(`${first.slice(0, 7)}-01`, -1));
  return from && addMonths(`${from.slice(0, 7)}-01`, t.months).slice(0, 7) <= month ? 'missed' : '';
}
/** When the team is told that a month has no visit yet. Day 0 is off, 31 is the last day of the month. */
export interface Remind { day: number; weekly: boolean }
export const REMIND: Remind = { day: 15, weekly: true };
const lastDay = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate();
export const remindOn = (r: Remind, today: string) => r.day > 0 && +today.slice(8) >= Math.min(r.day, lastDay(today));
/** Once from the chosen day, then again after each 7 days if wanted. `told` is the last day it was sent. */
export const mustTell = (r: Remind, told: string | undefined, today: string) => remindOn(r, today) && (told?.slice(0, 7) !== today.slice(0, 7) || (r.weekly && days(told, today) >= 7));
export const dueIn = (t: { next_on: string }, today: string) => days(today, t.next_on);
