import type { Daily } from '../shared/analysis.ts';
import { checkRows } from './checks.ts';
import { findGaps, nextMonth, STEP, type Complete, type Gap } from '../shared/gaps.ts';
import { MODELS } from '../shared/instruments.ts';
import { KEYS, TZ_SECONDS } from '../shared/params.ts';

const COLS = KEYS.join(', ');
// A reading that is already stored with the same values is left alone: writing it again would use up the free daily limit.
const UPSERT = `INSERT INTO readings (station_id, ts, ${COLS})
 SELECT ?1, json_extract(value,'$[0]'), ${KEYS.map((_, i) => `json_extract(value,'$[${i + 1}]')`).join(', ')} FROM json_each(?2) WHERE true
 ON CONFLICT (station_id, ts) DO UPDATE SET ${KEYS.map((k) => `${k} = COALESCE(excluded.${k}, ${k})`).join(', ')}
 WHERE ${KEYS.map((k) => `(excluded.${k} IS NOT NULL AND excluded.${k} IS NOT readings.${k})`).join(' OR ')}`;

export async function saveRows(db: D1Database, station: string, given: (number | null)[][]) {
  const { rows, save } = await checkRows(db, station, given);
  const st = db.prepare(UPSERT), batch: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += 250) batch.push(st.bind(station, JSON.stringify(rows.slice(i, i + 250))));
  // One transaction, so the daily summaries always match the readings.
  if (batch.length) await db.batch([...batch, ...summarise(db, station, rows.map((r) => r[0]!)), ...save]);
}
/** Local calendar day -> unix seconds at 00:00 Manila */
export const dayStart = (d: string) => Date.parse(d + 'T00:00:00Z') / 1000 - TZ_SECONDS;

const HI = `-8.78469475556+1.61139411*temp+2.33854883889*rh-0.14611605*temp*rh-0.012308094*temp*temp-0.0164248277778*rh*rh+0.002211732*temp*temp*rh+0.00072546*temp*rh*rh-0.000003582*temp*temp*rh*rh`;
/** Something that each instrument sends in every reading: ATMOS 41, ECRN-100 and TEROS 12. */
const PARTS = ['COALESCE(temp,rh,press,solar)', 'COALESCE(rain_ecrn,rate_ecrn)', 'COALESCE(vwc,stemp)'];
/** One row per station and day. Pages, reports and checks read these instead of the 96 readings of each day. */
export const DAY_COLS = ['n', 'temp', 'tmin', 'tmax', 'rain_atmos', 'rain_ecrn', 'rh', 'rhmin', 'press', 'pmin', 'solar', 'smax', 'wspd', 'gust', 'wn', 'wx', 'wy', 'vwc', 'sat_ec', 'stemp', 'vpd', 'hi', 'batt', 'signal', 'tilt', 'ltg', 'et0', 'dark', 'r1_atmos', 'r1_ecrn', 'rain_ec', 'ltg_km', 'n_atmos', 'n_ecrn', 'n_teros'];
/** Rain of the wettest clock hour. The PAGASA rainfall classes are for one hour, not for a day or a 15-minute reading. */
const HOUR = (k: string) => `CASE WHEN COUNT(${k})>0 THEN MAX(${Array.from({ length: 24 }, (_, h) => `SUM(CASE (ts/3600)%24 WHEN ${h} THEN ${k} ELSE 0 END)`).join(',')}) END`;
// A rain day only counts when most of it was recorded: SUM of nothing stays NULL.
export const DAY_SQL = `INSERT OR REPLACE INTO days (station_id, day, ${DAY_COLS.join(', ')})
 SELECT station_id, date(ts+${TZ_SECONDS},'unixepoch') d, COUNT(*), AVG(temp), MIN(COALESCE(tmin,temp)), MAX(COALESCE(tmax,temp)),
  SUM(rain_atmos), SUM(rain_ecrn), AVG(rh), MIN(rh), AVG(press), MIN(press), AVG(solar), MAX(solar),
  AVG(wspd), MAX(gust), COUNT(wdir), SUM(sin(radians(wdir))), SUM(cos(radians(wdir))),
  AVG(vwc), AVG(sat_ec), AVG(stemp), AVG(vpd), MAX(CASE WHEN temp>=27 AND rh>=40 THEN ${HI} ELSE temp END),
  MIN(batt), AVG(signal), AVG(tilt), SUM(ltg), SUM(et0),
  SUM(CASE WHEN solar<=1 AND CAST(strftime('%H',ts+${TZ_SECONDS},'unixepoch') AS INTEGER) BETWEEN 9 AND 14 THEN 1 ELSE 0 END),
  ${HOUR('rain_atmos')}, ${HOUR('rain_ecrn')},
  MAX(CASE WHEN rain_atmos>0 THEN rain_ec END), MIN(CASE WHEN ltg>0 THEN ltg_km END),
  ${PARTS.map((p) => `COUNT(${p})`).join(', ')}
 FROM readings`;
export const dayOf = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).toISOString().slice(0, 10);
/** Works out the summary again for every day that these times touch. */
export function summarise(db: D1Database, station: string, times: number[]): D1PreparedStatement[] {
  const days = [...new Set(times.map(dayOf))].sort(), runs: [number, number][] = [], out: D1PreparedStatement[] = [];
  for (const d of days) { const a = dayStart(d), last = runs.at(-1); if (last && last[1] === a) last[1] += 86400; else runs.push([a, a + 86400]); }
  for (let i = 0; i < runs.length; i += 25) out.push(db.prepare(`${DAY_SQL} WHERE station_id=? AND (${runs.slice(i, i + 25).map(() => '(ts>=? AND ts<?)').join(' OR ')}) GROUP BY station_id, d`).bind(station, ...runs.slice(i, i + 25).flat()));
  return out;
}
export async function daily(db: D1Database, station: string, from: string, to: string): Promise<Daily[]> {
  return (await db.prepare(`SELECT day, ${DAY_COLS.join(', ')} FROM days WHERE station_id=? AND day>=? AND day<=? ORDER BY day`).bind(station, from, to).all<Daily & Record<string, unknown>>()).results;
}

/** The usual heat index of each hour of the day, over the seven days up to a reading. */
export async function hours(db: D1Database, station: string, last: number) {
  return (await db.prepare(`SELECT ((ts+${TZ_SECONDS})/3600)%24 h, AVG(CASE WHEN temp>=27 AND rh>=40 THEN ${HI} ELSE temp END) hi, COUNT(temp) n FROM readings WHERE station_id=? AND ts>? AND ts<=? GROUP BY h ORDER BY h`).bind(station, last - 7 * 86400, last).all<{ h: number; hi: number | null; n: number }>()).results;
}
/** Every 15-minute reading of up to seven days, as rows of [ts, ...KEYS]. */
export async function week(db: D1Database, station: string, from: string) {
  return (await db.prepare(`SELECT ts, ${KEYS.join(', ')} FROM readings WHERE station_id=? AND ts>=? AND ts<? ORDER BY ts`).bind(station, dayStart(from), dayStart(from) + 7 * 86400).raw<(number | null)[]>());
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
/** One page of the stored readings, newest first unless `asc`. The daily counts tell where the page starts, so the rows before it are not read. */
export async function readingPage(db: D1Database, station: string, p: Pick, o: { page: number; size: number; asc: boolean }) {
  const b = await db.prepare('SELECT (SELECT MIN(ts) FROM readings WHERE station_id=?1) a, (SELECT MAX(ts) FROM readings WHERE station_id=?1) z').bind(station).first<{ a: number | null; z: number | null }>();
  if (b?.a == null || b.z == null) return { total: 0, years: [], rows: [] };
  const year = (ts: number) => +dayOf(ts).slice(0, 4), years = Array.from({ length: year(b.z) - year(b.a) + 1 }, (_, i) => year(b.z!) - i), s = spans(p, b.a, b.z);
  if (!s.length) return { total: 0, years, rows: [] };
  const days = (await db.prepare(`SELECT day, n FROM days WHERE station_id=? AND (${s.map(() => '(day>=? AND day<?)').join(' OR ')}) ORDER BY day ${o.asc ? 'ASC' : 'DESC'}`).bind(station, ...s.flat().map(dayOf)).all<{ day: string; n: number }>()).results;
  const total = days.reduce((a, d) => a + d.n, 0);
  let skip = o.page * o.size, i = 0;
  while (i < days.length && skip >= days[i].n) skip -= days[i++].n;
  if (i >= days.length) return { total, years, rows: [] };
  let j = i, have = days[i].n - skip;
  while (have < o.size && j + 1 < days.length) have += days[++j].n;
  const [x, y] = [dayStart(days[i].day), dayStart(days[j].day)], within = s.map(([f, t]) => [Math.max(f, Math.min(x, y)), Math.min(t, Math.max(x, y) + 86400)]).filter(([f, t]) => f < t);
  const rows = (await db.prepare(`SELECT * FROM readings WHERE station_id=? AND (${within.map(() => '(ts>=? AND ts<?)').join(' OR ')}) ORDER BY ts ${o.asc ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`).bind(station, ...within.flat(), o.size, skip).all<Record<string, number | null>>()).results;
  return { total, years, rows };
}

/** How many readings of each day are stored, in total and from each instrument, with the first and the newest one. Reads the daily summaries only. */
export async function complete(db: D1Database, station: string): Promise<Complete> {
  const [b, d] = await db.batch<any>([db.prepare('SELECT (SELECT MIN(ts) FROM readings WHERE station_id=?1) a, (SELECT MAX(ts) FROM readings WHERE station_id=?1) z').bind(station), db.prepare('SELECT day, n, n_atmos, n_ecrn, n_teros FROM days WHERE station_id=? ORDER BY day').bind(station)]);
  return { first: b.results[0].a, last: b.results[0].z, days: d.results.map((r: any) => [r.day, r.n, r.n_atmos ?? r.n, r.n_ecrn ?? r.n, r.n_teros ?? r.n]) };
}
/** The times of one month without a reading, or without one instrument. */
export async function gaps(db: D1Database, station: string, month: string): Promise<Gap[]> {
  const a = dayStart(`${month}-01`), z = dayStart(nextMonth(month)), b = await db.prepare('SELECT (SELECT MIN(ts) FROM readings WHERE station_id=?1) a, (SELECT MAX(ts) FROM readings WHERE station_id=?1) z').bind(station).first<{ a: number | null; z: number | null }>();
  if (b?.a == null || b.z == null) return [];
  const rows = await db.prepare(`SELECT ts, ${PARTS.map((p) => `${p} IS NOT NULL`).join(', ')} FROM readings WHERE station_id=? AND ts>=? AND ts<? ORDER BY ts`).bind(station, a, z).raw<[number, number, number, number]>();
  return findGaps(rows, Math.max(a, b.a), Math.min(z, b.z + STEP));
}

/** The chosen instruments of a new station. Unknown names are ignored. */
export const addInstruments = (db: D1Database, station: string, chosen: unknown) => db.prepare("INSERT INTO instruments (station_id, name, purpose, status) SELECT ?1, json_extract(value,'$[0]'), json_extract(value,'$[1]'), 'Operational' FROM json_each(?2)").bind(station, JSON.stringify(MODELS.filter((x) => Array.isArray(chosen) && chosen.includes(x.name)).map((x) => [x.name, x.purpose])));
