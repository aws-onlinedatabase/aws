import { expect, it } from 'vitest';
import { addMonths, cellOf, mustTell } from '../src/shared/care.ts';
import { dueDay, lastQuarter, moveQuarter } from '../src/shared/quarter.ts';
import { fieldTime } from '../src/shared/field.ts';
import { complete, dryRun, grid, lastDay, moveMonth, rainText } from '../src/shared/month.ts';

it('dates of tasks and reports', () => {
  expect(addMonths('2026-11-30', 3)).toBe('2027-02-28'); expect(addMonths('2026-12-31', 1)).toBe('2027-01-31'); expect(addMonths('2026-01-15', 12)).toBe('2027-01-15');
  expect(lastQuarter('2027-01-02')).toBe('2026-Q4'); expect(lastQuarter('2026-12-31')).toBe('2026-Q3'); expect(moveQuarter('2026-Q4', 1)).toBe('2027-Q1'); expect(moveQuarter('2026-Q1', -1)).toBe('2025-Q4');
  expect(dueDay('2026-Q4', 15)).toBe('2027-01-15'); expect(dueDay('2026-Q1', 15)).toBe('2026-04-15'); expect(dueDay('2026-Q3', 45)).toBe('2026-11-14');
});
it('what was done, missed or left in a month', () => {
  const v = (date: string, ...done: string[]) => ({ date, done }), visits = [v('2026-12-09', 'A', 'B'), v('2026-11-11', 'A', 'Q'), v('2026-10-07', 'A'), v('2026-08-31', 'A', 'B', 'Q')], now = '2027-01-02';
  const row = (name: string, months: number, next_on: string) => ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02'].map((m) => { const c = cellOf({ name, months, next_on }, visits, m, now); return typeof c === 'string' ? c : c.day.slice(8); });
  expect(row('A', 1, '2027-01-09')).toEqual(['', '31', 'missed', '07', '11', '09', 'left', '']);
  expect(row('B', 1, '2027-01-09')).toEqual(['', '31', 'missed', 'missed', 'missed', '09', 'left', '']);
  expect(row('Q', 3, '2027-02-11')).toEqual(['', '31', '', '', '11', '', '', '']);
  // Never done: counted from the first visit.
  expect(row('N', 6, '2027-01-01')).toEqual(['', '', '', '', '', '', 'left', '']); expect(row('N', 1, '2027-01-01')).toEqual(['', 'missed', 'missed', 'missed', 'missed', 'missed', 'left', '']);
  expect(cellOf({ name: 'A', months: 1, next_on: '2027-01-01' }, [], '2026-12', now)).toBe('');
});
it('the day of the maintenance reminder', () => {
  const r = { day: 15, weekly: true };
  expect(mustTell(r, undefined, '2027-01-14')).toBe(false); expect(mustTell(r, '2026-12-29', '2027-01-15')).toBe(true); expect(mustTell(r, '2027-01-15', '2027-01-21')).toBe(false); expect(mustTell(r, '2027-01-15', '2027-01-22')).toBe(true);
  expect(mustTell({ day: 15, weekly: false }, '2027-01-15', '2027-01-31')).toBe(false); expect(mustTell({ day: 31, weekly: true }, undefined, '2027-02-27')).toBe(false); expect(mustTell({ day: 31, weekly: true }, undefined, '2027-02-28')).toBe(true); expect(mustTell({ day: 0, weekly: true }, undefined, '2027-01-31')).toBe(false);
});
it('best time for field work', () => {
  const of = (f: (h: number) => number, n = 28) => fieldTime(Array.from({ length: 24 }, (_, h) => ({ h, hi: f(h), n })));
  expect(of((h) => (h >= 10 && h < 16 ? 38 : h >= 8 ? 30 : 25))).toEqual({ hours: [0, 0, 1, 1, 2, 2, 2, 2, 2, 2, 1, 1], best: 'Before 10 AM or after 4 PM.', why: 'The heat index usually reaches 38° at 10 AM.' });
  expect(of(() => 20)!.best).toBe('Any time from 6 AM to 6 PM.'); expect(of(() => 45)!.best).toBe('Only light work, with many breaks.'); expect(of((h) => (h > 11 && h < 14 ? 29 : 24))!.why).toBe('Take breaks from 12 PM to 2 PM, when the heat index usually reaches 29° at 12 PM.');
  expect(of(() => 30, 4)).toBeNull(); expect(fieldTime([])).toBeNull();
});
it('months', () => {
  expect(grid('2026-11').indexOf('2026-11-01')).toBe(0); expect(grid('2026-12').indexOf('2026-12-01')).toBe(2); expect(lastDay('2028-02')).toBe('2028-02-29'); expect(moveMonth('2026-12', 1)).toBe('2027-01');
  const r: Record<string, number | null> = { a: 0, b: 0.1, c: 3, d: 0, e: null, f: 0 }; expect(dryRun([...'abcdefg'], (d) => r[d])).toBe(2);
  expect(complete([{ n: 96 }, { n: 48 }], '2026-11-01', '2026-11-30', '2026-11-03')).toBe(75); expect(complete([], '2026-12-01', '2026-12-31', '2026-12-01')).toBeNull();
});
it('words about the rain', () => {
  const d = (day: string, rain_atmos: number) => ({ day, rain_atmos }) as any;
  expect(rainText([d('2026-12-29', 4), d('2026-12-30', 0), d('2026-12-31', 0)], 'rain_atmos', '2026-12-31')).toBe('No rain for 2 days'); expect(rainText([d('2026-12-30', 4), d('2026-12-31', 1)], 'rain_atmos', '2026-12-31')).toBe('Day before: 4.0 mm'); expect(rainText([], 'rain_atmos', '2026-12-31')).toBe('');
});
