import { check, latest, level, state } from '../src/web/station.ts';
import { MEASURES, classOf, normalPressure, basisRows, rangeRows } from '../src/shared/ranges.ts';
import { can, cleanRoles, PERMS, ROLE_DEFAULTS } from '../src/shared/roles.ts';
import { describe, expect, it } from 'vitest';
import { parseCsv, toTs } from '../src/shared/csv.ts';
import { KEYS, convert } from '../src/shared/params.ts';
import { compass, heatBand, heatIndex, tempBand } from '../src/shared/classify.ts';
import { gaugeFaults, pearson, periodRange, pickGauge, windMean, type Daily } from '../src/shared/analysis.ts';
import { dataFaults, DEFAULT_LIMITS, evaluate, rainStart, type Reading } from '../src/shared/rules.ts';
import { toRows } from '../src/worker/zentra.ts';

const at = (row: (number | null)[], k: (typeof KEYS)[number]) => row[KEYS.indexOf(k) + 1];
const day = (d: string, o: Partial<Daily>) => ({ day: d, n: 96, dark: 0, ...o }) as Daily;

describe('import', () => {
  const zentra = ['"Date","Time (Asia/Manila)","Port 1","Port 1","Port 2","Port 1",""', '"","","ATMOS 41 G2","ATMOS 41 G2","ECRN-100","ATMOS 41 G2","Signal Strength"',
    '"",""," Drop Counts","hPa VPD","mm Precipitation","mm Precipitation","% Signal"', '"2025/08/26","12:00 AM",3,7.65,0.4,0.426,62', '"2025/08/26","12:30 PM",0,"",0.0,0.0,75'].join('\n');
  it('reads the ZENTRA export and keeps the two gauges apart', () => {
    const p = parseCsv(zentra);
    expect(p.rows).toHaveLength(2);
    expect(at(p.rows[0], 'rain_ecrn')).toBe(0.4);
    expect(at(p.rows[0], 'rain_atmos')).toBe(0.426);
    expect(at(p.rows[0], 'vpd')).toBe(0.765);
    expect(at(p.rows[1], 'vpd')).toBeNull();
    expect(at(p.rows[0], 'signal')).toBe(62);
    expect(new Date(p.rows[0][0]! * 1000).toISOString()).toBe('2025-08-25T16:00:00.000Z');
  });
  it('reads the workbook layout, converts kPa and merges half-empty duplicates', () => {
    const p = parseCsv('Date,Time,ATMOS 41 G2 - Air Temperature (°C),ATMOS 41 G2 - Atmospheric Pressure (kPa)\n45899,1.0416666666666666E-2,,85.02\n45899,1.0416666666666666E-2,17.9,');
    expect(p.duplicates).toBe(1);
    expect(at(p.rows[0], 'temp')).toBe(17.9);
    expect(at(p.rows[0], 'press')).toBe(850.2);
    expect(p.rows[0][0]).toBe(toTs('2025-08-30', '12:15 AM'));
  });
  it('rejects other files', () => expect(() => parseCsv('a,b\n1,2')).toThrow());
  it('caps humidity at 100', () => expect(convert('rh', '%', 100.4)).toBe(100));
});

describe('analysis', () => {
  it('heat index matches the published table (33 °C, 80 % is about 49 °C)', () => {
    expect(heatIndex(33, 80)).toBeGreaterThan(47); expect(heatIndex(33, 80)).toBeLessThan(51);
    expect(heatBand(heatIndex(32.6, 78.8))).toBe('Danger');
  });
  it('has no gap between 33 and 37 °C', () => expect(tempBand(35)).toBe('Hot'));
  it('averages wind as vectors', () => {
    const r = (d: number) => (d * Math.PI) / 180;
    expect(windMean([day('a', { wn: 2, wx: Math.sin(r(350)) + Math.sin(r(10)), wy: Math.cos(r(350)) + Math.cos(r(10)) })])!.point).toBe('N');
    expect(compass(355)).toBe('N');
  });
  it('finds the clogged gauge', () => {
    const d = [day('2025-11-01', { rain_atmos: 26.1, rain_ecrn: 25.4 }), day('2025-11-11', { rain_atmos: 31, rain_ecrn: 0.2 }), day('2025-11-29', { rain_atmos: 24.4, rain_ecrn: 0 })];
    expect(gaugeFaults(d).map((x) => x.low)).toEqual(['rain_ecrn', 'rain_ecrn']);
    expect(pickGauge(d)).toBe('rain_atmos');
  });
  it('periods', () => expect(periodRange('2025-Q4')).toMatchObject({ from: '2025-10-01', to: '2025-12-31' }));
  it('chosen dates', () => { expect(periodRange('2025-10-05_2025-11-20')).toEqual({ from: '2025-10-05', to: '2025-11-20', label: 'October 5, 2025 to November 20, 2025' }); expect(periodRange('2025-10-05_2025-10-05').label).toBe('October 5, 2025'); });
  it('pearson', () => { const x = [...Array(12).keys()]; expect(pearson(x, x.map((v) => -v))!.r).toBeCloseTo(-1); expect(pearson([1], [1])).toBeNull(); });
});

describe('alert rules', () => {
  const now = 1_800_000_000;
  const mk = (o: Partial<Reading>, n = 96): Reading[] => Array.from({ length: n }, (_, i) => ({ ts: now - (n - 1 - i) * 900, temp: 25 + (i % 5) / 10, rh: 80 + (i % 7), wspd: 5, vwc: 40, rain_atmos: 0, rain_ecrn: 0, signal: 80, batt: 100, tilt: 0.2, press: 990, ...o }));
  const run = (r: Reading[], last = now, d: Daily[] = [], sub?: string) => evaluate(r, d, now, DEFAULT_LIMITS, last, sub).map((f) => `${f.rule}:${f.severity}`);
  it('stays quiet when healthy', () => expect(run(mk({}))).toEqual([]));
  it('weak signal', () => { expect(run(mk({ signal: 40 }))).toEqual(['signal:warning']); expect(run(mk({ signal: 12 }))).toEqual(['signal:critical']); });
  it('offline replaces the other checks', () => expect(run(mk({ signal: 12 }), now - 7 * 3600)).toEqual(['offline:critical']));
  it('failed solar sensor', () => { expect(run(mk({}), now, [day('2027-01-14', { dark: 24 })])).toEqual(['solar:warning']); expect(run(mk({}), now, [day('2027-01-14', { dark: 1 })])).toEqual([]); });
  it('no data ever', () => expect(run([], null as unknown as number)).toEqual(['offline:critical']));
  it('battery, tilt', () => expect(run(mk({ batt: 15, tilt: 5 }))).toEqual(['battery:critical', 'tilt:warning']));
  it('sensor that stops reporting', () => { const r = mk({}); r.slice(-8).forEach((x) => (x.wspd = null)); expect(run(r)).toEqual(['missing_wind:warning']); });
  it('PAGASA rain levels over one hour', () => { const r = mk({}); r.slice(-4).forEach((x) => (x.rain_atmos = 8)); expect(run(r)).toEqual(['heavy_rain:critical']); });
  it('forgets a clogged gauge once it was cleaned, until it happens again', () => { const d = [day('2027-01-10', { rain_atmos: 31, rain_ecrn: 0.2 })]; expect(dataFaults(d).map((f) => f.rule)).toEqual(['rain_gauge']); expect(dataFaults(d, '2027-01-10')).toEqual([]); expect(dataFaults([...d, day('2027-01-12', { rain_atmos: 20, rain_ecrn: 0 })], '2027-01-10')[0].detail).toContain('2027-01-12'); });
  it('clogged gauge and subscription', () => expect(run(mk({}), now, [day('2027-01-10', { rain_atmos: 31, rain_ecrn: 0.2 })], new Date((now + 10 * 86400) * 1000).toISOString().slice(0, 10))).toEqual(['rain_gauge:warning', 'subscription:warning']));
});

it('maps API values into rows', () => {
  const base = { error_code: 0, reading_id: 40 };
  const page = { values: [
    { timestamp: 1800000000, sensor_name: 'ATMOS 41 G2', measurement: 'Wind Speed', unit: 'm/s', value: 2, ...base },
    { timestamp: 1800000000, sensor_name: 'TEROS 12', measurement: 'Water Content', unit: 'm³/m³', value: 0.257, ...base, reading_id: 41 },
    { timestamp: 1800000000, sensor_name: 'X', measurement: 'Mystery', unit: '', value: 1, ...base },
    { timestamp: 1800000000, sensor_name: 'ATMOS 41 G2', measurement: 'Air Temperature', unit: '°C', value: -9999, ...base, error_code: 134 }] };
  const { rows, unknown } = toRows(page);
  expect(at(rows[0], 'temp')).toBeNull();
  expect(at(rows[0], 'wspd')).toBe(7.2); expect(at(rows[0], 'vwc')).toBe(25.7); expect(unknown).toEqual(['X/Mystery']);
});

describe('account types', () => {
  const v = { role: 'viewer' as const, perm: ROLE_DEFAULTS.viewer }, u = { role: 'user' as const, perm: ROLE_DEFAULTS.user };
  it('limits encoders and viewers', () => {
    expect(can(v, 'GET', 'overview')).toBe(true);
    expect(can(v, 'POST', 'events')).toBe(false);
    expect(can(v, 'GET', 'contacts')).toBe(false);
    expect(can(u, 'POST', 'stations', 'readings')).toBe(true);
    expect(can(u, 'POST', 'stations')).toBe(false);
    for (const r of ['users', 'roles', 'site', 'storage', 'usage', 'backup', 'bin', 'area-name', 'zentra', 'anything-new']) expect(can(u, 'GET', r), r).toBe(false);
    expect(can({ role: 'user' }, 'POST', 'events')).toBe(false);
    expect(can({ role: 'admin' }, 'DELETE', 'users')).toBe(true);
  });
  it('never lets Role Manager hand out system settings', () => {
    const all = cleanRoles({ viewer: Object.fromEntries(PERMS.map((p) => [p, true])), user: { users: true, records: 'yes' } });
    expect(Object.keys(all.user)).toEqual([...PERMS]); expect(all.user.records).toBe(true);
    for (const r of ['users', 'roles', 'site', 'backup']) expect(can({ role: 'viewer', perm: all.viewer }, 'PUT', r), r).toBe(false);
  });
  it('ranges of each measurement', () => {
    const m = (id: string) => MEASURES.find((x) => x.id === id)!, name = (id: string, v: number | null) => m(id).classes[classOf(m(id), v)]?.[1];
    for (const x of MEASURES) { const l = x.classes.map((c) => c[0]); expect([...l].sort((a, b) => a - b), x.id).toEqual(l); expect(l.at(-1)).toBe(Infinity); expect(x.classes.every((c) => c.length === 7 && c.slice(1).every(Boolean)), x.id).toBe(true); }
    expect([null, 0, 0.09, 0.1, 2.4, 2.5, 7.5, 15, 30].map((v) => name('rain', v))).toEqual([undefined, undefined, undefined, 'Light rain', 'Light rain', 'Moderate rain', 'Heavy rain', 'Intense rain', 'Torrential rain']);
    expect([38.9, 39, 62, 89, 118].map((v) => name('wind', v))).toEqual(['Moderate', 'Signal 1 strength', 'Signal 2 strength', 'Signal 3 strength', 'Signal 4 or 5 strength']);
    expect([-3, 4, 35].map((v) => name('press', v))).toEqual(['Normal', 'Slightly low', 'Storm nearby']);
    expect([0, 0.003, 0.0205, 0.21].map((v) => name('rainq', v))).toEqual(['Very clean', 'Clean', 'Clean', 'Highly polluted']); expect([name('ec', 2.26), name('vpd', 1.2), name('stemp', 25.9)]).toEqual(['Slightly saline', 'Moderately high', 'Mild']);
    expect(normalPressure(Array.from({ length: 9 }, () => ({ press: 991 })))).toBeNull();
    expect(normalPressure([...Array.from({ length: 11 }, () => ({ press: 991 })), { press: 950 }, { press: null }])).toBe(991);
  });
  it('range rows of the report', () => {
    const d = [day('2025-11-09', { r1_atmos: 0, r1_ecrn: 9, gust: 20, pmin: 990 }), day('2025-11-10', { r1_atmos: 20, r1_ecrn: 0, gust: 78, pmin: 956 }), day('2025-11-11', { r1_atmos: 3, gust: 45, smax: null }), day('2025-11-12', { r1_atmos: null })];
    const short = (x: string[][]) => x.map((r) => r.slice(0, 3));
    expect(short(rangeRows(d, 'rain_atmos', 991))).toEqual([
      ['Rain, wettest hour of the day', 'Intense rain: 15 to 30 mm in an hour', '1'], ['', 'Moderate rain: 2.5 to 7.5 mm in an hour', '1'], ['', 'No rain', '1'],
      ['Strongest gust of the day', 'Signal 2 strength: 62 to 88 km/h', '1'], ['', 'Signal 1 strength: 39 to 61 km/h', '1'], ['', 'Moderate: 20 to 38 km/h', '1'],
      ['Lowest pressure of the day', 'Storm nearby: 15 hPa or more below normal', '1'], ['', 'Normal: less than 4 hPa below normal', '1']]);
    expect(short(rangeRows(d, 'rain_ecrn', null)).map((r) => r[1])).toEqual(['Heavy rain: 7.5 to 15 mm in an hour', 'No rain', 'Signal 2 strength: 62 to 88 km/h', 'Signal 1 strength: 39 to 61 km/h', 'Moderate: 20 to 38 km/h']);
    expect(rangeRows([], 'rain_atmos', null)).toEqual([]);
    expect(basisRows(d, 'rain_atmos', 991).map((r) => r.slice(0, 2))).toEqual([['Rain', 'PAGASA'], ['Wind', 'PAGASA, from 39 km/h'], ['Pressure', 'Set for this system']]);
    expect(MEASURES.every((m) => m.by && m.source)).toBe(true);
  });
  it('state of the station in words', () => {
    const s = (o: object) => ({ limits: '{}', auto_check: 1, check_every: 15, last_check_at: Date.now() / 1000 - 300, ts: Date.now() / 1000 - 600, signal: 84, batt: 100, ...o });
    expect([84, 50, 49, 29, null].map((signal) => level(s({ signal }), 'signal').word)).toEqual(['Good', 'Good', 'Weak', 'Very weak', 'No data']);
    expect(level(s({ batt: 60, limits: '{"battWarn":70}' }), 'batt')).toEqual({ word: 'Low', tone: 'warn' });
    expect([state(s({})), state(s({ ts: Date.now() / 1000 - 6000 })), state(s({ ts: Date.now() / 1000 - 6000, limits: '{"offlineMin":120}' })), state(s({ auto_check: 0 }))]).toEqual(['online', 'offline', 'online', 'manual']);
    // An old check says nothing about the station, and used-up writes are not its fault.
    const old = { ts: Date.now() / 1000 - 30000, last_check_at: Date.now() / 1000 - 18000 };
    expect([state(s(old)), state(s({ ...old, paused: true })), state(s({ ...old, auto_check: 0 }))]).toEqual(['late', 'paused', 'manual']);
    const live = JSON.stringify({ ts: Date.now() / 1000 - 60, batt: 40, signal: 70 });
    expect([state(s({ ts: 5, live })), latest(s({ ts: 5, live })).batt, latest(s({ live: '{"ts":5,"batt":1}' })).batt]).toEqual(['online', 40, 100]);
    const p = [{ rule: 'missing_teros', severity: 'warning', title: 'TEROS 12: no readings', detail: '' }];
    expect(['ATMOS 41 G2 All-in-one Weather Station', 'ECRN-100 Rain Gauge', 'TEROS 12 Soil Sensor'].map((n) => check(n, p).problem?.rule)).toEqual([undefined, undefined, 'missing_teros']);
  });
});
describe('rain started', () => {
  const T = Date.UTC(2026, 9, 5, 6) / 1000, at = (...x: [number, number, number?][]) => x.map(([m, e, a]) => ({ ts: T + m * 60, rain_ecrn: e, rain_atmos: a ?? null })) as Reading[];
  it('is told once for each rain', () => {
    const one = rainStart(at([-60, 0], [-45, 0.4, 0.5], [-30, 1, 1.1], [0, 0]), T, null);
    expect(one).toEqual({ mark: T - 1800, say: { title: 'Light rain', body: 'Rain started at about 1:15 PM. 1.6 mm measured up to 1:30 PM.' } });
    expect(rainStart(at([-45, 0.4], [-30, 1], [10, 2]), T + 900, one.mark)).toEqual({ mark: T + 600, say: null }); // the same rain goes on
    expect(rainStart(at([-30, 1]), T + 3600, T + 600)).toEqual({ mark: T + 600, say: null });
    expect(rainStart(at([10, 2], [200, 9]), T + 200 * 60, T + 600).say?.title).toBe('Heavy rain'); // dry for over 3 hours, then rain again
  });
  it('stays quiet without rain, for dew and for old rain', () => {
    expect(rainStart(at([0, 0]), T, null)).toEqual({ mark: null, say: null });
    expect(rainStart(at([0, 0, 0.05]), T, null).say).toBeNull(); expect(rainStart(at([0, 0.2]), T, null).say).not.toBeNull();
    expect(rainStart(at([0, 5]), T + 7201, null)).toEqual({ mark: null, say: null });
  });
});
