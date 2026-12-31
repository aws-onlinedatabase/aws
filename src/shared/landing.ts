/** What an administrator can set for the landing page. An empty text means the built-in one. */
export interface Land { show: boolean; areas: boolean; h1: string; h2: string; intro: string }
export const LAND: Land = { show: true, areas: true, h1: '', h2: '', intro: '' };
export const LAND_TEXT = { h2: 'Weather monitoring for Protected Areas. From station to report.', intro: 'Every 15 minutes, day and night, from a hill inside the protected area.' };
export type Slot = 'android' | 'win' | 'mac';
export type Apps = Record<Slot, string>;
export const NO_APPS: Apps = { android: '', win: '', mac: '' };
export const LAND_LIMIT = { h1: 80, h2: 80, intro: 300 } as const;

/** A download address. The page of a Google Drive file becomes its direct download. Null when it is not a safe https address. */
export function appLink(x: unknown): string | null {
  const text = String(x ?? '').trim();
  if (!text) return '';
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || text.length > 1000) return null;
  const id = u.hostname === 'drive.google.com' ? /^\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})/.exec(u.pathname)?.[1] ?? (/^\/(open|uc)$/.test(u.pathname) ? /^[\w-]{10,}$/.exec(u.searchParams.get('id') ?? '')?.[0] : undefined) : undefined;
  return id ? `https://drive.google.com/uc?export=download&id=${id}` : u.href;
}
/** Which page a signed-out visitor gets. `first`: this device has not seen the landing page before this visit. */
export function opens(hash: string, first: boolean, show: boolean, app: boolean): 'landing' | 'login' {
  if (hash === '#/welcome') return 'landing';
  return ['', '#', '#/'].includes(hash) && first && show && !app ? 'landing' : 'login';
}
