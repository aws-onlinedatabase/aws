import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import worker from '../src/worker/index.ts';
import { inPa, type Env } from '../src/worker/env.ts';
import { zentraKey } from '../src/worker/zentra-settings.ts';
import { KEYS } from '../src/shared/params.ts';

let env: Env, close: () => Promise<void>;
const cookies: Record<string, string> = {}, PW = 'long test password';
async function call(who: string, path: string, method = 'GET', body?: unknown) {
  const r = await (worker.fetch as any)(new Request('https://x/api/' + path, { method, headers: { Cookie: cookies[who] ?? '', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }), env, {});
  const c = r.headers.get('Set-Cookie');
  if (c) cookies[who] = c.split(';')[0];
  return { status: r.status as number, body: (await r.json()) as any };
}
const row = (ts: number, temp: number) => [ts, ...KEYS.map((k) => (k === 'temp' ? temp : null))];
const T = 1762826400;

beforeAll(async () => {
  const p = await getPlatformProxy<Env>({ persist: false });
  env = { ...p.env, SETUP_CODE: 'code', SETTINGS_KEY: 'test settings key' }; close = p.dispose;
  for (const [db, dir] of [[env.DB, 'migrations'], ...['LBPL', 'TPPL', 'BPNML', 'SPL', 'X1', 'X2', 'X3', 'X4', 'X5'].map((c) => [(env as any)[`PA_${c}`], 'migrations-pa'])] as [D1Database, string][])
    for (const f of readdirSync(dir).sort()) for (const s of readFileSync(`${dir}/${f}`, 'utf8').replace(/^--.*$/gm, '').split(/;\s*(?:\n|$|(?=DROP))/)) if (s.trim()) await db.prepare(s).run();
  await call('admin', 'auth/setup', 'POST', { code: 'code', username: 'admin', password: PW });
  for (const [name, role, pa] of [['lbpl', 'user', 'LBPL'], ['bessang', 'user', 'BPNML'], ['look', 'viewer', 'LBPL']]) {
    expect((await call('admin', 'users', 'POST', { username: name, role, pa, password: PW })).status).toBe(200);
    await call(name, 'auth/login', 'POST', { username: name, password: PW });
    expect((await call(name, 'auth/password', 'POST', { current: PW, password: PW + name })).body.user.pa).toBe(pa);
  }
  for (const [pa, id, temp] of [['LBPL', 'z6-111', 25], ['BPNML', 'z6-222', 15]] as [string, string, number][]) {
    expect((await call('admin', `stations?pa=${pa}`, 'POST', { id, name: id })).status).toBe(200);
    expect((await call('admin', `stations/${id}/readings?pa=${pa}`, 'POST', [row(T, temp)])).status).toBe(200);
  }
  await call('admin', 'contacts?pa=BPNML', 'POST', { name: 'Ranger', channel: 'email', address: 'a@b.c' });
}, 60000);
afterAll(() => close());

describe('protected areas', () => {
  it('shows an account only its own area', async () => {
    const o = (await call('lbpl', 'overview')).body;
    expect(o.areas.map((a: any) => a.code)).toEqual(['LBPL']);
    expect(o.stations.map((s: any) => [s.id, s.temp, s.protected_area])).toEqual([['z6-111', 25, 'Lidlidda-Banayoyo Protected Landscape']]);
    expect((await call('admin', 'overview')).body.stations.map((s: any) => s.id).sort()).toEqual(['z6-111', 'z6-222']);
  });
  it('refuses another area by name, for reading and writing', async () => {
    for (const [path, m, b] of [['stations', 'GET'], ['stations/z6-222/readings?from=2025-11-11&to=2025-11-11', 'GET'], ['alerts', 'GET'], ['events', 'POST', { station_id: 'z6-222', kind: 'program', name: 'x', date_from: '2025-01-01' }], ['instruments/1', 'DELETE'], ['stations/z6-222/readings', 'POST', [row(T, 0)]], ['report-texts', 'PUT', { station: 'z6-222', period: 'all', section: 'map', body: 'x' }]] as [string, string, unknown?][])
      expect((await call('lbpl', path + (path.includes('?') ? '&' : '?') + 'pa=BPNML', m, b)).status, path).toBe(403);
  });
  it('finds nothing when another station is asked without naming its area', async () => {
    expect((await call('lbpl', 'stations/z6-222/readings?from=2025-11-11&to=2025-11-11')).body).toEqual([]);
    expect((await call('lbpl', 'stations/z6-222/daily?from=2025-11-11&to=2025-11-11')).body).toEqual([]);
    expect((await call('lbpl', 'stations/z6-222/readings', 'POST', [row(T, 0)])).status).toBe(400);
    expect((await call('lbpl', 'events', 'POST', { station_id: 'z6-222', kind: 'program', name: 'x', date_from: '2025-01-01' })).status).toBe(400);
    expect((await call('bessang', 'stations/z6-222/readings?from=2025-11-11&to=2025-11-11')).body[0].temp).toBe(15);
  });
  it('keeps the rights of each account type', async () => {
    expect((await call('look', 'stations/z6-111/readings', 'POST', [row(T, 0)])).status).toBe(403);
    expect((await call('lbpl', 'contacts')).status).toBe(403);
    expect((await call('lbpl', 'users/1', 'PUT', { role: 'viewer', pa: 'LBPL' })).status).toBe(403);
  });
  it('lets encoders report and clear a clogged gauge, in their own area only', async () => {
    const rain = (ts: number, a: number, e: number) => [ts, ...KEYS.map((k) => (k === 'rain_atmos' ? a : k === 'rain_ecrn' ? e : null))];
    expect((await call('lbpl', 'stations/z6-111/notify', 'POST', {})).body.error).toMatch(/no open problem/);
    await call('lbpl', 'stations/z6-111/readings', 'POST', [rain(T + 900, 30, 0.2)]);
    expect((await call('lbpl', 'stations/z6-111/notify', 'POST', {})).body.error).toMatch(/No one is set/);
    await call('admin', 'contacts?pa=LBPL', 'POST', { name: 'Team', channel: 'email', address: 'a@b.c' });
    expect((await call('lbpl', 'stations/z6-111/notify', 'POST', {})).body.error).toMatch(/not sent/);
    for (const w of ['notify', 'gauge-cleaned']) { expect((await call('look', `stations/z6-111/${w}`, 'POST', {})).status).toBe(403); expect((await call('lbpl', `stations/z6-222/${w}`, 'POST', {})).status).toBe(400); }
    expect((await call('lbpl', 'stations/z6-111/gauge-cleaned', 'POST', {})).status).toBe(200);
    expect((await call('lbpl', 'stations/z6-111/notify', 'POST', {})).body.error).toMatch(/no open problem/);
  });
  it('requires an area for encoders and viewers, and applies a move at once', async () => {
    expect((await call('admin', 'users', 'POST', { username: 'nopa', role: 'user', password: PW })).status).toBe(400);
    expect((await call('admin', 'users', 'POST', { username: 'nopa', role: 'user', pa: 'XXXX', password: PW })).status).toBe(400);
    const id = (await call('admin', 'users')).body.find((u: any) => u.username === 'bessang').id;
    expect((await call('admin', `users/${id}`, 'PUT', { role: 'admin' })).status).toBe(200);
    expect((await call('admin', `users/${id}`, 'PUT', { role: 'user' })).status).toBe(400);
    expect((await call('admin', `users/${id}`, 'PUT', { role: 'user', pa: 'LBPL' })).status).toBe(200);
    expect((await call('bessang', 'overview')).body.stations.map((s: any) => s.id)).toEqual(['z6-111']);
  });
  it('asks administrators to choose an area, and refuses unknown ones', async () => {
    expect((await call('admin', 'stations')).status).toBe(400);
    for (const c of ['NOPE', 'DB', '__proto__', 'LBPL%00']) expect((await call('admin', `stations?pa=${c}`)).status, c).toBe(404);
    expect((await call('', 'overview')).status).toBe(401);
  });
  it('checks every area on schedule', async () => {
    for (const [pa, id] of [['LBPL', 'z6-111'], ['BPNML', 'z6-222']]) await call('admin', `stations/${id}?pa=${pa}`, 'PUT', { auto_sync: 1 });
    const jobs: Promise<unknown>[] = [];
    await (worker.scheduled as any)({}, env, { waitUntil: (p: Promise<unknown>) => jobs.push(p) });
    await Promise.all(jobs);
    const al = (await call('admin', 'overview')).body.alerts;
    expect(al.filter((a: any) => a.rule === 'offline').map((a: any) => [a.pa, a.station_id]).sort()).toEqual([['BPNML', 'z6-222'], ['LBPL', 'z6-111']]);
    expect((await call('lbpl', 'alerts')).body.every((a: any) => a.station_id === 'z6-111')).toBe(true);
  });
  it('keeps the ZENTRA key of each area sealed and separate', async () => {
    const K = 'zentra-key-of-lbpl-1234';
    expect((await call('lbpl', 'zentra', 'PUT', { key: K })).status).toBe(403);
    expect((await call('admin', 'zentra?pa=LBPL', 'PUT', { key: 'short' })).status).toBe(400);
    expect((await call('admin', 'zentra?pa=LBPL', 'PUT', { key: K })).status).toBe(200);
    expect((await call('admin', 'zentra?pa=LBPL')).body).toEqual({ key: 'own', hint: '1234' });
    expect((await call('admin', 'zentra?pa=BPNML')).body).toEqual({ key: null, hint: null });
    const raw = (await (env as any).PA_LBPL.prepare("SELECT value FROM area_settings WHERE key='zentra_key'").first()).value;
    expect(raw).not.toContain(K);
    expect(await zentraKey(inPa(env, 'LBPL')!)).toBe(K);
    await (env as any).PA_BPNML.prepare("INSERT INTO area_settings VALUES ('zentra_key',?)").bind(raw).run(); // a copied key does not open in another area
    await expect(zentraKey(inPa(env, 'BPNML')!)).rejects.toThrow(/no longer be opened/);
    expect((await call('admin', 'zentra?pa=BPNML', 'DELETE')).status).toBe(200);
    for (const p of ['overview', 'stations?pa=LBPL', 'area?pa=LBPL', 'backup?pa=LBPL', 'storage']) expect(JSON.stringify((await call('admin', p)).body), p).not.toContain(JSON.parse(raw).c);
  });
  it('applies Role Manager at once, field by field', async () => {
    expect((await call('lbpl', 'stations/z6-111', 'PUT', { location: 'Barangay X' })).status).toBe(200);
    for (const b of [{ auto_sync: 0 }, { limits: '{}' }, { location: 'y', auto_sync: 0 }]) expect((await call('lbpl', 'stations/z6-111', 'PUT', b)).status, JSON.stringify(b)).toBe(403);
    const roles = (await call('admin', 'roles')).body;
    await call('admin', 'roles', 'PUT', { roles: { ...roles, user: { ...roles.user, st_station: false, add: false, st_alerts: true } } });
    expect((await call('lbpl', 'stations/z6-111', 'PUT', { location: 'z' })).status).toBe(403);
    expect((await call('lbpl', 'events', 'POST', { station_id: 'z6-111', kind: 'program', name: 'x', date_from: '2025-01-01' })).status).toBe(403);
    expect((await call('lbpl', 'stations/z6-111', 'PUT', { limits: '{}' })).status).toBe(200);
    expect((await call('lbpl', 'auth/state')).body.user.perm.add).toBe(false);
    expect((await call('lbpl', 'roles', 'PUT', { reset: true })).status).toBe(403);
    await call('admin', 'roles', 'PUT', { reset: true });
    expect((await call('admin', 'roles')).body.user.add).toBe(true);
  });
  it('installs only the chosen instruments', async () => {
    await call('admin', 'stations?pa=TPPL', 'POST', { id: 'z6-333', name: 'Tirad', instruments: ['ZL6 Data Logger', 'ATMOS 14 Air Sensor', 'Unknown'] });
    expect((await call('admin', 'instruments?pa=TPPL')).body.map((x: any) => x.name).sort()).toEqual(['ATMOS 14 Air Sensor', 'ZL6 Data Logger']);
  });
  it('recycles, backs up and restores inside one area', async () => {
    await call('lbpl', 'events', 'POST', { station_id: 'z6-111', kind: 'disaster', name: 'Typhoon', date_from: '2025-11-10', cost: '5' });
    const ev = (await call('lbpl', 'events')).body.find((e: any) => e.name === 'Typhoon');
    const plan = (await call('admin', 'backup?pa=LBPL')).body, rows: Record<string, any[]> = {};
    for (const t of Object.keys(plan.tables)) rows[t] = (await call('admin', `backup?pa=LBPL&table=${t}&n=0`)).body;
    expect(rows.readings.length).toBe(plan.tables.readings);
    expect((await call('admin', 'backup?pa=LBPL&table=area_settings')).status).toBe(400);
    expect((await call('admin', 'backup?pa=LBPL&table=recycle')).status).toBe(400);
    await call('lbpl', `events/${ev.id}`, 'DELETE');
    expect((await call('lbpl', 'bin')).status).toBe(403);
    const bin = (await call('admin', 'bin?pa=LBPL')).body.find((b: any) => b.row.includes('Typhoon'));
    expect(bin.deleted_by).toBe('lbpl');
    expect((await call('admin', `bin/${bin.id}?pa=LBPL`, 'POST', {})).status).toBe(200);
    expect((await call('lbpl', 'events')).body.find((e: any) => e.name === 'Typhoon').cost).toBe('5');
    expect((await call('lbpl', 'events')).body.find((e: any) => e.name === 'Typhoon').id).toBe(ev.id);
    // a wrong import is put right by the backup
    await call('admin', 'stations/z6-111/readings?pa=LBPL', 'POST', [row(T, 99)]);
    expect((await call('admin', 'backup?pa=BPNML', 'POST', { pa: 'LBPL', table: 'readings', rows: rows.readings })).status).toBe(400);
    for (const t of Object.keys(rows)) expect((await call('admin', 'backup?pa=LBPL', 'POST', { pa: 'LBPL', table: t, rows: rows[t] })).status, t).toBe(200);
    expect((await call('admin', 'stations/z6-111/readings?pa=LBPL&from=2025-11-11&to=2025-11-11')).body[0].temp).toBe(25);
    expect((await call('admin', 'backup?pa=LBPL', 'POST', { pa: 'LBPL', table: 'events', rows: [{ id: 1, 'name) --': 1 }] })).status).toBe(400);
  });
  it('saves the title, about text and area names for everyone', async () => {
    expect((await call('lbpl', 'site', 'PUT', { name: 'x' })).status).toBe(403);
    expect((await call('admin', 'site', 'PUT', { logo: 'data:text/html;base64,PHNjcmlwdD4=' })).status).toBe(400);
    expect((await call('admin', 'site', 'PUT', { name: 'AWS Region 1' })).status).toBe(200);
    expect((await call('', 'auth/state')).body.site.name).toBe('AWS Region 1');
    expect((await call('admin', 'area-name/LBPL', 'PUT', { name: 'New Name PL' })).status).toBe(200);
    const o = (await call('lbpl', 'overview')).body;
    expect([o.areas[0].name, o.stations[0].protected_area]).toEqual(['New Name PL', 'New Name PL']);
  });
  it('pages and filters the readings of its own area only', async () => {
    const at = (d: string) => Date.parse(d + '+08:00') / 1000;
    await call('admin', 'stations?pa=SPL', 'POST', { id: 'z6-444', name: 'Pages' });
    await call('admin', 'stations/z6-444/readings?pa=SPL', 'POST', ['2024-12-31T23:45', '2025-01-01T00:00', '2025-03-31T23:45', '2025-04-01T00:00', '2026-01-15T12:00'].map((d, i) => row(at(d), i)));
    const get = async (q: string) => (await call('admin', `stations/z6-444/table?pa=SPL&${q}`)).body, temps = async (q: string) => (await get(q)).rows.map((r: any) => r.temp);
    expect(await get('size=2')).toMatchObject({ total: 5, years: [2026, 2025, 2024], rows: [{ temp: 4 }, { temp: 3 }] });
    expect(await get('size=2&page=2&count=0')).toMatchObject({ total: null, rows: [{ temp: 0 }] });
    expect(await temps('year=2025&dir=asc')).toEqual([1, 2, 3]);
    expect(await temps('quarter=1')).toEqual([4, 2, 1]);
    expect(await temps('month=1&year=2025')).toEqual([1]);
    expect(await temps('day=2024-12-31')).toEqual([0]);
    expect(await get('quarter=1&month=5')).toMatchObject({ total: 0, rows: [] });
    for (const q of ['year=x', 'size=99999', 'month=13', 'day=now']) expect((await call('admin', `stations/z6-444/table?pa=SPL&${q}`)).status, q).toBe(400);
    expect((await call('lbpl', 'stations/z6-444/table')).body.rows).toEqual([]);
    expect((await call('lbpl', 'stations/z6-444/table?pa=SPL')).status).toBe(403);
  });
  it('shows storage, and usage only with a token', async () => {
    const s = (await call('admin', 'storage')).body;
    expect(s.databases.length).toBe(5); expect(s.databases.every((d: any) => d.bytes > 0)).toBe(true);
    expect((await call('admin', 'usage')).body).toEqual({ connected: false });
    expect((await call('lbpl', 'storage')).status).toBe(403);
  });
  it('adds a ZENTRA to a listed or a new protected area', async () => {
    const add = (b: object, who = 'admin') => call(who, 'zentra-add', 'POST', { area: 'Kabayan Test Park', id: 'z6-900', name: 'Kabayan', instruments: ['ECRN-100 Rain Gauge'], ...b }), areas = async () => (await call('admin', 'overview')).body.areas;
    const before = (await areas()).length;
    expect((await add({}, 'lbpl')).status).toBe(403);
    for (const b of [{ area: 'x' }, { id: '29571' }, { name: '' }, { key: 'short' }, { id: 'z6-111' }]) expect((await add(b)).status, JSON.stringify(b)).toBe(400);
    expect((await areas()).length).toBe(before); // nothing is half saved
    const made = (await add({ key: 'zentra-key-of-kabayan' })).body;
    expect(made.code).toBe('X1');
    expect((await areas()).find((a: any) => a.code === 'X1')).toEqual({ code: 'X1', name: 'Kabayan Test Park', short: 'KTP', zentra: true });
    expect((await call('admin', 'instruments?pa=X1')).body.map((x: any) => x.name)).toEqual(['ECRN-100 Rain Gauge']);
    expect((await call('admin', 'zentra?pa=X1')).body.hint).toBe('ayan');
    expect((await call('lbpl', 'stations?pa=X1')).status).toBe(403);
    // the same area, whatever the letter case, gets a second logger instead of a second database
    expect((await add({ area: ' kabayan  test PARK', id: 'z6-901', name: 'Second' })).body.code).toBe('X1');
    expect((await areas()).length).toBe(before + 1);
    // removing: never with data, users or stations
    await call('admin', 'stations/z6-900/readings?pa=X1', 'POST', [row(T, 20)]);
    expect((await call('admin', 'stations/z6-900?pa=X1', 'DELETE')).status).toBe(400);
    expect((await call('admin', 'stations/z6-901?pa=X1', 'DELETE')).status).toBe(200);
    expect((await call('admin', 'area-name/X1', 'DELETE')).status).toBe(400);
    const two = (await add({ area: 'Second Test Park', id: 'z6-902' })).body.code;
    expect(two).toBe('X2');
    await call('admin', `stations/z6-902?pa=${two}`, 'DELETE');
    await call('admin', 'users', 'POST', { username: 'parkuser', role: 'viewer', pa: two, password: PW });
    expect((await call('admin', `area-name/${two}`, 'DELETE')).status).toBe(400);
    const uid = (await call('admin', 'users')).body.find((u: any) => u.username === 'parkuser').id; await call('admin', `users/${uid}`, 'DELETE');
    expect((await call('lbpl', `area-name/${two}`, 'DELETE')).status).toBe(403);
    expect((await call('admin', `area-name/${two}`, 'DELETE')).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await add({ area: `Extra Park ${i}`, id: `z6-91${i}` })).status).toBe(200);
    expect((await add({ area: 'One Too Many', id: 'z6-920' })).body.error).toMatch(/no spare database/);
  });
});
