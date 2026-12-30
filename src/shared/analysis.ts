import { compass } from './classify.ts';

export interface Daily {
  day: string; n: number; temp: number | null; tmin: number | null; tmax: number | null;
  rain_atmos: number | null; rain_ecrn: number | null; rh: number | null; rhmin: number | null; press: number | null; pmin: number | null;
  solar: number | null; smax: number | null; wspd: number | null; gust: number | null; wn: number; wx: number | null; wy: number | null;
  vwc: number | null; sat_ec: number | null; stemp: number | null; vpd: number | null; hi: number | null;
  batt: number | null; signal: number | null; tilt: number | null; rain_ec: number | null; ltg: number | null; ltg_km: number | null; et0: number | null;
  /** 15-minute readings of no sunlight between 9 AM and 3 PM (24 possible) */ dark: number;
  /** Rain of the wettest hour */ r1_atmos: number | null; r1_ecrn: number | null;
}
export type Gauge = 'rain_atmos' | 'rain_ecrn';
export const gaugeName = (g: Gauge) => (g === 'rain_atmos' ? 'ATMOS 41 G2' : 'ECRN-100');

/** Days with real rain where one gauge caught under half of the other: the usual sign of a clogged funnel. */
export function gaugeFaults(d: Daily[], minMm = 10): { day: string; low: Gauge; atmos: number; ecrn: number }[] {
  return d.flatMap((r) => {
    const a = r.rain_atmos, e = r.rain_ecrn;
    if (a == null || e == null || Math.max(a, e) < minMm || Math.min(a, e) >= 0.5 * Math.max(a, e)) return [];
    return [{ day: r.day, low: a < e ? 'rain_atmos' as const : 'rain_ecrn' as const, atmos: a, ecrn: e }];
  });
}
/** An hour or more of zero sunlight at midday is a failed sensor. Even under a typhoon the reading stays above zero. */
export const solarFaults = (d: Daily[]) => d.filter((r) => r.dark >= 4).map((r) => r.day);
/** Leave failed solar days out of averages, graphs and correlations. */
export const dropBadSolar = (d: Daily[]): Daily[] => d.map((r) => (r.dark >= 4 ? { ...r, solar: null, smax: null } : r));

/** The gauge that under-reads on fewer days; ties go to the ATMOS 41. */
export function pickGauge(d: Daily[]): Gauge {
  const f = gaugeFaults(d);
  const a = f.filter((x) => x.low === 'rain_atmos').length;
  return a > f.length - a ? 'rain_ecrn' : 'rain_atmos';
}

export function pearson(x: (number | null)[], y: (number | null)[]): { r: number; n: number } | null {
  const p = x.flatMap((a, i) => (a !== null && y[i] !== null ? [[a, y[i]!]] : []));
  const n = p.length;
  if (n < 10) return null;
  const mx = p.reduce((s, q) => s + q[0], 0) / n, my = p.reduce((s, q) => s + q[1], 0) / n;
  let xy = 0, xx = 0, yy = 0;
  for (const [a, b] of p) { xy += (a - mx) * (b - my); xx += (a - mx) ** 2; yy += (b - my) ** 2; }
  return xx && yy ? { r: xy / Math.sqrt(xx * yy), n } : null;
}
export function describeR(r: number): string {
  const a = Math.abs(r);
  const s = a < 0.2 ? 'no meaningful' : a < 0.4 ? 'a weak' : a < 0.6 ? 'a moderate' : a < 0.8 ? 'a strong' : 'a very strong';
  return a < 0.2 ? `${s} linear relationship` : `${s} ${r > 0 ? 'positive' : 'negative'} relationship`;
}

export interface Stat { avg: number; max: number; maxDay: string; min: number; minDay: string }
/** avgKey is weighted by readings per day, so the result equals the mean of the 15-minute readings. */
export function stat(d: Daily[], avgKey: keyof Daily, maxKey = avgKey, minKey = avgKey, weight: 'n' | 'wn' | 'day' = 'n'): Stat | null {
  let s = 0, w = 0, max = -Infinity, min = Infinity, maxDay = '', minDay = '';
  for (const r of d) {
    const a = r[avgKey] as number | null, hi = r[maxKey] as number | null, lo = r[minKey] as number | null;
    if (a !== null) { const k = weight === 'day' ? 1 : r[weight]; s += a * k; w += k; }
    if (hi !== null && hi > max) { max = hi; maxDay = r.day; }
    if (lo !== null && lo < min) { min = lo; minDay = r.day; }
  }
  return w ? { avg: s / w, max, maxDay, min, minDay } : null;
}
export const total = (d: Daily[], k: keyof Daily) => d.reduce((s, r) => s + ((r[k] as number | null) ?? 0), 0);

/** Vector mean. An arithmetic mean of degrees is wrong: 350° and 10° average to north, not to 180°. */
export function windMean(d: Daily[]): { deg: number; point: string; steadiness: number } | null {
  const x = total(d, 'wx'), y = total(d, 'wy'), n = total(d, 'wn');
  if (!n) return null;
  const deg = ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  return { deg, point: compass(deg), steadiness: Math.hypot(x, y) / n };
}

export function monthly(d: Daily[]): { month: string; rows: Daily[] }[] {
  const m = new Map<string, Daily[]>();
  for (const r of d) (m.get(r.day.slice(0, 7)) ?? m.set(r.day.slice(0, 7), []).get(r.day.slice(0, 7))!).push(r);
  return [...m].map(([month, rows]) => ({ month, rows }));
}

const long = (d: string) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'long' });
/** "2025-Q4", "2025" or "2025-10-05_2025-11-20" -> inclusive local dates */
export function periodRange(p: string): { from: string; to: string; label: string } {
  const [a, b] = p.split('_');
  if (b) return { from: a, to: b, label: a === b ? long(a) : `${long(a)} to ${long(b)}` };
  const [y, q] = p.split('-Q');
  if (!q) return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Calendar Year ${y}` };
  const m = (+q - 1) * 3 + 1;
  const end = new Date(Date.UTC(+y, m + 2, 0)).getUTCDate();
  const p2 = (x: number) => String(x).padStart(2, '0');
  return { from: `${y}-${p2(m)}-01`, to: `${y}-${p2(m + 2)}-${end}`, label: `${['1st', '2nd', '3rd', '4th'][+q - 1]} Quarter ${y}` };
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
