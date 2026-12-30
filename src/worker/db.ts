import type { Daily } from '../shared/analysis.ts';
import { MODELS } from '../shared/instruments.ts';
import { KEYS, TZ_SECONDS } from '../shared/params.ts';

const COLS = KEYS.join(', ');
const UPSERT = `INSERT INTO readings (station_id, ts, ${COLS})
 SELECT ?1, json_extract(value,'$[0]'), ${KEYS.map((_, i) => `json_extract(value,'$[${i + 1}]')`).join(', ')} FROM json_each(?2) WHERE true
 ON CONFLICT (station_id, ts) DO UPDATE SET ${KEYS.map((k) => `${k} = COALESCE(excluded.${k}, ${k})`).join(', ')}`;

export async function saveRows(db: D1Database, station: string, rows: (number | null)[][]) {
  const st = db.prepare(UPSERT), batch: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += 250) batch.push(st.bind(station, JSON.stringify(rows.slice(i, i + 250))));
  if (batch.length) await db.batch(batch);
}
/** Local calendar day -> unix seconds at 00:00 Manila */
export const dayStart = (d: string) => Date.parse(d + 'T00:00:00Z') / 1000 - TZ_SECONDS;

const HI = `-8.78469475556+1.61139411*temp+2.33854883889*rh-0.14611605*temp*rh-0.012308094*temp*temp-0.0164248277778*rh*rh+0.002211732*temp*temp*rh+0.00072546*temp*rh*rh-0.000003582*temp*temp*rh*rh`;
export async function daily(db: D1Database, station: string, from: string, to: string): Promise<Daily[]> {
  // A rain day only counts when most of it was recorded: SUM of nothing stays NULL.
  const sql = `SELECT date(ts+${TZ_SECONDS},'unixepoch') day, COUNT(*) n, AVG(temp) temp, MIN(COALESCE(tmin,temp)) tmin, MAX(COALESCE(tmax,temp)) tmax,
   SUM(rain_atmos) rain_atmos, SUM(rain_ecrn) rain_ecrn, AVG(rh) rh, MIN(rh) rhmin, AVG(press) press, MIN(press) pmin, AVG(solar) solar, MAX(solar) smax,
   AVG(wspd) wspd, MAX(gust) gust, COUNT(wdir) wn, SUM(sin(radians(wdir))) wx, SUM(cos(radians(wdir))) wy,
   AVG(vwc) vwc, AVG(sat_ec) sat_ec, AVG(stemp) stemp, AVG(vpd) vpd, MAX(CASE WHEN temp>=27 AND rh>=40 THEN ${HI} ELSE temp END) hi,
   MIN(batt) batt, AVG(signal) signal, AVG(tilt) tilt, SUM(ltg) ltg, SUM(et0) et0,
   SUM(CASE WHEN solar<=1 AND CAST(strftime('%H',ts+28800,'unixepoch') AS INTEGER) BETWEEN 9 AND 14 THEN 1 ELSE 0 END) dark
   FROM readings WHERE station_id=?1 AND ts>=?2 AND ts<?3 GROUP BY day ORDER BY day`;
  return (await db.prepare(sql).bind(station, dayStart(from), dayStart(to) + 86400).all<Daily & Record<string, unknown>>()).results;
}

export interface Pick { year?: number; quarter?: number; month?: number; day?: string }
/** The stretches of time a filter covers, joined where they touch, so the database reads only the rows it needs. */
export function spans(p: Pick, first: number, last: number): [from: number, to: number][] {
  if (p.day) return [[dayStart(p.day), dayStart(p.day) + 86400]];
  const yearOf = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).getUTCFullYear(), out: [number, number][] = [];
  for (let y = p.year ?? yearOf(first); y <= (p.year ?? yearOf(last)); y++) for (let m = 1; m <= 12; m++) {
    if ((p.month && p.month !== m) || (p.quarter && p.quarter !== Math.ceil(m / 3))) continue;
    const from = Date.UTC(y, m - 1, 1) / 1000 - TZ_SECONDS, to = Date.UTC(y, m, 1) / 1000 - TZ_SECONDS, prev = out.at(-1);
    if (prev && prev[1] === from) prev[1] = to; else out.push([from, to]);
  }
  return out;
}
/** One page of the stored readings, newest first unless `asc`. The total is counted only when asked for. */
export async function readingPage(db: D1Database, station: string, p: Pick, o: { page: number; size: number; asc: boolean; count: boolean }) {
  const b = await db.prepare('SELECT (SELECT MIN(ts) FROM readings WHERE station_id=?1) a, (SELECT MAX(ts) FROM readings WHERE station_id=?1) z').bind(station).first<{ a: number | null; z: number | null }>();
  if (b?.a == null || b.z == null) return { total: 0, years: [], rows: [] };
  const year = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).getUTCFullYear(), years = Array.from({ length: year(b.z) - year(b.a) + 1 }, (_, i) => year(b.z!) - i);
  const s = spans(p, b.a, b.z);
  if (!s.length) return { total: 0, years, rows: [] };
  const where = `station_id=? AND (${s.map(() => '(ts>=? AND ts<?)').join(' OR ')})`, args = [station, ...s.flat()];
  const q = [db.prepare(`SELECT * FROM readings WHERE ${where} ORDER BY ts ${o.asc ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`).bind(...args, o.size, o.page * o.size)];
  if (o.count) q.push(db.prepare(`SELECT COUNT(*) n FROM readings WHERE ${where}`).bind(...args));
  const [rows, n] = await db.batch<Record<string, number | null>>(q);
  return { total: n ? n.results[0].n : null, years, rows: rows.results };
}

/** The chosen instruments of a new station. Unknown names are ignored. */
export const addInstruments = (db: D1Database, station: string, chosen: unknown) => db.prepare("INSERT INTO instruments (station_id, name, purpose, status) SELECT ?1, json_extract(value,'$[0]'), json_extract(value,'$[1]'), 'Operational' FROM json_each(?2)").bind(station, JSON.stringify(MODELS.filter((x) => Array.isArray(chosen) && chosen.includes(x.name)).map((x) => [x.name, x.purpose])));
