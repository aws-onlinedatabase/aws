import { TABLE_NAMES } from '../shared/audit.ts';
import { hintOf, seal, unseal } from './secrets.ts';
import type { Env } from './env.ts';
import { Bad } from './errors.ts';
import type { Note } from './audit.ts';

/** The free limits of one day. They count every Worker and database of the Cloudflare account, and restart at 00:00 UTC. */
export const FREE = { requests: 100_000, rowsRead: 5_000_000, rowsWritten: 100_000, cpuMs: 10 };
export interface Day { requests: number; stopped: number; cpu50: number; cpu99: number; rowsRead: number; rowsWritten: number }
export interface Usage { connected: true; today: string; free: typeof FREE; checked: number; days: Record<string, Day>; scripts: Record<string, number>; top: { error?: string; rows: { what: string; q: string; runs: number; read: number }[] } }
const ymd = (d: Date) => d.toISOString().slice(0, 10), num = (x: unknown) => Number(x) || 0;

async function graphql(env: Env, token: string, body: string): Promise<any> {
  const r = await fetch(env.CF_API_URL || 'https://api.cloudflare.com/client/v4/graphql', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: `{ viewer { accounts(filter: { accountTag: "${env.CF_ACCOUNT_ID}" }) { ${body} } } }` }), signal: AbortSignal.timeout(20000) });
  const j = await r.json<any>().catch(() => null), msg = (j?.errors ?? []).map((e: any) => e.message).join('; ');
  if (!r.ok || msg) throw new Bad(/auth|permission|access/i.test(msg) || r.status === 401 || r.status === 403 ? 'Cloudflare did not accept the token. It needs Account Analytics: Read on this account.' : `Cloudflare answered: ${msg.slice(0, 200) || r.status}`);
  const a = j?.data?.viewer?.accounts?.[0];
  if (!a) throw new Bad('Cloudflare returned nothing for this account. Check that the token belongs to the account that runs this system.');
  return a;
}
const whatOf = (q: string) => [...new Set([...q.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+"?([a-z_][a-z0-9_]*)/gi)].map((m) => m[1].toLowerCase()).filter((t) => !/^(json_each|pragma_table_info|sqlite_master|select)$/.test(t)).map((t) => TABLE_NAMES[t] ?? t))].join(', ') || 'Other';

export async function readUsage(env: Env, token: string): Promise<Usage> {
  const now = new Date(), today = ymd(now), days: Record<string, Day> = {};
  for (let i = 0; i < 7; i++) days[ymd(new Date(now.getTime() - i * 864e5))] = { requests: 0, stopped: 0, cpu50: 0, cpu99: 0, rowsRead: 0, rowsWritten: 0 };
  const start = Object.keys(days).at(-1), scripts: Record<string, number> = {};
  const [a, top] = await Promise.all([
    graphql(env, token, `d: d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: "${start}", date_leq: "${today}" }) { sum { rowsRead rowsWritten } dimensions { date } }
      w: workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: "${start}T00:00:00Z", datetime_leq: "${now.toISOString().slice(0, 19)}Z" }) { sum { requests errors } quantiles { cpuTimeP50 cpuTimeP99 } dimensions { date scriptName } }`),
    graphql(env, token, `q: d1QueriesAdaptiveGroups(limit: 15, filter: { date_geq: "${today}", date_leq: "${today}" }, orderBy: [sum_rowsRead_DESC]) { count sum { rowsRead } dimensions { query } }`).then((x) => ({ rows: (x.q ?? []) as any[], error: undefined }), (e: Error) => ({ rows: [] as any[], error: e.message })),
  ]);
  for (const r of a.d ?? []) { const x = days[r.dimensions.date]; if (x) { x.rowsRead += num(r.sum.rowsRead); x.rowsWritten += num(r.sum.rowsWritten); } }
  for (const r of a.w ?? []) {
    const x = days[r.dimensions.date], s = r.dimensions.scriptName;
    if (!x) continue;
    x.requests += num(r.sum.requests); x.stopped += num(r.sum.errors);
    // Cloudflare gives microseconds, per Worker. The day shows the slowest Worker.
    x.cpu50 = Math.max(x.cpu50, num(r.quantiles?.cpuTimeP50) / 1000); x.cpu99 = Math.max(x.cpu99, num(r.quantiles?.cpuTimeP99) / 1000);
    if (s && r.dimensions.date === today) scripts[s] = (scripts[s] ?? 0) + num(r.sum.requests);
  }
  return { connected: true, today, free: FREE, checked: Math.floor(now.getTime() / 1000), days, scripts, top: { error: top.error, rows: top.rows.map((r) => { const q = String(r.dimensions?.query ?? '').replace(/\s+/g, ' ').trim(); return { what: whatOf(q), q: q.slice(0, 300), runs: num(r.count), read: num(r.sum?.rowsRead) }; }).filter((r) => r.read > 0).sort((x, y) => y.read - x.read) } };
}
export interface Warn { what: string; share: number; used: number; of: number }
/** Limits that are 80% used or more. */
export function warnings(u: Usage): Warn[] {
  const t = u.days[u.today];
  return ([['Requests', t.requests, FREE.requests], ['Database rows read', t.rowsRead, FREE.rowsRead], ['Database rows written', t.rowsWritten, FREE.rowsWritten]] as const).map(([what, used, of]) => ({ what, used, of, share: Math.floor((used / of) * 100) })).filter((w) => w.share >= 80);
}
const setting = async (env: Env, k: string) => (await env.DB.prepare('SELECT value FROM site_settings WHERE key=?').bind(k).first<{ value: string }>())?.value;
const put = (env: Env, k: string, v: string) => env.DB.prepare('INSERT INTO site_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value WHERE value<>excluded.value').bind(k, v).run();
/** Every hour: remember what is close to a limit, for the notice that administrators see. */
export async function usageTick(env: Env) {
  const s = await setting(env, 'cf_token');
  if (s) { const u = await readUsage(env, await unseal(env, 'usage', s)); await put(env, 'usage_warn', JSON.stringify({ day: u.today, warn: warnings(u) })); }
}
export async function usageWarn(env: Env): Promise<Warn[]> {
  const v = JSON.parse((await setting(env, 'usage_warn')) ?? 'null') as { day: string; warn: Warn[] } | null;
  return v?.day === ymd(new Date()) ? v.warn : [];
}

/** Cloudflare's own words when the free writes of a day are used up. */
export const isLimit = (e: unknown) => /(daily|exceeded).*(limit|quota)|(limit|quota).*exceeded/i.test(String(e)) && !/storage/i.test(String(e));
let asked: { day: string; at: number; full: boolean } | null = null;
/** Are the free writes of today used up? Asked only when checks are late, at most every 5 minutes, or once for the day after a yes. */
export async function writesUsedUp(env: Env): Promise<boolean> {
  const day = ymd(new Date());
  if (asked?.day === day && (asked.full || Date.now() - asked.at < 3e5)) return asked.full;
  let full = false;
  try { await env.DB.prepare("INSERT INTO site_settings VALUES ('write_test',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(String(Date.now())).run(); } catch (e) { full = isLimit(e); }
  // Cloudflare lets a few writes through after the limit, so its own count is asked too when a token is saved.
  if (!full) try { const s = await setting(env, 'cf_token'); if (s) full = (await readUsage(env, await unseal(env, 'usage', s))).days[day].rowsWritten >= FREE.rowsWritten; } catch (e) { console.error('usage', String(e)); }
  asked = { day, at: Date.now(), full }; return full;
}
/** Tests only. */
export const forgetAsked = () => { asked = null; };
let kept: { at: number; key: string; u: Usage } | null = null;
export async function usageRoute(req: Request, env: Env, q: URLSearchParams, note: Note): Promise<unknown> {
  if (req.method === 'DELETE') { kept = null; note.action = 'settings'; note.detail = 'Cloudflare usage token removed'; await env.DB.prepare("DELETE FROM site_settings WHERE key IN ('cf_token','usage_warn')").run(); return { ok: true }; }
  if (req.method === 'PUT') {
    const t = String((await req.json<{ token?: unknown }>()).token ?? '').trim();
    if (!/^[\x21-\x7e]{20,200}$/.test(t)) throw new Bad('This does not look like a Cloudflare API token.');
    await readUsage(env, t); // refuses a token that does not work
    await put(env, 'cf_token', await seal(env, 'usage', t));
    note.action = 'settings'; note.detail = 'Cloudflare usage token'; kept = null;
    return { ok: true };
  }
  const now = new Date(), start = ymd(new Date(now.getTime() - 6 * 864e5));
  const [s, errs] = await Promise.all([setting(env, 'cf_token'), env.DB.prepare('SELECT * FROM server_errors WHERE day>=? ORDER BY last DESC').bind(start).all<{ day: string; method: string; path: string; n: number; last: number; msg: string }>()]);
  const own = { errors: errs.results, today: ymd(now), start };
  if (!s) return { connected: false, ...own };
  // Cloudflare's count changes slowly, so it is asked again only after five minutes or with Refresh.
  if (!kept || kept.key !== s || q.has('fresh') || Date.now() - kept.at > 3e5) { const u = await readUsage(env, await unseal(env, 'usage', s)); kept = { at: Date.now(), key: s, u }; await put(env, 'usage_warn', JSON.stringify({ day: u.today, warn: warnings(u) })); }
  return { ...kept.u, ...own, today: kept.u.today, hint: hintOf(s) };
}
