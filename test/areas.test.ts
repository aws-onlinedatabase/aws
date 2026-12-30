import { readFileSync, readdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import worker from '../src/worker/index.ts';
import type { Env } from '../src/worker/env.ts';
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
  env = { ...p.env, SETUP_CODE: 'code' }; close = p.dispose;
  for (const [db, dir] of [[env.DB, 'migrations'], ...['LBPL', 'TPPL', 'BPNML', 'SPL'].map((c) => [(env as any)[`PA_${c}`], 'migrations-pa'])] as [D1Database, string][])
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
});
