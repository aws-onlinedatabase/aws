import { dataFaults, DEFAULT_LIMITS, evaluate, rainStart, type Finding, type Reading } from '../shared/rules.ts';
import { KEYS, TZ_SECONDS } from '../shared/params.ts';
import { inPa, usedCodes, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { daily, saveRows } from './db.ts';
import { zentraKey } from './zentra-settings.ts';
import { pushArea } from './push.ts';
import { fetchDevice, fetchPage, fetchRecent, toRows, type Page, type Device } from './zentra.ts';

/** `behind`: 1 while older readings are being caught up, 2 when someone stopped that. */
export interface Station { id: string; name: string; limits: string; auto_sync: number; sync_every: number; sync_at: number; behind: number; auto_check: number; check_every: number; last_check_at: number | null; live: string | null; device: string | null; subscription_ends: string | null; gauge_cleaned_on: string | null; next_reading_id: string | null; installed_on: string | null; last_sync_at: number | null; last_sync_error: string | null }
interface Contact { station_id: string | null; channel: string; address: string; critical_only: number }

export async function send(env: Env, c: Pick<Contact, 'channel' | 'address'>, subject: string, text: string): Promise<void> {
  let res: Response;
  if (c.channel === 'telegram') {
    if (!env.TELEGRAM_BOT_TOKEN) throw new Error('TELEGRAM_BOT_TOKEN is not set');
    res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c.address, text: `${subject}\n${text}` }) });
  } else {
    if (!env.RESEND_API_KEY || !env.ALERT_EMAIL_FROM) throw new Error('RESEND_API_KEY and ALERT_EMAIL_FROM are not set');
    res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.RESEND_API_KEY}` }, body: JSON.stringify({ from: env.ALERT_EMAIL_FROM, to: [c.address], subject, text }) });
  }
  if (!res.ok) throw new Error(`${c.channel} answered HTTP ${res.status}`);
}

const at = (env: PaEnv, s: Station): [string, string, string] => {
  if (!env.ZENTRA_API_KEY) throw new Error('No ZENTRA API key is saved for this protected area');
  return [env.ZENTRA_BASE_URL || 'https://api.zentracloud.io/v5', env.ZENTRA_API_KEY, s.id];
};
const read = async (env: PaEnv, s: Station, w: Parameters<typeof fetchPage>[3]) => fetchPage(...at(env, s), w);
/** The sensor faults that ZENTRA itself reports. */
const faultsOf = (page: Page): Finding[] => (page.sensor_errors ?? []).map((e) => ({
  rule: `zentra_${e.port_num ?? 'x'}_${e.error_code}`, severity: e.error_code === 100 ? 'critical' : 'warning',
  title: `${e.sensor_name ?? 'Sensor'}${e.port_num != null ? ` (port ${e.port_num})` : ''} fault`, detail: `ZENTRA Cloud reports: ${page.error_codes?.[e.error_code] ?? `error ${e.error_code}`}`,
}));

const DAY = 86400, STEP = 7 * DAY;
/** The first second of the UTC month after `ts`. ZENTRA answers one such month at a time. */
const nextMonth = (ts: number) => { const d = new Date(ts * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000; };
/** Midnight in the Philippines, at or after `ts`. The daily summaries of ZENTRA start there. */
const midnight = (ts: number) => Math.ceil((ts + TZ_SECONDS) / DAY) * DAY - TZ_SECONDS;
/** One measurement of each instrument: ATMOS 41, ECRN-100 and TEROS 12. */
const EACH = (['temp', 'rain_ecrn', 'vwc'] as const).map((k) => [k, KEYS.indexOf(k) + 1] as const);
/**
 * Right after an upload ZENTRA may hold only some instruments of the newest readings. A sync goes on after the newest stored reading,
 * so a reading saved in part would stay that way. It is left for the next sync, unless an instrument is still missing after an hour.
 */
export function whole(rows: (number | null)[][], stored: Partial<Record<string, number | null>> | null, now: number) {
  let n = rows.length;
  const has = (i: number) => EACH.filter(([k, c]) => (i < 0 ? stored?.[k] : rows[i][c]) != null).map(([, c]) => c);
  const late = (i: number) => { const r = rows[i]; for (let j = i - 1; j >= Math.max(-1, i - 4); j--) if (has(j).some((c) => r[c] == null)) return true; return false; };
  while (n && rows[n - 1][0]! > now - 3600 && late(n - 1)) n--;
  return rows.slice(0, n);
}
/**
 * Save the readings that follow the last stored one, one week per run, to stay well within the processing time of the free plan.
 * Returns the faults, or 'behind' while older readings are still arriving.
 * When there are none, `next_reading_id` keeps 't' and the time to go on from. Once that is a midnight, daily summaries find the next day with data.
 */
export async function syncStation(env: PaEnv, s: Station, now: number): Promise<Finding[] | 'behind'> {
  const newest = await env.DB.prepare('SELECT * FROM readings WHERE station_id=? ORDER BY ts DESC LIMIT 1').bind(s.id).first<Reading>(), last = newest?.ts ?? now - DAY;
  const mark = s.next_reading_id?.startsWith('t') ? +s.next_reading_id.slice(1) : 0, put = (t: number | null) => env.DB.prepare('UPDATE stations SET next_reading_id=? WHERE id=?').bind(t === null ? null : `t${t}`, s.id).run();
  const gap = mark > last && mark < now, start = Math.min(gap ? mark : last + 1, now - 1), search = gap && mark === midnight(mark);
  // ZENTRA refuses a window that does not end after it starts.
  const end = Math.max(start + 1, Math.min(now, nextMonth(start) - 1, ...(search ? [] : [start + STEP]), ...(gap && !search ? [midnight(start + 2) - 1] : [])));
  let page = await read(env, s, { start, end, daily: search }), { rows, unknown } = toRows(page), done = end >= now;
  if (gap && !search && rows.length) {
    // The logger may have sent the missing part while later days were searched: look there once more before going past it.
    const from = nextMonth(last) - last <= 3600 ? nextMonth(last) : last + 1, to = Math.min(from + STEP, start - 1);
    // Right after a new month the two meet, and nothing lies between them.
    const late = to > from ? await read(env, s, { start: from, end: to }) : null, r = late && toRows(late);
    if (late && r?.rows.length) { page = late; rows = r.rows; done = false; }
  }
  if (page.values?.length && !rows.length) throw new Error(`ZENTRA sent no known measurement (${unknown.slice(0, 3).join(', ')})`);
  // One second before midnight, so that the next run reads the day itself.
  if (search && rows.length) { await put(Math.max(start, rows[0][0]!) - 1); return 'behind'; }
  if (done) rows = whole(rows, newest, now);
  if (rows.length) await saveRows(env.DB, s.id, rows);
  // Nothing up to now: the logger has not sent anything yet. Start again from the last stored reading next time, so nothing is skipped.
  if (rows.length || done) { if (s.next_reading_id) await put(null); } else await put(end + 1);
  return !done && !(rows.length && rows.at(-1)![0]! >= now - 7200) ? 'behind' : faultsOf(page);
}

const link = (env: PaEnv, s: Station) => `/?pa=${encodeURIComponent(env.pa)}&station=${encodeURIComponent(s.id)}#/alerts`;
/** Compare findings with the open alerts. Notify on open, on escalation and on recovery, never on every check. */
export async function applyFindings(env: PaEnv, s: Station, found: Finding[], now: number, keep: (rule: string) => boolean = () => false) {
  const open = (await env.DB.prepare('SELECT id, rule, severity, title, detail FROM alerts WHERE station_id=? AND resolved_at IS NULL').bind(s.id).all<{ id: number; rule: string; severity: string; title: string; detail: string }>()).results;
  const stmts: D1PreparedStatement[] = [], messages: { critical: boolean; subject: string; text: string; title: string; rule: string }[] = [];
  for (const f of found) {
    const o = open.find((x) => x.rule === f.rule);
    if (!o) stmts.push(env.DB.prepare('INSERT INTO alerts (station_id, rule, severity, title, detail, opened_at) VALUES (?,?,?,?,?,?)').bind(s.id, f.rule, f.severity, f.title, f.detail, now));
    else if (o.severity !== f.severity || o.title !== f.title || o.detail !== f.detail) stmts.push(env.DB.prepare('UPDATE alerts SET severity=?, title=?, detail=? WHERE id=?').bind(f.severity, f.title, f.detail, o.id));
    if (!o || (o.severity !== 'critical' && f.severity === 'critical')) messages.push({ critical: f.severity === 'critical', subject: `[${f.severity.toUpperCase()}] ${s.name}: ${f.title}`, text: f.detail, title: f.title, rule: f.rule });
  }
  for (const o of open) if (!keep(o.rule) && !found.some((f) => f.rule === o.rule)) {
    stmts.push(env.DB.prepare('UPDATE alerts SET resolved_at=? WHERE id=?').bind(now, o.id));
    messages.push({ critical: o.severity === 'critical', subject: `[RESOLVED] ${s.name}: ${o.title}`, text: 'The condition has cleared.', title: `Solved: ${o.title}`, rule: o.rule });
  }
  if (stmts.length) await env.DB.batch(stmts);
  if (!messages.length) return;
  // One notification per station and run, the most serious first, with only the kinds the person chose.
  await pushArea(env, (wants) => {
    const mine = messages.filter((m) => wants(m.rule, m.critical)), first = mine.find((m) => m.critical && !m.title.startsWith('Solved')) ?? mine[0], rest = mine.filter((m) => m !== first).map((m) => m.title);
    return first ? { title: `${s.name}: ${first.title}`, body: [first.text, rest.length ? `Also: ${rest.slice(0, 4).join(', ')}` : ''].filter(Boolean).join('\n').slice(0, 900), tag: s.id, url: link(env, s), critical: mine.some((m) => m.critical) } : null;
  }).catch((e) => console.error('push', s.id, String(e)));
  const contacts = (await env.DB.prepare('SELECT station_id, channel, address, critical_only FROM contacts WHERE station_id IS NULL OR station_id=?').bind(s.id).all<Contact>()).results;
  await Promise.all(contacts.flatMap((c) => messages.filter((m) => m.critical || !c.critical_only).map((m) => send(env, c, m.subject, m.text).catch((e) => console.error('notify failed', c.channel, String(e))))));
}

/** A reminder, not a problem: to the devices that want this kind, and to the contacts who do not ask for serious alerts only. */
export async function tellTeam(env: PaEnv, s: { id: string; name: string }, m: { rule: string; title: string; body: string; page: string }): Promise<{ sent: number; failed: number }> {
  const url = `/?pa=${encodeURIComponent(env.pa)}&station=${encodeURIComponent(s.id)}#/${m.page}`;
  const dev = await pushArea(env, (wants) => (wants(m.rule, false) ? { title: m.title, body: m.body.slice(0, 900), tag: `${s.id}-${m.rule}`, url, critical: false } : null)).catch((e) => { console.error('push', s.id, String(e)); return { sent: 0, failed: ['push'] }; });
  const to = (await env.DB.prepare('SELECT station_id, channel, address, critical_only FROM contacts WHERE critical_only=0 AND (station_id IS NULL OR station_id=?)').bind(s.id).all<Contact>()).results;
  const res = await Promise.allSettled(to.map((c) => send(env, c, m.title, m.body)));
  for (const r of res) if (r.status === 'rejected') console.error('notify failed', String(r.reason));
  const bad = res.filter((r) => r.status === 'rejected').length;
  return { sent: dev.sent + to.length - bad, failed: dev.failed.length + bad };
}

const localDay = (t: number) => new Date((t + TZ_SECONDS) * 1000).toISOString().slice(0, 10);

/** Someone pressed "Notify the team": send the current problems of one station to its contacts. */
export async function notifyTeam(env: PaEnv, s: Station): Promise<{ sent: number; failed: number }> {
  let found = (await env.DB.prepare('SELECT rule, severity, title, detail FROM alerts WHERE station_id=? AND resolved_at IS NULL').bind(s.id).all<Finding>()).results;
  if (!s.auto_check) {
    const last = await env.DB.prepare('SELECT MAX(ts) t FROM readings WHERE station_id=?').bind(s.id).first<{ t: number | null }>();
    if (last?.t) found = dataFaults(await daily(env.DB, s.id, localDay(last.t - 13 * 86400), localDay(last.t)), s.gauge_cleaned_on);
  }
  if (!found.length) throw new Bad('This station has no open problem to report.');
  const critical = found.some((f) => f.severity === 'critical');
  const to = (await env.DB.prepare('SELECT station_id, channel, address, critical_only FROM contacts WHERE station_id IS NULL OR station_id=?').bind(s.id).all<Contact>()).results.filter((c) => critical || !c.critical_only);
  const dev = await pushArea(env, { title: `${s.name}: please check the station`, body: found.map((f) => f.title).join(', ').slice(0, 900), tag: `${s.id}-ask`, url: link(env, s), critical });
  if (!to.length && dev.sent) return { sent: dev.sent, failed: dev.failed.length };
  if (!to.length) throw new Bad('No one is set to receive this yet. Each person can turn on alerts in Settings, Notifications.');
  const text = found.map((f) => `${f.title}\n${f.detail}`).join('\n\n');
  const res = await Promise.allSettled(to.map((c) => send(env, c, `${s.name}: please check the station`, text)));
  const failed = res.filter((x) => x.status === 'rejected');
  if (failed.length === to.length && !dev.sent) throw new Bad(`The message was not sent: ${(failed[0] as PromiseRejectedResult).reason?.message ?? 'unknown error'}.`);
  return { sent: to.length - failed.length + dev.sent, failed: failed.length + dev.failed.length };
}

/** Judge the station by the saved readings and by `fresh` ones that were only looked at. */
export async function checkStation(env: PaEnv, s: Station, now: number, faults: Finding[] | null, fresh: Reading[] = [], err: string | null = null) {
  const saved = (await env.DB.prepare('SELECT * FROM readings WHERE station_id=? AND ts>? ORDER BY ts').bind(s.id, now - 86400).all<Reading>()).results;
  const recent = [...new Map([...saved, ...fresh].map((r) => [r.ts, r])).values()].sort((a, b) => a.ts - b.ts);
  const old = s.live ? (JSON.parse(s.live) as { ts: number; rain?: number | null }) : null;
  const last = recent.at(-1)?.ts ?? (Math.max((await env.DB.prepare('SELECT MAX(ts) t FROM readings WHERE station_id=?').bind(s.id).first<{ t: number | null }>())?.t ?? 0, old?.ts ?? 0) || null);
  const d = await daily(env.DB, s.id, localDay(now - 13 * 86400), localDay(now));
  const listed = (await env.DB.prepare("SELECT name FROM instruments WHERE station_id=? AND status='Operational'").bind(s.id).all<{ name: string }>()).results.map((x) => x.name).join(' ');
  const found = evaluate(recent, d, now, { ...DEFAULT_LIMITS, ...JSON.parse(s.limits) }, last, s.subscription_ends, s.gauge_cleaned_on, listed), off = found.find((f) => f.rule === 'offline');
  // Without an answer from ZENTRA the logger itself may be fine.
  if (off && err) { off.title = 'No connection to ZENTRA'; off.detail = `${err}. The last data is older than the limit, and the station cannot be checked until this is solved.`; }
  const seen = (k: 'batt' | 'signal') => recent.filter((r) => r[k] != null).at(-1)?.[k] ?? null;
  const rain = rainStart(recent, now, old?.rain ?? null);
  await env.DB.prepare('UPDATE stations SET last_check_at=?, last_check_error=?, live=COALESCE(?,live) WHERE id=?').bind(now, err, recent.length ? JSON.stringify({ ts: last, batt: seen('batt'), signal: seen('signal'), rain: rain.mark ?? undefined }) : null, s.id).run();
  // When ZENTRA did not answer, the state of its own fault list is unknown: leave those alerts as they are.
  await applyFindings(env, s, [...(faults ?? []), ...found], now, (rule) => faults === null && rule.startsWith('zentra_'));
  // Heavy rain sends its own alert: one message is enough.
  if (rain.say && !found.some((f) => f.rule === 'heavy_rain')) await tellTeam(env, s, { rule: 'rain_start', title: `${s.name}: ${rain.say.title}`, body: rain.say.body, page: '' });
}

export interface Jobs { check: boolean; sync: boolean }
/** What a station needs now. The timer is not exact to the second, so a minute early is on time. */
export const jobs = (s: Station, now: number): Jobs => {
  const due = (at: number | null, every: number) => (at ?? 0) <= now - every * 60 + 60;
  // Once a day: due when the chosen time has passed since the last sync. After a failure it tries again every hour.
  const start = s.sync_at * 60 - TZ_SECONDS, daily = () => (s.last_sync_at ?? 0) < Math.floor((now + 60 - start) / DAY) * DAY + start - 60 || (!!s.last_sync_error && due(s.last_sync_at, 60));
  return { check: !!s.auto_check && due(s.last_check_at, s.check_every), sync: !!s.auto_sync && s.behind !== 2 && (s.behind ? due(s.last_sync_at, 5) : s.sync_every === 1440 ? daily() : due(s.last_sync_at, s.sync_every)) };
};

/** Runs every 5 minutes, for the stations that are due, or by turns when there are more than PER_RUN: the free plan allows 50 database calls and little processing time in one run. */
const PER_RUN = 3;
export async function runAll(env: Env, now = Math.floor(Date.now() / 1000)) {
  const due: { area: PaEnv; s: Station; job: Jobs }[] = [];
  await Promise.all((await usedCodes(env)).map(async (code) => {
    const area = inPa(env, code)!;
    // One protected area with a problem must not stop the checks of the others.
    try { for (const s of (await area.DB.prepare('SELECT * FROM stations WHERE auto_check=1 OR auto_sync=1').all<Station>()).results) { const job = jobs(s, now); if (job.check || job.sync) due.push({ area, s, job }); } } catch (e) { console.error('area', code, String(e)); }
  }));
  const touched = (s: Station) => Math.max(s.last_check_at ?? 0, s.last_sync_at ?? 0);
  due.sort((a, b) => touched(a.s) - touched(b.s));
  for (const { area, s, job } of due.slice(0, PER_RUN)) await runStation(area, s, now, job).catch((e) => console.error('station', s.id, String(e)));
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Once a day, or an hour after it failed: serial numbers, network, location and subscription. A problem here never stops the check itself. */
async function refreshDevice(env: PaEnv, s: Station, now: number) {
  const old = s.device ? (JSON.parse(s.device) as Device) : null;
  // Details saved before High Data was kept are asked for again right away.
  if (old && old.at > now - DAY && !(old.plan && old.high === undefined)) return;
  let d: Device | null = null;
  try { d = await fetchDevice(...at(env, s), now); } catch (e) { console.error('device', s.id, message(e)); }
  const ends = d?.ends ? localDay(d.ends) : null, spot = d?.lat != null && d.lon != null;
  // ZENTRA knows the subscription best. A place that someone set on the map stays.
  await env.DB.prepare('UPDATE stations SET device=?1, subscription_ends=COALESCE(?2,subscription_ends), elevation_m=COALESCE(elevation_m,?5), lat=CASE WHEN lat IS NULL OR lon IS NULL THEN COALESCE(?3,lat) ELSE lat END, lon=CASE WHEN lat IS NULL OR lon IS NULL THEN COALESCE(?4,lon) ELSE lon END WHERE id=?6')
    .bind(JSON.stringify(d ?? { ...old, at: now - DAY + 3600 }), ends, spot ? d!.lat : null, spot ? d!.lon : null, d?.elev ?? null, s.id).run().catch((e) => console.error('device', s.id, message(e)));
  if (ends) s.subscription_ends = ends;
}
async function runStation(area: PaEnv, s: Station, now: number, job: Jobs) {
  const env = { ...area, ZENTRA_API_KEY: await zentraKey(area).catch((e) => { console.error('key', area.pa, String(e)); return undefined; }) };
  let faults: Finding[] | null = null;
  if (job.sync) {
    let err: string | null = null, behind = s.behind;
    try { const r = await syncStation(env, s, now); behind = r === 'behind' ? 1 : 0; if (r !== 'behind') faults = r; } catch (e) { err = message(e); console.error('sync', s.id, err); }
    await env.DB.prepare('UPDATE stations SET last_sync_at=?1, last_sync_error=?2, behind=CASE WHEN behind=2 AND ?3=1 THEN 2 ELSE ?3 END WHERE id=?4').bind(now, err, behind, s.id).run();
  }
  if (!job.check) return;
  await refreshDevice(env, s, now);
  if (faults) return checkStation(env, s, now, faults); // the sync has just read everything
  let fresh: Reading[] = [], err: string | null = null;
  try {
    const page = await fetchRecent(...at(env, s), now, 10800);
    fresh = toRows(page).rows.map((r) => Object.fromEntries([['ts', r[0]], ...KEYS.map((k, i) => [k, r[i + 1]])]) as unknown as Reading);
    faults = faultsOf(page);
  } catch (e) { err = message(e); console.error('check', s.id, err); }
  await checkStation(env, s, now, faults, fresh, err);
}
/** Stop catching up. The timer leaves the station alone until Sync now, or until a CSV file has brought it up to date. */
export const stopSync = (db: D1Database, id: string) => db.prepare('UPDATE stations SET behind=2 WHERE id=? AND behind<2').bind(id).run();
export const goOn = (db: D1Database, id: string) => db.prepare('UPDATE stations SET behind=1 WHERE id=? AND behind=2').bind(id).run();
/** After an import: with recent readings there is nothing left to catch up, and the normal schedule goes on. */
export const caughtUp = (db: D1Database, id: string, now: number) => db.prepare('UPDATE stations SET behind=0, next_reading_id=NULL WHERE id=?1 AND behind>0 AND (SELECT MAX(ts) FROM readings WHERE station_id=?1)>=?2').bind(id, now - STEP).run();
/** Do it now, for the station asked for in Settings. */
export async function runNow(area: PaEnv, now: number, id: string, job: Jobs = { check: true, sync: true }) {
  const s = await area.DB.prepare('SELECT * FROM stations WHERE id=?').bind(id).first<Station>();
  if (s) await runStation(area, s, now, job);
}
