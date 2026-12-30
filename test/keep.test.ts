import { afterEach, expect, it, vi } from 'vitest';
import { api, keeps, session } from '../src/web/api.ts';

let ts = 1, calls: string[] = [], fail = false;
const reset = () => { calls = []; fail = false; };
vi.stubGlobal('fetch', async (url: string) => { calls.push(url); return new Response(JSON.stringify(fail ? { error: 'no' } : url.includes('overview') ? { stations: [{ id: 'a', ts }] } : [1]), { status: fail ? 500 : 200 }); });
const day = 'stations/a/daily?from=2025-10-01&to=2025-12-31';
afterEach(async () => { await api('area', 'PUT', {}); reset(); });

it('asks for the same station data only once', async () => {
  reset(); await Promise.all([api(day), api(day)]); await api(day);
  expect(calls.length).toBe(1);
});
it('asks again after a save, after newer readings and in another protected area', async () => {
  await api('overview'); await api(day); reset();
  await api('overview'); await api(day); expect(calls.length).toBe(1);
  ts = 2; await api('overview'); await api(day); expect(calls.length).toBe(3);
  await api('area', 'PUT', {}); await api(day); expect(calls.length).toBe(5);
  session.pa = 'SPL'; await api(day); session.pa = ''; expect(calls.length).toBe(6);
});
it('does not keep an error, records, alerts or CSV downloads', async () => {
  fail = true; await expect(api(day)).rejects.toThrow('no'); fail = false; await api(day); expect(calls.length).toBe(2);
  expect(['alerts', 'events?station=a', 'overview', 'stations/a/table?page=0&size=2000&dir=desc'].some(keeps)).toBe(false);
  expect(keeps('stations/a/table?page=0&size=200&dir=desc')).toBe(true);
});
