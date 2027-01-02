import { inPa, paCodes, paDb, type Env } from './env.ts';
import { authRoute, cleanUp, currentUser, users, type User } from './auth.ts';
import { Bad } from './errors.ts';
import { adminRoute, backupRoute, binRoute, emptyBins, nameOf, toBin } from './admin.ts';
import { log, logError, logRoute, pruneLogs, type Note } from './audit.ts';
import { late } from '../shared/rules.ts';
import { isLimit, usageRoute, usageTick, usageWarn, writesUsedUp } from './usage.ts';
import { mailRoute } from './mail.ts';
import { pushRoute } from './push.ts';
import { aiRoute, aiSettings } from './ai.ts';
import { videoEdit, videoFile } from './video.ts';
import { driveRoute } from './photos.ts';
import { careRoute, gaugeCleaned, remind, reportState, ring } from './care.ts';
import { checksRoute } from './checks.ts';
import { zentraRoute } from './zentra-settings.ts';
import { allow, can, STATION_FIELDS, seesAll } from '../shared/roles.ts';
import { addInstruments, complete, daily, dayOf, dayStart, gaps, readingPage, saveRows, week, hours } from './db.ts';
import { CHECK_EVERY, KEYS, SYNC_AT, SYNC_EVERY } from '../shared/params.ts';
import { notifyTeam, runAll, caughtUp, runNow, send, type Station } from './monitor.ts';

const TABLES: Record<string, string[]> = {
  stations: ['id', 'name', 'office', 'location', 'lat', 'lon', 'elevation_m', 'installed_on', 'background', 'subscription_ends', 'limits', 'auto_sync', 'sync_every', 'sync_at', 'auto_check', 'check_every'],
  instruments: ['station_id', 'name', 'purpose', 'location', 'installed_on', 'status'],
  events: ['station_id', 'kind', 'name', 'description', 'date_from', 'date_to', 'location', 'affected', 'cost', 'organizer', 'status'],
  data_requests: ['station_id', 'date', 'requester', 'data', 'purpose'],
  contacts: ['station_id', 'name', 'channel', 'address', 'critical_only'],
};
const isDay = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

async function api(req: Request, env: Env, url: URL, me: User, note: Note): Promise<unknown> {
  const [, , a, id, sub] = url.pathname.split('/').map(decodeURIComponent);
  const m = req.method, q = url.searchParams;
  if (!can(me, m, a, sub)) throw new Bad('Your account cannot do this. Ask an administrator to allow it in Role Manager.', 403);
  if (a === 'users') return users(req, env, me, id, note, sub);
  if (['site', 'roles', 'storage', 'area-name', 'zentra-add'].includes(a)) return adminRoute(req, env, a, id, note);
  if (a === 'video') return videoEdit(req, env, id, note);
  if (a === 'mail') return mailRoute(req, env, note);
  if (a === 'ai-settings') return aiSettings(req, env, id, note);
  if (a === 'drive') return driveRoute(req, env, id, note);
  if (a === 'push') return pushRoute(req, env, me, id);
  if (a === 'usage') return usageRoute(req, env, q, note);
  if (a === 'activity') return logRoute(req, env, q, note);

  if (a === 'overview') {
    // Administrators, and Chiefs of all areas, see every protected area. Everyone else sees only their own.
    const all = (await env.DB.prepare('SELECT code, name, short FROM protected_areas ORDER BY name').all<{ code: string; name: string; short: string | null }>()).results;
    const areas = all.filter((p) => (seesAll(me) || p.code === me.pa) && paDb(env, p.code));
    const got = await Promise.all(areas.map(async (p) => { const db = paDb(env, p.code)!; const [st, al, k] = await db.batch<Record<string, unknown>>([
      db.prepare('SELECT s.*, r.* , s.id id, (SELECT MIN(ts) FROM readings WHERE station_id=s.id) first_ts, (SELECT json_array(SUM(n),SUM(n_atmos),SUM(n_ecrn),SUM(n_teros)) FROM days WHERE station_id=s.id AND day>=?) month_got FROM stations s LEFT JOIN readings r ON r.station_id=s.id AND r.ts=(SELECT MAX(ts) FROM readings WHERE station_id=s.id) ORDER BY s.name').bind(`${dayOf(Date.now() / 1000).slice(0, 7)}-01`),
      db.prepare('SELECT * FROM alerts WHERE resolved_at IS NULL ORDER BY severity, opened_at DESC'),
      db.prepare("SELECT 1 FROM area_settings WHERE key='zentra_key'"),
    ]); const mark = (r: Record<string, unknown>) => ({ ...r, pa: p.code }); return { area: { ...p, zentra: k.results.length > 0 || !!env.ZENTRA_API_KEY }, st: st.results.map(mark), al: al.results.map(mark) }; }));
    // Without writes no check can be saved: the stations are not offline, the checks are paused.
    const t = Date.now() / 1000, paused = got.some((g) => g.st.some((s) => late(s as Parameters<typeof late>[0], t))) && (await writesUsedUp(env));
    return { spare: me.role === 'admin' ? paCodes(env).filter((c) => !all.some((p) => p.code === c)).length : 0, usage: me.role === 'admin' ? await usageWarn(env) : [], areas: got.map((g) => g.area), stations: got.flatMap((g) => g.st.map((s) => (paused && (s as any).auto_check ? { ...s, paused } : s))), alerts: got.flatMap((g) => g.al), configured: { telegram: !!env.TELEGRAM_BOT_TOKEN, email: !!(env.RESEND_API_KEY && env.ALERT_EMAIL_FROM) } };
  }
  // Everything below works inside the database of one protected area.
  const asked = q.get('pa'), all = seesAll(me), code = all ? asked : me.pa;
  if (!code) throw new Bad(all ? 'Choose a protected area first.' : 'Your account has no protected area yet. Ask an administrator.', all ? 400 : 403);
  if (asked && asked !== code) throw new Bad('Your account cannot open another protected area.', 403);
  const area = inPa(env, code), pa = area && (await env.DB.prepare('SELECT name FROM protected_areas WHERE code=?').bind(code).first<{ name: string }>());
  if (!area || !pa) throw new Bad('Unknown protected area.', 404);
  const db = area.DB, by = me.name || me.username;
  note.pa = code;
  if (a === 'ai') return aiRoute(req, area, env, id, q, by, note);
  if (a === 'care') return careRoute(req, area, id, sub, q, by, note);
  if (a === 'report-state') return reportState(req, area, id, q, by, note);
  if (a === 'bin') return binRoute(req, area, id, note);
  if (a === 'backup') return backupRoute(req, area, q, by, note);
  if (a === 'zentra') {
    note.action = m === 'PUT' ? 'zentra_key' : m === 'DELETE' ? 'zentra_key_delete' : undefined;
    return zentraRoute(req, area, id, async (st, job) => { await runNow(area, Math.floor(Date.now() / 1000), st, job); note.action = 'sync'; note.record = st; });
  }
  if (a === 'area') {
    if (m === 'GET') return Object.fromEntries((await db.prepare("SELECT key, value FROM area_settings WHERE key IN ('base','boundary','line')").all<{ key: string; value: string }>()).results.map((r) => [r.key, r.value]));
    const b = await req.json<Record<string, unknown>>(), put = Object.entries(b).filter(([k, v]) => ['base', 'boundary', 'line'].includes(k) && typeof v === 'string') as [string, string][];
    if (!put.length) throw new Bad('Nothing to save.');
    for (const [k, v] of put) if (v && (v.length > 900_000 || (k === 'base' ? !['satellite', 'street'].includes(v) : k === 'line' ? !/^#[0-9a-f]{6}$/i.test(v) : !/^\{"type":"FeatureCollection"/.test(v)))) throw new Bad(v.length > 900_000 ? 'The boundary has too many points. Simplify it and try again.' : 'The map setting is not valid.');
    await db.batch(put.map(([k, v]) => (v ? db.prepare('INSERT INTO area_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(k, v) : db.prepare('DELETE FROM area_settings WHERE key=?').bind(k))));
    note.action = 'map'; note.detail = put.map(([k, v]) => (k === 'base' ? `${v} background` : k === 'line' ? 'boundary color' : v ? 'boundary uploaded' : 'boundary removed')).join(', ');
    return { ok: true };
  }
  if (a === 'alerts' && m === 'GET') return (await db.prepare('SELECT * FROM alerts ORDER BY opened_at DESC LIMIT 200').all()).results;
  if (a === 'stations' && sub === 'daily') {
    const from = q.get('from'), to = q.get('to');
    if (!isDay(from) || !isDay(to)) throw new Bad('from and to must be dates.');
    return daily(db, id, from, to);
  }
  if (a === 'stations' && sub === 'checks') return checksRoute(req, db, id!, by, note);
  if (a === 'stations' && sub === 'hours' && m === 'GET') return hours(db, id!, Math.floor(Number(q.get('at'))) || 0);
  if (a === 'stations' && sub === 'week' && m === 'GET') {
    const from = q.get('from');
    if (!isDay(from)) throw new Bad('from must be a date.');
    return week(db, id, from);
  }
  if (a === 'stations' && sub === 'complete' && m === 'GET') return complete(db, id!);
  if (a === 'stations' && sub === 'gaps' && m === 'GET') {
    const month = q.get('month') ?? '';
    if (!isDay(`${month}-01`)) throw new Bad('The month is not valid.');
    return gaps(db, id!, month);
  }
  if (a === 'stations' && sub === 'table' && m === 'GET') {
    const num = (k: string, lo: number, hi: number) => { const v = q.get(k); if (!v) return undefined; const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new Bad('The filter is not valid.'); return n; };
    const day = q.get('day'); if (day && !isDay(day)) throw new Bad('The date is not valid.');
    return readingPage(db, id, { year: num('year', 2000, 2100), quarter: num('quarter', 1, 4), month: num('month', 1, 12), day: day || undefined }, { page: num('page', 0, 1e6) ?? 0, size: num('size', 1, 2000) ?? 200, asc: q.get('dir') === 'asc' });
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
    await saveRows(db, id, rows as (number | null)[][]); await caughtUp(db, id, Math.floor(Date.now() / 1000));
    Object.assign(note, { action: 'import', record: id, n: rows.length });
    return { saved: rows.length };
  }
  if (a === 'stations' && m === 'POST' && (sub === 'notify' || sub === 'gauge-cleaned')) {
    const s = await db.prepare('SELECT * FROM stations WHERE id=?').bind(id).first<Station>();
    if (!s) throw new Bad('Unknown station.');
    note.action = sub === 'notify' ? 'notify' : 'gauge'; note.record = id; note.detail = s.name;
    if (sub === 'notify') return notifyTeam(area, s);
    await gaugeCleaned(db, s.id, by);
    return { ok: true };
  }
  if (a === 'report-texts') {
    if (m === 'GET') return (await db.prepare(`SELECT section, body FROM report_texts WHERE station_id=? AND period=?${q.has('section') ? ' AND section=?' : ''}`).bind(q.get('station'), q.get('period'), ...(q.has('section') ? [q.get('section')] : [])).all()).results;
    const b = await req.json<Record<string, string>>();
    if (![b.station, b.period, b.section].every((x) => typeof x === 'string' && x) || (b.body && (typeof b.body !== 'string' || b.body.length > 1_500_000))) throw new Bad('The text or image is missing or too large.');
    const at = [b.station, b.period, b.section], ai = [b.station, b.period, `report ${b.section}`];
    // The automatic text again: an approved AI text of this part is then no longer in the report.
    if (!b.body) await db.batch([db.prepare('DELETE FROM report_texts WHERE station_id=? AND period=? AND section=?').bind(...at), db.prepare('DELETE FROM ai_texts WHERE station_id=? AND period=? AND section=? AND approved_at IS NOT NULL').bind(...ai)]);
    else await db.batch([db.prepare('INSERT INTO report_texts VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET body=excluded.body').bind(...at, b.body), ...(b.approve ? [db.prepare('UPDATE ai_texts SET body=?, approved_by=?, approved_at=? WHERE station_id=? AND period=? AND section=?').bind(b.body, by, Math.floor(Date.now() / 1000), ...ai)] : [])]);
    Object.assign(note, { action: b.approve ? 'ai_approve' : 'report', record: `${b.station} ${b.period}` });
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
      if (a === 'stations') {
        // Only a station added by mistake can go: one that holds nothing yet.
        const n = await db.prepare('SELECT (SELECT COUNT(*) FROM (SELECT 1 FROM readings WHERE station_id=?1 LIMIT 1)) + (SELECT COUNT(*) FROM events WHERE station_id=?1) + (SELECT COUNT(*) FROM data_requests WHERE station_id=?1) + (SELECT COUNT(*) FROM report_texts WHERE station_id=?1) + (SELECT COUNT(*) FROM care_visits WHERE station_id=?1) n').bind(id).first<{ n: number }>();
        if (n!.n) throw new Bad('This station already holds readings, records or report texts, so it cannot be removed.');
        await db.batch(['instruments', 'alerts', 'contacts', 'ai_texts', 'care_tasks', 'care_photos', 'checks'].map((t) => db.prepare(`DELETE FROM ${t} WHERE station_id=?`).bind(id)).concat(db.prepare('DELETE FROM stations WHERE id=?').bind(id)));
        note.action = 'station_delete'; note.record = id;
        return { ok: true };
      }
      const gone = await toBin(area, a, id, by);
      if (gone) Object.assign(note, { action: 'delete', tbl: a, record: id, detail: nameOf(gone) });
      return { ok: true };
    }
    const b = await req.json<Record<string, unknown>>();
    if (typeof b.limits === 'string') try { JSON.parse(b.limits); } catch { throw new Bad('Limits must be valid JSON.'); }
    const use = cols.filter((c) => c in b && !(m === 'PUT' && c === 'id'));
    if (a === 'stations' && m === 'PUT' && !use.every((c) => allow(me, ...(STATION_FIELDS[c] ?? [])))) throw new Bad('Your account cannot change this part of the station.', 403);
    const val = use.map((c) => (b[c] === '' || b[c] === undefined ? null : b[c]));
    if (!use.length) throw new Bad('Nothing to save.');
    if (a === 'stations') for (const [k, ok] of [['check_every', CHECK_EVERY], ['sync_every', SYNC_EVERY], ['sync_at', SYNC_AT]] as const) if (k in b && !ok.some(([n]) => n === b[k])) throw new Bad('Choose one of the listed times.');
    if (a !== 'stations' && b.station_id && !(await db.prepare('SELECT 1 FROM stations WHERE id=?').bind(b.station_id).first())) throw new Bad('Unknown station.');
    try {
      if (m === 'POST' && a === 'stations') {
        if (!/^z6-\d{3,8}$/.test(String(b.id))) throw new Bad('The logger serial looks like z6-29571.');
        await db.batch([db.prepare(`INSERT INTO stations (${use.join(',')}, protected_area) VALUES (${use.map(() => '?').join(',')}, ?)`).bind(...val, pa.name), addInstruments(db, String(b.id), b.instruments)]);
      } else if (m === 'POST') await db.prepare(`INSERT INTO ${a} (${use.join(',')}) VALUES (${use.map(() => '?').join(',')})`).bind(...val).run();
      else await db.prepare(`UPDATE ${a} SET ${use.map((c) => `${c}=?`).join(',')} WHERE id=?`).bind(...val, id).run();
    } catch (e) { if (/constraint/i.test(String(e))) throw new Bad('A required field is empty, or this ID already exists.'); throw e; }
    if (a === 'stations') Object.assign(note, { action: m === 'POST' ? 'station_create' : 'station_update', record: m === 'POST' ? String(b.id) : id, detail: nameOf(b) });
    else Object.assign(note, { action: m === 'POST' ? 'create' : 'update', tbl: a, record: id, detail: nameOf(b) });
    return { ok: true };
  }
  return undefined;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      if (url.pathname.startsWith('/api/video/') && ['GET', 'HEAD'].includes(req.method)) return await videoFile(req, env, url.pathname.slice(11));
      // Browsers cannot send this content type cross-site without a preflight, which is never allowed here.
      if (!['GET', 'DELETE'].includes(req.method) && !(req.headers.get('Content-Type')?.startsWith('application/json') || (/^\/api\/care\/\d+\/photo$/.test(url.pathname) && req.headers.get('Content-Type') === 'image/jpeg'))) throw new Bad('Send JSON.');
      if (url.pathname.startsWith('/api/auth/')) return await authRoute(req, env, url.pathname.slice(10), ctx);
      const me = await currentUser(req, env);
      if (!me) throw new Bad('Please sign in.', 401);
      if (me.must_change) throw new Bad('Set a new password first.', 403);
      const note: Note = {}, out = await api(req, env, url, me, note);
      await log(env, { who: me.name || me.username, ...note });
      if (out instanceof Response) return out;
      return out === undefined ? Response.json({ error: 'Not found' }, { status: 404 }) : Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) {
      if (e instanceof Bad) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      if (/D1_ERROR/.test(String(e)) && isLimit(e)) return Response.json({ error: 'The free daily limit of the database is used up. It starts again at 8:00 AM, Philippine time. Saved data is safe.' }, { status: 503 });
      await logError(env, req.method, url.pathname, e);
      return Response.json({ error: 'Something went wrong on the server.' }, { status: 500 });
    }
  },
  async scheduled(c, env, ctx) {
    const at = new Date(c.scheduledTime), min = at.getUTCMinutes();
    // Cleaning reads whole tables, so it is done once a day, at 1:05 AM Philippine time. The usage is checked once an hour, and the report reminder goes out at 7:05 AM. The maintenance alarm is looked at each time.
    ctx.waitUntil(ring(env).catch((e) => console.error('ring', String(e))));
    ctx.waitUntil(at.getUTCHours() === 17 && min === 5 ? Promise.all([cleanUp(env), emptyBins(env), pruneLogs(env)]) : at.getUTCHours() === 23 && min === 5 ? remind(env) : min === 35 ? usageTick(env).catch((e) => console.error('usage', String(e))) : runAll(env));
  },
} satisfies ExportedHandler<Env>;
export type { Station };
