import { inPa, paCodes, paDb, usedCodes, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { addInstruments, summarise } from './db.ts';
import { maskStored } from './checks.ts';
import { checkKey, saveKey, tryLogger, zentraKey } from './zentra-settings.ts';
import type { Note } from './audit.ts';
import { DUE_DAYS } from '../shared/quarter.ts';
import { cleanRoles } from '../shared/roles.ts';
import { appLink, LAND, LAND_LIMIT, NO_APPS, type Apps, type Land, type Slot } from '../shared/landing.ts';

export interface Site { name: string; subtitle: string; logo: string; about: string; dpo: string; land: Land; apps: Apps; /** days after a quarter by which its report is due */ due: number }
export const SITE: Site = { name: 'Weather Station', subtitle: 'Automated Weather Station Monitoring', logo: '', about: 'This system monitors the **Automated Weather Stations** of the protected areas. It keeps the readings of each station, warns the team when an instrument has a problem, and prepares the quarterly and annual report in the DENR format.\n\nThe data comes from ZENTRA Cloud or from files downloaded from the data logger.', dpo: '', land: LAND, apps: NO_APPS, due: DUE_DAYS };
type Words = Exclude<keyof Site, 'land' | 'apps' | 'due'>;
const LIMIT: Record<Words, number> = { name: 60, subtitle: 120, logo: 280_000, about: 6000, dpo: 300 };
const getSetting = async (env: Env, k: string) => (await env.DB.prepare('SELECT value FROM site_settings WHERE key=?').bind(k).first<{ value: string }>())?.value;
const putSetting = (env: Env, k: string, v: string) => env.DB.prepare('INSERT INTO site_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(k, v).run();
export async function site(env: Env): Promise<Site> { const v = await getSetting(env, 'site'); const s = v ? JSON.parse(v) : {}; return { ...SITE, ...s, land: { ...LAND, ...s.land }, apps: { ...NO_APPS, ...s.apps } }; }

const areaName = (v: unknown) => { const s = String(v ?? '').trim().replace(/\s+/g, ' '); if (s.length < 3 || s.length > 120) throw new Bad('Enter the full name of the protected area.'); return s; };
const wipe = (db: D1Database) => db.batch([...Object.keys(TABLES).reverse(), 'days', 'recycle', 'area_settings'].map((t) => db.prepare(`DELETE FROM ${t}`)));
/** A new logger, in an area already listed or in a new one. Everything is checked before anything is saved. */
async function addZentra(env: Env, b: Record<string, unknown>) {
  const name = areaName(b.area), station = String(b.name ?? '').trim(), id = String(b.id ?? '').trim().toLowerCase(), key = b.key ? checkKey(b.key) : null;
  if (!/^z6-\d{3,8}$/.test(id)) throw new Bad('The logger serial looks like z6-29571.');
  if (!station || station.length > 120) throw new Bad('Enter the station name.');
  const areas = (await env.DB.prepare('SELECT code, name, short FROM protected_areas').all<{ code: string; name: string; short: string | null }>()).results, low = name.toLowerCase();
  for (const c of await usedCodes(env)) if (await paDb(env, c)!.prepare('SELECT 1 FROM stations WHERE id=?').bind(id).first()) throw new Bad(`Logger ${id} is already listed under ${areas.find((x) => x.code === c)?.name}.`);
  let code = areas.find((x) => x.name.toLowerCase() === low || x.short?.toLowerCase() === low)?.code, made = false;
  // A wrong key or serial stops here, before anything is saved.
  const use = key ?? (code ? await zentraKey(inPa(env, code)!) : env.ZENTRA_API_KEY), seen = use ? await tryLogger(env, use, id) : null;
  if (!code) {
    const short = name.split(/[\s-]+/).filter((w) => !/^(of|and|the|ng|sa)$/i.test(w)).map((w) => w[0]).join('').toUpperCase().slice(0, 8);
    for (const c of paCodes(env).filter((x) => !areas.some((y) => y.code === x))) {
      if (!(await env.DB.prepare('INSERT INTO protected_areas (code, name, short) VALUES (?,?,?) ON CONFLICT DO NOTHING').bind(c, name, short).run()).meta.changes) continue;
      code = c; made = true; await wipe(paDb(env, c)!); break;
    }
    if (!code) throw new Bad('There is no spare database for a new protected area. One must be created first.');
  }
  const area = inPa(env, code);
  if (!area) throw new Bad('Unknown protected area.', 404);
  try {
    await area.DB.batch([area.DB.prepare('INSERT INTO stations (id, name, protected_area, auto_check, check_every, auto_sync, sync_every) VALUES (?1,?2,?3,?4,15,?4,1440)').bind(id, station, areas.find((x) => x.code === code)?.name ?? name, seen ? 1 : 0), addInstruments(area.DB, id, b.instruments), ...(key ? [await saveKey(area, key)] : [])]);
  } catch (e) { if (made) await env.DB.prepare('DELETE FROM protected_areas WHERE code=?').bind(code).run(); throw e; }
  return { code, id, made, seen };
}
/** Settings pages that only administrators may open. The caller has already checked the account. */
export async function adminRoute(req: Request, env: Env, a: string, id: string | undefined, note: Note): Promise<unknown> {
  const m = req.method;
  if (a === 'site' && m === 'PUT') {
    const b = await req.json<Record<string, unknown>>(), v = await site(env);
    for (const k of Object.keys(LIMIT) as Words[]) if (k in b) {
      if (typeof b[k] !== 'string' || (b[k] as string).length > LIMIT[k]) throw new Bad(k === 'logo' ? 'The logo must be under 200 KB.' : 'A text is too long.');
      v[k] = (b[k] as string).trim();
    }
    if (b.land && typeof b.land === 'object') {
      const l = b.land as Record<string, unknown>;
      for (const k of ['show', 'areas'] as const) if (typeof l[k] === 'boolean') v.land[k] = l[k];
      for (const k of ['h1', 'h2', 'intro'] as const) if (k in l) { if (typeof l[k] !== 'string' || l[k].length > LAND_LIMIT[k]) throw new Bad('A text is too long.'); v.land[k] = l[k].trim(); }
    }
    if (b.apps && typeof b.apps === 'object') for (const k of Object.keys(NO_APPS) as Slot[]) if (k in b.apps) {
      const u = appLink((b.apps as Record<string, unknown>)[k]);
      if (u === null) throw new Bad('Paste a full link that starts with https://');
      v.apps[k] = u;
    }
    if ('due' in b) { if (!Number.isInteger(b.due) || (b.due as number) < 1 || (b.due as number) > 90) throw new Bad('Enter 1 to 90 days.'); v.due = b.due as number; }
    if (!v.name) throw new Bad('Enter a name.');
    if (v.logo && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v.logo)) throw new Bad('Use an SVG, PNG, JPG or WebP image.');
    await putSetting(env, 'site', JSON.stringify(v));
    note.action = 'settings'; note.detail = b.land ? 'Landing page' : b.apps ? 'Downloads' : 'due' in b ? 'Due date of the reports' : 'about' in b && !('name' in b) ? 'About' : 'Title and logo';
    return v;
  }
  if (a === 'roles') {
    if (m === 'PUT') { const b = await req.json<{ roles?: unknown; reset?: boolean }>(); await putSetting(env, 'roles', JSON.stringify(cleanRoles(b.reset ? null : b.roles))); note.action = 'roles'; if (b.reset) note.detail = 'Reset to defaults'; }
    return cleanRoles(JSON.parse((await getSetting(env, 'roles')) ?? 'null'));
  }
  if (a === 'zentra-add' && m === 'POST') { const x = await addZentra(env, await req.json<Record<string, unknown>>()); Object.assign(note, { action: x.made ? 'pa_create' : 'station_create', pa: x.code, detail: x.id }); return x; }
  if (a === 'area-name' && m === 'DELETE') {
    const area = inPa(env, id);
    if (!area) throw new Bad('Unknown protected area.', 404);
    if (await area.DB.prepare('SELECT 1 FROM stations LIMIT 1').first()) throw new Bad('Remove the station of this protected area first.');
    if (await env.DB.prepare('SELECT 1 FROM users WHERE pa=? LIMIT 1').bind(id).first()) throw new Bad('Some accounts belong to this protected area. Move them to another area first.');
    const gone = await env.DB.prepare('DELETE FROM protected_areas WHERE code=? RETURNING name').bind(id).first<{ name: string }>();
    await wipe(area.DB);
    note.action = 'pa_delete'; note.detail = gone?.name;
    return { ok: true };
  }
  if (a === 'area-name' && m === 'PUT') {
    const name = areaName((await req.json<{ name?: unknown }>()).name), db = paDb(env, id);
    if (!db) throw new Bad('Unknown protected area.', 404);
    await env.DB.prepare('UPDATE protected_areas SET name=? WHERE code=?').bind(name, id).run();
    await db.prepare('UPDATE stations SET protected_area=?').bind(name).run();
    note.action = 'pa_update'; note.pa = id; note.detail = name;
    return { ok: true };
  }
  if (a === 'storage' && m === 'GET') {
    const names = Object.fromEntries((await env.DB.prepare('SELECT code, name FROM protected_areas').all<{ code: string; name: string }>()).results.map((p) => [p.code, p.name]));
    const one = async (db: D1Database, code: string | null, name: string, tables: string[]) => {
      const r = await db.prepare(`SELECT ${tables.map((t) => `(${countOf(t)}) ${t}`).join(', ')}`).all<Record<string, number>>();
      return { code, name, bytes: (r.meta as { size_after?: number }).size_after ?? 0, tables: r.results[0] };
    };
    return { checked: Math.floor(Date.now() / 1000), databases: await Promise.all([one(env.DB, null, 'Central (accounts, settings, activity)', ['users', 'sessions', 'push_subs', 'protected_areas', 'site_settings', 'audit_log', 'server_errors']), ...(await usedCodes(env)).map((c) => one(paDb(env, c)!, c, names[c] ?? c, ['readings', 'events', 'data_requests', 'instruments', 'alerts', 'report_texts', 'care_visits', 'care_photos']))]) };
  }
  return undefined;
}

// ---- recycle bin and backup of one protected area ----
/** Tables in a backup, parents first, with their key. The sealed ZENTRA key is never included. */
const TABLES: Record<string, string[]> = { stations: ['id'], instruments: ['id'], events: ['id'], data_requests: ['id'], contacts: ['id'], alerts: ['id'], care_tasks: ['id'], care_visits: ['id'], care_photos: ['uid'], checks: ['station_id', 'ts', 'k'], report_texts: ['station_id', 'period', 'section'], ai_texts: ['station_id', 'period', 'section'], readings: ['station_id', 'ts'] };
const BIN = ['events', 'data_requests', 'instruments', 'contacts'], PAGE: Record<string, number> = { readings: 2000, report_texts: 4 };
const colsOf = async (db: D1Database, t: string) => (await db.prepare('SELECT name FROM pragma_table_info(?)').bind(t).all<{ name: string }>()).results.map((c) => c.name);
/** Counting reads every row, so the readings are added up from their daily counts. */
const countOf = (t: string) => (t === 'readings' ? 'SELECT COALESCE(SUM(n),0) FROM days' : `SELECT COUNT(*) FROM ${t}`);
export async function toBin(env: PaEnv, table: string, id: string, by: string): Promise<Record<string, unknown> | null> {
  const r = await env.DB.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first();
  if (r) await env.DB.batch([env.DB.prepare('INSERT INTO recycle (tbl, row, deleted_by, deleted_at) VALUES (?,?,?,?)').bind(table, JSON.stringify(r), by, Math.floor(Date.now() / 1000)), env.DB.prepare(`DELETE FROM ${table} WHERE id=?`).bind(id)]);
  return r;
}
export const emptyBins = (env: Env) => Promise.all(paCodes(env).map((c) => paDb(env, c)!.prepare('DELETE FROM recycle WHERE deleted_at<?').bind(Math.floor(Date.now() / 1000) - 30 * 86400).run()));

/** What people call a record. */
export const nameOf = (r: Record<string, unknown> | null) => String(r?.name ?? r?.requester ?? '').slice(0, 120) || null;
export async function binRoute(req: Request, env: PaEnv, id: string | undefined, note: Note): Promise<unknown> {
  const db = env.DB;
  if (req.method === 'GET') return (await db.prepare('SELECT * FROM recycle ORDER BY deleted_at DESC LIMIT 200').all()).results;
  if (req.method === 'DELETE') { const x = await db.prepare('DELETE FROM recycle WHERE id=? RETURNING tbl, row').bind(id).first<{ tbl: string; row: string }>(); if (x) Object.assign(note, { action: 'purge', tbl: x.tbl, detail: nameOf(JSON.parse(x.row)) }); return { ok: true }; }
  if (req.method !== 'POST') return undefined;
  const x = await db.prepare('SELECT tbl, row FROM recycle WHERE id=?').bind(id).first<{ tbl: string; row: string }>();
  if (!x || !BIN.includes(x.tbl)) throw new Bad('This entry is no longer in the recycle bin.', 404);
  // The old number is kept, so a later restore from a backup file finds the same record. If it was used again, a new one is given.
  const row = JSON.parse(x.row) as Record<string, unknown>, taken = await db.prepare(`SELECT 1 FROM ${x.tbl} WHERE id=?`).bind(row.id).first(), cols = (await colsOf(db, x.tbl)).filter((c) => c in row && (c !== 'id' || !taken));
  await db.batch([db.prepare(`INSERT INTO ${x.tbl} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => row[c])), db.prepare('DELETE FROM recycle WHERE id=?').bind(id)]);
  Object.assign(note, { action: 'restore', tbl: x.tbl, detail: nameOf(row) });
  return { ok: true };
}
export async function backupRoute(req: Request, env: PaEnv, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  const db = env.DB;
  if (req.method === 'GET') {
    const t = q.get('table');
    if (q.has('made')) return JSON.parse((await db.prepare("SELECT value FROM area_settings WHERE key='backups'").first<{ value: string }>())?.value ?? '[]');
    if (!t) return { pa: env.pa, tables: (await db.prepare(`SELECT ${Object.keys(TABLES).map((x) => `(${countOf(x)}) ${x}`).join(', ')}`).first()), page: Object.fromEntries(Object.keys(TABLES).map((x) => [x, PAGE[x] ?? 500])) };
    if (!Object.hasOwn(TABLES, t)) throw new Bad('Unknown table.');
    // Readings continue after the last one received: skipping over rows would read them all again for every page.
    if (t === 'readings') return (await db.prepare(`SELECT * FROM readings WHERE (station_id, ts) > (?, ?) ORDER BY station_id, ts LIMIT ${PAGE[t]}`).bind(q.get('station') ?? '', Math.floor(Number(q.get('ts')) || 0)).all()).results;
    const n = PAGE[t] ?? 500, p = Math.max(0, Math.floor(Number(q.get('n')) || 0));
    return (await db.prepare(`SELECT * FROM ${t} ORDER BY ${TABLES[t].join(',')} LIMIT ? OFFSET ?`).bind(n, p * n).all()).results;
  }
  if (req.method !== 'POST') return undefined;
  const b = await req.json<{ pa?: string; table?: string; rows?: Record<string, unknown>[]; made?: number; bytes?: number }>(), t = String(b.table);
  if (b.pa !== env.pa) throw new Bad(`This backup is of ${b.pa ?? 'another protected area'}, not ${env.pa}.`);
  if (b.made !== undefined) {
    // The file itself is on the person's computer. Only the last ten are listed.
    const n = Math.floor(Number(b.made)) || 0, list = JSON.parse((await db.prepare("SELECT value FROM area_settings WHERE key='backups'").first<{ value: string }>())?.value ?? '[]') as unknown[];
    await db.prepare("INSERT INTO area_settings VALUES ('backups',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(JSON.stringify([{ at: Math.floor(Date.now() / 1000), by, rows: n, bytes: Math.floor(Number(b.bytes)) || 0 }, ...list].slice(0, 10))).run();
    note.action = 'backup'; note.detail = `${n.toLocaleString('en-US')} records`;
    return { ok: true };
  }
  if (!Object.hasOwn(TABLES, t) || !Array.isArray(b.rows) || b.rows.length > 2000 || !b.rows.every((r) => r && typeof r === 'object')) throw new Bad('The backup file is not in the expected layout.');
  if (!b.rows.length) return { restored: 0 };
  const known = await colsOf(db, t), cols = known.filter((c) => c in b.rows![0]), key = TABLES[t];
  if (!key.every((k) => cols.includes(k)) || cols.length <= key.length) throw new Bad('The backup file is not in the expected layout.');
  const rest = cols.filter((c) => !key.includes(c)), sql = `INSERT ${t === 'alerts' ? 'OR IGNORE ' : ''}INTO ${t} (${cols.join(',')}) SELECT ${cols.map((_, i) => `json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE true${t === 'alerts' ? '' : ` ON CONFLICT (${key.join(',')}) DO UPDATE SET ${rest.map((c) => `${c}=excluded.${c}`).join(',')}`}`;
  const st: D1PreparedStatement[] = [], step = t === 'report_texts' ? 1 : 250;
  for (let i = 0; i < b.rows.length; i += step) st.push(db.prepare(sql).bind(JSON.stringify(b.rows.slice(i, i + step).map((r) => cols.map((c) => r[c] ?? null)))));
  if (t === 'readings') { const by = new Map<string, number[]>(); for (const r of b.rows) { const k = String(r.station_id); if (!Number.isInteger(r.ts)) throw new Bad('The backup file is not in the expected layout.'); if (!by.has(k)) by.set(k, []); by.get(k)!.push(r.ts as number); } for (const [k, ts] of by) st.push(...(await maskStored(db, k, ts)), ...summarise(db, k, ts)); }
  try { await db.batch(st); } catch (e) { if (/constraint/i.test(String(e))) throw new Bad('The backup file has records that do not fit together. Nothing of this part was restored.'); throw e; }
  note.action = 'backup_restore'; note.n = b.rows.length;
  return { restored: b.rows.length };
}
