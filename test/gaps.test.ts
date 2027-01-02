import { describe, expect, it } from 'vitest';
import { byMonth, findGaps, monthShare, percent, type Counts } from '../src/shared/gaps.ts';
const T = Date.parse('2026-12-31T00:00:00Z') / 1000 - 28800, at = (n: number) => T + n * 900;
describe('missing data', () => {
  it('finds missing readings and missing instruments as single runs', () => {
    const rows = [0, 1, 4, 5, 6, 7].map((i): [number, number, number, number] => [at(i), i === 5 || i === 6 ? 0 : 1, 1, 1]);
    expect(findGaps(rows, at(0), at(9))).toEqual([{ from: at(2), to: at(3), n: 2, part: null }, { from: at(5), to: at(6), n: 2, part: 0 }, { from: at(8), to: at(8), n: 1, part: null }]);
    expect(findGaps([[at(0), 0, 1, 1], [at(2), 0, 1, 1]], at(0), at(3))).toEqual([{ from: at(0), to: at(2), n: 2, part: 0 }, { from: at(1), to: at(1), n: 1, part: null }]);
    expect(findGaps(rows.slice(0, 2), at(0), at(2))).toEqual([]);
  });
  it('counts a month up to the newest reading only, and an instrument from its first data', () => {
    const days: Counts[] = [['2026-12-30', 48, 48, 48, 0], ['2026-12-31', 96, 40, 96, 96], ['2027-01-02', 10, 10, 10, 10]];
    const [jan, dec] = byMonth({ first: T - 48 * 900, last: T + 2 * 86400 + 9 * 900, days });
    expect([dec.days, dec.of, dec.want, dec.have, dec.due, dec.whole]).toEqual([2, 31, 144, [144, 88, 144, 96], [144, 144, 144, 96], 88]);
    expect([jan.days, jan.want, jan.whole]).toEqual([1, 106, 10]);
    expect(byMonth({ first: null, last: null, days: [] })).toEqual([]);
  });
  it('never rounds up to 100', () => { expect([percent(2975, 2976), percent(1, 1), percent(0, 0)]).toEqual([99.9, 100, null]); });
  it('tells how much of the month is saved', () => {
    const a = Date.parse('2026-12-01T00:00:00Z') / 1000 - 28800, last = a + 199 * 900;
    expect(monthShare([200, 200, 200, 200], a - 9e6, last, [])).toBe(100);
    expect(monthShare([200, 150, 200, 0], a - 9e6, last, ['ATMOS 41 G2', 'ECRN-100'])).toBe(75); // no TEROS 12 here
    expect(monthShare([200, 200, 200, 0], a - 9e6, last, ['TEROS 12'])).toBe(0); // connected but silent
    expect(monthShare([100, 100, 100, 100], a + 100 * 900, last, [])).toBe(100); // installed in this month
  });
});
