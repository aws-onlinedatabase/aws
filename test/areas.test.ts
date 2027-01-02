import { open as decrypt } from './push.test.ts';
import { b64u, un64u } from '../src/worker/push.ts';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import worker from '../src/worker/index.ts';
import { inPa, type Env } from '../src/worker/env.ts';
import { zentraKey } from '../src/worker/zentra-settings.ts';
import { DAY_SQL } from '../src/worker/db.ts';
import { applyFindings, checkStation, jobs, runAll, runNow } from '../src/worker/monitor.ts';
import { KINDS } from '../src/shared/notices.ts';
import { addMonths, USUAL } from '../src/shared/care.ts';
import { finished } from '../src/shared/quarter.ts';
import { forgetAsked } from '../src/worker/usage.ts';
import { ring } from '../src/worker/care.ts';
import { KEYS } from '../src/shared/params.ts';
import { saveRows } from '../src/worker/db.ts';
import { generateKeyPairSync } from 'node:crypto';
import { google, ROOT } from './google.ts';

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
  // The real setup, plus five spare databases for the tests of new protected areas.
  const cfg = 'node_modules/.test-wrangler.json', real = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  writeFileSync(cfg, JSON.stringify({ name: real.name, compatibility_date: real.compatibility_date, vars: real.vars, d1_databases: [...real.d1_databases, ...[1, 2, 3, 4, 5].map((i) => ({ binding: `PA_X${i}`, database_name: `test-x${i}` }))].map((d: any) => ({ ...d, database_id: d.binding })) }));
  const p = await getPlatformProxy<Env>({ persist: false, configPath: cfg });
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
  it('gives a Chief one area or all of them, and nobody else more than one', async () => {
    const add = (username: string, role: string, pa?: string) => call('admin', 'users', 'POST', { username, role, pa, password: PW }), codes = async (w: string) => (await call(w, 'overview')).body.areas.map((a: any) => a.code).sort();
    for (const r of ['pasu', 'user', 'viewer', 'admin']) expect((await add('toomuch', r, '*')).status, r).toBe(400);
    for (const r of ['pasu', 'chief']) expect((await add('noarea', r)).status, r).toBe(400);
    expect((await add('nope', 'boss', 'LBPL')).status).toBe(400);
    for (const [n, r, pa] of [['chiefall', 'chief', '*'], ['chiefone', 'chief', 'LBPL'], ['pasu1', 'pasu', 'LBPL']]) { expect((await add(n, r, pa)).status).toBe(200); await call(n, 'auth/login', 'POST', { username: n, password: PW }); await call(n, 'auth/password', 'POST', { current: PW, password: PW + n }); }
    expect(await codes('chiefall')).toEqual(['BPNML', 'LBPL', 'SPL', 'TPPL']); expect(await codes('chiefone')).toEqual(['LBPL']); expect(await codes('pasu1')).toEqual(['LBPL']);
    expect((await call('chiefall', 'stations')).status).toBe(400); expect((await call('chiefall', 'stations?pa=BPNML')).body.length).toBe(1);
    for (const w of ['chiefone', 'pasu1']) expect((await call(w, 'stations?pa=BPNML')).status, w).toBe(403);
    // alerts yes; ZENTRA key, accounts and system settings no
    expect((await call('pasu1', 'contacts')).status).toBe(200); expect((await call('chiefall', 'contacts?pa=BPNML')).status).toBe(200);
    for (const w of ['chiefall', 'pasu1']) for (const r of ['users', 'roles', 'storage', 'activity', 'mail', 'zentra?pa=LBPL', 'backup?pa=LBPL']) expect((await call(w, r)).status, `${w} ${r}`).toBe(403);
    // taken back at once, also when the type changes
    const id = (await call('admin', 'users')).body.find((u: any) => u.username === 'chiefall').id;
    expect((await call('admin', `users/${id}`, 'PUT', { role: 'pasu' })).status).toBe(400);
    expect((await call('admin', `users/${id}`, 'PUT', { role: 'pasu', pa: 'LBPL' })).status).toBe(200);
    expect(await codes('chiefall')).toEqual(['LBPL']); expect((await call('chiefall', 'stations?pa=BPNML')).status).toBe(403);
    for (const u of (await call('admin', 'users')).body) if (['chiefall', 'chiefone', 'pasu1'].includes(u.username)) await call('admin', `users/${u.id}`, 'DELETE');
  });
  it('asks administrators to choose an area, and refuses unknown ones', async () => {
    expect((await call('admin', 'stations')).status).toBe(400);
    for (const c of ['NOPE', 'DB', '__proto__', 'LBPL%00']) expect((await call('admin', `stations?pa=${c}`)).status, c).toBe(404);
    expect((await call('', 'overview')).status).toBe(401);
  });
  it('checks every area on schedule', async () => {
    for (const [pa, id] of [['LBPL', 'z6-111'], ['BPNML', 'z6-222']]) await call('admin', `stations/${id}?pa=${pa}`, 'PUT', { auto_sync: 1, auto_check: 1 });
    const jobs: Promise<unknown>[] = [];
    await (worker.scheduled as any)({}, env, { waitUntil: (p: Promise<unknown>) => jobs.push(p) });
    await Promise.all(jobs);
    const al = (await call('admin', 'overview')).body.alerts;
    expect(al.filter((a: any) => a.rule === 'offline').map((a: any) => [a.pa, a.station_id]).sort()).toEqual([['BPNML', 'z6-222'], ['LBPL', 'z6-111']]);
    expect((await call('lbpl', 'alerts')).body.every((a: any) => a.station_id === 'z6-111')).toBe(true);
  });
  it('writes with the first AI service, then the backup, and asks before a paid one', async () => {
    const K = 'gemini-test-key-1234567', C = 'claude-test-key-7654321', real = globalThis.fetch, days = Array.from({ length: 12 }, (_, i) => i), at = (i: number) => Date.UTC(2025, 6, 1 + i) / 1000;
    let cf = 'Sunny days were warm. 999 is wrong.', gm = 200; const asked: string[] = [];
    expect((await call('admin', 'stations/z6-111/readings?pa=LBPL', 'POST', days.map((i) => [at(i), ...KEYS.map((k) => (k === 'temp' ? 20 + i : k === 'solar' ? 100 + i * 10 : null))]))).status).toBe(200);
    (env as any).AI = { run: async (_: string, b: any) => { asked.push(b.messages[1].content); if (cf === 'limit') throw new Error('3036: you have used up your daily free allocation of 10,000 neurons'); return { response: cf, usage: { prompt_tokens: 1000, completion_tokens: 200 } }; } };
    globalThis.fetch = (async (u: any) => { u = String(u); const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s }); if (u.includes('v1beta/models?')) return J({ models: [{ name: 'models/gemini-a', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] }] }); if (u.includes(':generateContent')) return gm === 200 ? J({ candidates: [{ content: { parts: [{ text: 'From Gemini.' }] } }] }) : J({ error: { message: 'quota' } }, gm); if (u.includes('/v1/models')) return J({ data: [{ id: 'some-model', display_name: 'Some' }] }); return J({ content: [{ type: 'text', text: 'From Claude.' }], usage: {} }); }) as any;
    try {
      const q = { station: 'z6-111', from: '2025-07-01', to: '2025-07-12', x: 'solar', y: 'temp' }, get = 'ai/compare?' + new URLSearchParams(q);
      expect((await call('lbpl', 'ai-settings')).status).toBe(403);
      expect((await call('look', 'ai/compare', 'POST', q)).status).toBe(403);
      expect((await call('lbpl', get)).body).toEqual({ ready: true, text: null });
      const first = await call('lbpl', 'ai/compare', 'POST', q), one = first.body.text; expect(first.body.error).toBeUndefined();
      expect(one).toMatchObject({ service: 'cf', odd: ['999'], by: 'lbpl' }); expect(asked[0]).toContain('Average air temperature'); expect(asked[0]).not.toMatch(/z6-111|lbpl/i);
      // Opening it again, also the other way round, asks nothing.
      expect((await call('lbpl', 'ai/compare', 'POST', { ...q, x: 'temp', y: 'solar' })).body.text.body).toBe(one.body); expect(asked.length).toBe(1);
      expect((await call('admin', get + '&pa=BPNML')).body.text).toBeNull();
      expect((await call('admin', 'ai-settings', 'PUT', { service: 'gm', key: 'x' })).status).toBe(400);
      expect((await call('admin', 'ai-settings', 'PUT', { service: 'gm', key: K })).status).toBe(200);
      const set = (await call('admin', 'ai-settings')).body; expect(JSON.stringify(set)).not.toContain(K); expect(set.services[1]).toMatchObject({ id: 'gm', ready: true, hint: '4567', model: 'gemini-flash-latest' }); expect(set.services[0].n).toBe(1); expect(set.services[0].share).toBeCloseTo(0.0068, 3);
      expect((await env.DB.prepare("SELECT value FROM site_settings WHERE key='ai_key_gm'").first<any>()).value).not.toContain(K);
      cf = 'limit';
      expect((await call('lbpl', 'ai/compare', 'POST', { ...q, again: true })).body.text.service).toBe('gm');
      await call('admin', 'ai-settings', 'PUT', { service: 'cl', key: C }); gm = 429;
      const ask = (await call('lbpl', 'ai/compare', 'POST', { ...q, again: true })).body; expect(ask.ask).toBe('cl'); expect(ask.why).toMatch(/free limit of today.*free limit for now/);
      expect((await call('lbpl', 'ai/compare', 'POST', { ...q, again: true, agreed: 'cl' })).body.text.body).toBe('From Claude.');
      await call('admin', 'ai-settings', 'PUT', { auto: false });
      const no = await call('lbpl', 'ai/compare', 'POST', { ...q, again: true }); expect(no.status).toBe(503); expect(no.body.error).toContain('8:00 AM');
      expect((await call('admin', 'ai-settings', 'PUT', { service: 'gm', model: 'other' })).status).toBe(400);
      // A draft stays out of the report until someone approves it.
      cf = 'Rain was 84.2 mm.'; const rq = { station: 'z6-111', period: '2025-Q3', section: 'conclusion' }, list = async () => (await call('lbpl', 'ai/report?station=z6-111&period=2025-Q3')).body.drafts, inReport = async () => (await call('lbpl', 'report-texts?station=z6-111&period=2025-Q3')).body;
      expect((await call('look', 'ai/report', 'POST', { ...rq, data: 'x'.repeat(60) })).status).toBe(403);
      expect((await call('lbpl', 'ai/report', 'POST', { ...rq, section: 'introduction', data: 'x'.repeat(60) })).status).toBe(400);
      expect((await call('lbpl', 'ai/report', 'POST', { ...rq, data: `DATA rain 84.2 mm ${'x'.repeat(50)}`, more: 'Shorter.' })).body.text).toMatchObject({ body: 'Rain was 84.2 mm.', odd: [] });
      expect(await list()).toMatchObject([{ section: 'conclusion', approved_at: null }]); expect(await inReport()).toEqual([]);
      await call('lbpl', 'ai/report', 'PUT', { ...rq, body: 'Changed draft.' }); expect((await list())[0].body).toBe('Changed draft.');
      await call('lbpl', 'report-texts', 'PUT', { ...rq, body: 'Final text.', approve: true });
      expect(await inReport()).toEqual([{ section: 'conclusion', body: 'Final text.' }]); expect((await list())[0]).toMatchObject({ body: 'Final text.', approved_by: 'lbpl' });
      await call('lbpl', 'ai/report', 'PUT', { ...rq, body: '' }); expect((await list()).length).toBe(1); // an approved text is not a draft any more
      await call('lbpl', 'report-texts', 'PUT', { ...rq, body: '' }); expect([await inReport(), await list()]).toEqual([[], []]);
      for (const service of ['gm', 'cl']) await call('admin', 'ai-settings', 'PUT', { service, key: '' });
      expect((await call('admin', 'ai-settings')).body.services.filter((x: any) => x.ready).length).toBe(1);
    } finally { globalThis.fetch = real; delete (env as any).AI; }
    // Without the summer days of this test, the later ones find the area as before.
    for (const t of ['readings', 'days', 'ai_texts']) await (env as any).PA_LBPL.prepare(t === 'ai_texts' ? 'DELETE FROM ai_texts' : t === 'days' ? "DELETE FROM days WHERE day LIKE '2025-07%'" : `DELETE FROM readings WHERE ts<${at(20)}`).run();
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
    expect(await get('size=2&page=2')).toMatchObject({ total: 5, rows: [{ temp: 0 }] });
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
    expect((await call('admin', 'usage')).body).toMatchObject({ connected: false, errors: [] });
    expect((await call('lbpl', 'storage')).status).toBe(403);
  });
  it('adds a ZENTRA to a listed or a new protected area', async () => {
    const add = (b: object, who = 'admin') => call(who, 'zentra-add', 'POST', { area: 'Kabayan Test Park', id: 'z6-900', name: 'Kabayan', instruments: ['ECRN-100 Rain Gauge'], ...b }), areas = async () => (await call('admin', 'overview')).body.areas;
    const before = (await areas()).length;
    expect((await add({}, 'lbpl')).status).toBe(403);
    for (const b of [{ area: 'x' }, { id: '29571' }, { name: '' }, { key: 'short' }, { id: 'z6-111' }]) expect((await add(b)).status, JSON.stringify(b)).toBe(400);
    expect((await areas()).length).toBe(before); // nothing is half saved
    const real = globalThis.fetch;
    let made: any, second: any;
    try {
      // a key that ZENTRA refuses saves nothing, not even the new protected area
      globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch;
      const no = await add({ key: 'zentra-key-of-kabayan' });
      expect([no.status, no.body.error]).toEqual([400, 'ZENTRA rejected the API key']);
      expect((await areas()).length).toBe(before);
      globalThis.fetch = (async () => Response.json({ values: [], sensor_errors: [] })) as typeof fetch;
      made = (await add({ key: 'zentra-key-of-kabayan' })).body;
      second = (await add({ area: ' kabayan  test PARK', id: 'z6-901', name: 'Second' })).body; // with the key the area has
    } finally { globalThis.fetch = real; }
    expect(made.code).toBe('X1');
    expect((await call('admin', 'stations?pa=X1')).body[0]).toMatchObject({ auto_check: 1, check_every: 15, auto_sync: 1, sync_every: 1440 });
    expect((await call('admin', 'stations/z6-900?pa=X1', 'PUT', { auto_check: 0, auto_sync: 0 })).status).toBe(200);
    expect((await areas()).find((a: any) => a.code === 'X1')).toEqual({ code: 'X1', name: 'Kabayan Test Park', short: 'KTP', zentra: true });
    expect((await call('admin', 'instruments?pa=X1')).body.map((x: any) => x.name)).toEqual(['ECRN-100 Rain Gauge', 'ECRN-100 Rain Gauge']);
    expect((await call('admin', 'zentra?pa=X1')).body.hint).toBe('ayan');
    expect((await call('lbpl', 'stations?pa=X1')).status).toBe(403);
    // the same area, whatever the letter case, gets a second logger instead of a second database
    expect(second.code).toBe('X1');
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
    expect((await call('admin', 'overview')).body.spare).toBe(0);
  });
  it('lets an administrator reset and edit any account, the own one too', async () => {
    await call('admin', 'users', 'POST', { username: 'second.admin', role: 'admin', password: PW });
    const id = (await call('admin', 'users')).body.find((u: any) => u.username === 'second.admin').id, own = (b: object, m = 'PUT') => call('two', `users/${id}`, m, b);
    await call('two', 'auth/login', 'POST', { username: 'second.admin', password: PW }); await call('two', 'auth/password', 'POST', { current: PW, password: PW + 2 }); await call('twophone', 'auth/login', 'POST', { username: 'second.admin', password: PW + 2 });
    expect((await own({ role: 'admin', name: 'Second Admin', email: 'two@example.com' })).status).toBe(200);
    for (const b of [{ role: 'viewer', pa: 'LBPL' }, { disabled: true }]) expect((await own(b)).status).toBe(400);
    expect((await call('two', `users/${id}`, 'DELETE')).status).toBe(400);
    expect((await own({ password: 'temp-pass-word-1' })).status).toBe(200);
    expect((await call('twophone', 'overview')).status).toBe(401); expect((await call('two', 'overview')).status).toBe(403);
    expect((await call('two', 'auth/login', 'POST', { username: 'second.admin', password: 'temp-pass-word-1' })).body.user).toMatchObject({ must_change: true, name: 'Second Admin', email: 'two@example.com' });
    await call('admin', `users/${id}`, 'PUT', { password: PW + 3 }); expect((await call('two', 'overview')).status).toBe(401);
    await call('admin', `users/${id}`, 'DELETE');
  });
  it('resets a forgotten password by email', async () => {
    const got: string[] = []; let auth = 235;
    (env as any).MAIL_PIPE = () => {
      const a = new TransformStream<Uint8Array>(), out = a.writable.getWriter(), dec = new TextDecoder(), put = (t: string) => { out.write(new TextEncoder().encode(t + '\r\n')).catch(() => {}); };
      let data = false, buf = ''; put('220 hi');
      const writable = new WritableStream<Uint8Array>({ write(c) {
        buf += dec.decode(c);
        if (data) { if (buf.endsWith('\r\n.\r\n')) { got.push(buf); buf = ''; data = false; put('250 ok'); } return; }
        const l = buf; buf = '';
        if (l.startsWith('EHLO')) put('250-one\r\n250 two'); else if (l.startsWith('AUTH')) put(`${auth} auth`); else if (l.startsWith('DATA')) { data = true; put('354 go'); } else if (!l.startsWith('QUIT')) put('250 ok');
      } });
      return { readable: a.readable, writable, close: async () => {} };
    };
    const read = (m: string) => m.split('base64\r\n\r\n').slice(1).map((x) => Buffer.from(x.split('\r\n--')[0], 'base64').toString()), post = (path: string, b: object, who = 'nobody') => call(who, `auth/${path}`, 'POST', b), NEW = 'a brand new password';
    await call('admin', 'users', 'POST', { username: 'forgetful', role: 'viewer', pa: 'LBPL', password: PW, email: ' Forget@Example.com ' });
    expect((await call('admin', 'users', 'POST', { username: 'copycat', role: 'viewer', pa: 'LBPL', password: PW, email: 'forget@example.com' })).body.error).toMatch(/already uses this email/);
    // not set up yet; only administrators set it up; a refused password is not saved
    expect((await call('nobody', 'auth/state')).body.can_reset).toBe(false);
    expect((await post('forgot', { email: 'forget@example.com' })).status).toBe(400);
    expect((await call('lbpl', 'mail')).status).toBe(403);
    const set = (b: object) => call('admin', 'mail', 'PUT', { from: 'sender@gmail.com', password: 'abcd efgh ijkl mnop', ...b });
    for (const b of [{ from: 'x' }, { from: 'a@b.com\r\nRCPT TO:<c@d.com>' }, { password: 'normal password' }]) expect((await set(b)).status).toBe(400);
    auth = 535; expect((await set({})).body.error).toMatch(/did not accept/); expect((await call('admin', 'mail')).body.from).toBe(null);
    auth = 235; expect((await set({})).body.from).toBe('sender@gmail.com'); expect(got.length).toBe(1);
    expect(JSON.stringify(await env.DB.prepare("SELECT value FROM site_settings WHERE key='mail'").first())).not.toMatch(/abcd|mnop/);
    // an unknown address gets the same answer and no email
    expect((await post('forgot', { email: 'nobody@example.com' })).body).toEqual({ ok: true }); expect(got.length).toBe(1);
    expect((await post('forgot', { email: 'FORGET@example.com' })).body).toEqual({ ok: true }); expect(got.length).toBe(2);
    expect(got[1]).toContain('To: <forget@example.com>');
    const link = (m: string) => /https:\/\/x\/#\/reset=([\w-]+)/.exec(read(m)[0])![1], t = link(got[1]);
    expect(read(got[1])[1]).toContain(t);
    expect(read(got[1])[1]).toMatch(/https:\/\/x\/email\/banner\.jpg[^]*\/api\/auth\/logo[^]*Username/); expect(read(got[1])[1]).not.toMatch(/\{\{|undefined/);
    expect((await env.DB.prepare('SELECT id FROM password_resets').first<{ id: string }>())!.id).not.toBe(t);
    await post('forgot', { email: 'forget@example.com' }); // a newer link replaces the older one
    expect((await post('reset', { token: t, password: NEW })).status).toBe(400);
    const t2 = link(got[2]);
    expect((await post('reset', { token: t2, password: 'short' })).status).toBe(400);
    await post('login', { username: 'forgetful', password: PW }, 'oldphone');
    const done = await post('reset', { token: t2, password: NEW }, 'forget');
    expect(done.body.user).toMatchObject({ username: 'forgetful', must_change: false, email: 'forget@example.com' });
    expect((await call('forget', 'overview')).status).toBe(200); expect((await call('oldphone', 'overview')).status).toBe(401);
    expect((await post('reset', { token: t2, password: NEW + 1 })).status).toBe(400);
    expect((await post('login', { username: 'forgetful', password: PW })).status).toBe(401);
    // the username works too; one without an email, or unknown, gets the same answer and no email
    const n0 = got.length;
    for (const who of ['look', 'no.such.user']) expect((await post('forgot', { who })).body).toEqual({ ok: true });
    expect(got.length).toBe(n0);
    expect((await post('forgot', { who: 'not a name' })).status).toBe(400);
    expect((await post('forgot', { who: ' Forgetful ' })).body).toEqual({ ok: true });
    expect(got.length).toBe(n0 + 1); expect(got[n0]).toContain('To: <forget@example.com>');
    // expired, too many, disabled
    expect((await post('forgot', { email: 'forget@example.com' })).status).toBe(200);
    expect((await post('forgot', { email: 'forget@example.com' })).status).toBe(429);
    await env.DB.prepare('UPDATE password_resets SET expires_at=1').run();
    expect((await post('reset', { token: link(got.at(-1)!), password: NEW })).status).toBe(400);
    // the own email needs the password
    expect((await post('email', { email: 'new@example.com', current: 'wrong' }, 'forget')).status).toBe(401);
    expect((await post('email', { email: 'new@example.com', current: NEW }, 'forget')).body.user.email).toBe('new@example.com');
    const id = (await call('admin', 'users')).body.find((u: any) => u.username === 'forgetful').id;
    await call('admin', `users/${id}`, 'PUT', { disabled: true });
    const n = got.length; expect((await post('forgot', { email: 'new@example.com' })).status).toBe(200); expect(got.length).toBe(n);
    await call('admin', `users/${id}`, 'DELETE'); await call('admin', 'mail', 'DELETE'); delete (env as any).MAIL_PIPE;
    await env.DB.prepare('DELETE FROM login_failures').run();
  });
  it('invites a new person with a link', async () => {
    const post = (path: string, b: object, who = 'nobody') => call(who, `auth/${path}`, 'POST', b), NEW = 'my very own password';
    const made = (await call('admin', 'users', 'POST', { username: 'invited', name: 'New Person', role: 'viewer', pa: 'LBPL', email: 'in@example.com' })).body, row = async () => (await call('admin', 'users')).body.find((u: any) => u.username === 'invited');
    expect(made.token.length).toBeGreaterThan(40); expect((await row()).invited).toBeGreaterThan(Date.now() / 1000 + 6 * 86400);
    expect((await env.DB.prepare('SELECT id FROM invites').first<{ id: string }>())!.id).not.toBe(made.token);
    expect((await post('invite', { token: made.token })).body).toEqual({ username: 'invited', name: 'New Person', email: 'in@example.com' });
    expect((await post('invite', { token: 'x'.repeat(43) })).status).toBe(400);
    // an invitation is not a reset link; a reset request leaves it working
    expect((await post('reset', { token: made.token, password: NEW })).status).toBe(400);
    // only administrators make links; a new one replaces the older one
    expect((await call('look', `users/${made.id}/invite`, 'POST', {})).status).toBe(403);
    const t2 = (await call('admin', `users/${made.id}/invite`, 'POST', {})).body.token;
    expect((await post('join', { token: made.token, password: NEW })).status).toBe(400);
    expect((await call('admin', `users/${made.id}/invite`, 'POST', { token: made.token })).body.error).toMatch(/replaced/);
    // a corrected email, a disabled account and an old link do not work
    await call('admin', `users/${made.id}`, 'PUT', { role: 'viewer', pa: 'LBPL', email: 'in@example.com' }); expect((await post('invite', { token: t2 })).status).toBe(200);
    await call('admin', `users/${made.id}`, 'PUT', { role: 'viewer', pa: 'LBPL', email: 'right@example.com' }); expect((await post('invite', { token: t2 })).status).toBe(400); expect((await row()).invited).toBe(0);
    const t3 = (await call('admin', `users/${made.id}/invite`, 'POST', {})).body.token;
    await call('admin', `users/${made.id}`, 'PUT', { disabled: true }); expect((await post('invite', { token: t3 })).status).toBe(400); await call('admin', `users/${made.id}`, 'PUT', { disabled: false });
    expect((await post('join', { token: t3, password: 'short' })).status).toBe(400);
    const done = await post('join', { token: t3, password: NEW }, 'invited');
    expect(done.status).toBe(200); expect(done.body.user).toMatchObject({ username: 'invited', must_change: false, pa: 'LBPL' }); expect((await call('invited', 'overview')).status).toBe(200);
    expect((await post('join', { token: t3, password: NEW + 1 })).status).toBe(400); expect((await row()).invited).toBeNull();
    expect((await call('admin', `users/${made.id}/invite`, 'POST', {})).body.error).toMatch(/already set a password/);
    expect((await post('login', { username: 'invited', password: NEW }, 'invited2')).status).toBe(200);
    await call('admin', `users/${made.id}`, 'DELETE');
  });
  it('reads the daily summaries instead of every reading', async () => {
    const db = (env as any).PA_TPPL as D1Database, T0 = Date.parse('2025-01-01T00:00:00Z') / 1000 - 28800, N = 96 * 365;
    expect((await call('admin', 'stations?pa=TPPL', 'POST', { id: 'z6-334', name: 'Tirad' })).status).toBe(200);
    const make = (i: number) => [T0 + i * 900, ...KEYS.map((k, j) => (k === 'wdir' ? (i * 7) % 360 : k === 'rh' ? 60 + (i % 40) : k === 'temp' ? 20 + (i % 13) : k === 'press' ? 990 : j % 5 ? (i % 11) / 4 : null))];
    for (let i = 0; i < N; i += 2000) expect((await call('admin', 'stations/z6-334/readings?pa=TPPL', 'POST', Array.from({ length: Math.min(2000, N - i) }, (_, k) => make(i + k)))).status).toBe(200);
    // the same numbers as working them out from the readings
    const days = (await call('admin', 'stations/z6-334/daily?pa=TPPL&from=2025-01-01&to=2025-12-31')).body;
    const raw = (await db.prepare("SELECT date(ts+28800,'unixepoch') day, COUNT(*) n, AVG(temp) temp, MIN(rh) rhmin, SUM(rain_atmos) rain_atmos, SUM(cos(radians(wdir))) wy, AVG(vwc) vwc FROM readings WHERE station_id='z6-334' GROUP BY day ORDER BY day").all<any>()).results;
    expect(days.length).toBe(365);
    raw.forEach((x, i) => expect(days[i]).toMatchObject(x));
    // the cost of each page, in rows read
    let read = 0; const spy = (d: any): any => new Proxy(d, { get: (o, k) => k === 'prepare' ? (q: string) => wrap(o.prepare(q)) : k === 'batch' ? async (l: any[]) => { const x = await o.batch(l.map((y) => y.raw0 ?? y)); x.forEach((y: any) => { read += y.meta.rows_read; }); return x; } : typeof o[k] === 'function' ? o[k].bind(o) : o[k] });
    const wrap = (s: any): any => ({ raw0: s, bind: (...a: any[]) => wrap(s.bind(...a)), all: async () => { const x = await s.all(); read += x.meta.rows_read; return x; }, run: async () => { const x = await s.run(); read += x.meta.rows_read; return x; }, first: async () => { const x = await s.all(); read += x.meta.rows_read; return x.results[0] ?? null; } });
    const real = env; env = { ...env, PA_TPPL: spy(db) } as any;
    const cost = async (path: string, max: number) => { read = 0; const x = await call('admin', path); expect(x.status, path).toBe(200); console.log('rows read', path.slice(0, 60), read); expect(read, path).toBeLessThanOrEqual(max); return x.body; };
    await cost('stations/z6-334/daily?pa=TPPL&from=2020-01-01&to=2025-12-31', 400);
    const lastPage = await cost('stations/z6-334/table?pa=TPPL&page=175&size=200', 1000);
    expect(lastPage.total).toBe(N); expect(lastPage.rows.length).toBe(N - 35000); expect(lastPage.rows.at(-1).ts).toBe(T0);
    const mid = await cost('stations/z6-334/table?pa=TPPL&page=7&size=200&quarter=2&dir=asc', 1000), q2 = Date.parse('2025-04-01T00:00:00Z') / 1000 - 28800;
    expect(mid.total).toBe(91 * 96); expect(mid.rows.map((x: any) => x.ts)).toEqual(Array.from({ length: 200 }, (_, i) => q2 + (1400 + i) * 900));
    await cost('storage', 900); await cost('overview', 60); await cost('backup?pa=TPPL', 900);
    expect((await cost(`backup?pa=TPPL&table=readings&station=z6-334&ts=${T0 + 30000 * 900}`, 2100)).length).toBe(2000);
    env = real;
    // the same file again writes no reading, a changed value does, and its day follows
    const count = async (rows: unknown[]) => { const before = (await db.prepare('SELECT total_changes() n').first<{ n: number }>())!.n; await call('admin', 'stations/z6-334/readings?pa=TPPL', 'POST', rows); return (await db.prepare('SELECT total_changes() n').first<{ n: number }>())!.n - before; };
    expect(await count(Array.from({ length: 960 }, (_, k) => make(k)))).toBeLessThanOrEqual(20);
    await call('admin', 'stations/z6-334/readings?pa=TPPL', 'POST', [row(T0, 99)]);
    expect((await call('admin', 'stations/z6-334/daily?pa=TPPL&from=2025-01-01&to=2025-01-01')).body[0].hi).toBeGreaterThan(98);
  }, 60000);
  it('fills the summaries of data stored before them with the same sums', () => { expect(readFileSync('migrations-pa/0015_instrument_counts.sql', 'utf8')).toContain(DAY_SQL); });
  it('keeps an activity log that only administrators see', async () => {
    const get = async (q = '') => (await call('admin', `activity?${q}`)).body;
    await call('lbpl', 'auth/login', 'POST', { username: 'lbpl', password: 'my wrong password' });
    await call('lbpl', 'auth/login', 'POST', { username: 'lbpl', password: 'my wrong password' });
    await call('lbpl', 'auth/login', 'POST', { username: 'secret typed here', password: 'x' });
    let l = await get('limit=2');
    expect(l.rows.map((x: any) => [x.action, x.who, x.n])).toEqual([['login_failed', 'Unknown username', 1], ['login_failed', 'lbpl', 2]]);
    expect(l.more).toBe(true); expect(JSON.stringify(await get('limit=500'))).not.toMatch(/secret typed|wrong password/);
    for (let i = 0; i < 3; i++) await call('lbpl', 'stations/z6-111/readings', 'POST', [row(T + 90000 + i * 900, 1), row(T + 95400 + i * 900, 2)]);
    expect((await get('limit=1')).rows[0]).toMatchObject({ action: 'import', who: 'lbpl', record: 'z6-111', pa: 'LBPL', n: 6 });
    await call('lbpl', 'events', 'POST', { station_id: 'z6-111', kind: 'program', name: '100% tree_planting', date_from: '2025-05-01' });
    expect((await get('q=100%25 tree_')).rows.map((x: any) => x.detail)).toEqual(['100% tree_planting']);
    expect((await get('q=added a record')).rows[0]).toMatchObject({ action: 'create', tbl: 'events' });
    expect((await get('q=lidlidda')).rows.every((x: any) => x.pa === 'LBPL')).toBe(true);
    const first = (await get('limit=1')).rows[0].id;
    expect((await get(`limit=1&before=${first}`)).rows[0].id).toBeLessThan(first);
    expect((await call('lbpl', 'events', 'POST', { station_id: 'z6-222', name: 'x' })).status).toBe(400);
    expect((await get('limit=1')).rows[0].id).toBe(first); // what was refused is not listed
    for (const m of ['GET', 'DELETE']) expect((await call('lbpl', 'activity', m, m === 'GET' ? undefined : { confirm: 'DELETE' })).status).toBe(403);
    expect((await call('admin', 'activity', 'DELETE', {})).status).toBe(400);
    expect((await call('admin', 'activity', 'DELETE', { confirm: 'DELETE' })).body.deleted).toBeGreaterThan(5);
    l = await get(); expect(l.rows.map((x: any) => x.action)).toEqual(['audit_clear']);
  });
  it('lists its own errors, and explains a used-up daily limit', async () => {
    const real = env, fail = (m: string) => { env = { ...real, PA_LBPL: { prepare: () => { throw new Error(m); }, batch: () => { throw new Error(m); } } } as any; };
    fail('D1_ERROR: boom'); expect((await call('admin', 'events/12?pa=LBPL', 'DELETE')).status).toBe(500); await call('admin', 'events/13?pa=LBPL', 'DELETE');
    fail("D1_ERROR: Your account has exceeded D1's free tier daily limits: rows read"); expect(await call('admin', 'events?pa=LBPL')).toMatchObject({ status: 503, body: { error: expect.stringContaining('8:00 AM') } });
    env = real;
    expect((await call('admin', 'usage')).body.errors).toMatchObject([{ method: 'DELETE', path: '/api/events/:id', n: 2, msg: 'D1_ERROR: boom' }]);
  });
  it('says paused, not offline, when the free writes are used up', async () => {
    const real = env, db = inPa(env, 'LBPL')!.DB, was = await db.prepare('SELECT auto_check a, last_check_at l FROM stations WHERE id=?').bind('z6-111').first<any>(), set = (a: number, l: number | null) => db.prepare('UPDATE stations SET auto_check=?, last_check_at=? WHERE id=?').bind(a, l, 'z6-111').run(), now = Math.floor(Date.now() / 1000);
    const see = async () => { forgetAsked(); return (await call('lbpl', 'overview')).body.stations.find((s: any) => s.id === 'z6-111').paused ?? false; };
    const central = { prepare: (q: string) => (q.includes("'write_test'") ? { bind: () => ({ run: async () => { throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row write limit."); } }) } : real.DB.prepare(q)), batch: (x: any) => real.DB.batch(x) };
    await set(1, now - 7200); expect(await see()).toBe(false); // late, but writes work
    env = { ...real, DB: central } as any; expect(await see()).toBe(true); expect((await call('lbpl', 'overview')).body.stations[0].paused).toBe(true);
    await set(1, now - 60); expect(await see()).toBe(false); await set(0, null); expect(await see()).toBe(false);
    env = real; await set(was.a, was.l); forgetAsked();
  });
  it("shows Cloudflare's count and warns near a limit", async () => {
    const d = new Date().toISOString().slice(0, 10), real = globalThis.fetch; let asked = 0, bad = false;
    globalThis.fetch = (async (_u: string, o: any) => { asked++; const q = JSON.parse(o.body).query; return Response.json(bad ? { errors: [{ message: 'not authorized' }] } : { data: { viewer: { accounts: [q.includes('d1Queries') ? { q: [{ count: 4, sum: { rowsRead: 400 }, dimensions: { query: 'SELECT * FROM readings r JOIN days d' } }] } : { d: [{ sum: { rowsRead: 4_100_000, rowsWritten: 5 }, dimensions: { date: d } }], w: [{ sum: { requests: 10, errors: 1 }, quantiles: { cpuTimeP50: 1500, cpuTimeP99: 9000 }, dimensions: { date: d, scriptName: 'aws' } }] }] } } }); }) as any;
    try {
      bad = true; expect((await call('admin', 'usage', 'PUT', { token: 'a'.repeat(30) })).status).toBe(400); expect((await call('admin', 'usage')).body.connected).toBe(false);
      bad = false; expect((await call('admin', 'usage', 'PUT', { token: 'a'.repeat(30) })).status).toBe(200);
      const u = (await call('admin', 'usage')).body; expect(u.days[d]).toEqual({ requests: 10, stopped: 1, cpu50: 1.5, cpu99: 9, rowsRead: 4_100_000, rowsWritten: 5 });
      expect(u.top.rows).toEqual([{ what: 'Zentra readings, Daily summaries', q: 'SELECT * FROM readings r JOIN days d', runs: 4, read: 400 }]);
      const n = asked; await call('admin', 'usage'); expect(asked).toBe(n); await call('admin', 'usage?fresh=1'); expect(asked).toBe(n + 2);
      expect((await call('admin', 'overview')).body.usage).toEqual([{ what: 'Database rows read', used: 4_100_000, of: 5_000_000, share: 82 }]);
      expect((await call('lbpl', 'overview')).body.usage).toEqual([]);
      await call('admin', 'usage', 'DELETE'); expect((await call('admin', 'overview')).body.usage).toEqual([]);
    } finally { globalThis.fetch = real; }
  });
  it('checks a few stations per run, the longest waiting first', async () => {
    const now = Math.floor(Date.now() / 1000) + 86400, seen = async () => (await Promise.all(['LBPL', 'TPPL', 'BPNML'].map((c) => ((env as any)[`PA_${c}`] as D1Database).prepare('SELECT id, last_check_at t FROM stations WHERE auto_check=1').all<any>()))).flatMap((x) => x.results);
    for (let i = 0; i < 4; i++) await call('admin', 'stations?pa=TPPL', 'POST', { id: `z6-70${i}`, name: `T${i}`, auto_sync: 1, sync_every: 15, auto_check: 1 });
    await runAll(env, now); expect((await seen()).filter((x) => x.t === now).length).toBe(3);
    await runAll(env, now + 300); const s = await seen(); expect(s.filter((x) => x.t === now + 300).length).toBe(s.length - 3);
    await runAll(env, now + 600); expect((await seen()).filter((x) => x.t === now + 600).length).toBe(3);
    await runAll(env, now + 700); expect((await seen()).filter((x) => x.t === now + 700).length).toBe(s.length - 3);
    await runAll(env, now + 750); expect((await seen()).some((x) => x.t === now + 750)).toBe(false); // not again so soon
  });
  it('gives the wettest hour of each day and one week in detail', async () => {
    const T1 = Date.parse('2024-03-04T00:00:00+08:00') / 1000, at = (i: number, o: Record<string, number>) => [T1 + i * 900, ...KEYS.map((k) => o[k] ?? null)];
    await call('admin', 'stations?pa=SPL', 'POST', { id: 'z6-555', name: 'Hours' });
    // 23:00 to 24:00 holds 12 mm; 8 mm more fall in the first hour of the next day
    await call('admin', 'stations/z6-555/readings?pa=SPL', 'POST', [at(0, { rain_atmos: 1, temp: 20 }), ...[92, 93, 94, 95].map((i) => at(i, { rain_atmos: 3 })), at(96, { rain_atmos: 8, rain_ecrn: 2 }), at(97, { temp: 21 }), at(96 * 2, { temp: 22 }), at(96 * 7 - 1, { temp: 23 }), at(96 * 7, { temp: 24 })]);
    const d = (await call('admin', 'stations/z6-555/daily?pa=SPL&from=2024-03-04&to=2024-03-06')).body;
    expect(d.map((x: any) => [x.r1_atmos, x.r1_ecrn])).toEqual([[12, null], [8, 2], [null, null]]);
    const w = (await call('admin', 'stations/z6-555/week?pa=SPL&from=2024-03-04')).body;
    expect(w.length).toBe(9); const of = (r: number[], k: any) => r[KEYS.indexOf(k) + 1]; expect([w[0][0], of(w[0], 'rain_atmos'), of(w[0], 'rain_ecrn'), of(w[0], 'temp'), of(w.at(-1), 'temp')]).toEqual([T1, 1, null, 20, 23]);
    expect((await call('admin', 'stations/z6-555/week?pa=SPL&from=x')).status).toBe(400);
    expect((await call('lbpl', 'stations/z6-555/week?pa=SPL&from=2024-03-04')).status).toBe(403);
    expect((await call('lbpl', 'stations/z6-555/week?from=2024-03-04')).body).toEqual([]);
  });
  it('sends no false alarm while old readings arrive, and names a refused key', async () => {
    const now = Math.floor(Date.now() / 60000) * 60, area = inPa(env, 'SPL')!, id = 'z6-888', v = (ts: number, batt: number) => ({ timestamp: ts, sensor_name: 'ZL6', measurement: 'Battery Percent', unit: '%', value: batt, error_code: 0, reading_id: ts });
    await call('admin', 'stations?pa=SPL', 'POST', { id, name: 'Late' }); await call('admin', 'zentra?pa=SPL', 'PUT', { key: 'zentra-key-of-spl-12345' });
    const open = async () => (await call('admin', 'overview')).body.alerts.filter((a: any) => a.station_id === id).map((a: any) => [a.rule, a.severity, a.title]);
    const real = globalThis.fetch, answer = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as any; };
    try {
      await area.DB.prepare('INSERT INTO readings (station_id, ts, batt) VALUES (?,?,90)').bind(id, now - 41 * 86400).run();
      // The sync gets old readings, the check asks for the last 3 hours, in two parts when a month begins.
      globalThis.fetch = (async (u: string) => { const q = new URL(u).searchParams; return new Response(JSON.stringify({ values: [v(+q.get('end_timestamp')! - +q.get('start_timestamp')! <= 10800 ? now - 900 : now - 40 * 86400, 90)] })); }) as any;
      await runNow(area, now, id); expect(await open()).toEqual([]);
      expect((await call('admin', 'overview')).body.stations.find((s: any) => s.id === id)).toMatchObject({ behind: 1, live: JSON.stringify({ ts: now - 900, batt: 90, signal: null }) });
      answer(200, { values: [v(now - 600, 15)] }); await runNow(area, now, id); expect(await open()).toEqual([['battery', 'critical', 'Low battery']]);
      answer(200, { values: [v(now - 60, 90)] }); await runNow(area, now, id); expect(await open()).toEqual([]);
      answer(401, {}); await runNow(area, now + 600, id); expect(await open()).toEqual([]);
      await runNow(area, now + 7200, id); expect(await open()).toEqual([['offline', 'warning', 'No connection to ZENTRA']]);
      answer(200, { values: [] }); await runNow(area, now + 7200, id); expect(await open()).toEqual([['offline', 'warning', 'Station offline']]);
    } finally { globalThis.fetch = real; }
  });
  it('checks the state without saving readings, and syncs on its own schedule', async () => {
    const now = Math.floor(Date.now() / 1000 / 900) * 900, area = inPa(env, 'SPL')!, id = 'z6-999', st = async () => (await call('admin', 'overview')).body.stations.find((s: any) => s.id === id);
    await call('admin', 'stations?pa=SPL', 'POST', { id, name: 'Two', auto_check: 1, check_every: 5, sync_every: 60, instruments: ['TEROS 12 Soil Sensor'] });
    for (const b of [{ check_every: 1 }, { sync_every: 5 }, { sync_at: 1440 }, { sync_at: 7 }, { sync_at: '' }]) expect((await call('admin', `stations/${id}?pa=SPL`, 'PUT', b)).status).toBe(400);
    expect((await call('lbpl', 'stations/z6-111', 'PUT', { auto_check: 0 })).status).toBe(403);
    const real = globalThis.fetch, asked: string[] = [], M: [string, string, number | null][] = [['Battery', 'Battery Percent', 97], ['ZL6', 'Signal Strength', 80], ['TEROS 12', 'Water Content', null]];
    globalThis.fetch = (async (u: string) => { const q = new URL(u).searchParams; asked.push(+q.get('end_timestamp')! - +q.get('start_timestamp')! === 10800 ? 'check' : 'sync'); return new Response(JSON.stringify({ values: Array.from({ length: 12 }, (_, i) => M.map(([sensor_name, measurement, value]) => ({ timestamp: now - (11 - i) * 900, sensor_name, measurement, unit: '%', value, error_code: 0, reading_id: i + 1 }))).flat() })); }) as any;
    const count = async () => (await area.DB.prepare('SELECT COUNT(*) n FROM readings WHERE station_id=?').bind(id).first<{ n: number }>())!.n;
    try {
      await runNow(area, now, id, { check: true, sync: false });
      expect(await count()).toBe(0); expect(JSON.parse((await st()).live)).toEqual({ ts: now, batt: 97, signal: 80 });
      expect((await call('admin', 'overview')).body.alerts.filter((a: any) => a.station_id === id).map((a: any) => a.rule)).toEqual(['missing_teros']);
      expect((await st()).last_sync_at).toBeNull();
      await runNow(area, now, id, { check: false, sync: true }); expect(await count()).toBe(12); expect((await st()).last_check_at).toBe(now);
      asked.length = 0; await runNow(area, now + 60, id); expect(asked).toEqual(['sync']); // one question serves both
      // Only this station: the others rest.
      for (const c of ['LBPL', 'TPPL', 'BPNML', 'SPL']) await ((env as any)[`PA_${c}`] as D1Database).prepare('UPDATE stations SET auto_check=0, auto_sync=0 WHERE id<>?').bind(id).run();
      await call('admin', `stations/${id}?pa=SPL`, 'PUT', { auto_sync: 1 });
      const at = async () => { const s = await st(); return [s.last_check_at - now, s.last_sync_at - now]; };
      await runAll(env, now + 360); expect(await at()).toEqual([360, 60]);
      await runAll(env, now + 3660); expect(await at()).toEqual([3660, 3660]);
      await runAll(env, now + 3700); expect(await at()).toEqual([3660, 3660]);
    } finally { globalThis.fetch = real; }
  });
  it('syncs once a day at the chosen time in Manila', async () => {
    const t = (d: string) => Date.parse(`${d}:00+08:00`) / 1000, sync = (last: string | null, now: string, more = {}) => jobs({ auto_sync: 1, sync_every: 1440, sync_at: 360, behind: 0, last_sync_at: last ? t(last) : null, last_sync_error: null, ...more } as any, t(now)).sync;
    expect(sync(null, '2026-12-31T05:00')).toBe(true); // never synced
    expect(sync('2026-12-31T06:00', '2027-01-01T05:55')).toBe(false); expect(sync('2026-12-31T06:00', '2027-01-01T06:00')).toBe(true);
    expect(sync('2026-12-31T06:00', '2027-01-01T05:59')).toBe(true); expect(sync('2027-01-01T05:59', '2027-01-01T06:05')).toBe(false); // a minute early counts, once
    expect(sync('2026-12-31T16:56', '2027-01-01T06:00')).toBe(true); expect(sync('2027-01-01T06:00', '2027-01-01T23:55')).toBe(false); // Sync now does not move the time
    expect(sync('2026-12-31T16:56', '2026-12-31T19:55', { sync_at: 1200 })).toBe(false); expect(sync('2026-12-31T16:56', '2026-12-31T20:00', { sync_at: 1200 })).toBe(true);
    expect(sync('2026-12-31T00:00', '2026-12-31T23:55', { sync_at: 0 })).toBe(false); expect(sync('2026-12-31T00:00', '2027-01-01T00:00', { sync_at: 0 })).toBe(true);
    const last_sync_error = 'ZENTRA did not answer'; expect(sync('2027-01-01T06:00', '2027-01-01T06:50', { last_sync_error })).toBe(false); expect(sync('2027-01-01T06:00', '2027-01-01T07:00', { last_sync_error })).toBe(true); // tries again every hour
    expect(sync('2027-01-01T06:00', '2027-01-01T06:05', { behind: 1 })).toBe(true); expect(sync('2027-01-01T06:00', '2027-01-02T06:00', { auto_sync: 0 })).toBe(false);
    const id = 'z6-997'; await call('admin', 'stations?pa=SPL', 'POST', { id, name: 'Time' });
    const at = async () => (await call('admin', 'overview')).body.stations.find((s: any) => s.id === id).sync_at;
    expect(await at()).toBe(360); expect((await call('admin', `stations/${id}?pa=SPL`, 'PUT', { sync_at: 0 })).status).toBe(200); expect(await at()).toBe(0);
    await call('admin', `stations/${id}?pa=SPL`, 'DELETE');
  });
  it('keeps what ZENTRA knows about the logger, without the SIM number, and asks once a day', async () => {
    const now = Math.floor(Date.now() / 1000), area = inPa(env, 'SPL')!, id = 'z6-779', real = globalThis.fetch; let lists = 0, down = true;
    await call('admin', 'stations?pa=SPL', 'POST', { id, name: 'Device' });
    globalThis.fetch = (async (u: string) => {
      if (!u.includes('/devices?')) return Response.json({ values: [] });
      lists++; if (down) return new Response('{}', { status: 429 });
      return Response.json({ devices: [{ device_id: 'z6-1' }, { device_id: id, hardware: { firmware_version: 2.18 }, connectivity: { module: '4G', sim: '8900000000' }, settings: { logging_interval: 15, upload_frequency: 15, upload_hours: { enabled_count: 24 } }, subscription: { status: 'active', expiration_date: Date.UTC(2030, 0, 1, 4) / 1000 }, location: { latitude: 10, longitude: 120, elevation: 5 }, ports: [{ port_num: 3, sensor_short_name: 'TEROS 12', sensor_serial_number: 'T12-1', position: { value: -30, unit: 'cm' } }] }] });
    }) as any;
    const st = async () => (await area.DB.prepare('SELECT * FROM stations WHERE id=?').bind(id).first<any>())!, check = (at: number) => runNow(area, at, id, { check: true, sync: false });
    try {
      await check(now); expect(lists).toBe(1); expect((await st()).last_check_error).toBeNull(); // a refusal does not stop the check
      await check(now + 600); expect(lists).toBe(1); down = false; await check(now + 3700); expect(lists).toBe(2);
      const s = await st(); expect(s).toMatchObject({ subscription_ends: '2030-01-01', lat: 10, lon: 120, elevation_m: 5 }); expect(s.device).not.toContain('8900000000');
      expect(JSON.parse(s.device).ports).toEqual([{ n: 3, name: 'TEROS 12', serial: 'T12-1', fw: null, pos: -30, cal: null }]);
      await call('admin', `stations/${id}?pa=SPL`, 'PUT', { lat: 11, lon: 121 }); await check(now + 3800); expect(lists).toBe(2); await check(now + 95000); expect(lists).toBe(3); expect((await st()).lat).toBe(11); // the chosen place stays
    } finally { globalThis.fetch = real; }
  });
  it('stops catching up until Sync now or a CSV file with recent readings', async () => {
    const now = Math.floor(Date.now() / 1000), area = inPa(env, 'SPL')!, id = 'z6-778', real = globalThis.fetch; let asked = 0;
    await call('admin', 'stations?pa=SPL', 'POST', { id, name: 'Stop' });
    for (const c of ['LBPL', 'TPPL', 'BPNML', 'SPL']) await ((env as any)[`PA_${c}`] as D1Database).prepare('UPDATE stations SET auto_check=0, auto_sync=0 WHERE id<>?').bind(id).run();
    await area.DB.batch([area.DB.prepare('INSERT INTO readings (station_id, ts, batt) VALUES (?,?,90)').bind(id, now - 60 * 86400), area.DB.prepare('UPDATE stations SET auto_sync=1, behind=1 WHERE id=?').bind(id)]);
    await call('admin', 'zentra?pa=SPL', 'PUT', { key: 'k'.repeat(24) });
    const behind = async () => (await area.DB.prepare('SELECT behind FROM stations WHERE id=?').bind(id).first<{ behind: number }>())!.behind, post = (action: string, more = false) => call('admin', `zentra/${action}?pa=SPL`, 'POST', { station: id, more });
    let during: (() => Promise<unknown>) | null = null;
    globalThis.fetch = (async (u: string) => { asked++; await during?.(); const from = +new URL(u).searchParams.get('start_timestamp')!; return Response.json({ values: [{ timestamp: from + 900, sensor_name: 'Battery', measurement: 'Battery Percent', unit: '%', value: 90, error_code: 0 }] }); }) as any;
    try {
      expect((await post('stop')).status).toBe(200); expect(await behind()).toBe(2);
      await runAll(env, now + 7200); expect(asked).toBe(0); // the timer leaves it alone
      expect((await post('sync', true)).body.behind).toBe(2); expect(asked).toBe(0); // so does a page that was still going on
      expect((await post('sync')).body.behind).toBe(1); expect(asked).toBe(1); // Sync now goes on
      during = () => post('stop'); await post('sync', true); expect(await behind()).toBe(2); during = null; // stopped while a week was arriving
      const row = (ts: number) => [ts, ...KEYS.map(() => null)], put = (ts: number) => call('admin', `stations/${id}/readings?pa=SPL`, 'POST', [row(ts)]);
      expect((await put(now - 30 * 86400)).status).toBe(200); expect(await behind()).toBe(2); // an old file does not finish it
      expect((await put(now - 3600)).status).toBe(200); expect(await behind()).toBe(0);
      asked = 0; await runAll(env, now + 2 * 86400); expect(asked).toBeGreaterThan(0); // and the schedule goes on
    } finally { globalThis.fetch = real; }
  });
  it('catches up one week at a time, over a new month and over weeks without data', async () => {
    const t0 = Date.UTC(2026, 0, 31, 22) / 1000, back = Date.UTC(2026, 2, 20) / 1000, now = back + 20 * 3600, area = inPa(env, 'SPL')!, id = 'z6-777';
    await call('admin', 'stations?pa=SPL', 'POST', { id, name: 'Gap' });
    // Like ZENTRA: only the first calendar month (UTC) of the window, one row per day when asked for daily.
    const have = [...Array.from({ length: 17 }, (_, i) => t0 + i * 900), ...Array.from({ length: 73 }, (_, i) => back + 3600 + i * 900)], real = globalThis.fetch, big: number[] = [];
    globalThis.fetch = (async (u: string) => {
      const q = new URL(u).searchParams, a = +q.get('start_timestamp')!, z = +q.get('end_timestamp')!, m = new Date(a * 1000).getUTCMonth(); if (z <= a) return new Response('{"detail":"End time must be later than start time."}', { status: 422 }); let got = have.filter((x) => x >= a && x <= z && new Date(x * 1000).getUTCMonth() === m);
      if (q.get('aggregate') === 'daily') got = [...new Set(got.map((x) => Math.floor((x + 28800) / 86400) * 86400 - 28800))].filter((x) => x >= a); big.push(got.length);
      return Response.json({ values: got.map((timestamp) => ({ timestamp, sensor_name: 'Battery', measurement: 'Battery Percent', unit: '%', value: 90, error_code: 0 })) });
    }) as any;
    const st = () => area.DB.prepare('SELECT behind, next_reading_id c, last_sync_error e, (SELECT COUNT(*) FROM readings WHERE station_id=stations.id) n FROM stations WHERE id=?').bind(id).first<{ behind: number; c: string | null; e: string | null; n: number }>(), go = (at = now) => runNow(area, at, id, { check: false, sync: true });
    try {
      await area.DB.prepare('INSERT INTO readings (station_id, ts, batt) VALUES (?,?,90)').bind(id, t0).run();
      let i = 0; do await go(); while ((await st())!.behind && ++i < 20);
      expect(await st()).toEqual({ behind: 0, c: null, e: null, n: have.length }); expect(i).toBeLessThan(13); expect(Math.max(...big)).toBeLessThanOrEqual(673);
      // The first morning of a month: the check must see the new month too.
      const first = Date.UTC(2026, 3, 1) / 1000 + 5400, extra = [first - 7200, first - 900]; have.push(...extra);
      await runNow(area, first, id, { check: true, sync: false }); expect(JSON.parse((await area.DB.prepare('SELECT live FROM stations WHERE id=?').bind(id).first<{ live: string }>())!.live).ts).toBe(first - 900); have.splice(-2);
      // The logger is silent for two days, then sends everything at once: nothing is lost.
      const later = now + 2 * 86400; const seen: number[] = []; for (i = 0; i < 6; i++) { await go(later); seen.push((await st())!.behind); } expect(seen).toContain(0);
      have.push(...Array.from({ length: 192 }, (_, k) => now - 3600 + 900 + (k + 1) * 900)); i = 0; do await go(later); while ((await st())!.behind && ++i < 20); await go(later);
      const kept = new Set((await area.DB.prepare('SELECT ts FROM readings WHERE station_id=?').bind(id).all<{ ts: number }>()).results.map((r) => r.ts)); expect(have.filter((x) => !kept.has(x)).map((x) => (x - now) / 900)).toEqual([]);
      expect(await st()).toMatchObject({ e: null, n: new Set(have).size });
    } finally { globalThis.fetch = real; }
  });
  it('sends alerts to the devices of the area, and only there', async () => {
    const now = Math.floor(Date.now() / 60000) * 60, id = 'z6-222', area = inPa(env, 'BPNML')!, dev: Record<string, { pair: CryptoKeyPair; auth: Uint8Array; body: any }> = {};
    const add = async (who: string, host = 'fcm.googleapis.com', critical_only = false) => {
      const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair, auth = crypto.getRandomValues(new Uint8Array(16));
      const body = { endpoint: `https://${host}/send/${who}`, keys: { p256dh: b64u((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer), auth: b64u(auth) }, critical_only };
      dev[who] = { pair, auth, body }; return (await call(who, 'push', 'POST', body)).status;
    };
    await area.DB.prepare('DELETE FROM alerts WHERE station_id=?').bind(id).run(); await env.DB.prepare("UPDATE users SET pa='BPNML', role='user', disabled=0 WHERE username='bessang'").run();
    const key = (await call('look', 'push')).body.key; expect((await call('lbpl', 'push')).body.key).toBe(key); expect(un64u(key).length).toBe(65);
    expect(JSON.stringify((await env.DB.prepare('SELECT * FROM push_key').first()))).not.toContain('\\"d\\"');
    for (const h of ['evil.example', 'fcm.googleapis.com.evil.example', 'localhost', 'fcm.googleapis.com:8443', 'x@evil.example']) expect(await add('bessang', h), h).toBe(400);
    expect(await Promise.all([add('bessang'), add('lbpl'), add('look')])).toEqual([200, 200, 200]); expect(await add('admin', 'web.push.apple.com', true)).toBe(200);
    expect((await call('bessang', 'push', 'POST', { ...dev.bessang.body, keys: { p256dh: 'AAAA', auth: 'AAAA' } })).status).toBe(400);
    // Another account can neither test nor remove this device.
    expect((await call('lbpl', 'push/test', 'POST', { endpoint: dev.bessang.body.endpoint })).status).toBe(400); await call('lbpl', 'push/off', 'POST', { endpoint: dev.bessang.body.endpoint });
    expect((await call('bessang', 'push/state', 'POST', { endpoint: dev.bessang.body.endpoint })).body).toEqual({ on: true, critical_only: false, muted: [] });
    const real = globalThis.fetch, got: [string, any][] = []; let status = 201;
    globalThis.fetch = (async (u: string, o: any) => {
      const who = new URL(u).pathname.split('/').pop()!; got.push([who, JSON.parse(await decrypt(o.body, dev[who].pair, dev[who].auth))]);
      const [, t, k] = /^vapid t=(.+), k=(.+)$/.exec(o.headers.Authorization)!, [h, p, s] = t.split('.'); expect(k).toBe(key);
      expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', un64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), un64u(s), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
      expect(JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/')))).toMatchObject({ aud: new URL(u).origin }); return new Response(null, { status });
    }) as any;
    try {
      const st = (await area.DB.prepare('SELECT * FROM stations WHERE id=?').bind(id).first<any>())!, f = (rule: string, severity: string, title: string) => ({ rule, severity, title, detail: `${title}.` }) as any;
      await applyFindings(area, st, [f('signal', 'warning', 'Weak signal')], now); expect(got.map((x) => x[0])).toEqual(['bessang']);
      expect(got[0][1]).toMatchObject({ title: 'z6-222: Weak signal', body: 'Weak signal.', tag: id, url: '/?pa=BPNML&station=z6-222#/alerts', critical: false }); got.length = 0;
      await applyFindings(area, st, [f('signal', 'warning', 'Weak signal'), f('offline', 'critical', 'Station offline')], now); expect(got.map((x) => [x[0], x[1].title]).sort()).toEqual([['admin', 'z6-222: Station offline'], ['bessang', 'z6-222: Station offline']]); got.length = 0;
      await applyFindings(area, st, [f('signal', 'warning', 'Weak signal'), f('offline', 'critical', 'Station offline')], now); expect(got).toEqual([]); // nothing new, nothing sent
      await env.DB.prepare("UPDATE users SET disabled=1 WHERE username='bessang'").run(); await applyFindings(area, st, [], now); expect(got.map((x) => x[1].title)).toEqual(['z6-222: Solved: Station offline']); await env.DB.prepare("UPDATE users SET disabled=0 WHERE username='bessang'").run();
      // Each device gets only the kinds its owner chose: weak signal alone here, everything but tilt there.
      got.length = 0; await applyFindings(area, st, [], now); got.length = 0;
      const only = KINDS.map((k) => k.id).filter((k) => k !== 'signal'), three = [f('tilt', 'warning', 'Not level'), f('signal', 'warning', 'Weak signal'), f('zentra_2_100', 'critical', 'Fault')];
      await call('bessang', 'push', 'POST', { ...dev.bessang.body, muted: [...only, 'nonsense'] }); await call('admin', 'push', 'POST', { ...dev.admin.body, critical_only: false, muted: ['tilt'] });
      expect((await call('bessang', 'push/state', 'POST', { endpoint: dev.bessang.body.endpoint })).body.muted).toEqual(only);
      const by = () => Object.fromEntries(got.map((x) => [x[0], [x[1].title, x[1].body, x[1].critical]]));
      await applyFindings(area, st, three, now); expect(by()).toEqual({ bessang: ['z6-222: Weak signal', 'Weak signal.', false], admin: ['z6-222: Fault', 'Fault.\nAlso: Weak signal', true] }); got.length = 0;
      await applyFindings(area, st, three.slice(1), now); expect(got).toEqual([]); // tilt was solved, nobody asked for it
      await applyFindings(area, st, [], now); expect(by().bessang[0]).toBe('z6-222: Solved: Weak signal'); expect(got.length).toBe(2);
      // Rain is told once, to those who want it, and opens no alert.
      got.length = 0; const wet = (...x: [number, number][]) => x.map(([m, mm]) => ({ ts: now + m * 60, rain_ecrn: mm, batt: 90, signal: 90 })) as any, look = async (m: number, r: any) => checkStation(area, (await area.DB.prepare('SELECT * FROM stations WHERE id=?').bind(id).first<any>())!, now + m * 60, [], r);
      await look(0, wet([-30, 0], [-15, 1.2], [0, 2])); expect(got.filter((x) => x[1].tag === `${id}-rain_start`).map((x) => [x[0], x[1].title, x[1].url, x[1].critical])).toEqual([['admin', 'z6-222: Moderate rain', '/?pa=BPNML&station=z6-222#/', false]]);
      expect((await area.DB.prepare("SELECT COUNT(*) n FROM alerts WHERE rule='rain_start'").first<any>()).n).toBe(0);
      got.length = 0; await look(15, wet([-15, 1.2], [0, 2], [15, 0.4])); expect(got.filter((x) => x[1].tag.endsWith('rain_start'))).toEqual([]); await look(20, []); expect(JSON.parse((await area.DB.prepare('SELECT live FROM stations WHERE id=?').bind(id).first<any>()).live).rain).toBe(now + 900);
      expect((await call('lbpl', 'push/test', 'POST', { endpoint: dev.lbpl.body.endpoint })).status).toBe(200);
      status = 410; expect((await call('lbpl', 'push/test', 'POST', { endpoint: dev.lbpl.body.endpoint })).status).toBe(400); expect((await call('lbpl', 'push/state', 'POST', { endpoint: dev.lbpl.body.endpoint })).body.on).toBe(false);
    } finally { globalThis.fetch = real; await env.DB.prepare('DELETE FROM push_subs').run(); }
  });
});

describe('maintenance and report state', () => {
  const st = 'z6-111', day = (n: number) => new Date(Date.now() + 288e5 + n * 864e5).toISOString().slice(0, 10);
  it('keeps the care list, records visits and sets the next dates', async () => {
    expect((await call('look', 'care/usual', 'POST', { station: st, next_on: day(-1) })).status).toBe(403);
    for (let i = 0; i < 2; i++) expect((await call('lbpl', 'care/usual', 'POST', { station: st, next_on: day(-1) })).status).toBe(200);
    let c = (await call('look', `care?station=${st}`)).body; expect(c.tasks.length).toBe(USUAL.length);
    const g = c.tasks.find((t: any) => t.name === 'Clean the rain gauge');
    expect((await call('lbpl', 'care/visit', 'POST', { station: st, date: day(1), tasks: [g.id] })).status).toBe(400);
    expect((await call('lbpl', 'care/visit', 'POST', { station: st, date: day(0), tasks: [] })).status).toBe(400);
    expect((await call('lbpl', 'care/visit', 'POST', { station: st, date: day(0), tasks: [g.id], other: 'Changed the batteries', note: 'Leaves', people: 'A, B' })).status).toBe(200);
    c = (await call('lbpl', `care?station=${st}`)).body;
    expect(c.tasks.find((t: any) => t.id === g.id).next_on).toBe(addMonths(day(0), 1));
    expect(c.visits[0]).toMatchObject({ date: day(0), done: ['Clean the rain gauge', 'Changed the batteries'], note: 'Leaves', people: 'A, B' });
    expect((await inPa(env, 'LBPL')!.DB.prepare('SELECT gauge_cleaned_on g FROM stations WHERE id=?').bind(st).first<any>()).g).toBe(day(0));
    // A visit written down later does not move the next date back.
    await call('lbpl', 'care/visit', 'POST', { station: st, date: day(-200), tasks: [g.id] });
    c = (await call('lbpl', `care?station=${st}`)).body; expect(c.tasks.find((t: any) => t.id === g.id).next_on).toBe(addMonths(day(0), 1));
    expect((await call('lbpl', `care/${g.id}`, 'PUT', { name: 'Clean it', months: 5, next_on: day(3) })).status).toBe(400);
    expect((await call('lbpl', `care/${g.id}`, 'PUT', { name: 'Clean the rain gauge', months: 6, next_on: day(3) })).status).toBe(200);
    expect((await call('bessang', `care?station=${st}`)).body).toEqual({ tasks: [], visits: [], drive: false, remind: { on: true, time: '08:00', repeat: 'week', days: [1], day: 15 } });
    expect((await call('bessang', 'care/visit', 'POST', { station: st, date: day(0), other: 'x' })).status).toBe(400);
    expect((await call('lbpl', `care/${c.visits.at(-1).id}/visit`, 'DELETE')).status).toBe(200);
    expect((await call('lbpl', `care?station=${st}`)).body.visits.length).toBe(c.visits.length - 1);
  });
  it('ticks tasks of one day into one visit', async () => {
    const tasks = (await call('lbpl', `care?station=${st}`)).body.tasks as any[], tick = (i: number) => call('lbpl', 'care/visit', 'POST', { station: st, date: day(-400), tasks: [tasks[i].id], quick: true });
    const a = (await tick(0)).body.id; expect((await tick(1)).body.id).toBe(a); expect((await tick(1)).body.id).toBe(a);
    const v = (await call('lbpl', `care?station=${st}`)).body.visits.filter((x: any) => x.date === day(-400)); expect(v.map((x: any) => x.done)).toEqual([[tasks[0].name, tasks[1].name]]);
    expect((await call('lbpl', `care/${a}/visit`, 'DELETE')).status).toBe(200);
  });
  it('rings like an alarm until the month has a visit', async () => {
    const db = inPa(env, 'LBPL')!.DB, key = `care:${st}`, told = async (at: string) => { await ring(env, Date.parse(`${at}:00+08:00`) / 1000); return JSON.parse((await db.prepare('SELECT value FROM area_settings WHERE key=?').bind(key).first<any>())?.value ?? '{}').told; };
    const ok = { on: true, time: '08:00', repeat: 'week', days: [1, 5], day: 15 }, put = (who: string, b: object) => call(who, 'care/remind', 'PUT', { station: st, ...ok, ...b });
    expect((await put('look', {})).status).toBe(403); for (const b of [{ time: '25:00' }, { on: 1 }, { repeat: 'year' }, { days: [] }, { days: [7] }, { day: 29 }, { day: 0 }]) expect((await put('lbpl', b)).status).toBe(400);
    expect((await put('lbpl', {})).status).toBe(200); expect((await call('look', `care?station=${st}`)).body.remind).toEqual(ok);
    await db.prepare('UPDATE area_settings SET value=? WHERE key=?').bind(JSON.stringify(ok), key).run();
    // 2031-03-07 is a Friday.
    expect(await told('2031-03-07T07:55')).toBeUndefined(); expect(await told('2031-03-07T08:00')).toBe('2031-03-07'); expect(await told('2031-03-08T09:00')).toBe('2031-03-07'); expect(await told('2031-03-10T08:05')).toBe('2031-03-10');
    const rings = (at: string) => ring(env, Date.parse(`${at}T08:00:00+08:00`) / 1000);
    expect(await rings('2031-03-14')).toBe(1); expect(await rings('2031-03-14')).toBe(0);
    await db.prepare("INSERT INTO care_visits (station_id, date, done) VALUES (?,'2031-03-16','[]')").bind(st).run(); expect(await rings('2031-03-17')).toBe(0); expect(await rings('2031-04-04')).toBe(1);
    await db.prepare("DELETE FROM care_visits WHERE date='2031-03-16'").run();
    // A value saved by the first version becomes the usual alarm.
    await db.prepare('UPDATE area_settings SET value=? WHERE key=?').bind('{"day":20,"weekly":false}', key).run(); expect((await call('look', `care?station=${st}`)).body.remind).toEqual({ on: true, time: '08:00', repeat: 'week', days: [1], day: 15 });
  });
  it('follows a report until it is submitted', async () => {
    const q = `station=${st}&period=2025-Q4`, put = (who: string, b: object) => call(who, 'report-state', 'PUT', { station: st, period: '2025-Q4', ...b });
    expect((await call('lbpl', `report-state?${q}`)).body).toEqual({}); expect((await put('look', { submitted: true })).status).toBe(403);
    expect(finished((await put('lbpl', { downloaded: true, left: 2 })).body)).toBe(false); expect(finished((await put('lbpl', { downloaded: true, left: 0 })).body)).toBe(true);
    await put('lbpl', { downloaded: true, left: 2 }); expect(finished((await put('lbpl', { submitted: true })).body)).toBe(true); expect((await put('lbpl', { submitted: false })).body.submitted).toBeUndefined();
    expect((await call('lbpl', 'report-state', 'PUT', { station: st, period: '2025', submitted: true })).status).toBe(400);
    expect((await call('admin', 'site', 'PUT', { due: 0 })).status).toBe(400); expect((await call('admin', 'site', 'PUT', { due: 20 })).body.due).toBe(20); expect((await call('lbpl', 'site', 'PUT', { due: 5 })).status).toBe(403);
    await call('admin', 'site', 'PUT', { due: 15 });
  });
  it('gives the usual heat of each hour', async () => {
    expect((await call('lbpl', `stations/${st}/hours?at=${T}`)).body).toEqual([{ h: ((T + 28800) / 3600) % 24 | 0, hi: 25, n: 1 }]);
  });
});

describe('photos of visits in Google Drive', () => {
  const st = 'z6-111', date = '2026-12-04', jpg = (n = 3000) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff]); return b; }, pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const file = JSON.stringify({ type: 'service_account', client_email: 'photos@aws-test.iam.gserviceaccount.com', private_key: pem });
  const raw = (who: string, path: string, method = 'GET', body?: BodyInit, type = 'image/jpeg') => (worker.fetch as any)(new Request('https://x/api/' + path, { method, headers: { Cookie: cookies[who] ?? '', ...(body ? { 'Content-Type': type } : {}) }, body }), env, {}) as Promise<Response>;
  const visits = async (who = 'lbpl') => (await call(who, `care?station=${st}`)).body.visits as any[], up = (id: number, uid = crypto.randomUUID(), who = 'lbpl', b = jpg()) => raw(who, `care/${id}/photo?uid=${uid}&caption=Before`, 'POST', b);
  let g: Awaited<ReturnType<typeof google>>, visit = 0;
  beforeAll(async () => { g = await google(); env.DRIVE_TEST_URL = g.url; });
  afterAll(() => g.close());

  it('connects a shared drive, for administrators only, and keeps the key secret', async () => {
    visit = (await call('lbpl', 'care/visit', 'POST', { station: st, date, tasks: [], other: 'Cleaned the panel' })).body.id; expect(visit).toBeGreaterThan(0);
    expect((await up(visit)).status).toBe(503);
    for (const m of ['GET', 'PUT', 'DELETE']) expect((await call('lbpl', 'drive', m, m === 'PUT' ? { key: file, root: ROOT } : undefined)).status).toBe(403);
    expect((await call('admin', 'drive', 'PUT', { root: ROOT })).body.error).toMatch(/key file first/);
    expect((await call('admin', 'drive', 'PUT', { root: ROOT, key: '{}' })).body.error).toMatch(/not the key file/);
    expect((await call('admin', 'drive', 'PUT', { root: 'my-own-folder', key: file })).body.error).toMatch(/shared drive/);
    g.on.member = false; expect((await call('admin', 'drive', 'PUT', { root: ROOT, key: file })).body.error).toMatch(/photos@aws-test/); g.on.member = true;
    expect((await call('admin', 'drive')).body).toEqual({ email: null, root: '', name: '' });
    const r = await call('admin', 'drive', 'PUT', { root: `https://drive.google.com/drive/folders/${ROOT}?usp=sharing`, key: file });
    expect(r.body).toEqual({ email: 'photos@aws-test.iam.gserviceaccount.com', root: ROOT, name: 'AWS' });
    expect(JSON.stringify((await call('admin', 'drive')).body)).not.toContain('PRIVATE');
    expect(JSON.stringify((await env.DB.prepare('SELECT * FROM site_settings').all()).results)).not.toContain('PRIVATE KEY');
  });
  it('saves photos in the folder of the month, once each', async () => {
    const uid = crypto.randomUUID(); expect((await up(visit, uid)).status).toBe(200); expect((await up(visit, uid)).status).toBe(200); expect((await up(visit)).status).toBe(200);
    expect([...g.files.values()].filter((f) => f.bytes).map(g.pathOf)).toEqual(['LBPL/Maintenance/2026/12 December/z6-111_2026-12-04_1.jpg', 'LBPL/Maintenance/2026/12 December/z6-111_2026-12-04_2.jpg']);
    const v = (await visits('look')).find((x) => x.id === visit); expect(v.photos.map((p: any) => p.caption)).toEqual(['Before', 'Before']);
    const r = await raw('look', `care/${uid}/photo?size=small`); expect([r.status, r.headers.get('Content-Type'), (await r.arrayBuffer()).byteLength]).toEqual([200, 'image/jpeg', 3000]);
  });
  it('refuses other accounts, other areas and files that are not photos', async () => {
    const [p] = (await visits()).find((x) => x.id === visit).photos;
    expect((await up(visit, undefined, 'look')).status).toBe(403); expect((await up(visit, undefined, 'bessang')).status).toBe(404);
    expect((await raw('bessang', `care/${p.uid}/photo`)).status).toBe(404); expect((await raw('nobody', `care/${p.uid}/photo`)).status).toBe(401); expect((await raw('bessang', `care/${p.uid}/photo?pa=LBPL`)).status).toBe(403);
    expect((await call('look', `care/${p.uid}/photo`, 'DELETE')).status).toBe(403);
    expect((await up(visit, undefined, 'lbpl', new Uint8Array(500))).status).toBe(400); expect((await raw('lbpl', `care/${visit}/photo?uid=${crypto.randomUUID()}`, 'POST', jpg(), 'text/plain')).status).toBe(400);
    expect((await raw('lbpl', 'care/visit', 'POST', jpg())).status).toBe(400);
  });
  it('finds its folder again after someone deleted it, and keeps the visit when Google fails', async () => {
    for (const f of g.files.values()) if (f.name === '12 December') f.trashed = true;
    expect((await up(visit)).status).toBe(200);
    g.on.fail = 1; expect((await up(visit)).status).toBe(502); expect((await visits()).find((x) => x.id === visit).photos.length).toBe(3);
  });
  it('changes the words and deletes', async () => {
    const [p] = (await visits()).find((x) => x.id === visit).photos;
    expect((await call('lbpl', `care/${p.uid}/photo`, 'PUT', { caption: 'After cleaning' })).status).toBe(200); expect((await call('lbpl', `care/${p.uid}/photo`, 'PUT', { caption: 'x'.repeat(200) })).status).toBe(400);
    expect((await visits()).find((x) => x.id === visit).photos[0].caption).toBe('After cleaning');
    expect((await call('lbpl', `care/${p.uid}/photo`, 'DELETE')).status).toBe(200); expect([...g.files.values()].filter((f) => f.bytes && f.trashed).length).toBe(1);
  });
  it('adds photos copied into the drive and forgets those deleted there', async () => {
    const dir = [...g.files.values()].find((f) => f.name === '12 December' && !f.trashed)!, put = (id: string, name: string, mimeType = 'image/png') => g.files.set(id, { id, name, mimeType, parents: [dir.id], bytes: Buffer.from(jpg()) });
    put('old-1-aaaaaaaa', 'IMG 2026-12-04 (1).png'); put('old-2-aaaaaaaa', 'z6-111_2026-11-30_1.png'); put('old-3-aaaaaaaa', 'notes.png'); put('old-4-aaaaaaaa', 'z6-111_2026-12-04_9.pdf', 'application/pdf');
    g.files.set('out-1-aaaaaaaa', { id: 'out-1-aaaaaaaa', name: 'x_2026-12-04_1.png', mimeType: 'image/png', parents: [ROOT] });
    const mine = [...g.files.values()].find((f) => f.name.endsWith('_2.jpg'))!;
    // The folder that was deleted took its photos with it.
    mine.trashed = true;
    expect((await call('lbpl', 'drive/scan', 'POST', {})).status).toBe(403);
    expect((await call('admin', 'drive/scan', 'POST', {})).body).toEqual({ added: 1, removed: 1, noVisit: 1, noDate: 1, full: 0 });
    expect((await call('admin', 'drive/scan', 'POST', {})).body).toMatchObject({ added: 0, removed: 0 });
    expect((await visits()).find((x) => x.id === visit).photos.length).toBe(2);
  });
  it('stops at ten photos, and a deleted visit takes its photos along', async () => {
    for (let i = 0; i < 8; i++) expect((await up(visit)).status).toBe(200);
    expect((await up(visit)).body && (await (await up(visit)).json() as any).error).toMatch(/10 photos/);
    expect((await call('lbpl', `care/${visit}/visit`, 'DELETE')).status).toBe(200);
    expect((await inPa(env, 'LBPL')!.DB.prepare('SELECT COUNT(*) n FROM care_photos').first<any>()).n).toBe(0); expect([...g.files.values()].filter((f) => f.bytes && !f.trashed).map((f) => f.id).sort()).toEqual(['old-2-aaaaaaaa', 'old-3-aaaaaaaa', 'old-4-aaaaaaaa']);
    expect((await call('admin', 'drive', 'DELETE')).status).toBe(200); expect((await call('lbpl', `care?station=${st}`)).body.drive).toBe(false);
  });
});

describe('data check', () => {
  const B = 1793757600, full = (ts: number, o: Record<string, number> = {}) => { const v: Record<string, number> = { wspd: 8, gust: 15, temp: 28, rh: 75, press: 990, rain_atmos: 0, rain_ecrn: 0, vpd: 0.9, dew: 23, ...o }; return [ts, ...KEYS.map((k) => v[k] ?? null)]; };
  const day = new Date((B + 28800) * 1000).toISOString().slice(0, 10), path = 'stations/z6-111/checks', send = (rows: unknown, who = 'lbpl') => call(who, 'stations/z6-111/readings', 'POST', rows), list = async () => (await call('lbpl', path)).body as any[], put = (i: number, k: string, state: string, who = 'lbpl') => call(who, path, 'POST', { ts: B + i * 900, k, state });
  const sum = async () => (await call('lbpl', `stations/z6-111/daily?from=${day}&to=${day}`)).body[0], rows = Array.from({ length: 20 }, (_, i) => full(B + i * 900, i === 9 ? { gust: 194.2 } : i === 12 ? { rain_ecrn: 7, rate_ecrn: 40 } : {}));
  it('finds unusual readings while they are saved, also across two parts', async () => {
    expect((await send(rows.slice(0, 11))).status).toBe(200); expect(await list()).toEqual([]);
    await send(rows.slice(11)); expect((await list()).map((c) => [(c.ts - B) / 900, c.k, c.why, c.state])).toEqual([[12, 'rain_ecrn', 'gauge', 'check'], [9, 'gust', 'calm', 'check']]);
    expect(await sum()).toMatchObject({ gust: 194.2, rain_ecrn: 7 });
  });
  it('leaves a value out everywhere, and the same file does not bring it back', async () => {
    expect((await put(9, 'gust', 'out')).status).toBe(200); expect(await sum()).toMatchObject({ gust: 15, rain_ecrn: 7, n: 20 });
    expect((await put(12, 'rain_ecrn', 'out')).status).toBe(200); expect(await sum()).toMatchObject({ gust: 15, rain_ecrn: 0 });
    await send(rows); expect(await sum()).toMatchObject({ gust: 15, rain_ecrn: 0, n: 20 }); expect((await list()).map((c) => [c.state, c.v])).toEqual([['out', 7], ['out', 194.2]]);
    expect((await call('lbpl', `stations/z6-111/readings?from=${day}&to=${day}`)).body.find((r: any) => r.ts === B + 12 * 900)).toMatchObject({ rain_ecrn: null, rate_ecrn: null, temp: 28 });
    expect(JSON.stringify((await call('admin', 'activity')).body)).toContain('check_out');
  });
  it('puts the value back as it was, and keeps a decision', async () => {
    await put(12, 'rain_ecrn', 'check'); expect(await sum()).toMatchObject({ rain_ecrn: 7 }); await put(9, 'gust', 'real'); expect(await sum()).toMatchObject({ gust: 194.2 });
    await send(rows); expect((await list()).map((c) => c.state)).toEqual(['check', 'real']);
    expect((await call('lbpl', `stations/z6-111/readings?from=${day}&to=${day}`)).body.find((r: any) => r.ts === B + 12 * 900).rate_ecrn).toBe(40);
  });
  it('handles two measurements that share a column', async () => {
    const two = rows.map((r, i) => (i === 6 ? full(B + 6 * 900, { temp: 40, rh: 30, vpd: 5 }) : r)), at = async () => (await call('lbpl', `stations/z6-111/readings?from=${day}&to=${day}`)).body.find((r: any) => r.ts === B + 6 * 900);
    await send(two); await put(6, 'temp', 'out'); await put(6, 'rh', 'out'); expect(await at()).toMatchObject({ temp: null, rh: null, vpd: null });
    await put(6, 'temp', 'real'); expect(await at()).toMatchObject({ temp: 40, rh: null, vpd: null }); await put(6, 'rh', 'real'); expect(await at()).toMatchObject({ temp: 40, rh: 30, vpd: 5, dew: 23 });
  });
  it('only lets the right people decide, and only on the list', async () => {
    expect((await call('look', path)).status).toBe(200); expect((await put(9, 'gust', 'out', 'look')).status).toBe(403); expect((await put(3, 'gust', 'out')).status).toBe(404);
    for (const b of [{ ts: B, k: 'batt', state: 'out' }, { ts: B + 8100, k: 'gust', state: 'x' }, { ts: 'x', k: 'gust', state: 'out' }]) expect((await call('lbpl', path, 'POST', b)).status).toBe(400);
  });
  it('keeps a left-out value out when a backup comes back', async () => {
    await put(9, 'gust', 'out'); const old = { station_id: 'z6-111', ts: B + 8100, gust: 194.2, temp: 28 };
    expect((await call('admin', 'backup?pa=LBPL', 'POST', { pa: 'LBPL', table: 'readings', rows: [old] })).status).toBe(200); expect(await sum()).toMatchObject({ gust: 15 });
    const saved = (await call('admin', 'backup?pa=LBPL&table=checks&n=0')).body; expect(saved).toHaveLength(4); expect((await call('admin', 'backup?pa=LBPL', 'POST', { pa: 'LBPL', table: 'checks', rows: saved })).body.restored).toBe(4);
  });
  it('marks rain counted during a visit, whichever is saved first', async () => {
    const d = day, noon = Date.parse(d + 'T12:00:00Z') / 1000 - 28800, wet = (o: number) => Array.from({ length: 12 }, (_, i) => full(noon + o + i * 900, i === 5 ? { rain_ecrn: 0.6 } : {}));
    const visit = (t_from: string, t_to: string) => call('lbpl', 'care/visit', 'POST', { station: 'z6-111', date: d, other: 'Cleaned the gauge', t_from, t_to }), why = async () => (await list()).filter((c) => c.why === 'visit').map((c) => c.ts);
    expect((await visit('10:00', '')).status).toBe(400); expect((await visit('10:00', '09:00')).status).toBe(400);
    const real = Date.now; Date.now = () => (B + 10 * 86400) * 1000;
    try {
      const db = inPa(env, 'LBPL')!.DB; await saveRows(db, 'z6-111', wet(0)); expect(await why()).toEqual([]);
      const first = await db.prepare("SELECT MAX(id) i FROM care_visits").first<{ i: number | null }>();
      const { careRoute } = await import('../src/worker/care.ts'), post = (f: string, t: string) => careRoute(new Request('https://x', { method: 'POST', body: JSON.stringify({ station: 'z6-111', date: d, other: 'Cleaned', t_from: f, t_to: t }) }), inPa(env, 'LBPL')!, 'visit', undefined, new URLSearchParams(), 'Ana', {});
      const a = (await post('13:00', '13:30')) as any; expect(a.id).toBeGreaterThan(first?.i ?? 0); expect(await why()).toEqual([noon + 4500]);
      await post('17:00', '17:30'); await saveRows(db, 'z6-111', wet(4 * 3600)); expect((await why()).sort()).toEqual([noon + 4500, noon + 4 * 3600 + 4500]);
      await careRoute(new Request('https://x', { method: 'DELETE' }), inPa(env, 'LBPL')!, String(a.id), 'visit', new URLSearchParams(), 'Ana', {}); expect(await why()).toEqual([noon + 4 * 3600 + 4500]);
    } finally { Date.now = real; }
  });
});
