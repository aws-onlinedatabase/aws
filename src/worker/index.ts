import type { Env } from './env.ts';
import { authRoute, cleanUp, currentUser, users, type User } from './auth.ts';
import { Bad } from './errors.ts';
import { can } from '../shared/roles.ts';
import { daily, dayStart, saveRows } from './db.ts';
import { KEYS } from '../shared/params.ts';
import { runAll, send, type Station } from './monitor.ts';

const TABLES: Record<string, string[]> = {
  stations: ['id', 'name', 'protected_area', 'office', 'location', 'lat', 'lon', 'elevation_m', 'installed_on', 'background', 'subscription_ends', 'limits', 'auto_sync'],
  instruments: ['station_id', 'name', 'purpose', 'location', 'installed_on', 'status'],
  events: ['station_id', 'kind', 'name', 'description', 'date_from', 'date_to', 'location', 'affected', 'cost', 'organizer', 'status'],
  data_requests: ['station_id', 'date', 'requester', 'data', 'purpose'],
  contacts: ['station_id', 'name', 'channel', 'address', 'critical_only'],
};
const isDay = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

async function api(req: Request, env: Env, url: URL, me: User): Promise<unknown> {
  const [, , a, id, sub] = url.pathname.split('/').map(decodeURIComponent);
  const m = req.method, q = url.searchParams, db = env.DB;
  if (!can(me.role, m, a, sub)) throw new Bad('Your account cannot do this. Ask an administrator.', 403);
  if (a === 'users') return users(req, env, me, id);

  if (a === 'overview') {
    const [st, al] = await db.batch<Record<string, unknown>>([
      db.prepare('SELECT s.*, r.* , s.id id FROM stations s LEFT JOIN readings r ON r.station_id=s.id AND r.ts=(SELECT MAX(ts) FROM readings WHERE station_id=s.id) ORDER BY s.name'),
      db.prepare('SELECT * FROM alerts WHERE resolved_at IS NULL ORDER BY severity, opened_at DESC'),
    ]);
    return { stations: st.results, alerts: al.results, configured: { zentra: !!env.ZENTRA_API_KEY, telegram: !!env.TELEGRAM_BOT_TOKEN, email: !!(env.RESEND_API_KEY && env.ALERT_EMAIL_FROM) } };
  }
  if (a === 'alerts' && m === 'GET') return (await db.prepare('SELECT * FROM alerts ORDER BY opened_at DESC LIMIT 200').all()).results;
  if (a === 'stations' && sub === 'daily') {
    const from = q.get('from'), to = q.get('to');
    if (!isDay(from) || !isDay(to)) throw new Bad('from and to must be dates.');
    return daily(db, id, from, to);
  }
  if (a === 'stations' && sub === 'readings' && m === 'GET') {
    const from = q.get('from'), to = q.get('to');
    if (!isDay(from) || !isDay(to)) throw new Bad('from and to must be dates.');
    return (await db.prepare('SELECT * FROM readings WHERE station_id=?1 AND ts>=?2 AND ts<?3 ORDER BY ts LIMIT 3000').bind(id, dayStart(from), dayStart(to) + 86400).all()).results;
  }
  if (a === 'stations' && sub === 'readings' && m === 'POST') {
    const rows = await req.json<unknown>();
    if (!Array.isArray(rows) || rows.length > 2000 || !rows.every((r) => Array.isArray(r) && r.length === KEYS.length + 1 && Number.isInteger(r[0]) && r.every((v: unknown) => v === null || typeof v === 'number'))) throw new Bad('Rows are not in the expected layout.');
    if (!(await db.prepare('SELECT 1 FROM stations WHERE id=?').bind(id).first())) throw new Bad('Unknown station.');
    await saveRows(db, id, rows as (number | null)[][]);
    return { saved: rows.length };
  }
  if (a === 'report-texts') {
    if (m === 'GET') return (await db.prepare('SELECT section, body FROM report_texts WHERE station_id=? AND period=?').bind(q.get('station'), q.get('period')).all()).results;
    const b = await req.json<Record<string, string>>();
    if (![b.station, b.period, b.section].every((x) => typeof x === 'string' && x) || (b.body && (typeof b.body !== 'string' || b.body.length > 1_500_000))) throw new Bad('The text or image is missing or too large.');
    if (!b.body) await db.prepare('DELETE FROM report_texts WHERE station_id=? AND period=? AND section=?').bind(b.station, b.period, b.section).run();
    else await db.prepare('INSERT INTO report_texts VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET body=excluded.body').bind(b.station, b.period, b.section, b.body).run();
    return { ok: true };
  }
  if (a === 'test-contact' && m === 'POST') {
    const c = await db.prepare('SELECT channel, address FROM contacts WHERE id=?').bind(id).first<{ channel: string; address: string }>();
    if (!c) throw new Bad('Unknown contact.');
    try { await send(env, c, 'AWS Monitor test', 'Alerts for your weather station will arrive here.'); } catch (e) { throw new Bad((e as Error).message); }
    return { ok: true };
  }
  const cols = TABLES[a];
  if (cols) {
    if (m === 'GET') {
      const s = q.get('station');
      return (await (s ? db.prepare(`SELECT * FROM ${a} WHERE station_id=? ORDER BY id`).bind(s) : db.prepare(`SELECT * FROM ${a} ORDER BY id`)).all()).results;
    }
    if (m === 'DELETE') {
      if (a === 'stations') throw new Bad('Stations hold data and cannot be deleted here.');
      await db.prepare(`DELETE FROM ${a} WHERE id=?`).bind(id).run();
      return { ok: true };
    }
    const b = await req.json<Record<string, unknown>>();
    if (typeof b.limits === 'string') try { JSON.parse(b.limits); } catch { throw new Bad('Limits must be valid JSON.'); }
    const use = cols.filter((c) => c in b && !(m === 'PUT' && c === 'id'));
    const val = use.map((c) => (b[c] === '' || b[c] === undefined ? null : b[c]));
    if (!use.length) throw new Bad('Nothing to save.');
    try {
      if (m === 'POST') await db.prepare(`INSERT INTO ${a} (${use.join(',')}) VALUES (${use.map(() => '?').join(',')})`).bind(...val).run();
      else await db.prepare(`UPDATE ${a} SET ${use.map((c) => `${c}=?`).join(',')} WHERE id=?`).bind(...val, id).run();
    } catch (e) { if (/constraint/i.test(String(e))) throw new Bad('A required field is empty, or this ID already exists.'); throw e; }
    return { ok: true };
  }
  return undefined;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      // Browsers cannot send this content type cross-site without a preflight, which is never allowed here.
      if (!['GET', 'DELETE'].includes(req.method) && !req.headers.get('Content-Type')?.startsWith('application/json')) throw new Bad('Send JSON.');
      if (url.pathname.startsWith('/api/auth/')) return await authRoute(req, env, url.pathname.slice(10));
      const me = await currentUser(req, env);
      if (!me) throw new Bad('Please sign in.', 401);
      if (me.must_change) throw new Bad('Set a new password first.', 403);
      const out = await api(req, env, url, me);
      return out === undefined ? Response.json({ error: 'Not found' }, { status: 404 }) : Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) {
      if (e instanceof Bad) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: 'Something went wrong on the server.' }, { status: 500 });
    }
  },
  async scheduled(_c, env, ctx) { ctx.waitUntil(Promise.all([runAll(env), cleanUp(env)])); },
} satisfies ExportedHandler<Env>;
export type { Station };
