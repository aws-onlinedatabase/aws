import { describe, expect, it } from 'vitest';
import { amount, compare, explain, momentOf, reasonOf, VARS, varOf } from '../src/shared/compare.ts';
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
  it('says what a moment of the week means', () => {
    const week = (f: (d: number, q: number) => number | null) => Array.from({ length: 672 }, (_, i) => f(Math.floor(i / 96), i % 96));
    const sun = week((d, q) => (q < 24 || q > 72 ? 0 : d === 2 ? 300 : 700));
    expect(momentOf('solar', sun, 2 * 96 + 48, null)).toEqual({ name: 'Low', say: 'Cloudy. 400 W/m² lower than the average of the other days at this time.' });
    expect(momentOf('solar', week((d, q) => (q > 26 ? 250 + d : 0)), 96 + 30, null).say).toMatch(/^The sun is low/); expect(momentOf('solar', sun, 2 * 96 + 62, null).say).toMatch(/^Cloudy/); expect(momentOf('solar', sun, 5, null).name).toBe('Night');
    expect(momentOf('solar', week((d, q) => (d ? 700 : q ? 0 : 0)), 48, null).say).toContain('Check the sensor');
    const rain = week((d, q) => (d === 1 && q > 50 && q < 55 ? 2.5 : 0)); expect(momentOf('rain', rain, 96 + 54, null)).toMatchObject({ name: 'Heavy rain', say: expect.stringContaining('10.0 mm in the hour') }); expect(momentOf('rain', rain, 10, null).name).toBe('No rain');
    expect(momentOf('press', week(() => 995), 40, 1000)).toEqual({ name: 'Slightly low', say: 'Rain is more likely. The same as the average of the other days at this time.' }); expect(momentOf('press', week(() => 995), 40, null).name).toBe('');
    expect(momentOf('temp', week((d) => (d === 3 ? null : 29)), 3 * 96, null).name).toBe('No data');
    for (const v of VARS) expect(JSON.stringify(momentOf(v.id, week((d, q) => 20 + d + q / 9), 300, 30))).not.toMatch(/NaN|undefined|Infinity/);
  });
});
