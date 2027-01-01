import { describe, expect, it } from 'vitest';
import { unusual, type Reading } from '../src/shared/check.ts';

const T = 1792857600 - 1792857600 % 86400 + 2 * 3600; // 10:00 AM in Manila
const line = (n: number, base: object, at: Record<number, object> = {}): Reading[] => Array.from({ length: n }, (_, i) => ({ ts: T + i * 900, wspd: 8, gust: 15, temp: 28, rh: 75, press: 990, rain_atmos: 0, rain_ecrn: 0, solar: 400, vwc: 30, stemp: 26, sat_ec: 1, ...base, ...at[i] }));
const found = (r: Reading[], ...x: any[]) => unusual(r, ...x).map((m) => [(m.ts - T) / 900, m.k, m.why]);

describe('data check', () => {
  it('marks one strong gust in calm wind, with its neighbours', () => {
    expect(unusual(line(12, {}, { 5: { gust: 194.2, wspd: 9 }, 4: { gust: 33.4 } }))).toEqual([{ ts: T + 4500, k: 'gust', v: 194.2, why: 'calm', near: { avg: 9, before: 33.4, after: 15 } }]);
  });
  it('keeps a storm: strong for hours, or with a strong average', () => {
    expect(found(line(16, { wspd: 20, gust: 60 }, { 8: { gust: 96, wspd: 30 } }))).toEqual([]);
    expect(found(line(16, { wspd: 7, gust: 30 }, { 8: { gust: 50 } }))).toEqual([]);
  });
  it('waits until the hour after a reading is known', () => {
    const r = line(12, {}, { 9: { gust: 90 } });
    expect(found(r)).toEqual([]); expect(found([...r, ...line(3, {}).map((x, i) => ({ ...x, ts: T + (12 + i) * 900 }))])).toEqual([[9, 'gust', 'calm']]);
  });
  it('marks rain in only one gauge, but not a clogged ECRN-100 in humid air', () => {
    expect(found(line(12, {}, { 5: { rain_ecrn: 7 } }))).toEqual([[5, 'rain_ecrn', 'gauge']]);
    expect(found(line(12, {}, { 5: { rain_ecrn: 7 }, 6: { rain_atmos: 2 } }))).toEqual([]);
    expect(found(line(12, { rh: 97 }, { 5: { rain_atmos: 7 } }))).toEqual([]);
    expect(found(line(12, {}, { 5: { rain_atmos: 7 } }))).toEqual([[5, 'rain_atmos', 'gauge']]);
    expect(found(line(12, { rain_ecrn: null }, { 5: { rain_atmos: 7 } }))).toEqual([]);
  });
  it('marks lonely jumps and impossible values, not a step that stays', () => {
    expect(found(line(12, {}, { 5: { temp: 38, press: 970, vwc: 5 } })).map((x) => x[1])).toEqual(['temp', 'press', 'vwc']);
    expect(found(line(12, {}, Object.fromEntries([5, 6, 7, 8, 9, 10, 11].map((i) => [i, { temp: 20, vwc: 45 }]))))).toEqual([]);
    expect(found(line(12, {}, { 5: { temp: -40 } }))).toEqual([[5, 'temp', 'limit']]);
  });
  it('marks sunlight at night only', () => {
    const night = line(12, { solar: 0 }, { 5: { solar: 300 } }).map((x) => ({ ...x, ts: x.ts + 12 * 3600 }));
    expect(unusual(night).map((m) => m.k)).toEqual(['solar']); expect(found(line(12, { solar: 300 }))).toEqual([]);
  });
  it('does not fill the list when a sensor is broken all day', () => { expect(found(line(50, { temp: -40, solar: 0 }))).toHaveLength(8); });
  it('marks any rain during a visit, also in the reading that ends after it', () => {
    const r = line(14, {}, { 4: { rain_ecrn: 0.4 }, 6: { rain_ecrn: 0.2, rain_atmos: 0.1 }, 8: { rain_ecrn: 0.2, rain_atmos: 0.2 } });
    expect(found(r, [[T + 3 * 900 + 60, T + 5 * 900 + 60]])).toEqual([[4, 'rain_ecrn', 'visit'], [6, 'rain_atmos', 'visit'], [6, 'rain_ecrn', 'visit']]);
  });
});
