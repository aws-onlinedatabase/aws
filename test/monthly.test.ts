import { expect, test } from 'vitest';
import type { Daily } from '../src/shared/analysis.ts';
import { advice, facts, FORM, nextCare, span, summary, type MonthIn } from '../src/shared/monthly.ts';
import { PAGE, sheets, steps, wrap } from '../src/web/sheet.ts';

const day = (d: string, o: Partial<Daily> = {}) => ({ day: d, n: 96, temp: 26, tmin: 21, tmax: 32, rain_ecrn: 0, rain_atmos: 0, hi: 36, gust: 20, batt: 98, signal: 80, r1_ecrn: 0, r1_atmos: 0, ...o }) as Daily;
const month = (m: string, n: number, f: (i: number) => Partial<Daily> = () => ({})) => Array.from({ length: n }, (_, i) => day(`${m}-${String(i + 1).padStart(2, '0')}`, f(i + 1)));
const input = (o: Partial<MonthIn> = {}): MonthIn => ({ month: '2026-12', days: month('2026-12', 31, (i) => (i === 12 ? { rain_ecrn: 60, r1_ecrn: 20 } : {})), prev: month('2026-11', 30, (i) => (i === 3 ? { rain_ecrn: 40 } : {})), gauge: 'rain_ecrn', events: [], requests: 0, visits: [], tasks: [], troubles: [], today: '2027-01-05', ...o });
const m = (s: string, z: number) => s.length * z * 0.52, opts = { area: 'Sample Protected Landscape', say: 'One. Two.', todo: ['Check.'], form: FORM, app: 'AWS', kit: 'ATMOS 41' };
const visit = (id: number, o = {}) => ({ id, date: `2026-12-${String(id).padStart(2, '0')}`, done: ['Clean the rain gauges', 'Check the battery'], note: 'All good', by_name: 'Sample User', ...o }) as MonthIn['visits'][0];

test('the summary compares the rain and names the storm and the visits', () => {
  const s = summary(input({ events: [{ kind: 'disaster', name: 'Tropical storm', date_from: '2026-12-10', date_to: '2026-12-13' }], visits: [visit(5), visit(17)] }));
  expect(s).toMatch(/^December had 50% more rain than November\. The wettest day was Dec 12, with 60\.0 mm\./);
  expect(s).toContain('60 mm fell during this event: Tropical storm, Dec 10 to 13.'); expect(s).toContain('maintenance on Dec 5 and Dec 17.');
});
test('months are not compared when one of them has too little data', () => {
  expect(summary(input({ prev: month('2026-11', 5, () => ({ rain_ecrn: 10 })) }))).toMatch(/^60\.0 mm of rain was recorded/);
  expect(summary(input({ days: month('2026-12', 10) }))).toContain('No rain was recorded in December.'); expect(summary(input({ days: month('2026-12', 10) }))).toMatch(/Only 3\d% of the readings/);
});
test('rain that was not measured is not zero', () => {
  const i = input({ days: month('2026-12', 31, () => ({ rain_ecrn: null })) }); expect(facts(i).total).toBeNull(); expect(summary(i)).not.toContain('No rain');
});
test('the advice follows the highest class and the overdue care', () => {
  const a = advice(input({ tasks: [{ id: 1, name: 'Clean the rain gauges', months: 1, next_on: '2026-12-20' } as MonthIn['tasks'][0]] }));
  expect(a[0]).toMatch(/^Intense rain on 1 day: /); expect(a.at(-1)).toContain('overdue: clean the rain gauges');
  expect(advice(input({ days: month('2026-12', 31, () => ({ hi: 25 })) }))).toHaveLength(1);
});
test('an old report does not show the care dates of today', () => {
  const tasks = [{ id: 1, name: 'A', months: 1, next_on: '2027-01-20' } as MonthIn['tasks'][0]];
  expect(nextCare(input({ tasks }))).toHaveLength(1); expect(nextCare(input({ tasks, month: '2026-08' }))).toHaveLength(0);
});
test('small helpers', () => { expect(span('2026-12-30', '2027-01-02')).toBe('Dec 30 to Jan 2'); expect(steps(61)).toEqual([0, 20, 40, 60, 80]); expect(wrap('x'.repeat(50), 60, 12, m).every((l) => m(l, 12) <= 60)).toBe(true); });
test('nothing leaves the page, with no visits and with very many', () => {
  for (const n of [0, 1, 31]) {
    const pages = sheets(input({ visits: Array.from({ length: n }, (_, i) => visit(i + 1, { note: 'A long remark about what was found at the station. '.repeat(4) })) }), opts, m);
    if (n === 1) expect(pages.length).toBe(1); if (n === 31) expect(pages.length).toBeGreaterThan(2);
    for (const p of pages) for (const o of p) if ('y' in o) { expect(o.y).toBeGreaterThan(0); expect(o.y).toBeLessThan(PAGE.h - 15); if (o.k === 't' && !o.a) expect(o.x + m(o.s, o.z)).toBeLessThan(PAGE.w - 20); }
  }
});
