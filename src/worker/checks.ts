import { Bad } from './errors.ts';
import type { Note } from './audit.ts';
import { summarise } from './db.ts';
import { isCheckKey, PARTS, unusual, type Check, type CheckKey, type Mark, type Reading, type Span } from '../shared/check.ts';
import { KEYS, PARAMS, TZ_SECONDS, type Key } from '../shared/params.ts';

/** The columns the rules look at, so a look around a reading stays small. */
const SEEN = ['solar', 'rain_atmos', 'rain_ecrn', 'wspd', 'gust', 'temp', 'rh', 'press', 'vwc', 'stemp', 'sat_ec'], BESIDE = 8;
const at = (date: string, t: string) => Date.parse(`${date}T${t}:00Z`) / 1000 - TZ_SECONDS;
const day = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).toISOString().slice(0, 10);
export const spanOf = (v: { date: string; t_from: string; t_to: string }): Span => [at(v.date, v.t_from), at(v.date, v.t_to)];
type Out = { ts: number; k: CheckKey; vals: string | null };
const outs = (db: D1Database, station: string, a: number, b: number) => db.prepare("SELECT ts, k, vals FROM checks WHERE station_id=? AND ts>=? AND ts<=? AND state='out'").bind(station, a, b);

/** Takes the left-out values out of new rows, so that reading the same data again does not bring them back, and finds the unusual ones. */
export async function checkRows(db: D1Database, station: string, rows: (number | null)[][]): Promise<{ rows: (number | null)[][]; save: D1PreparedStatement[] }> {
  if (!rows.length) return { rows, save: [] };
  const first = rows.reduce((a, r) => Math.min(a, r[0]!), Infinity), last = rows.reduce((a, r) => Math.max(a, r[0]!), 0);
  const side = (w: string, dir: string, ts: number) => db.prepare(`SELECT ts, ${SEEN.join(', ')} FROM readings WHERE station_id=? AND ts${w}? ORDER BY ts ${dir} LIMIT ${BESIDE}`).bind(station, ts);
  const [o, p, n, v] = await db.batch<any>([outs(db, station, first, last), side('<', 'DESC', first), side('>', 'ASC', last), db.prepare('SELECT date, t_from, t_to FROM care_visits WHERE station_id=? AND date>=? AND date<=? AND t_from IS NOT NULL').bind(station, day(first - 7200), day(last))]);
  const gone = new Map<number, Set<Key>>();
  for (const x of o.results as Out[]) { if (!gone.has(x.ts)) gone.set(x.ts, new Set()); for (const c of PARTS[x.k]) gone.get(x.ts)!.add(c); }
  const clean = gone.size ? rows.map((r) => { const g = gone.get(r[0]!); return g ? r.map((x, i) => (i && g.has(KEYS[i - 1]) ? null : x)) : r; }) : rows;
  const by = new Map<number, Reading>();
  for (const r of clean) { const x = by.get(r[0]!) ?? { ts: r[0]! }; KEYS.forEach((k, i) => { if (r[i + 1] != null) x[k] = r[i + 1]; }); by.set(x.ts, x); }
  const all = [...(p.results as Reading[]).reverse(), ...[...by.values()].sort((a, b) => a.ts - b.ts), ...(n.results as Reading[])], half = BESIDE / 2;
  return { rows: clean, save: keep(db, station, unusual(all, (v.results as any[]).map(spanOf), p.results.length === BESIDE ? half : 0, all.length - (n.results.length === BESIDE ? half : 0))) };
}
/** A decision that someone made is never changed by a new look. */
const keep = (db: D1Database, station: string, m: Mark[]) => (m.length ? [db.prepare(`INSERT INTO checks (station_id, ts, k, v, why, near) SELECT ?1, json_extract(value,'$.ts'), json_extract(value,'$.k'), json_extract(value,'$.v'), json_extract(value,'$.why'), json_extract(value,'$.near') FROM json_each(?2) WHERE true
 ON CONFLICT (station_id, ts, k) DO UPDATE SET v=excluded.v, why=excluded.why, near=excluded.near WHERE checks.state='check' AND (checks.v<>excluded.v OR checks.why<>excluded.why)`).bind(station, JSON.stringify(m))] : []);
/** The readings taken during a visit that was just recorded. */
export async function checkVisit(db: D1Database, station: string, s: Span) {
  const rows = (await db.prepare(`SELECT ts, ${SEEN.join(', ')} FROM readings WHERE station_id=? AND ts>=? AND ts<=? ORDER BY ts`).bind(station, s[0] - 3600, s[1] + 2 * 3600).all<Reading>()).results;
  const st = keep(db, station, unusual(rows, [s]).filter((m) => m.ts > s[0] && m.ts <= s[1] + 900));
  if (st.length) await db.batch(st);
}
/** The marks nobody decided on go away with the visit. */
export const forgetVisit = (db: D1Database, station: string, s: Span) => db.prepare("DELETE FROM checks WHERE station_id=? AND ts>? AND ts<=? AND why='visit' AND state='check'").bind(station, s[0], s[1] + 900).run();
/** For a restored backup: what is left out stays out. */
export async function maskStored(db: D1Database, station: string, times: number[]) {
  const a = times.reduce((x, y) => Math.min(x, y), Infinity), b = times.reduce((x, y) => Math.max(x, y), 0);
  return (await outs(db, station, a, b).all<Out>()).results.map((x) => clear(db, station, x.ts, x.k));
}
const clear = (db: D1Database, station: string, ts: number, k: CheckKey) => db.prepare(`UPDATE readings SET ${PARTS[k].map((c) => `${c}=NULL`).join(', ')} WHERE station_id=? AND ts=?`).bind(station, ts);

export async function checksRoute(req: Request, db: D1Database, id: string, by: string, note: Note): Promise<unknown> {
  if (req.method === 'GET') return (await db.prepare('SELECT ts, k, v, why, near, state, by_name, at FROM checks WHERE station_id=? ORDER BY ts DESC LIMIT 1000').bind(id).all<Record<string, unknown>>()).results.map((r) => ({ ...r, near: JSON.parse(String(r.near)) })) as unknown as Check[];
  if (req.method !== 'POST') return undefined;
  const b = await req.json<Record<string, unknown>>(), { ts, k, state } = b;
  if (!Number.isInteger(ts) || !isCheckKey(k) || !['check', 'out', 'real'].includes(String(state))) throw new Bad('Choose a reading from the list.');
  const [m, r] = await db.batch<any>([db.prepare('SELECT k, state, v, vals FROM checks WHERE station_id=? AND ts=?').bind(id, ts), db.prepare('SELECT * FROM readings WHERE station_id=? AND ts=?').bind(id, ts)]);
  const mine = m.results.find((x: any) => x.k === k), row = r.results[0], others = m.results.filter((x: any) => x.k !== k && x.state === 'out');
  if (!mine || !row) throw new Bad('This reading is no longer in the list.', 404);
  if (mine.state === state) return { ok: true };
  const cols = PARTS[k] as readonly Key[], st: D1PreparedStatement[] = [];
  let vals = mine.vals as string | null;
  if (state === 'out') {
    // Two measurements can share a column, such as the vapor pressure deficit. It may already be out with the other one.
    const from = [row, ...others.map((x: any) => JSON.parse(x.vals ?? '{}'))];
    vals = JSON.stringify(Object.fromEntries(cols.map((c) => [c, from.map((x) => x[c]).find((x) => x != null) ?? null])));
    st.push(clear(db, id, ts as number, k));
  } else if (mine.state === 'out') {
    const old = JSON.parse(vals ?? '{}'), back = cols.filter((c) => old[c] != null && !others.some((x: any) => (PARTS[x.k as CheckKey] as readonly Key[]).includes(c)));
    if (back.length) st.push(db.prepare(`UPDATE readings SET ${back.map((c) => `${c}=?`).join(', ')} WHERE station_id=? AND ts=?`).bind(...back.map((c) => old[c]), id, ts));
    vals = null;
  }
  st.push(db.prepare('UPDATE checks SET state=?, vals=?, by_name=?, at=? WHERE station_id=? AND ts=? AND k=?').bind(state, vals, state === 'check' ? null : by, state === 'check' ? null : Math.floor(Date.now() / 1000), id, ts, k));
  if (state === 'out' || mine.state === 'out') st.push(...summarise(db, id, [ts as number]));
  await db.batch(st);
  const [name, unit, dp] = PARAMS[k];
  Object.assign(note, { action: `check_${state}`, record: id, detail: `${name} ${Number(mine.v).toFixed(dp)} ${unit}, ${new Date(((ts as number) + TZ_SECONDS) * 1000).toISOString().slice(0, 16).replace('T', ' ')}` });
  return { ok: true };
}
