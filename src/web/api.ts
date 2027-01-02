import { useCallback, useEffect, useState } from 'react';
import type { Videos } from '../shared/video.ts';
import { can, type Perms, type Role } from '../shared/roles.ts';
import { DUE_DAYS } from '../shared/quarter.ts';
import { LAND, NO_APPS, type Apps, type Land } from '../shared/landing.ts';
export interface Me { id: number; username: string; name: string | null; role: Role; must_change: boolean; pa: string | null; all?: boolean; email: string | null; perm?: Perms }
export type { Videos } from '../shared/video.ts';
export interface Site { name: string; subtitle: string; logo: string; about: string; dpo: string; land: Land; apps: Apps; due: number }
/** The signed-in account. Set before any page is drawn; the server checks every request again. */
export const session: { me: Me | null; pa: string; area: string; site: Site; videos: Videos; canReset: boolean } = { me: null, pa: '', area: '', canReset: false, videos: {}, site: { name: 'Weather Station', subtitle: '', logo: '', about: '', dpo: '', land: LAND, apps: NO_APPS, due: DUE_DAYS } };
export const may = (method: string, table: string, sub?: string) => !!session.me && can(session.me, method, table, sub);
export const mayEdit = (table: string, sub?: string) => may('POST', table, sub);
/** Opens the Settings window on one section, from anywhere. */
export const openSettings = (section = '') => dispatchEvent(new CustomEvent('open-settings', { detail: section }));
export type Row = Record<string, any>;
/**
 * Station data already loaded, kept until something is saved or the overview shows newer readings.
 * Going back to a page then costs no database reads. The large pages of a CSV download are not kept.
 */
const kept = new Map<string, { at: number; got: Promise<any> }>(), KEEP = 30 * 60e3;
let newest = '';
export const keeps = (path: string) => /^stations\/[^/]+\/((daily|week|readings|table|hours|gaps)\?|(checks|complete)$)/.test(path) && !/[?&]size=2000(&|$)/.test(path);
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (method !== 'GET') { kept.clear(); return ask<T>(path, method, body).finally(() => kept.clear()); }
  if (path === 'overview') {
    const ov = await ask<any>(path, method), mark = JSON.stringify(ov.stations?.map((s: Row) => [s.id, s.ts, s.last_sync_at]));
    if (mark !== newest) { newest = mark; kept.clear(); }
    return ov;
  }
  if (!keeps(path)) return ask<T>(path, method);
  const key = `${session.pa} ${path}`, old = kept.get(key);
  if (old && Date.now() - old.at < KEEP) return old.got;
  const got = ask<T>(path, method), entry = { at: Date.now(), got };
  kept.delete(key); kept.set(key, entry);
  got.catch(() => { if (kept.get(key) === entry) kept.delete(key); });
  if (kept.size > 60) kept.delete(kept.keys().next().value!);
  return got;
}
async function ask<T>(path: string, method: string, body?: unknown): Promise<T> {
  // The server gives non-administrators their own protected area whatever is sent here.
  if (session.pa && !/[?&]pa=/.test(path) && !/^(auth\/|users|overview|site|video|roles|storage|usage|activity|area-name|zentra-add|mail|ai-settings|drive)/.test(path)) path += `${path.includes('?') ? '&' : '?'}pa=${session.pa}`;
  const r = await fetch('/api/' + path, { method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `The server answered HTTP ${r.status}.` })) as any;
  if (r.status === 401 && !path.startsWith('auth/')) dispatchEvent(new Event('signed-out'));
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}
export function useApi<T = any>(path: string | null) {
  const [got, set] = useState<{ path: string; data: T } | null>(null), [error, setErr] = useState<string | null>(null), [n, bump] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setErr(null);
    api<T>(path).then((data) => live && set({ path, data }), (e) => live && setErr(e.message));
    return () => { live = false; };
  }, [path, n]);
  // Never show the previous station's data under a new one while it loads.
  return { data: got && got.path === path ? got.data : null, error, reload: useCallback(() => bump((x) => x + 1), []) };
}
export const manila = (ts: number, o: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', ...o }).format(ts * 1000);
export const shortDay = (d: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' }).format(Date.parse(d));
export const longDay = (d: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', dateStyle: 'long' }).format(Date.parse(d));
export const today = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const ago = (ts: number) => { const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60)); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
