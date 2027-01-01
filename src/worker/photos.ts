import { inPa, usedCodes, type Env, type PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import type { Note } from './audit.ts';
import { Drive, isFolder, sealKey, type File, type Root } from './drive.ts';
import { clean, driveId, fileOf, folderOf, MAX_PHOTO, MAX_PHOTOS, readName, type DriveState } from '../shared/photos.ts';

const now = () => Math.floor(Date.now() / 1000), UID = /^[0-9a-f-]{36}$/, KINDS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
interface Row { uid: string; station_id: string; visit_id: number; drive_id: string; mime: string; date: string }
const words = (v: unknown) => { const s = String(v ?? '').trim(); if (s.length > 120) throw new Bad('Write up to 120 letters under a photo.'); return s || null; };

/** GET, PUT and DELETE care/<photo>/photo, POST care/<visit>/photo with the picture itself */
export async function photoRoute(req: Request, env: PaEnv, id: string, q: URLSearchParams, by: string, note: Note): Promise<unknown> {
  const db = env.DB, m = req.method;
  if (m === 'POST') {
    const uid = q.get('uid') ?? '', caption = words(q.get('caption')), v = await db.prepare('SELECT v.id, v.station_id, v.date, s.name FROM care_visits v JOIN stations s ON s.id=v.station_id WHERE v.id=?').bind(id).first<{ id: number; station_id: string; date: string; name: string }>();
    if (!v) throw new Bad('This visit is no longer in the list.', 404);
    if (!UID.test(uid) || !/^image\/jpeg/.test(req.headers.get('Content-Type') ?? '')) throw new Bad('The photo did not arrive complete. Try again.');
    if (Number(req.headers.get('Content-Length')) > MAX_PHOTO) throw new Bad('The photo must be under 8 MB.', 413);
    const have = (await db.prepare('SELECT uid, n FROM care_photos WHERE visit_id=?').bind(v.id).all<{ uid: string; n: number }>()).results;
    // The same photo sent again after a lost answer is kept once.
    if (have.some((p) => p.uid === uid)) return { ok: true };
    if (have.length >= MAX_PHOTOS) throw new Bad(`A visit can have ${MAX_PHOTOS} photos.`);
    const bytes = await req.arrayBuffer(), h = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
    if (bytes.byteLength > MAX_PHOTO) throw new Bad('The photo must be under 8 MB.', 413);
    if (h[0] !== 0xff || h[1] !== 0xd8 || h[2] !== 0xff) throw new Bad('The photo did not arrive complete. Try again.');
    const d = await Drive.open(env, env.central), n = Math.max(0, ...have.map((p) => p.n)) + 1, name = fileOf(v.name, v.date, n), file = await d.save(db, folderOf(env.pa, v.date), name, bytes);
    await db.prepare('INSERT INTO care_photos VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(uid, v.station_id, v.id, d.root, file, name, 'image/jpeg', n, caption, now(), by).run();
    Object.assign(note, { action: 'photo', record: v.station_id, detail: name }); return { ok: true };
  }
  const p = UID.test(id) ? await db.prepare('SELECT p.*, v.date FROM care_photos p JOIN care_visits v ON v.id=p.visit_id WHERE p.uid=?').bind(id).first<Row>() : null;
  if (!p) throw new Bad('This photo is no longer in the list.', 404);
  if (m === 'GET') {
    const r = await (await Drive.open(env, env.central)).picture(p.drive_id, q.get('size') === 'small' ? 320 : 1400), type = r.headers.get('Content-Type')?.split(';')[0] ?? '';
    // A photo never changes under the same number, so the device may keep it.
    return new Response(r.body, { headers: { 'Content-Type': KINDS.includes(type) ? type : 'image/jpeg', 'Cache-Control': 'private, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (m === 'PUT') { await db.prepare('UPDATE care_photos SET caption=? WHERE uid=?').bind(words((await req.json<{ caption?: unknown }>()).caption), id).run(); return { ok: true }; }
  if (m !== 'DELETE') return undefined;
  await drop(env, [p]); Object.assign(note, { action: 'photo_delete', record: p.station_id, detail: p.date }); return { ok: true };
}
/** The pictures go to the trash of the shared drive, then the list forgets them. */
async function drop(env: PaEnv, list: { uid: string; drive_id: string }[]) {
  if (!list.length) return;
  // After Google Drive was disconnected the pictures stay there, and only the list is cleared.
  if (await driveReady(env.central)) { const d = await Drive.open(env, env.central); await Promise.all(list.map((p) => d.trash(p.drive_id))); }
  await env.DB.prepare('DELETE FROM care_photos WHERE uid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(list.map((p) => p.uid))).run();
}
export const dropVisit = async (env: PaEnv, visit: string) => drop(env, (await env.DB.prepare('SELECT uid, drive_id FROM care_photos WHERE visit_id=?').bind(visit).all<{ uid: string; drive_id: string }>()).results);
/** Is there a place to put photos? */
export const driveReady = async (central: D1Database) => (await central.prepare("SELECT COUNT(*) n FROM site_settings WHERE key IN ('drive','drive_key')").first<{ n: number }>())!.n === 2;

/** Settings, Google Drive. Administrators only. */
export async function driveRoute(req: Request, env: Env, id: string | undefined, note: Note): Promise<unknown> {
  const s = await Drive.state(env, env.DB).catch((e) => { if (e instanceof Bad) return { at: null, key: null }; throw e; }), m = req.method;
  if (m === 'GET') return { email: s.key?.client_email ?? null, root: s.at?.root ?? '', name: s.at?.name ?? '' } satisfies DriveState;
  if (m === 'DELETE') { await env.DB.prepare("DELETE FROM site_settings WHERE key IN ('drive','drive_key')").run(); Object.assign(note, { action: 'settings', detail: 'Google Drive disconnected' }); return { ok: true }; }
  if (m === 'POST' && id === 'scan') { const r = await scan(env); Object.assign(note, { action: 'settings', detail: `Google Drive checked, ${r.added} photos added` }); return r; }
  if (m !== 'PUT') return undefined;
  const b = await req.json<{ key?: unknown; root?: unknown }>(), fresh = b.key ? await sealKey(env, String(b.key)) : null, key = fresh?.key ?? s.key, root = driveId(String(b.root ?? ''));
  if (!key) throw new Bad('Choose the key file first.');
  if (!root) throw new Bad('Paste the link of the shared drive. It looks like drive.google.com/drive/folders/…');
  const at: Root = { root, name: await new Drive(env, key, root).test(), at: now() }, put = (k: string, v: string) => env.DB.prepare('INSERT INTO site_settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value=excluded.value').bind(k, v);
  await env.DB.batch([put('drive', JSON.stringify(at)), ...(fresh ? [put('drive_key', fresh.sealed)] : [])]);
  Object.assign(note, { action: 'settings', detail: 'Google Drive connected' });
  return { email: key.client_email, root, name: at.name } satisfies DriveState;
}

/** Photos copied straight into the shared drive are added to the visit of that day. Photos deleted there leave the list. */
async function scan(env: Env) {
  const d = await Drive.open(env, env.DB), { files, complete } = await d.all(await d.driveOf()), by = new Map(files.map((f) => [f.id, f])), out = { added: 0, removed: 0, noVisit: 0, noDate: 0, full: 0 };
  const pathOf = (f: File) => { const p: string[] = []; for (let x = f.parents?.[0]; x && x !== d.root; x = by.get(x)?.parents?.[0]) { const k = by.get(x); if (!k || p.length > 9) return null; p.unshift(k.name); } return p; };
  const mine = new Map<string, File[]>();
  for (const f of files) { if (isFolder(f) || !KINDS.includes(f.mimeType)) continue; const p = pathOf(f); if (p && p.length > 1 && /^(maintenance|station care)$/i.test(p[1])) mine.set(p[0].toUpperCase(), [...(mine.get(p[0].toUpperCase()) ?? []), f]); }
  for (const pa of await usedCodes(env)) {
    const db = inPa(env, pa)!.DB, here = (mine.get(pa) ?? []).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    const [pr, vr] = await db.batch<any>([db.prepare('SELECT uid, drive_id, visit_id, n FROM care_photos WHERE root=?').bind(d.root), db.prepare('SELECT v.id, v.station_id, v.date, s.name FROM care_visits v JOIN stations s ON s.id=v.station_id ORDER BY v.id')]);
    const photos = pr.results as { uid: string; drive_id: string; visit_id: number; n: number }[], visits = vr.results as { id: number; station_id: string; date: string; name: string }[], known = new Set(photos.map((p) => p.drive_id));
    const gone = complete ? photos.filter((p) => !by.has(p.drive_id)) : [], add: unknown[][] = [], held = new Map<number, number[]>();
    for (const p of photos) if (!gone.includes(p)) held.set(p.visit_id, [...(held.get(p.visit_id) ?? []), p.n]);
    for (const f of here) {
      if (known.has(f.id)) continue;
      const r = readName(f.name); if (!r) { out.noDate++; continue; }
      const day = visits.filter((v) => v.date === r.date), one = new Set(day.map((v) => v.station_id)).size < 2, v = day.find((x) => one || clean(x.name).toLowerCase() === r.station.toLowerCase());
      if (!v) { out.noVisit++; continue; }
      const ns = held.get(v.id) ?? []; if (ns.length >= MAX_PHOTOS) { out.full++; continue; }
      const n = Math.max(0, ...ns) + 1; held.set(v.id, [...ns, n]); add.push([crypto.randomUUID(), v.station_id, v.id, d.root, f.id, f.name, f.mimeType, n, null, now(), 'Google Drive']); out.added++;
    }
    out.removed += gone.length;
    if (gone.length || add.length) await db.batch([...(gone.length ? [db.prepare('DELETE FROM care_photos WHERE uid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(gone.map((p) => p.uid)))] : []), ...(add.length ? [db.prepare(`INSERT INTO care_photos SELECT ${Array.from({ length: 11 }, (_, i) => `json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?)`).bind(JSON.stringify(add))] : [])]);
  }
  return out;
}
