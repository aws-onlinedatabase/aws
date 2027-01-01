import { usedCodes, inPa, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import type { Note } from './audit.ts';
import { tellTeam } from './monitor.ts';
import { site } from './admin.ts';
import { TZ_SECONDS } from '../shared/params.ts';
import { driveReady, dropVisit, photoRoute } from './photos.ts';
import { addMonths, dueIn, EVERY, isGauge, USUAL, type Task } from '../shared/care.ts';
import { dueDay, finished, isQuarter, lastQuarter, quarterName, type ReportState } from '../shared/quarter.ts';
import { periodRange } from '../shared/analysis.ts';

const now = () => Math.floor(Date.now() / 1000), dayOf = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).toISOString().slice(0, 10);
const day = (v: unknown, what = 'date') => { const s = String(v ?? ''); if (!/^20\d\d-\d\d-\d\d$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) throw new Bad(`Choose the ${what}.`); return s; };
const title = (v: unknown) => { const s = String(v ?? '').trim(); if (!s || s.length > 120) throw new Bad('Write what to do, in up to 120 letters.'); return s; };
const often = (v: unknown) => { if (!EVERY.some(([n]) => n === v)) throw new Bad('Choose one of the listed times.'); return v as number; };
const station = async (db: D1Database, id: unknown) => { const s = await db.prepare('SELECT id, name FROM stations WHERE id=?').bind(String(id ?? '')).first<{ id: string; name: string }>(); if (!s) throw new Bad('Unknown station.'); return s; };

/** Everything that changes when tasks were done on a day: the visit, the next dates and, for the rain gauge, its warning. */
export async function recordVisit(db: D1Database, st: string, date: string, tasks: Task[], extra: string[], note: string | null, by: string, people: string | null = null) {
  const later = (t: Task) => { const n = addMonths(date, t.months); return n > t.next_on || date >= addMonths(t.next_on, -t.months) ? n : t.next_on; };
  const out = [db.prepare('INSERT INTO care_visits (station_id, date, done, note, by_name, people) VALUES (?,?,?,?,?,?)').bind(st, date, JSON.stringify([...tasks.map((t) => t.name), ...extra]), note, by, people), ...tasks.map((t) => db.prepare('UPDATE care_tasks SET next_on=?, told=NULL WHERE id=?').bind(later(t), t.id))];
  if ([...tasks.map((t) => t.name), ...extra].some(isGauge)) out.push(db.prepare("UPDATE stations SET gauge_cleaned_on=MAX(COALESCE(gauge_cleaned_on,''),?) WHERE id=?").bind(date, st), db.prepare("UPDATE alerts SET resolved_at=? WHERE station_id=? AND rule='rain_gauge' AND resolved_at IS NULL AND date(opened_at+28800,'unixepoch')<=?").bind(now(), st, date));
  return (await db.batch(out))[0].meta.last_row_id;
}
/** "Mark as cleaned" on a problem is a visit too. */
export async function gaugeCleaned(db: D1Database, st: string, by: string) {
  const t = (await db.prepare('SELECT id, name, months, next_on FROM care_tasks WHERE station_id=?').bind(st).all<Task>()).results.filter((x) => isGauge(x.name));
  await recordVisit(db, st, dayOf(now()), t, t.length ? [] : [USUAL[0].name], null, by);
}
export async function careRoute(req: Request, env: PaEnv, id: string | undefined, sub: string | undefined, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  const db = env.DB, m = req.method;
  if (sub === 'photo' && id) return photoRoute(req, env, id, q, by, note);
  if (m === 'GET') {
    const [[t, v, ph], drive] = await Promise.all([db.batch<Record<string, unknown>>([db.prepare('SELECT id, name, months, next_on FROM care_tasks WHERE station_id=? ORDER BY next_on, id').bind(q.get('station')), db.prepare('SELECT id, date, done, note, by_name, people FROM care_visits WHERE station_id=? ORDER BY date DESC, id DESC LIMIT 50').bind(q.get('station')), db.prepare('SELECT uid, visit_id, caption FROM care_photos WHERE station_id=? ORDER BY visit_id, n').bind(q.get('station'))]), driveReady(env.central)]);
    return { tasks: t.results, visits: v.results.map((x) => ({ ...x, done: JSON.parse(String(x.done)), photos: ph.results.filter((p) => p.visit_id === x.id) })), drive };
  }
  if (m === 'DELETE') {
    if (sub === 'visit' && id) await dropVisit(env, id);
    const x = sub === 'visit' ? await db.prepare('DELETE FROM care_visits WHERE id=? RETURNING station_id, date detail').bind(id).first<{ station_id: string; detail: string }>() : await db.prepare('DELETE FROM care_tasks WHERE id=? RETURNING station_id, name detail').bind(id).first<{ station_id: string; detail: string }>();
    if (x) Object.assign(note, { action: sub === 'visit' ? 'visit_delete' : 'care', record: x.station_id, detail: x.detail });
    return { ok: true };
  }
  const b = await req.json<Record<string, unknown>>();
  if (m === 'PUT') {
    const x = await db.prepare('UPDATE care_tasks SET name=?, months=?, next_on=?, told=NULL WHERE id=? RETURNING station_id').bind(title(b.name), often(b.months), day(b.next_on), id).first<{ station_id: string }>();
    if (!x) throw new Bad('This task is no longer in the list.', 404);
    Object.assign(note, { action: 'care', record: x.station_id, detail: title(b.name) }); return { ok: true };
  }
  if (m !== 'POST') return undefined;
  const s = await station(db, b.station); note.record = s.id; note.detail = s.name;
  if (id === 'usual') {
    const first = day(b.next_on);
    // Two people may press the button at the same time.
    await db.prepare("INSERT INTO care_tasks (station_id, name, months, next_on) SELECT ?1, json_extract(value,'$.name'), json_extract(value,'$.months'), ?2 FROM json_each(?3) WHERE NOT EXISTS (SELECT 1 FROM care_tasks WHERE station_id=?1)").bind(s.id, first, JSON.stringify(USUAL)).run();
    note.action = 'care'; return { ok: true };
  }
  if (id === 'visit') {
    const date = day(b.date, 'date of the visit'); if (date > dayOf(now())) throw new Bad('The visit cannot be in the future.');
    const ids = Array.isArray(b.tasks) ? b.tasks : [], other = String(b.other ?? '').trim().slice(0, 120), text = String(b.note ?? '').trim(), people = String(b.people ?? '').trim();
    if (people.length > 500) throw new Bad('The list of names is too long.');
    if (text.length > 1000) throw new Bad('The note is too long.');
    const t = (await db.prepare('SELECT id, name, months, next_on FROM care_tasks WHERE station_id=?').bind(s.id).all<Task>()).results.filter((x) => ids.includes(x.id));
    if (!t.length && !other) throw new Bad('Tick what was done, or write it.');
    const visit = await recordVisit(db, s.id, date, t, other ? [other] : [], text || null, by, people || null);
    note.action = 'visit'; return { ok: true, id: visit };
  }
  if (id) return undefined;
  await db.prepare('INSERT INTO care_tasks (station_id, name, months, next_on) VALUES (?,?,?,?)').bind(s.id, title(b.name), often(b.months), day(b.next_on)).run();
  Object.assign(note, { action: 'care', detail: title(b.name) }); return { ok: true };
}

const keyOf = (st: string, p: string) => `report:${st}:${p}`;
const stateOf = async (db: D1Database, st: string, p: string): Promise<ReportState> => JSON.parse((await db.prepare('SELECT value FROM area_settings WHERE key=?').bind(keyOf(st, p)).first<{ value: string }>())?.value ?? '{}');
/** When the report of a quarter was downloaded and submitted. */
export async function reportState(req: Request, env: PaEnv, id: string | undefined, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  const db = env.DB;
  if (req.method === 'GET') return stateOf(db, q.get('station') ?? '', q.get('period') ?? '');
  const b = await req.json<Record<string, unknown>>(), p = String(b.period ?? ''), s = await station(db, b.station);
  if (!isQuarter(p)) throw new Bad('Choose a quarter.');
  Object.assign(note, { record: `${s.id} ${p}` });
  if (req.method === 'POST' && id === 'remind') {
    const left = Math.max(0, Math.floor(Number(b.left)) || 0), due = dueDay(p, (await site({ ...env, DB: env.central })).due);
    const r = await tellTeam(env, s, { rule: 'report', title: `${s.name}: report for the ${quarterName(p)}`, body: `Due ${long(due)}. ${left ? `${left} ${left === 1 ? 'detail is' : 'details are'} left to fill in.` : 'It is ready to be submitted.'}`, page: 'report' });
    if (!r.sent) throw new Bad(r.failed ? 'The reminder was not sent. Try again later.' : 'No one is set to receive this yet. Each person can turn on alerts in Settings, Notifications.');
    note.action = 'report_remind'; return r;
  }
  if (req.method !== 'PUT') return undefined;
  const v = await stateOf(db, s.id, p), at = { at: now(), by };
  if (b.downloaded) v.downloaded = { ...at, left: Math.max(0, Math.floor(Number(b.left)) || 0) };
  if (typeof b.submitted === 'boolean') { if (b.submitted) v.submitted = at; else delete v.submitted; note.action = b.submitted ? 'report_submit' : 'report_unsubmit'; }
  await db.prepare('INSERT INTO area_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(keyOf(s.id, p), JSON.stringify(v)).run();
  return v;
}
const long = (d: string) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });

/** Every morning: tasks that are due, once for each due date, and the quarterly report 7 days and 1 day before its date. */
export async function remind(env: Env, today = dayOf(now())) {
  const p = lastQuarter(today), left = dueIn({ next_on: dueDay(p, (await site(env)).due) }, today), { from, to } = periodRange(p);
  for (const code of await usedCodes(env)) try {
    const area = inPa(env, code)!, db = area.DB;
    const due = (await db.prepare('SELECT t.id, t.station_id, t.name, t.next_on, s.name station FROM care_tasks t JOIN stations s ON s.id=t.station_id WHERE t.next_on<=? AND (t.told IS NULL OR t.told<>t.next_on) ORDER BY t.next_on').bind(today).all<{ id: number; station_id: string; name: string; station: string }>()).results;
    for (const st of new Set(due.map((t) => t.station_id))) {
      const mine = due.filter((t) => t.station_id === st);
      await tellTeam(area, { id: st, name: mine[0].station }, { rule: 'care', title: `${mine[0].station}: station care is due`, body: mine.map((t) => t.name).join(', '), page: 'care' });
      await db.prepare('UPDATE care_tasks SET told=next_on WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(mine.map((t) => t.id))).run();
    }
    if (left !== 7 && left !== 1) continue;
    for (const s of (await db.prepare('SELECT id, name FROM stations s WHERE EXISTS (SELECT 1 FROM days WHERE station_id=s.id AND day>=? AND day<=?)').bind(from, to).all<{ id: string; name: string }>()).results)
      if (!finished(await stateOf(db, s.id, p))) await tellTeam(area, s, { rule: 'report', title: `${s.name}: report for the ${quarterName(p)}`, body: `Due ${left === 1 ? 'tomorrow' : 'in 7 days'}, and not yet finished.`, page: 'report' });
  } catch (e) { console.error('remind', code, String(e)); }
}
