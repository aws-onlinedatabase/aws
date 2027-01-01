import type { Key } from './params.ts';

/** The measurements that are checked, each with the columns that come from the same sensor reading and go with it. */
export const PARTS = {
  gust: ['gust'], rain_atmos: ['rain_atmos', 'rate_atmos', 'drops', 'spoon', 'rain_ec'], rain_ecrn: ['rain_ecrn', 'rate_ecrn'],
  temp: ['temp', 'tmin', 'tmax', 'dew', 'vpd'], rh: ['rh', 'dew', 'vpd', 'vp'], press: ['press'], solar: ['solar', 'et0'],
  vwc: ['vwc'], stemp: ['stemp'], sat_ec: ['sat_ec', 'pore_ec', 'bulk_ec'],
} as const satisfies Record<string, readonly Key[]>;
export type CheckKey = keyof typeof PARTS;
export const isCheckKey = (k: unknown): k is CheckKey => typeof k === 'string' && Object.hasOwn(PARTS, k);
/** calm: a gust without wind, gauge: only one rain gauge counted, jump: far from the readings around it, limit: not possible, night: sunlight at night, visit: during maintenance */
export type Why = 'calm' | 'gauge' | 'jump' | 'limit' | 'night' | 'visit';
export interface Near { avg?: number; before?: number; after?: number; rh?: number }
export interface Mark { ts: number; k: CheckKey; v: number; why: Why; near: Near }
export type State = 'check' | 'out' | 'real';
export interface Check extends Mark { state: State; by_name: string | null; at: number | null }
export type Reading = { ts: number } & Partial<Record<Key, number | null>>;
/** Start and end of a maintenance visit, in unix seconds */
export type Span = readonly [from: number, to: number];

/** What the sensors can measure in this region. Anything outside is an error. */
const LIMITS: [CheckKey, number, number][] = [['temp', 0, 50], ['rh', 1, 101], ['press', 800, 1060], ['solar', -5, 1600], ['gust', 0, 300], ['vwc', 0, 80], ['stemp', 0, 60], ['rain_atmos', 0, 80], ['rain_ecrn', 0, 80]];
/** How far one reading must be from both the one before and the one after it */
const JUMPS: [CheckKey, number][] = [['temp', 6], ['rh', 25], ['press', 4], ['vwc', 8], ['stemp', 4], ['sat_ec', 0.8]];
const HOUR = 3600, QUARTER = 900;
/** A sensor that is wrong all day is a broken sensor, which the station status reports. It must not fill the list. */
const A_DAY = 8;

/**
 * Finds unusual readings. `rows` are in order of time. Rows before `lo` and from `hi` on are only there to compare with.
 * A reading is judged once the hour after it is known: the first gust of a storm looks the same as an error until then.
 */
export function unusual(rows: Reading[], visits: Span[] = [], lo = 0, hi = rows.length): Mark[] {
  const out: Mark[] = [], count = new Map<string, number>(), end = rows.at(-1)?.ts ?? 0;
  for (let i = lo; i < hi; i++) {
    const r = rows[i], got = new Map<CheckKey, Mark>();
    if (r.ts + HOUR > end) break;
    const add = (k: CheckKey, why: Why, near: Near = {}) => { if (!got.has(k)) got.set(k, { ts: r.ts, k, v: r[k]!, why, near }); };
    const around = (k: Key) => { const a: number[] = []; for (let j = i - 1; j >= 0 && r.ts - rows[j].ts <= HOUR; j--) if (rows[j][k] != null) a.push(rows[j][k]!); for (let j = i + 1; j < rows.length && rows[j].ts - r.ts <= HOUR; j++) if (rows[j][k] != null) a.push(rows[j][k]!); return a; };
    const beside = (k: Key): [number, number] | null => { const p = rows[i - 1], n = rows[i + 1]; return p && n && r.ts - p.ts <= QUARTER && n.ts - r.ts <= QUARTER && p[k] != null && n[k] != null ? [p[k]!, n[k]!] : null; };
    const visit = visits.some(([a, b]) => r.ts > a && r.ts <= b + QUARTER);
    if (visit) { for (const k of ['rain_atmos', 'rain_ecrn'] as const) if ((r[k] ?? 0) > 0) add(k, 'visit'); if ((r.gust ?? 0) >= 39) add('gust', 'visit'); }
    for (const [k, a, b] of LIMITS) if (r[k] != null && (r[k]! < a || r[k]! > b)) add(k, 'limit');
    const g = r.gust, w = r.wspd;
    if (g != null && w != null && g >= 39 && g > 6 * Math.max(w, 1)) { const n = around('gust'), b = beside('gust'); if (n.length > 3 && g > 2 * Math.max(...n)) add('gust', 'calm', { avg: w, ...(b && { before: b[0], after: b[1] }) }); }
    for (const [k, far] of JUMPS) { const x = r[k], b = x != null && beside(k); if (b && Math.min(Math.abs(x! - b[0]), Math.abs(x! - b[1])) > far && (x! - b[0]) * (x! - b[1]) > 0) add(k, visit ? 'visit' : 'jump', { before: b[0], after: b[1] }); }
    const a = r.rain_atmos, e = r.rain_ecrn, sum = (k: Key) => around(k).reduce((s, x) => s + x, 0), near = r.rh != null ? { rh: r.rh } : {};
    if (a != null && e != null) {
      if (e >= 3 && a + sum('rain_atmos') < 0.2) add('rain_ecrn', 'gauge', near);
      // The other way round the ECRN-100 is often clogged, and the rain is real. Only a dry air says otherwise.
      if (a >= 3 && e + sum('rain_ecrn') < 0.2 && r.rh != null && r.rh < 85) add('rain_atmos', 'gauge', near);
    }
    const h = Math.floor((r.ts / HOUR + 8) % 24);
    if ((r.solar ?? 0) > 20 && (h >= 20 || h < 4)) add('solar', 'night');
    for (const m of got.values()) { const d = `${m.k} ${Math.floor((m.ts + 8 * HOUR) / 86400)}`, n = (count.get(d) ?? 0) + 1; count.set(d, n); if (n <= A_DAY) out.push(m); }
  }
  return out;
}
