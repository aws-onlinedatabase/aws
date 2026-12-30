import { inPa, paCodes, paDb, usedCodes, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { addInstruments } from './db.ts';
import { checkKey, saveKey } from './zentra-settings.ts';
import { hintOf, seal, unseal } from './secrets.ts';
import { cleanRoles } from '../shared/roles.ts';

export interface Site { name: string; subtitle: string; logo: string; about: string; dpo: string }
export const SITE: Site = { name: 'Weather Station', subtitle: 'Automated Weather Station Monitoring', logo: '', about: 'This system monitors the **Automated Weather Stations** of the protected areas. It keeps the readings of each station, warns the team when an instrument has a problem, and prepares the quarterly and annual report in the DENR format.\n\nThe data comes from ZENTRA Cloud or from files downloaded from the data logger.', dpo: '' };
const LIMIT: Record<keyof Site, number> = { name: 60, subtitle: 120, logo: 280_000, about: 6000, dpo: 300 };
const getSetting = async (env: Env, k: string) => (await env.DB.prepare('SELECT value FROM site_settings WHERE key=?').bind(k).first<{ value: string }>())?.value;
const putSetting = (env: Env, k: string, v: string) => env.DB.prepare('INSERT INTO site_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(k, v).run();
export async function site(env: Env): Promise<Site> { const v = await getSetting(env, 'site'); return { ...SITE, ...(v ? JSON.parse(v) : {}) }; }

const FREE = { requests: 100_000, rowsRead: 5_000_000, rowsWritten: 100_000 };
async function graphql(env: Env, token: string, body: string): Promise<any> {
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: `{ viewer { accounts(filter: { accountTag: "${env.CF_ACCOUNT_ID}" }) { ${body} } } }` }), signal: AbortSignal.timeout(20000) });
  const j = await r.json<any>().catch(() => null), msg = (j?.errors ?? []).map((e: any) => e.message).join('; ');
  if (!r.ok || msg) throw new Bad(/auth|permission|access/i.test(msg) || r.status === 401 || r.status === 403 ? 'Cloudflare did not accept the token. It needs Account Analytics: Read on this account.' : `Cloudflare answered: ${msg.slice(0, 200) || r.status}`);
  const a = j?.data?.viewer?.accounts?.[0];
  if (!a) throw new Bad('Cloudflare returned nothing for this account. Check that the token belongs to the account that runs this system.');
  return a;
}
/** Requests and database use of the whole Cloudflare account, for the last 7 days (UTC days). */
async function usage(env: Env, token: string) {
  const now = new Date(), today = now.toISOString().slice(0, 10), start = new Date(now.getTime() - 6 * 864e5).toISOString().slice(0, 10);
  const days: Record<string, { requests: number; errors: number; rowsRead: number; rowsWritten: number }> = {};
  for (let i = 0; i < 7; i++) days[new Date(now.getTime() - i * 864e5).toISOString().slice(0, 10)] = { requests: 0, errors: 0, rowsRead: 0, rowsWritten: 0 };
  const a = await graphql(env, token, `d: d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: "${start}", date_leq: "${today}" }) { sum { rowsRead rowsWritten } dimensions { date } }
    w: workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: "${start}T00:00:00Z", datetime_leq: "${now.toISOString().slice(0, 19)}Z" }) { sum { requests errors } dimensions { date } }`);
  for (const r of a.d ?? []) { const x = days[r.dimensions.date]; if (x) { x.rowsRead += r.sum.rowsRead; x.rowsWritten += r.sum.rowsWritten; } }
  for (const r of a.w ?? []) { const x = days[r.dimensions.date]; if (x) { x.requests += r.sum.requests; x.errors += r.sum.errors; } }
  return { connected: true, today, free: FREE, days };
}

const areaName = (v: unknown) => { const s = String(v ?? '').trim().replace(/\s+/g, ' '); if (s.length < 3 || s.length > 120) throw new Bad('Enter the full name of the protected area.'); return s; };
const wipe = (db: D1Database) => db.batch([...Object.keys(TABLES).reverse(), 'recycle', 'area_settings'].map((t) => db.prepare(`DELETE FROM ${t}`)));
/** A new logger, in an area already listed or in a new one. Everything is checked before anything is saved. */
async function addZentra(env: Env, b: Record<string, unknown>) {
  const name = areaName(b.area), station = String(b.name ?? '').trim(), id = String(b.id ?? '').trim().toLowerCase(), key = b.key ? checkKey(b.key) : null;
  if (!/^z6-\d{3,8}$/.test(id)) throw new Bad('The logger serial looks like z6-29571.');
  if (!station || station.length > 120) throw new Bad('Enter the station name.');
  const areas = (await env.DB.prepare('SELECT code, name, short FROM protected_areas').all<{ code: string; name: string; short: string | null }>()).results, low = name.toLowerCase();
  for (const c of await usedCodes(env)) if (await paDb(env, c)!.prepare('SELECT 1 FROM stations WHERE id=?').bind(id).first()) throw new Bad(`Logger ${id} is already listed under ${areas.find((x) => x.code === c)?.name}.`);
  let code = areas.find((x) => x.name.toLowerCase() === low || x.short?.toLowerCase() === low)?.code, made = false;
  if (!code) {
    const short = name.split(/[\s-]+/).filter((w) => !/^(of|and|the|ng|sa)$/i.test(w)).map((w) => w[0]).join('').toUpperCase().slice(0, 8);
    for (const c of paCodes(env).filter((x) => !areas.some((y) => y.code === x))) {
      if (!(await env.DB.prepare('INSERT INTO protected_areas (code, name, short) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(c, name, short).run()).meta.changes) continue;
      code = c; made = true; await wipe(paDb(env, c)!); break;
    }
    if (!code) throw new Bad('There is no spare database left for a new protected area. The free Cloudflare plan allows 10 databases.');
  }
  const area = inPa(env, code);
  if (!area) throw new Bad('Unknown protected area.', 404);
  try {
    await area.DB.batch([area.DB.prepare('INSERT INTO stations (id, name, protected_area) VALUES (?,?,?)').bind(id, station, areas.find((x) => x.code === code)?.name ?? name), addInstruments(area.DB, id, b.instruments), ...(key ? [await saveKey(area, key)] : [])]);
  } catch (e) { if (made) await env.DB.prepare('DELETE FROM protected_areas WHERE code=?').bind(code).run(); throw e; }
  return { code, id };
}
/** Settings pages that only administrators may open. The caller has already checked the account. */
export async function adminRoute(req: Request, env: Env, a: string, id?: string): Promise<unknown> {
  const m = req.method;
  if (a === 'site' && m === 'PUT') {
    const b = await req.json<Record<string, unknown>>(), v = await site(env);
    for (const k of Object.keys(LIMIT) as (keyof Site)[]) if (k in b) {
      if (typeof b[k] !== 'string' || (b[k] as string).length > LIMIT[k]) throw new Bad(k === 'logo' ? 'The logo must be under 200 KB.' : 'A text is too long.');
      v[k] = (b[k] as string).trim();
    }
    if (!v.name) throw new Bad('Enter a name.');
    if (v.logo && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v.logo)) throw new Bad('Use an SVG, PNG, JPG or WebP image.');
    await putSetting(env, 'site', JSON.stringify(v));
    return v;
  }
  if (a === 'roles') {
    if (m === 'PUT') { const b = await req.json<{ roles?: unknown; reset?: boolean }>(); await putSetting(env, 'roles', JSON.stringify(cleanRoles(b.reset ? null : b.roles))); }
    return cleanRoles(JSON.parse((await getSetting(env, 'roles')) ?? 'null'));
  }
  if (a === 'zentra-add' && m === 'POST') return addZentra(env, await req.json<Record<string, unknown>>());
  if (a === 'area-name' && m === 'DELETE') {
    const area = inPa(env, id);
    if (!area) throw new Bad('Unknown protected area.', 404);
    if (await area.DB.prepare('SELECT 1 FROM stations LIMIT 1').first()) throw new Bad('Remove the station of this protected area first.');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE pa=? LIMIT 1').bind(id).first()) throw new Bad('Some accounts belong to this protected area. Move them to another area first.');
    await env.DB.prepare('DELETE FROM protected_areas WHERE code=?').bind(id).run();
    await wipe(area.DB);
    return { ok: true };
  }
  if (a === 'area-name' && m === 'PUT') {
    const name = areaName((await req.json<{ name?: unknown }>()).name), db = paDb(env, id);
    if (!db) throw new Bad('Unknown protected area.', 404);
    await env.DB.prepare('UPDATE protected_areas SET name=? WHERE code=?').bind(name, id).run();
    await db.prepare('UPDATE stations SET protected_area=?').bind(name).run();
    return { ok: true };
  }
  if (a === 'storage' && m === 'GET') {
    const names = Object.fromEntries((await env.DB.prepare('SELECT code, name FROM protected_areas').all<{ code: string; name: string }>()).results.map((p) => [p.code, p.name]));
    const one = async (db: D1Database, code: string | null, name: string, tables: string[]) => {
      const r = await db.prepare(`SELECT ${tables.map((t) => `(SELECT COUNT(*) FROM ${t}) ${t}`).join(', ')}`).all<Record<string, number>>();
      return { code, name, bytes: (r.meta as { size_after?: number }).size_after ?? 0, tables: r.results[0] };
    };
    return { checked: Math.floor(Date.now() / 1000), databases: await Promise.all([one(env.DB, null, 'Central: accounts and settings', ['users', 'sessions', 'protected_areas', 'site_settings']), ...(await usedCodes(env)).map((c) => one(paDb(env, c)!, c, names[c] ?? c, ['readings', 'events', 'data_requests', 'instruments', 'alerts', 'report_texts']))]) };
  }
  if (a === 'usage') {
    if (m === 'DELETE') { await env.DB.prepare("DELETE FROM site_settings WHERE key='cf_token'").run(); return { ok: true }; }
    if (m === 'PUT') {
      const t = String((await req.json<{ token?: unknown }>()).token ?? '').trim();
      if (!/^[\x21-\x7e]{20,200}$/.test(t)) throw new Bad('This does not look like a Cloudflare API token.');
      const u = await usage(env, t);
      await putSetting(env, 'cf_token', await seal(env, 'usage', t));
      return u;
    }
    const s = await getSetting(env, 'cf_token');
    return s ? { ...(await usage(env, await unseal(env, 'usage', s))), hint: hintOf(s) } : { connected: false };
  }
  return undefined;
}

// ---- recycle bin and backup of one protected area ----
/** Tables in a backup, parents first, with their key. The sealed ZENTRA key is never included. */
const TABLES: Record<string, string[]> = { stations: ['id'], instruments: ['id'], events: ['id'], data_requests: ['id'], contacts: ['id'], alerts: ['id'], report_texts: ['station_id', 'period', 'section'], readings: ['station_id', 'ts'] };
const BIN = ['events', 'data_requests', 'instruments', 'contacts'], PAGE: Record<string, number> = { readings: 2000, report_texts: 4 };
const colsOf = async (db: D1Database, t: string) => (await db.prepare('SELECT name FROM pragma_table_info(?)').bind(t).all<{ name: string }>()).results.map((c) => c.name);
export async function toBin(env: PaEnv, table: string, id: string, by: string) {
  const r = await env.DB.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first();
  if (r) await env.DB.batch([env.DB.prepare('INSERT INTO recycle (tbl, row, deleted_by, deleted_at) VALUES (?,?,?,?)').bind(table, JSON.stringify(r), by, Math.floor(Date.now() / 1000)), env.DB.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id)]);
}
export const emptyBins = (env: Env) => Promise.all(paCodes(env).map((c) => paDb(env, c)!.prepare('DELETE FROM recycle WHERE deleted_at<?').bind(Math.floor(Date.now() / 1000) - 30 * 86400).run()));

export async function binRoute(req: Request, env: PaEnv, id?: string): Promise<unknown> {
  const db = env.DB;
  if (req.method === 'GET') return (await db.prepare('SELECT * FROM recycle ORDER BY deleted_at DESC LIMIT 200').all()).results;
  if (req.method === 'DELETE') { await db.prepare('DELETE FROM recycle WHERE id=?').bind(id).run(); return { ok: true }; }
  if (req.method !== 'POST') return undefined;
  const x = await db.prepare('SELECT tbl, row FROM recycle WHERE id=?').bind(id).first<{ tbl: string; row: string }>();
  if (!x || !BIN.includes(x.tbl)) throw new Bad('This entry is no longer in the recycle bin.', 404);
  // The old number is kept, so a later restore from a backup file finds the same record. If it was used again, a new one is given.
  const row = JSON.parse(x.row) as Record<string, unknown>, taken = await db.prepare(`SELECT 1 FROM ${x.tbl} WHERE id=?`).bind(row.id).first(), cols = (await colsOf(db, x.tbl)).filter((c) => c in row && (c !== 'id' || !taken));
  await db.batch([db.prepare(`INSERT INTO ${x.tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => row[c])), db.prepare('DELETE FROM recycle WHERE id=?').bind(id)]);
  return { ok: true };
}
export async function backupRoute(req: Request, env: PaEnv, q: URLSearchParams): Promise<unknown> {
  const db = env.DB;
  if (req.method === 'GET') {
    const t = q.get('table');
    if (!t) return { pa: env.pa, tables: (await db.prepare(`SELECT ${Object.keys(TABLES).map((x) => `(SELECT COUNT(*) FROM ${x}) ${x}`).join(', ')}`).first()), page: Object.fromEntries(Object.keys(TABLES).map((x) => [x, PAGE[x] ?? 500])) };
    if (!Object.hasOwn(TABLES, t)) throw new Bad('Unknown table.');
    const n = PAGE[t] ?? 500, p = Math.max(0, Math.floor(Number(q.get('n')) || 0));
    return (await db.prepare(`SELECT * FROM ${t} ORDER BY ${TABLES[t].join(',')} LIMIT ? OFFSET ?`).bind(n, p * n).all()).results;
  }
  if (req.method !== 'POST') return undefined;
  const b = await req.json<{ pa?: string; table?: string; rows?: Record<string, unknown>[] }>(), t = String(b.table);
  if (b.pa !== env.pa) throw new Bad(`This backup is of ${b.pa ?? 'another protected area'}, not ${env.pa}.`);
  if (!Object.hasOwn(TABLES, t) || !Array.isArray(b.rows) || b.rows.length > 2000 || !b.rows.every((r) => r && typeof r === 'object')) throw new Bad('The backup file is not in the expected layout.');
  if (!b.rows.length) return { restored: 0 };
  const known = await colsOf(db, t), cols = known.filter((c) => c in b.rows![0]), key = TABLES[t];
  if (!key.every((k) => cols.includes(k)) || cols.length <= key.length) throw new Bad('The backup file is not in the expected layout.');
  const rest = cols.filter((c) => !key.includes(c)), sql = `INSERT ${t === 'alerts' ? 'OR IGNORE ' : ''}INTO ${t} (${cols.join(',')}) SELECT ${cols.map((_, i) => `json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE true${t === 'alerts' ? '' : ` ON CONFLICT (${key.join(',')}) DO UPDATE SET ${rest.map((c) => `${c}=excluded.${c}`).join(',')}`}`;
  const st: D1PreparedStatement[] = [], step = t === 'report_texts' ? 1 : 250;
  for (let i = 0; i < b.rows.length; i += step) st.push(db.prepare(sql).bind(JSON.stringify(b.rows.slice(i, i + step).map((r) => cols.map((c) => r[c] ?? null)))));
  try { await db.batch(st); } catch (e) { if (/constraint/i.test(String(e))) throw new Bad('The backup file has records that do not fit together. Nothing of this part was restored.'); throw e; }
  return { restored: b.rows.length };
}
