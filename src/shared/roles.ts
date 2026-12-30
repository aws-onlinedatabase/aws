export type Role = 'admin' | 'user' | 'viewer';
export const ROLE_NAME: Record<Role, string> = { admin: 'Admin', user: 'Encoder', viewer: 'Viewer' };
export const MIN_PASSWORD = 12;

/** What Role Manager can switch on or off for encoders and viewers, always inside their own protected area. */
export const PERMS = ['records', 'reports', 'add', 'import', 'delete', 'genreport', 'fix', 'st_zentra', 'st_station', 'st_alerts', 'st_map'] as const;
export type Perm = (typeof PERMS)[number];
export type Perms = Record<Perm, boolean>;
export type Roles = Record<'viewer' | 'user', Perms>;
const set = (on: Perm[]) => Object.fromEntries(PERMS.map((p) => [p, on.includes(p)])) as Perms;
export const ROLE_DEFAULTS: Roles = { viewer: set(['records', 'reports']), user: set(['records', 'reports', 'add', 'import', 'delete', 'genreport', 'fix', 'st_station']) };
export function cleanRoles(v: unknown): Roles {
  const one = (r: 'viewer' | 'user') => Object.fromEntries(PERMS.map((p) => { const x = (v as Partial<Roles> | null)?.[r]?.[p]; return [p, typeof x === 'boolean' ? x : ROLE_DEFAULTS[r][p]]; })) as Perms;
  return { viewer: one('viewer'), user: one('user') };
}

/** Station fields that each Settings tab may change. */
export const STATION_FIELDS: Record<string, Perm[]> = {
  name: ['st_station'], office: ['st_station'], location: ['st_station'], elevation_m: ['st_station'], installed_on: ['st_station'], background: ['st_station'],
  lat: ['st_map', 'st_station'], lon: ['st_map', 'st_station'], limits: ['st_alerts'], subscription_ends: ['st_zentra'], auto_sync: ['st_zentra'], sync_every: ['st_zentra'], auto_check: ['st_zentra'], check_every: ['st_zentra'],
};
/** The permissions of which any one is enough. [] = everyone signed in, null = administrators only. */
export function needs(method: string, resource: string, sub?: string): Perm[] | null {
  const get = method === 'GET';
  switch (resource) {
    case 'overview': case 'alerts': return get ? [] : null;
    case 'push': return [];
    case 'stations': if (get) return []; if (method === 'POST' && sub === 'readings') return ['import']; if (method === 'POST' && (sub === 'notify' || sub === 'gauge-cleaned')) return ['fix']; return method === 'PUT' && !sub ? ['st_station', 'st_map', 'st_alerts', 'st_zentra'] : null;
    case 'instruments': return get ? [] : ['st_station'];
    case 'events': case 'data_requests': return get ? ['records', 'reports'] : method === 'DELETE' ? ['delete'] : ['add'];
    case 'report-texts': return get ? ['reports'] : ['genreport'];
    case 'contacts': case 'test-contact': return ['st_alerts'];
    case 'zentra': return ['st_zentra'];
    case 'area': return get ? [] : ['st_map'];
    default: return null;
  }
}
export interface Who { role: Role; perm?: Perms }
export const allow = (u: Who, ...p: Perm[]) => u.role === 'admin' || p.some((x) => u.perm?.[x]);
export function can(u: Who, method: string, resource: string, sub?: string): boolean {
  if (u.role === 'admin') return true;
  const n = needs(method, resource, sub);
  return n !== null && (n.length === 0 || allow(u, ...n));
}
