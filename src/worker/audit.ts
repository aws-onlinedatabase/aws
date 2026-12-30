import { ACTIONS, TABLE_NAMES, type LogRow } from '../shared/audit.ts';
import type { Env } from './env.ts';
import { Bad } from './errors.ts';

/** What a request did. Filled by the route, written once the request has succeeded. */
export interface Note { action?: string; who?: string | null; tbl?: string; record?: string; pa?: string | null; detail?: string | null; /** adds up over the parts of one long job */ n?: number }
const JOINED = ['import', 'backup_restore', 'report', 'login_failed', 'sync'], now = () => Math.floor(Date.now() / 1000);
/** The log must never stop the work itself, so a failure here is only reported. */
export async function log(env: Env, x: Note) {
  if (!x.action) return;
  const same = [x.action, x.who ?? null, x.tbl ?? null, x.record ?? null, x.pa ?? null], n = x.n ?? 1, detail = x.detail?.slice(0, 200) ?? null;
  try {
    // A long import arrives in many parts, and a report is saved again and again: keep one entry for each.
    if (JOINED.includes(x.action) && (await env.DB.prepare('UPDATE audit_log SET n=n+?, at=? WHERE id=(SELECT MAX(id) FROM audit_log) AND action=? AND who IS ? AND tbl IS ? AND record IS ? AND pa IS ? AND at>?').bind(n, now(), ...same, now() - 600).run()).meta.changes) return;
    await env.DB.prepare('INSERT INTO audit_log (action, who, tbl, record, pa, detail, at, n) VALUES (?,?,?,?,?,?,?,?)').bind(...same, detail, now(), n).run();
  } catch (e) { console.error('activity log', String(e)); }
}
export async function logRoute(req: Request, env: Env, q: URLSearchParams, note: Note): Promise<unknown> {
  if (req.method === 'DELETE') {
    if ((await req.json<{ confirm?: string }>().catch(() => null))?.confirm !== 'DELETE') throw new Bad('Type DELETE to confirm.');
    const d = await env.DB.prepare('DELETE FROM audit_log').run();
    Object.assign(note, { action: 'audit_clear', detail: `${d.meta.changes} entries` });
    return { deleted: d.meta.changes };
  }
  if (req.method !== 'GET') return undefined;
  const text = (q.get('q') ?? '').trim().slice(0, 80), size = Math.min(500, Math.max(1, Math.floor(Number(q.get('limit')) || 100))), before = Math.floor(Number(q.get('before')) || 0), where: string[] = [], args: (string | number)[] = [];
  if (before) { where.push('id<?'); args.push(before); }
  if (text) {
    const low = text.toLowerCase(), hit = (o: Record<string, string>) => JSON.stringify(Object.keys(o).filter((k) => o[k].toLowerCase().includes(low))), like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
    const areas = (await env.DB.prepare('SELECT code, name, short FROM protected_areas').all<{ code: string; name: string; short: string | null }>()).results.filter((p) => `${p.name} ${p.short}`.toLowerCase().includes(low)).map((p) => p.code);
    where.push("(who LIKE ? ESCAPE '\\' OR detail LIKE ? ESCAPE '\\' OR record LIKE ? ESCAPE '\\' OR action IN (SELECT value FROM json_each(?)) OR tbl IN (SELECT value FROM json_each(?)) OR pa IN (SELECT value FROM json_each(?)))");
    args.push(like, like, like, hit(ACTIONS), hit(TABLE_NAMES), JSON.stringify(areas));
  }
  const rows = (await env.DB.prepare(`SELECT * FROM audit_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`).bind(...args, size + 1).all<LogRow>()).results;
  return { rows: rows.slice(0, size), more: rows.length > size };
}

/** An error of this system. Numbers in the address become :id, so one page is one row. */
export async function logError(env: Env, method: string, path: string, e: unknown) {
  const p = path.replace(/\/z6-\d+/g, '/:station').replace(/\/\d+(?=\/|$)/g, '/:id').slice(0, 120), t = now();
  await env.DB.prepare('INSERT INTO server_errors (day, method, path, last, msg) VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET n=n+1, last=excluded.last, msg=excluded.msg').bind(new Date(t * 1000).toISOString().slice(0, 10), method, p, t, String((e as Error)?.message ?? e).slice(0, 300)).run().catch((x) => console.error('error log', String(x)));
}
/** Entries older than 12 months and errors older than 30 days go. */
export const pruneLogs = (env: Env) => env.DB.batch([env.DB.prepare('DELETE FROM audit_log WHERE at<?').bind(now() - 366 * 86400), env.DB.prepare('DELETE FROM server_errors WHERE day<?').bind(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10))]);
