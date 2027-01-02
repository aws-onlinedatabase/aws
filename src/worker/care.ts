import { usedCodes, inPa, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import type { Note } from './audit.ts';
import { tellTeam } from './monitor.ts';
import { site } from './admin.ts';
import { TZ_SECONDS } from '../shared/params.ts';
import { checkVisit, forgetVisit, spanOf } from './checks.ts';
import { driveReady, dropVisit, photoRoute } from './photos.ts';
import { addMonths, dueIn, EVERY, isGauge, mustRing, REMIND, USUAL, type Remind, type Task } from '../shared/care.ts';
import { dueDay, finished, isQuarter, lastQuarter, quarterName, type ReportState } from '../shared/quarter.ts';
import { periodRange } from '../shared/analysis.ts';

const now = () => Math.floor(Date.now() / 1000), dayOf = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).toISOString().slice(0, 10);
const day = (v: unknown, what = 'date') => { const s = String(v ?? ''); if (!/^20\d\d-\d\d-\d\d$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) throw new Bad(`Choose the ${what}.`); return s; };
const title = (v: unknown) => { const s = String(v ?? '').trim(); if (!s || s.length > 120) throw new Bad('Write what to do, in up to 120 letters.'); return s; };
const often = (v: unknown) => { if (!EVERY.some(([n]) => n === v)) throw new Bad('Choose one of the listed times.'); return v as number; };
const station = async (db: D1Database, id: unknown) => { const s = await db.prepare('SELECT id, name FROM stations WHERE id=?').bind(String(id ?? '')).first<{ id: string; name: string }>(); if (!s) throw new Bad('Unknown station.'); return s; };

/** Everything that changes when tasks were done on a day: the visit, the next dates and, for the rain gauge, its warning. */
export async function recordVisit(db: D1Database, st: string, date: string, tasks: Task[], extra: string[], note: string | null, by: string, people: string | null = null, time: [string, string] | null = null, into: { id: number; done: string } | null = null) {
  const later = (t: Task) => { const n = addMonths(date, t.months); return n > t.next_on || date >= addMonths(t.next_on, -t.months) ? n : t.next_on; };
  const names = [...tasks.map((t) => t.name), ...extra];
  const out = [into ? db.prepare('UPDATE care_visits SET done=? WHERE id=?').bind(JSON.stringify([...new Set([...JSON.parse(into.done) as string[], ...names])]), into.id) : db.prepare('INSERT INTO care_visits (station_id, date, done, note, by_name, people, t_from, t_to) VALUES (?,?,?,?,?,?,?,?)').bind(st, date, JSON.stringify(names), note, by, people, time?.[0] ?? null, time?.[1] ?? null), ...tasks.map((t) => db.prepare('UPDATE care_tasks SET next_on=?, told=NULL WHERE id=?').bind(later(t), t.id))];
  if (names.some(isGauge)) out.push(db.prepare("UPDATE stations SET gauge_cleaned_on=MAX(COALESCE(gauge_cleaned_on,''),?) WHERE id=?").bind(date, st), db.prepare("UPDATE alerts SET resolved_at=? WHERE station_id=? AND rule='rain_gauge' AND resolved_at IS NULL AND date(opened_at+28800,'unixepoch')<=?").bind(now(), st, date));
  const r = await db.batch(out); return into?.id ?? r[0].meta.last_row_id;
}
/** "Mark as cleaned" on a problem is a visit too. */
export async function gaugeCleaned(db: D1Database, st: string, by: string) {
  const t = (await db.prepare('SELECT id, name, months, next_on FROM care_tasks WHERE station_id=?').bind(st).all<Task>()).results.filter((x) => isGauge(x.name));
  await recordVisit(db, st, dayOf(now()), t, t.length ? [] : [USUAL[0].name], null, by);
}
const remindKey = (st: string) => `care:${st}`;
const timeOf = (ts: number) => new Date((ts + TZ_SECONDS) * 1000).toISOString().slice(11, 16);
const readRemind = (v: string | null | undefined): Remind & { told?: string } => { const x = JSON.parse(v ?? '{}'); return x.repeat ? x : { ...REMIND, ...(x.told ? { told: x.told } : {}) }; };
const remindOf = async (db: D1Database, st: string) => readRemind((await db.prepare('SELECT value FROM area_settings WHERE key=?').bind(remindKey(st)).first<{ value: string }>())?.value);
const setRemind = (db: D1Database, st: string, v: Remind & { told?: string }) => db.prepare('INSERT INTO area_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(remindKey(st), JSON.stringify(v)).run();
export async function careRoute(req: Request, env: PaEnv, id: string | undefined, sub: string | undefined, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  const db = env.DB, m = req.method;
  if (sub === 'photo' && id) return photoRoute(req, env, id, q, by, note);
  if (m === 'GET') {
    const [[t, v, ph], drive, r] = await Promise.all([db.batch<Record<string, unknown>>([db.prepare('SELECT id, name, months, next_on FROM care_tasks WHERE station_id=? ORDER BY next_on, id').bind(q.get('station')), db.prepare('SELECT id, date, done, note, by_name, people, t_from, t_to FROM care_visits WHERE station_id=? ORDER BY date DESC, id DESC LIMIT 200').bind(q.get('station')), db.prepare('SELECT uid, visit_id, caption FROM care_photos WHERE station_id=? ORDER BY visit_id, n').bind(q.get('station'))]), driveReady(env.central), remindOf(db, q.get('station') ?? '')]);
    return { tasks: t.results, visits: v.results.map((x) => ({ ...x, done: JSON.parse(String(x.done)), photos: ph.results.filter((p) => p.visit_id === x.id) })), drive, remind: { on: r.on, time: r.time, repeat: r.repeat, days: r.days, day: r.day } };
  }
  if (m === 'DELETE') {
    if (sub === 'visit' && id) await dropVisit(env, id);
    const x = sub === 'visit' ? await db.prepare('DELETE FROM care_visits WHERE id=? RETURNING station_id, date detail, t_from, t_to').bind(id).first<{ station_id: string; detail: string; t_from?: string | null; t_to?: string | null }>() : await db.prepare('DELETE FROM care_tasks WHERE id=? RETURNING station_id, name detail').bind(id).first<{ station_id: string; detail: string; t_from?: string | null; t_to?: string | null }>();
    if (x?.t_from && x.t_to) await forgetVisit(db, x.station_id, spanOf({ date: x.detail, t_from: x.t_from, t_to: x.t_to }));
    if (x) Object.assign(note, { action: sub === 'visit' ? 'visit_delete' : 'care', record: x.station_id, detail: x.detail });
    return { ok: true };
  }
  const b = await req.json<Record<string, unknown>>();
  if (m === 'PUT' && id === 'remind') {
    const s = await station(db, b.station), time = String(b.time ?? ''), n = Number(b.day), days = Array.isArray(b.days) ? [...new Set(b.days as number[])].sort() : [];
    if (typeof b.on !== 'boolean' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Bad('Choose the time.');
    if (!['day', 'week', 'month'].includes(String(b.repeat))) throw new Bad('Choose how often it repeats.');
    if (!days.every((x) => Number.isInteger(x) && x >= 0 && x <= 6) || (b.repeat === 'week' && !days.length)) throw new Bad('Choose at least one day of the week.');
    if (!Number.isInteger(n) || n < 1 || (n > 28 && n !== 31)) throw new Bad('Choose a day of the month.');
    // Like an alarm clock: a time that has passed today rings the next time, not now.
    await setRemind(db, s.id, { on: b.on, time, repeat: b.repeat as Remind['repeat'], days, day: n, ...(time <= timeOf(now()) ? { told: dayOf(now()) } : {}) });
    Object.assign(note, { action: 'care_remind', record: s.id, detail: s.name }); return { ok: true };
  }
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
    const [from, to] = [b.t_from, b.t_to].map((x) => String(x ?? '')), time: [string, string] | null = from || to ? [from, to] : null;
    if (time && (!time.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)) || from >= to)) throw new Bad('Write both the start and the end of the work. The end must be later.');
    const t = (await db.prepare('SELECT id, name, months, next_on FROM care_tasks WHERE station_id=?').bind(s.id).all<Task>()).results.filter((x) => ids.includes(x.id));
    if (!t.length && !other) throw new Bad('Tick what was done, or write it.');
    // Ticking tasks one after the other on the same day is one visit.
    const into = b.quick ? await db.prepare('SELECT id, done FROM care_visits WHERE station_id=? AND date=? ORDER BY id DESC LIMIT 1').bind(s.id, date).first<{ id: number; done: string }>() : null;
    const visit = await recordVisit(db, s.id, date, t, other ? [other] : [], text || null, by, people || null, time, into);
    if (time) await checkVisit(db, s.id, spanOf({ date, t_from: from, t_to: to }));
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
  if (req.method !== 'PUT') return undefined;
  const v = await stateOf(db, s.id, p), at = { at: now(), by };
  if (b.downloaded) v.downloaded = { ...at, left: Math.max(0, Math.floor(Number(b.left)) || 0) };
  if (typeof b.submitted === 'boolean') { if (b.submitted) v.submitted = at; else delete v.submitted; note.action = b.submitted ? 'report_submit' : 'report_unsubmit'; }
  await db.prepare('INSERT INTO area_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(keyOf(s.id, p), JSON.stringify(v)).run();
  return v;
}

/** Every 5 minutes: the maintenance alarm of each station, while the month has no visit. Only stations with a maintenance list: the others do not use it yet. */
export async function ring(env: Env, at = now()) {
  const day = dayOf(at), time = timeOf(at), month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(Date.parse(day)); let rang = 0;
  for (const code of await usedCodes(env)) try {
    const area = inPa(env, code)!, db = area.DB;
    for (const s of (await db.prepare("SELECT s.id, s.name, a.value FROM stations s LEFT JOIN area_settings a ON a.key='care:'||s.id WHERE EXISTS (SELECT 1 FROM care_tasks WHERE station_id=s.id)").all<{ id: string; name: string; value: string | null }>()).results) {
      const r = readRemind(s.value); if (!mustRing(r, r.told, day, time)) continue;
      // Written first, so a slow message is never sent twice.
      await setRemind(db, s.id, { ...r, told: day });
      if (await db.prepare('SELECT 1 FROM care_visits WHERE station_id=? AND date>=? AND date<=? LIMIT 1').bind(s.id, `${day.slice(0, 7)}-01`, day).first()) continue;
      await tellTeam(area, s, { rule: 'care', title: `${s.name}: no maintenance yet for ${month}`, body: 'Please visit the station, then record it in Maintenance.', page: 'care' }); rang++;
    }
  } catch (e) { console.error('ring', code, String(e)); }
  return rang;
}
/** Every morning: the quarterly report 7 days and 1 day before its date. */
export async function remind(env: Env, today = dayOf(now())) {
  const p = lastQuarter(today), left = dueIn({ next_on: dueDay(p, (await site(env)).due) }, today), { from, to } = periodRange(p);
  for (const code of await usedCodes(env)) try {
    const area = inPa(env, code)!, db = area.DB;
    if (left !== 7 && left !== 1) continue;
    for (const s of (await db.prepare('SELECT id, name FROM stations s WHERE EXISTS (SELECT 1 FROM days WHERE station_id=s.id AND day>=? AND day<=?)').bind(from, to).all<{ id: string; name: string }>()).results)
      if (!finished(await stateOf(db, s.id, p))) await tellTeam(area, s, { rule: 'report', title: `${s.name}: report for the ${quarterName(p)}`, body: `Due ${left === 1 ? 'tomorrow' : 'in 7 days'}, and not yet finished.`, page: 'report' });
  } catch (e) { console.error('remind', code, String(e)); }
}
