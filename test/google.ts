import { createServer } from 'node:http';
/** A small Google Drive for the tests: one shared drive "AWS" with the ID drive-root-0001. */
export const ROOT = 'drive-root-0001', FOLDER = 'application/vnd.google-apps.folder';
export async function google(port = 0) {
  const files = new Map<string, { id: string; name: string; mimeType: string; parents: string[]; trashed?: boolean; bytes?: Buffer }>(), on = { member: true, fail: 0, calls: 0 };
  let n = 0;
  const srv = createServer((q, r) => { const parts: Buffer[] = []; q.on('data', (b) => parts.push(b)); q.on('end', () => {
    const body = Buffer.concat(parts), u = new URL(q.url!, 'http://x'), J = (o: unknown, s = 200) => { r.writeHead(s, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }, no = (s: number, reason: string) => J({ error: { message: reason, errors: [{ reason }] } }, s), p = u.searchParams; on.calls++;
    if (u.pathname === '/token') return body.toString().split('.').length === 3 ? J({ access_token: 'tok', expires_in: 3600 }) : J({ error: 'invalid_grant' }, 400);
    if (q.headers.authorization !== 'Bearer tok') return no(401, 'authError');
    if (u.pathname.startsWith('/thumb/')) { const f = files.get(u.pathname.slice(7).split('=')[0]); r.writeHead(200, { 'Content-Type': 'image/jpeg' }); return r.end(f!.bytes); }
    if (on.fail > 0 && u.pathname.startsWith('/upload')) { on.fail--; return no(500, 'backendError'); }
    if (!on.member) return no(404, 'notFound');
    if (u.pathname === `/drive/v3/drives/${ROOT}`) return J({ name: 'AWS' });
    const id = /^\/drive\/v3\/files\/(.+)$/.exec(u.pathname)?.[1];
    if (id === ROOT) return J({ name: 'Drive', mimeType: FOLDER, driveId: ROOT, capabilities: { canAddChildren: true } });
    if (id === 'my-own-folder') return J({ name: 'Mine', mimeType: FOLDER, capabilities: { canAddChildren: true } });
    if (id) { const f = files.get(id); if (!f || f.trashed) return no(404, 'notFound'); if (q.method === 'PATCH') { Object.assign(f, JSON.parse(body.toString())); return J({ id }); } if (p.get('alt') === 'media') { r.writeHead(200, { 'Content-Type': f.mimeType }); return r.end(f.bytes); } return J({ thumbnailLink: f.bytes && f.bytes.length > 2000 ? `http://${q.headers.host}/thumb/${id}=s220` : undefined }); }
    if (u.pathname === '/upload/drive/v3/files') { const t = body.toString('latin1'), meta = JSON.parse(Buffer.from(t.split('\r\n\r\n')[1].split('\r\n--')[0], 'latin1').toString()), at = t.indexOf('\r\n\r\n', t.indexOf('image/jpeg')) + 4; if (meta.parents[0] !== ROOT && (!files.has(meta.parents[0]) || files.get(meta.parents[0])!.trashed)) return no(404, 'notFound'); const f = { id: `file-${++n}-aaaaaaaa`, name: meta.name, mimeType: 'image/jpeg', parents: meta.parents, bytes: body.subarray(at, t.lastIndexOf('\r\n--')) }; files.set(f.id, f); return J({ id: f.id }); }
    if (u.pathname === '/drive/v3/files' && q.method === 'POST') { const f = { id: `dir-${++n}-aaaaaaaa`, ...JSON.parse(body.toString()) }; files.set(f.id, f); return J({ id: f.id }); }
    if (u.pathname === '/drive/v3/files') { const w = p.get('q')!, m = /^'(.+?)' in parents and name='(.+?)'/.exec(w), live = [...files.values()].filter((f) => !f.trashed); return J({ files: (m ? live.filter((f) => f.parents[0] === m[1] && f.name === m[2]) : live).map(({ bytes: _, ...f }) => f) }); }
    no(404, 'notFound'); }); });
  await new Promise<void>((ok) => srv.listen(port, ok));
  return { url: `http://localhost:${(srv.address() as { port: number }).port}`, files, on, close: () => srv.close(), pathOf: (f: { name: string; parents: string[] }): string => { const up = files.get(f.parents[0]); return (up ? `${pathOfUp(up, files)}/` : '') + f.name; } };
}
const pathOfUp = (f: { name: string; parents: string[] }, files: Map<string, any>): string => { const up = files.get(f.parents[0]); return (up ? `${pathOfUp(up, files)}/` : '') + f.name; };
