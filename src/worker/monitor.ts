import { dataFaults, DEFAULT_LIMITS, evaluate, type Finding, type Reading } from '../shared/rules.ts';
import { TZ_SECONDS } from '../shared/params.ts';
import { inPa, usedCodes, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { daily, saveRows } from './db.ts';
import { zentraKey } from './zentra-settings.ts';
import { fetchPage, nextCursor, toRows, type Page } from './zentra.ts';

export interface Station { id: string; name: string; limits: string; auto_sync: number; subscription_ends: string | null; gauge_cleaned_on: string | null; next_reading_id: string | null; installed_on: string | null; last_sync_at: number | null }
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

/** Returns the sensor faults that ZENTRA itself reports, or 'behind' while older readings are still arriving. */
export async function syncStation(env: PaEnv, s: Station, now: number): Promise<Finding[] | 'behind'> {
  if (!env.ZENTRA_API_KEY) throw new Error('No ZENTRA API key is saved for this protected area');
  const get = (f: Parameters<typeof fetchPage>[3]) => fetchPage(env.ZENTRA_BASE_URL || 'https://api.zentracloud.io/v5', env.ZENTRA_API_KEY!, s.id, f);
  let page: Page;
  if (s.next_reading_id) page = await get({ cursor: s.next_reading_id });
  else {
    // Start where the imported data ends, one day at first; later runs catch up from the cursor.
    const last = await env.DB.prepare('SELECT MAX(ts) t FROM readings WHERE station_id=?').bind(s.id).first<{ t: number | null }>();
    const start = last?.t ?? now - 86400;
    page = await get({ start, end: Math.min(now, start + 86400) });
    if (!page.values?.length && start + 86400 < now) page = await get({ start, end: now }); // the logger was off that day
  }
  const { rows, unknown } = toRows(page);
  if (page.values?.length && !rows.length) throw new Error(`ZENTRA sent no known measurement (${unknown.slice(0, 3).join(', ')})`);
  await saveRows(env.DB, s.id, rows);
  const next = nextCursor(page);
  if (next !== null) await env.DB.prepare('UPDATE stations SET next_reading_id=? WHERE id=?').bind(String(next), s.id).run();
  if (rows.length && rows.at(-1)![0]! < now - 7200) return 'behind';
  return (page.sensor_errors ?? []).map((e) => ({
    rule: `zentra_${e.port_num ?? 'x'}_${e.error_code}`, severity: e.error_code === 100 ? 'critical' : 'warning',
    title: `${e.sensor_name ?? 'Sensor'}${e.port_num != null ? ` (port ${e.port_num})` : ''} fault`, detail: `ZENTRA Cloud reports: ${page.error_codes?.[e.error_code] ?? `error ${e.error_code}`}`,
  }));
}

/** Compare findings with the open alerts. Notify on open, on escalation and on recovery, never on every check. */
export async function applyFindings(env: PaEnv, s: Station, found: Finding[], now: number, keep: (rule: string) => boolean = () => false) {
  const open = (await env.DB.prepare('SELECT id, rule, severity, title, detail FROM alerts WHERE station_id=? AND resolved_at IS NULL').bind(s.id).all<{ id: number; rule: string; severity: string; title: string; detail: string }>()).results;
  const stmts: D1PreparedStatement[] = [], messages: { critical: boolean; subject: string; text: string }[] = [];
  for (const f of found) {
    const o = open.find((x) => x.rule === f.rule);
    if (!o) stmts.push(env.DB.prepare('INSERT INTO alerts (station_id, rule, severity, title, detail, opened_at) VALUES (?,?,?,?,?,?)').bind(s.id, f.rule, f.severity, f.title, f.detail, now));
    else if (o.severity !== f.severity || o.title !== f.title || o.detail !== f.detail) stmts.push(env.DB.prepare('UPDATE alerts SET severity=?, title=?, detail=? WHERE id=?').bind(f.severity, f.title, f.detail, o.id));
    if (!o || (o.severity !== 'critical' && f.severity === 'critical')) messages.push({ critical: f.severity === 'critical', subject: `[${f.severity.toUpperCase()}] ${s.name}: ${f.title}`, text: f.detail });
  }
  for (const o of open) if (!keep(o.rule) && !found.some((f) => f.rule === o.rule)) {
    stmts.push(env.DB.prepare('UPDATE alerts SET resolved_at=? WHERE id=?').bind(now, o.id));
    messages.push({ critical: o.severity === 'critical', subject: `[RESOLVED] ${s.name}: ${o.title}`, text: 'The condition has cleared.' });
  }
  if (stmts.length) await env.DB.batch(stmts);
  if (!messages.length) return;
  const contacts = (await env.DB.prepare('SELECT station_id, channel, address, critical_only FROM contacts WHERE station_id IS NULL OR station_id=?').bind(s.id).all<Contact>()).results;
  await Promise.all(contacts.flatMap((c) => messages.filter((m) => m.critical || !c.critical_only).map((m) => send(env, c, m.subject, m.text).catch((e) => console.error('notify failed', c.channel, String(e))))));
}

const localDay = (t: number) => new Date((t + TZ_SECONDS) * 1000).toISOString().slice(0, 10);

/** Someone pressed "Notify the team": send the current problems of one station to its contacts. */
export async function notifyTeam(env: PaEnv, s: Station): Promise<{ sent: number; failed: number }> {
  let found = (await env.DB.prepare('SELECT rule, severity, title, detail FROM alerts WHERE station_id=? AND resolved_at IS NULL').bind(s.id).all<Finding>()).results;
  if (!s.auto_sync) {
    const last = await env.DB.prepare('SELECT MAX(ts) t FROM readings WHERE station_id=?').bind(s.id).first<{ t: number | null }>();
    if (last?.t) found = dataFaults(await daily(env.DB, s.id, localDay(last.t - 13 * 86400), localDay(last.t)), s.gauge_cleaned_on);
  }
  if (!found.length) throw new Bad('This station has no open problem to report.');
  const critical = found.some((f) => f.severity === 'critical');
  const to = (await env.DB.prepare('SELECT station_id, channel, address, critical_only FROM contacts WHERE station_id IS NULL OR station_id=?').bind(s.id).all<Contact>()).results.filter((c) => critical || !c.critical_only);
  if (!to.length) throw new Bad('No one is set to receive this yet. An administrator can add contacts in Settings.');
  const text = found.map((f) => `${f.title}\n${f.detail}`).join('\n\n');
  const res = await Promise.allSettled(to.map((c) => send(env, c, `${s.name}: please check the station`, text)));
  const failed = res.filter((x) => x.status === 'rejected');
  if (failed.length === to.length) throw new Bad(`The message was not sent: ${(failed[0] as PromiseRejectedResult).reason?.message ?? 'unknown error'}.`);
  return { sent: to.length - failed.length, failed: failed.length };
}

export async function checkStation(env: PaEnv, s: Station, now: number, faults: Finding[] | null, err: string | null = null) {
  const recent = (await env.DB.prepare('SELECT * FROM readings WHERE station_id=? AND ts>? ORDER BY ts').bind(s.id, now - 86400).all<Reading>()).results;
  const last = recent.at(-1)?.ts ?? (await env.DB.prepare('SELECT MAX(ts) t FROM readings WHERE station_id=?').bind(s.id).first<{ t: number | null }>())?.t ?? null;
  const d = await daily(env.DB, s.id, localDay(now - 13 * 86400), localDay(now));
  // When the sync failed, the state of ZENTRA's own fault list is unknown: leave those alerts as they are.
  const found = evaluate(recent, d, now, { ...DEFAULT_LIMITS, ...JSON.parse(s.limits) }, last, s.subscription_ends, s.gauge_cleaned_on), off = found.find((f) => f.rule === 'offline');
  // Without an answer from ZENTRA the logger itself may be fine.
  if (off && err) { off.title = 'No connection to ZENTRA'; off.detail = `${err}. The last data is older than the limit, and the station cannot be checked until this is solved.`; }
  await applyFindings(env, s, [...(faults ?? []), ...found], now, (rule) => faults === null && rule.startsWith('zentra_'));
}

/** Runs every 5 minutes. Each station is read on every run, or by turns when there are more than PER_RUN: the free plan allows 50 database calls and little processing time in one run. */
const PER_RUN = 3;
export async function runAll(env: Env, now = Math.floor(Date.now() / 1000)) {
  const due: { area: PaEnv; s: Station }[] = [];
  await Promise.all((await usedCodes(env)).map(async (code) => {
    const area = inPa(env, code)!;
    // One protected area with a problem must not stop the checks of the others.
    try { for (const s of (await area.DB.prepare('SELECT * FROM stations WHERE auto_sync=1 AND COALESCE(last_sync_at,0)<=?').bind(now - 240).all<Station>()).results) due.push({ area, s }); } catch (e) { console.error('area', code, String(e)); }
  }));
  due.sort((a, b) => (a.s.last_sync_at ?? 0) - (b.s.last_sync_at ?? 0));
  for (const { area, s } of due.slice(0, PER_RUN)) await runStation(area, s, now).catch((e) => console.error('station', s.id, String(e)));
}
async function runStation(area: PaEnv, s: Station, now: number) {
  const env = { ...area, ZENTRA_API_KEY: await zentraKey(area).catch((e) => { console.error('key', area.pa, String(e)); return undefined; }) };
  let err: string | null = null, faults: Finding[] | 'behind' | null = null;
  try { faults = await syncStation(env, s, now); } catch (e) { err = e instanceof Error ? e.message : String(e); console.error('sync', s.id, err); }
  await env.DB.prepare('UPDATE stations SET last_sync_at=?, last_sync_error=? WHERE id=?').bind(now, err, s.id).run();
  // Old readings are not the state of today: wait until the station has caught up.
  if (faults !== 'behind') await checkStation(env, s, now, faults, err);
}
/** Read new data and check it now, for the station asked for in Settings. */
export async function runNow(area: PaEnv, now: number, id: string) {
  const s = await area.DB.prepare('SELECT * FROM stations WHERE id=?').bind(id).first<Station>();
  if (s) await runStation(area, s, now);
}
