import { expect, it } from 'vitest';
import { addMonths, dueText } from '../src/shared/care.ts';
import { dueDay, lastQuarter, moveQuarter } from '../src/shared/quarter.ts';
import { fieldTime } from '../src/shared/field.ts';
import { complete, dryRun, grid, lastDay, moveMonth, rainText } from '../src/shared/month.ts';
import { meaning, shortArea } from '../src/shared/areas.ts';

it('dates of tasks and reports', () => {
  expect(addMonths('2026-11-30', 3)).toBe('2027-02-28'); expect(addMonths('2026-12-31', 1)).toBe('2027-01-31'); expect(addMonths('2026-01-15', 12)).toBe('2027-01-15');
  expect([-1, 0, 1, 5].map(dueText)).toEqual(['Overdue by 1 day', 'Due today', 'Due tomorrow', 'Due in 5 days']);
  expect(lastQuarter('2027-01-02')).toBe('2026-Q4'); expect(lastQuarter('2026-12-31')).toBe('2026-Q3'); expect(moveQuarter('2026-Q4', 1)).toBe('2027-Q1'); expect(moveQuarter('2026-Q1', -1)).toBe('2025-Q4');
  expect(dueDay('2026-Q4', 15)).toBe('2027-01-15'); expect(dueDay('2026-Q1', 15)).toBe('2026-04-15'); expect(dueDay('2026-Q3', 45)).toBe('2026-11-14');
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
it('words about the areas and the rain', () => {
  expect(['Bessang Pass Natural Monument/Landmark', 'Lidlidda-Banayoyo Protected Landscape', 'Salcedo'].map(shortArea)).toEqual(['Bessang Pass', 'Lidlidda-Banayoyo', 'Salcedo']);
  const one = (name: string, rain: number, elev: number | null) => ({ key: name, name, code: name, elev, mean: 20, rain, hi: 30, data: 90, has: true });
  expect(meaning('rain', [one('A', 100, 50), one('B', 300, 900)])!.join(' ')).toBe('B had the most rain, 200 mm more than A. It also stands about 850 m higher, and higher ground usually gets more rain.');
  expect(meaning('rain', [one('A', 300, 50), one('B', 100, 900)])!.join(' ')).toBe('A had the most rain, 200 mm more than B.'); expect(meaning('rain', [one('A', 300, 50)])).toBeNull();
  const d = (day: string, rain_atmos: number) => ({ day, rain_atmos }) as any;
  expect(rainText([d('2026-12-29', 4), d('2026-12-30', 0), d('2026-12-31', 0)], 'rain_atmos', '2026-12-31')).toBe('No rain for 2 days'); expect(rainText([d('2026-12-30', 4), d('2026-12-31', 1)], 'rain_atmos', '2026-12-31')).toBe('Day before: 4.0 mm'); expect(rainText([], 'rain_atmos', '2026-12-31')).toBe('');
});
