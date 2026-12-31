import { describe, expect, it } from 'vitest';
import { amount, compare, explain, reasonOf, VARS, varOf } from '../src/shared/compare.ts';
import type { Daily } from '../src/shared/analysis.ts';
const day = (i: number, o: Partial<Daily>) => ({ day: `2026-01-${String(i + 1).padStart(2, '0')}`, rain_atmos: 0, ...o }) as Daily;
describe('compare', () => {
  it('finds the direction, strength and slope', () => {
    const d = Array.from({ length: 30 }, (_, i) => day(i, { solar: 100 + i * 5, temp: 24 + i * 0.05 + (i % 2) * 0.1 })), r = compare(d, 'solar', 'temp', 'rain_atmos');
    expect(r).toMatchObject({ kind: 'line', sign: 1, level: 4, few: false, title: 'Sunnier days are usually warmer' });
    expect(r.text).toContain('Each 50 W/m² more solar radiation came with about 0.5 °C more air temperature.');
  });
  it('compares rainy with dry days, whichever is chosen first', () => {
    const d = Array.from({ length: 30 }, (_, i) => day(i, { rain_atmos: i % 5 ? 0.4 : 12, temp: (i % 5 ? 26 : 24) + (i % 3) * 0.1 }));
    for (const r of [compare(d, 'rain', 'temp', 'rain_atmos'), compare(d, 'temp', 'rain', 'rain_atmos')]) { expect(r).toMatchObject({ kind: 'rain', sign: -1, few: true }); expect((r as any).title).toBe('Rainy days were 2 °C cooler'); expect(r.text).toContain('6 rainy days compared with 24 dry days'); }
  });
  it('does not claim a difference that is only chance, nor compare too few days', () => {
    const d = Array.from({ length: 30 }, (_, i) => day(i, { rain_atmos: i % 5 ? 0 : 9, temp: 25 + (i * 7) % 11 }));
    expect(compare(d, 'rain', 'temp', 'rain_atmos')).toMatchObject({ sign: 0, title: 'No clear difference on rainy days' });
    expect(compare(d.slice(0, 9), 'temp', 'rain', 'rain_atmos').kind).toBe('none');
    expect(compare(d.map((x) => ({ ...x, rh: 80 })), 'temp', 'rh', 'rain_atmos').kind).toBe('none');
  });
  it('says so when the period is against the usual reason, and never invents a cause', () => {
    const d = Array.from({ length: 30 }, (_, i) => day(i, { solar: 100 + i * 5, temp: 28 - i * 0.05, sat_ec: 1 + i }));
    expect(explain('solar', 'temp', compare(d, 'solar', 'temp', 'rain_atmos'))[0][1]).toContain('shows the opposite');
    expect(explain('temp', 'sat_ec', compare(d, 'temp', 'sat_ec', 'rain_atmos'))[0][1]).toContain('no well-known direct link');
    expect(reasonOf('temp', 'solar')).toBe(reasonOf('solar', 'temp'));
  });
  it('writes small amounts with digits that mean something', () => {
    expect(amount(0.004, varOf('temp'))).toBe('0.004 °C'); expect(amount(-3.21, varOf('rh'))).toBe('3.2 points');
    expect(VARS.slice(1).every((v) => (v.up + v.down).split('~').length === 3 && v.wetUp.includes('#') && v.wetDown.includes('#'))).toBe(true);
  });
});
