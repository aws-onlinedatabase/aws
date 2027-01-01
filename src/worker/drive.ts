import type { Env } from './env.ts';
import { Bad } from './errors.ts';
import { seal, unseal } from './secrets.ts';

/** Google Drive, used as a service account: its key is pasted once in Settings and kept encrypted. The account is a Content manager of one shared drive. */
interface Key { client_email: string; private_key: string }
export interface Root { root: string; name: string; at: number }
export interface File { id: string; name: string; mimeType: string; parents?: string[] }
const FOLDER = 'application/vnd.google-apps.folder', NOT_SET = 'Google Drive is not connected yet. An administrator connects it in Settings, Google Drive.';
const api = (env: Env) => env.DRIVE_TEST_URL ?? 'https://www.googleapis.com', tokens = (env: Env) => (env.DRIVE_TEST_URL ? `${env.DRIVE_TEST_URL}/token` : 'https://oauth2.googleapis.com/token');
const b64 = (x: string | ArrayBuffer) => btoa(String.fromCharCode(...(typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The settings are in the central database. */
export class Drive {
  private token?: Promise<string>;
  constructor(private env: Env, private key: Key, readonly root: string) {}
  static async state(env: Env, central: D1Database) {
    const r = Object.fromEntries((await central.prepare("SELECT key, value FROM site_settings WHERE key IN ('drive','drive_key')").all<{ key: string; value: string }>()).results.map((x) => [x.key, x.value]));
    return { at: (r.drive ? JSON.parse(r.drive) : null) as Root | null, key: r.drive_key ? (JSON.parse(await unseal(env, 'drive', r.drive_key)) as Key) : null };
  }
  static async open(env: Env, central: D1Database) { const s = await Drive.state(env, central); if (!s.key || !s.at) throw new Bad(NOT_SET, 503); return new Drive(env, s.key, s.at.root); }

  private async sign() {
    const old = kept.get(this.key.private_key); if (old && old.until > Date.now() + 60e3) return old.token;
    const now = Math.floor(Date.now() / 1000), aud = 'https://oauth2.googleapis.com/token', body = `${b64('{"alg":"RS256","typ":"JWT"}')}.${b64(JSON.stringify({ iss: this.key.client_email, scope: 'https://www.googleapis.com/auth/drive', aud, iat: now, exp: now + 3600 }))}`;
    let sig: ArrayBuffer;
    try { const k = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(this.key.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']); sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, new TextEncoder().encode(body)); } catch { throw new Bad('The key file is damaged. Download a new one from Google and choose it again.'); }
    const r = await fetch(tokens(this.env), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${b64(sig)}` }) }), j = await r.json<{ access_token?: string; expires_in?: number }>().catch(() => ({}) as any);
    if (!j.access_token) throw new Bad(r.status >= 500 ? 'Google did not answer. Try again later.' : 'Google did not accept the key. It may have been deleted. Choose a new key file in Settings, Google Drive.', 502);
    kept.set(this.key.private_key, { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 });
    return j.access_token as string;
  }
  private async raw(path: string, q: Record<string, string>, o: RequestInit = {}) {
    const u = new URL(api(this.env) + path); u.searchParams.set('supportsAllDrives', 'true'); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return fetch(u, { ...o, headers: { ...o.headers, Authorization: `Bearer ${await (this.token ??= this.sign())}` } });
  }
  private async call<T>(path: string, q: Record<string, string>, o: RequestInit = {}): Promise<T> {
    const r = await this.raw(path, q, o);
    if (r.ok) return r.json<T>();
    const why = (await r.json<{ error?: { message?: string; errors?: { reason?: string }[] } }>().catch(() => null))?.error, reason = why?.errors?.[0]?.reason ?? '';
    console.error('drive', r.status, reason, why?.message);
    if (r.status === 404) throw new Gone('This was not found in Google Drive.', 404);
    if (/accessNotConfigured|SERVICE_DISABLED/i.test(reason)) throw new Bad('The Google Drive API is not turned on for this key. Turn it on in Google Cloud, wait a few minutes and try again.', 502);
    if (/teamDriveFileLimit|storageQuota/i.test(reason)) throw new Bad('The shared drive is full.', 502);
    if (r.status === 429 || /rateLimit/i.test(reason)) throw new Bad('Google Drive is busy. Try again in a minute.', 503);
    if (r.status === 403) throw new Bad('Google Drive refused. The service account must be a Content manager of the shared drive.', 502);
    throw new Bad('Google Drive did not answer. Try again later.', 502);
  }
  /** The name of the shared drive, when photos can be saved in it */
  async test() {
    let f: { driveId?: string; mimeType: string; name: string; capabilities?: { canAddChildren?: boolean } };
    try { f = await this.call(`/drive/v3/files/${this.root}`, { fields: 'name,mimeType,driveId,capabilities(canAddChildren)' }); } catch (e) { throw e instanceof Gone ? new Bad(`The shared drive was not found. Check the link, and add ${this.key.client_email} to the shared drive as Content manager.`) : e; }
    if (f.mimeType !== FOLDER) throw new Bad('This link is of a file. Open the shared drive itself and copy its link.');
    if (!f.driveId) throw new Bad('This folder is in My Drive. Google keeps photos of a service account only in a shared drive.');
    if (!f.capabilities?.canAddChildren) throw new Bad(`${this.key.client_email} can only look at this drive. Change it to Content manager.`);
    return f.driveId === this.root ? (await this.call<{ name: string }>(`/drive/v3/drives/${this.root}`, { fields: 'name' })).name : f.name;
  }
  private async folder(db: D1Database, parts: string[]) {
    let id = this.root, path = '';
    const have = new Map((await db.prepare('SELECT path, id FROM drive_folders WHERE root=? AND path IN (SELECT value FROM json_each(?))').bind(this.root, JSON.stringify(parts.map((_, i) => parts.slice(0, i + 1).join('/')))).all<{ path: string; id: string }>()).results.map((x) => [x.path, x.id]));
    for (const name of parts) {
      path = path ? `${path}/${name}` : name;
      const known = have.get(path); if (known) { id = known; continue; }
      const q = (s: string) => s.replace(/[\\']/g, '\\$&'), old = (await this.call<{ files: File[] }>('/drive/v3/files', { q: `'${q(id)}' in parents and name='${q(name)}' and mimeType='${FOLDER}' and trashed=false`, fields: 'files(id)', includeItemsFromAllDrives: 'true', pageSize: '1' })).files[0];
      id = (old ?? (await this.call<File>('/drive/v3/files', { fields: 'id' }, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [id] }) }))).id;
      await db.prepare('INSERT OR REPLACE INTO drive_folders VALUES (?,?,?)').bind(this.root, path, id).run();
    }
    return id;
  }
  async save(db: D1Database, parts: string[], name: string, bytes: ArrayBuffer): Promise<string> {
    const put = async () => { const b = `aws${crypto.randomUUID()}`, body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [await this.folder(db, parts)] })}\r\n--${b}\r\nContent-Type: image/jpeg\r\n\r\n`, bytes, `\r\n--${b}--`]);
      return (await this.call<File>('/upload/drive/v3/files', { uploadType: 'multipart', fields: 'id' }, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body })).id; };
    // Someone may have deleted a folder in Google Drive. Then it is looked for again, once.
    try { return await put(); } catch (e) { if (!(e instanceof Gone)) throw e; await db.prepare('DELETE FROM drive_folders').run(); return put(); }
  }
  /** To the trash of the shared drive, where Google keeps it for 30 days */
  trash(id: string) { return this.call(`/drive/v3/files/${encodeURIComponent(id)}`, { fields: 'id' }, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' }).catch((e) => { if (!(e instanceof Gone)) throw e; }); }
  /** The picture, about `size` pixels on its long side */
  async picture(id: string, size: number): Promise<Response> {
    const at = `/drive/v3/files/${encodeURIComponent(id)}`, { thumbnailLink: small } = await this.call<{ thumbnailLink?: string }>(at, { fields: 'thumbnailLink' });
    if (small && (this.env.DRIVE_TEST_URL || /^https:\/\/[\w.-]+\.googleusercontent\.com\//.test(small))) { const r = await fetch(small.replace(/=s\d+$/, `=s${size}`), { headers: { Authorization: `Bearer ${await this.token}` } }); if (r.ok) return r; await r.body?.cancel(); }
    const r = await this.raw(at, { alt: 'media' }); if (!r.ok) throw new Bad('The photo could not be read from Google Drive.', r.status === 404 ? 404 : 502);
    return r;
  }
  /** Every file and folder of the shared drive */
  async all(driveId: string): Promise<{ files: File[]; complete: boolean }> {
    const files: File[] = []; let next = '';
    for (let i = 0; i < 20; i++) {
      const j = await this.call<{ files: File[]; nextPageToken?: string }>('/drive/v3/files', { corpora: 'drive', driveId, includeItemsFromAllDrives: 'true', q: 'trashed=false', pageSize: '1000', fields: 'nextPageToken,files(id,name,mimeType,parents)', ...(next ? { pageToken: next } : {}) });
      files.push(...j.files); next = j.nextPageToken ?? ''; if (!next) return { files, complete: true };
    }
    return { files, complete: false };
  }
  async driveOf() { return (await this.call<{ driveId: string }>(`/drive/v3/files/${this.root}`, { fields: 'driveId' })).driveId; }
}
const kept = new Map<string, { token: string; until: number }>();
class Gone extends Bad {}
export const isFolder = (f: File) => f.mimeType === FOLDER;
/** The two fields that are needed from the key file */
export async function sealKey(env: Env, text: string) {
  let k: Partial<Key>; try { k = JSON.parse(text); } catch { throw new Bad('This is not the key file. It ends in .json and comes from Google Cloud.'); }
  if (typeof k?.client_email !== 'string' || !/^[\w.-]+@[\w.-]+\.gserviceaccount\.com$/.test(k.client_email) || typeof k.private_key !== 'string' || !/BEGIN PRIVATE KEY/.test(k.private_key)) throw new Bad('This is not the key file of a service account. In Google Cloud, open the service account, Keys, Add key, JSON.');
  const key: Key = { client_email: k.client_email, private_key: k.private_key };
  return { key, sealed: await seal(env, 'drive', JSON.stringify(key)) };
}
