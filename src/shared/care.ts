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
/** The maintenance alarm. It rings only in a month without a visit. `days` are the days of the week, 0 is Sunday; `day` 31 is the last day of the month. */
export interface Remind { on: boolean; time: string; repeat: 'day' | 'week' | 'month'; days: number[]; day: number }
export const REMIND: Remind = { on: true, time: '08:00', repeat: 'week', days: [1], day: 15 };
export const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const lastDay = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate(), next = (day: string) => new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10);
export const ringsOn = (r: Remind, day: string) => r.on && (r.repeat === 'day' || (r.repeat === 'week' ? r.days.includes(new Date(day).getUTCDay()) : +day.slice(8) === Math.min(r.day, lastDay(day))));
/** `told` is the last day it rang. An alarm whose minute was skipped still rings later that day. */
export const mustRing = (r: Remind, told: string | undefined, day: string, time: string) => told !== day && time >= r.time && ringsOn(r, day);
/** True from the first alarm of a month. */
export const hasRung = (r: Remind, day: string) => Array.from({ length: +day.slice(8) }, (_, i) => `${day.slice(0, 8)}${String(i + 1).padStart(2, '0')}`).some((d) => ringsOn(r, d));
/** The day of the next alarm. A month that already has a visit is skipped. */
export function nextRing(r: Remind, day: string, time: string, visited: boolean): string | null {
  let d = visited ? addMonths(`${day.slice(0, 7)}-01`, 1) : time < r.time ? day : next(day);
  for (let i = 0; i < 62; i++, d = next(d)) if (ringsOn(r, d)) return d;
  return null;
}
export const clock = (t: string) => { const [h, m] = t.split(':'); return `${+h % 12 || 12}:${m} ${+h < 12 ? 'AM' : 'PM'}`; };
const nth = (n: number) => `${n}${n > 3 && n < 21 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const dayName = (n: number) => (n === 31 ? 'Last day' : nth(n));
/** "Every Monday and Friday", or "Mon, Fri" */
export function ringText(r: Remind, short = false): string {
  if (r.repeat === 'month') return short ? dayName(r.day) : `Every ${dayName(r.day).toLowerCase()} of the month`;
  const d = r.repeat === 'day' ? [0, 1, 2, 3, 4, 5, 6] : [...r.days].sort(); if (d.length === 7) return 'Every day';
  if (String(d) === '1,2,3,4,5') return short ? 'Mon to Fri' : 'Every Monday to Friday';
  const n = d.map((x) => (short ? WEEK[x].slice(0, 3) : WEEK[x])); return short ? n.join(', ') : `Every ${n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`}`;
}
export const dueIn = (t: { next_on: string }, today: string) => days(today, t.next_on);
