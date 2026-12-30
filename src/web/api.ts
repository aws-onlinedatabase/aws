import { useCallback, useEffect, useState } from 'react';
import { can, type Role } from '../shared/roles.ts';
export interface Me { id: number; username: string; name: string | null; role: Role; must_change: boolean; pa: string | null }
/** The signed-in account. Set before any page is drawn; the server checks every request again. */
export const session: { me: Me | null; pa: string } = { me: null, pa: '' };
export const mayEdit = (table: string, sub?: string) => !!session.me && can(session.me.role, 'POST', table, sub);
export type Row = Record<string, any>;
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  // The server gives non-administrators their own protected area whatever is sent here.
  if (session.pa && !/^(auth\/|users|overview)/.test(path)) path += `${path.includes('?') ? '&' : '?'}pa=${session.pa}`;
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
export const longDay = (d: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', dateStyle: 'long' }).format(Date.parse(d));
export const today = () => new Date(Date.now() + 288e5).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const ago = (ts: number) => { const m = Math.max(0, Math.round((Date.now() / 1000 - ts) / 60)); return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
