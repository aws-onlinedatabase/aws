export type Role = 'admin' | 'user' | 'viewer';
export const ROLE_NAME: Record<Role, string> = { admin: 'Admin', user: 'Encoder', viewer: 'Viewer' };
export const MIN_PASSWORD = 12;
const ENCODER = ['instruments', 'events', 'data_requests', 'report-texts'];
/** What an account may do. Admins do everything, encoders keep the records, viewers only look. Contacts and accounts are for admins. */
export function can(role: Role, method: string, resource: string, sub?: string): boolean {
  if (role === 'admin') return true;
  if (['users', 'contacts', 'test-contact'].includes(resource)) return false;
  if (method === 'GET') return true;
  return role === 'user' && (ENCODER.includes(resource) || (resource === 'stations' && ['readings', 'notify', 'gauge-cleaned'].includes(sub ?? '') && method === 'POST'));
}
