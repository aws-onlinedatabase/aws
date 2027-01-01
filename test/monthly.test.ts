import { expect, test } from 'vitest';
import type { Daily } from '../src/shared/analysis.ts';
import type { Visit } from '../src/shared/care.ts';
import { checkDays, FILL, firstMonth, FORM, report, openIn, startOf, weather, type MonthIn } from '../src/shared/monthly.ts';

const day = (d: string, o: Partial<Daily> = {}) => ({ day: d, n: 96, temp: 26, tmin: 21, tmax: 32, rain_ecrn: 0, hi: 36, gust: 20, batt: 98, tilt: 0.4, signal: 80, ...o }) as Daily;
const visit = (date: string, o: Partial<Visit> = {}): Visit => ({ id: +date.replace(/\D/g, ''), date, done: ['Clean the rain gauge'], note: null, by_name: 'Sample User', ...o });
const visits = [visit('2026-12-04', { done: ['Clean the rain gauge', 'Clean the solar panel'], people: 'Person A, Person B', note: 'Leaves inside.' }), visit('2026-11-13'), visit('2026-10-06'), visit('2026-09-02')];
const input = (o: Partial<MonthIn> = {}): MonthIn => ({ month: '2026-12', area: 'Sample Landscape', place: 'Town', days: [day('2026-10-06'), day('2026-11-13'), day('2026-12-04', { signal: 45, tilt: 0.3 })], gauge: 'rain_ecrn', visits, tools: [{ name: 'ECRN-100', what: '', status: 'Operational', ok: true }], troubles: [], today: '2026-12-07', form: FORM, ...o });

test('fills the report from the visit and the readings of that day', () => {
  const r = report(input());
  expect(r).toMatchObject({ weather: '2026-11', date: '7 December 2026', days: 'December 4', people: 'Person A, Person B', notes: 'Leaves inside.', done: ['Clean the rain gauge', 'Clean the solar panel'] });
  expect(r.checks.map((c) => [c.day, c.signal])).toEqual([['2026-10-06', 80], ['2026-11-13', 80], ['2026-12-04', 45]]);
  expect(r.memo[1]).toBe('The station was inspected and maintained on December 4, 2026. The following were done: clean the rain gauge and clean the solar panel. On Dec 4, the battery was at 98%, the tilt reading was 0.3° and the signal was at 45%. All installed instruments are operational.');
  expect(r.say).toBe('The station was visited for maintenance on December 4. The system detected no problem in December. The signal went down from 80% on Nov 13 to 45% on Dec 4.'); expect(r.memo[2]).toContain('November 2026');
});
test('a month without a visit does not take the condition of another month', () => {
  const r = report(input({ month: '2027-01', today: '2027-01-09' })); expect(r.days).toBe(''); expect(r.memo[1]).toContain(FILL); expect(r.memo[1]).not.toContain('battery'); expect(r.say).not.toContain('signal');
});
test('problems and instruments are named', () => {
  const r = report(input({ tools: [{ name: 'ECRN-100', what: '', status: 'May be clogged', ok: false }], troubles: [{ title: 'Weak signal', opened: '2026-11-20', resolved: '2026-12-02' }, { title: 'Old', opened: '2026-10-01', resolved: '2026-10-02' }] }));
  expect(r.say).toContain('One problem was detected by the system: weak signal (solved).'); expect(r.memo[1]).toContain('For attention: ECRN-100 (may be clogged).'); expect(r.memo[1]).not.toContain('other instruments');
});
test('own text replaces the automatic one', () => { const r = report(input({ memo: 'One.\n\nTwo.', say: 'Mine.' })); expect(r.memo).toEqual(['One.', 'Two.']); expect(r.say).toBe('Mine.'); expect(r.auto.say).toContain('visited'); });
test('a later problem is not in an older report', () => {
  const t = [{ opened: '2027-01-01', resolved: null }, { opened: '2026-12-20', resolved: '2027-01-02' }, { opened: '2026-12-02', resolved: '2026-12-03' }]; expect(openIn(t, '2026-12', '2027-01-05')).toEqual([t[1]]); expect(openIn(t, '2027-01', '2027-01-05')).toEqual([t[0]]);
  expect(report(input({ troubles: [{ title: 'TEROS 12: no readings', opened: '2026-12-02', resolved: null }] })).say).toContain('TEROS 12: no readings (still open)');
});
test('dates', () => {
  expect(firstMonth(visits, '2027-01-02')).toBe('2026-12'); expect(firstMonth([], '2027-01-02')).toBe('2027-01'); expect(checkDays(visits, '2026-11')).toEqual(['2026-09-02', '2026-10-06', '2026-11-13']);
  expect(startOf(visits, '2026-12')).toBe('2026-10-01'); expect(startOf(visits, '2026-11')).toBe('2026-09-01'); expect(startOf([visit('2026-12-04'), visit('2026-08-20')], '2026-12')).toBe('2026-08-01');
});
test('the weather of a month', () => {
  const w = weather([day('2026-10-09', { rain_ecrn: 5 }), day('2026-11-01', { rain_ecrn: 12 }), day('2026-11-02')], '2026-11', 'rain_ecrn', '2026-12-07'); expect(w).toMatchObject({ total: 12, prevRain: 5, wet: 1, measured: 2, before: 'October' }); expect(w.all).toHaveLength(30);
  expect(weather([day('2026-11-01', { rain_ecrn: null })], '2026-11', 'rain_ecrn', '2026-12-07').total).toBeNull();
});
