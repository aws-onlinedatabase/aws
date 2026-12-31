import type { Env, PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { hintOf, seal, unseal } from './secrets.ts';
import { goOn, stopSync } from './monitor.ts';
import { fetchRecent, toRows } from './zentra.ts';

const saved = async (env: PaEnv) => (await env.DB.prepare("SELECT value FROM area_settings WHERE key='zentra_key'").first<{ value: string }>())?.value;
/** The key of this protected area, else the shared Worker secret. */
export async function zentraKey(env: PaEnv): Promise<string | undefined> {
  const s = await saved(env);
  return s ? unseal(env, `${env.pa}:zentra`, s) : env.ZENTRA_API_KEY;
}
const base = (env: Env) => env.ZENTRA_BASE_URL || 'https://api.zentracloud.io/v5';

export function checkKey(v: unknown) {
  const k = typeof v === 'string' ? v.trim() : '';
  if (!/^[\x21-\x7e]{16,300}$/.test(k)) throw new Bad('This does not look like a ZENTRA Cloud API key. Copy it again, without spaces.');
  return k;
}
export const saveKey = async (env: PaEnv, k: string) => env.DB.prepare("INSERT INTO area_settings VALUES ('zentra_key',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(await seal(env, `${env.pa}:zentra`, k));
/** Asks ZENTRA for the last day of one logger, to see whether the key and the serial are right. */
export async function tryLogger(env: Env, key: string, id: string) {
  try {
    const page = await fetchRecent(base(env), key, id, Math.floor(Date.now() / 1000), 86400), { rows, unknown } = toRows(page);
    return { sensors: [...new Set([...(page.values ?? []), ...(page.sensor_errors ?? [])].map((v) => v.sensor_name).filter(Boolean))], readings: rows.length, last: rows.at(-1)?.[0] ?? null, unknown };
  } catch (e) { const m = (e as Error).message; throw new Bad(/rate limit/.test(m) ? 'ZENTRA asked for a short pause. Wait one minute, then try again.' : m); }
}
/** /api/zentra : the connection of one protected area. The key itself is never sent back. */
export async function zentraRoute(req: Request, env: PaEnv, action: string | undefined, run: (id: string, job: { check: boolean; sync: boolean }) => Promise<void>): Promise<unknown> {
  const m = req.method;
  if (m === 'GET') { const s = await saved(env); return { key: s ? 'own' : env.ZENTRA_API_KEY ? 'shared' : null, hint: s ? hintOf(s) : null }; }
  if (m === 'DELETE') { await env.DB.prepare("DELETE FROM area_settings WHERE key='zentra_key'").run(); return { ok: true }; }
  const b = await req.json<{ key?: unknown; station?: unknown; more?: unknown }>();
  if (m === 'PUT') { await (await saveKey(env, checkKey(b.key))).run(); return { ok: true }; }
  const id = String(b.station ?? '');
  if (!(await env.DB.prepare('SELECT 1 FROM stations WHERE id=?').bind(id).first())) throw new Bad('Unknown station.');
  if (action === 'stop') { await stopSync(env.DB, id); return { ok: true }; }
  const key = await zentraKey(env);
  if (!key) throw new Bad('Save the ZENTRA API key first.');
  // Pressing Sync now goes on after a stop. The following requests of the same press do not: someone may have stopped it meanwhile.
  if (action === 'sync') { if (!b.more) await goOn(env.DB, id); else { const s = await env.DB.prepare('SELECT behind, (SELECT MAX(ts) FROM readings WHERE station_id=stations.id) last FROM stations WHERE id=?').bind(id).first<{ behind: number; last: number | null }>(); if (s?.behind === 2) return { ok: true, behind: 2, last: s.last }; } }
  try {
    if (action === 'sync' || action === 'check') { await run(id, { check: action === 'check', sync: action === 'sync' }); const s = await env.DB.prepare(`SELECT last_${action}_error e, behind, (SELECT MAX(ts) FROM readings WHERE station_id=stations.id) last FROM stations WHERE id=?`).bind(id).first<{ e: string | null; behind: number; last: number | null }>(); if (s?.e) throw new Bad(s.e); return { ok: true, behind: s?.behind ?? 0, last: s?.last ?? null }; }
    if (action !== 'test') return undefined;
    return await tryLogger(env, key, id);
  } catch (e) { throw e instanceof Bad ? e : new Bad((e as Error).message); }
}
