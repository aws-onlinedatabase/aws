import type { Env } from './env.ts';
import type { Note } from './audit.ts';
import { Bad } from './errors.ts';
import { FILE_PART, MAX_VIDEO, PART, partsOf, slice, type Kind, type Videos, WITH_APP } from '../shared/video.ts';

const isKind = (k: unknown): k is Kind => k === 'wide' || k === 'tall';
export async function videos(env: Env): Promise<Videos> { const r = await env.DB.prepare("SELECT value FROM site_settings WHERE key='videos'").first<{ value: string }>(); return r ? JSON.parse(r.value) : {}; }
const keep = (env: Env, v: Videos) => env.DB.prepare("INSERT INTO site_settings VALUES ('videos',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(v));
const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
const bytes = (s: string) => (native ? native.call(Uint8Array, s) : Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
/** Database parts in one answer: more would go over the processor time of the free plan. */
const MOST = 4;

/** GET /api/video/wide or /tall: open to everyone, because the landing page is. */
export async function videoFile(req: Request, env: Env, kind: string): Promise<Response> {
  if (!isKind(kind)) return new Response('Not found', { status: 404 });
  const asked = new URL(req.url).searchParams.get('v'), app = WITH_APP[kind], v = asked === String(app.at) ? { ...app, type: 'video/mp4' } : (await videos(env))[kind];
  if (!v) return new Response('Not found', { status: 404 });
  const files = v.at === app.at, size = files ? FILE_PART : PART;
  const part = async (n: number): Promise<Uint8Array> => {
    if (files) { const r = await env.ASSETS.fetch(new URL(`/video/${kind}-${v.at}/${n}.bin`, req.url)); if (!r.ok) throw new Error(`Video file ${n} is missing`); return new Uint8Array(await r.arrayBuffer()); }
    const r = await env.DB.prepare('SELECT data FROM videos WHERE kind=? AND at=? AND n=?').bind(kind, v.at, n).first<{ data: string }>(); if (!r) throw new Error(`Video part ${n} is missing`); return bytes(r.data);
  };
  // The address carries the upload time, so a browser may keep the file for good.
  const head: Record<string, string> = { 'Content-Type': v.type, 'Accept-Ranges': 'bytes', 'Cache-Control': asked === String(v.at) ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff', ETag: `"${kind}-${v.at}"` };
  const range = slice(req.headers.get('Range'), v.size, size, files ? Infinity : MOST);
  if (range === 'bad') return new Response(null, { status: 416, headers: { ...head, 'Content-Range': `bytes */${v.size}` } });
  const { from, to } = range ?? { from: 0, to: v.size - 1 };
  if (range) head['Content-Range'] = `bytes ${from}-${to}/${v.size}`;
  head['Content-Length'] = String(to - from + 1);
  if (req.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers: head });
  const first = Math.floor(from / size), last = Math.floor(to / size), ahead = (n: number) => { const p = n <= last ? part(n) : undefined; p?.catch(() => {}); return p; };
  let next = ahead(first + 1);
  const start = await part(first), pipe = new FixedLengthStream(to - from + 1), w = pipe.writable.getWriter();
  // The next part is always on its way while one is being sent, so the stream does not stop between parts.
  (async () => {
    for (let n = first, data: Uint8Array | undefined = start; data; n++) {
      await w.write(data.subarray(n === first ? from - n * size : 0, n === last ? to - n * size + 1 : undefined));
      const p = next; if (n < last) next = ahead(n + 2);
      data = n < last ? await p : undefined;
    }
    await w.close();
  })().catch((e) => w.abort(e).catch(() => {}));
  return new Response(pipe.readable, { status: range ? 206 : 200, headers: head });
}

/** PUT sends one part; the last part puts the new video in place of the old one. DELETE removes it. Administrators only. */
export async function videoEdit(req: Request, env: Env, kind: string | undefined, note: Note): Promise<unknown> {
  if (!isKind(kind)) throw new Bad('Unknown video.', 404);
  const now = await videos(env), label = kind === 'wide' ? 'Horizontal video' : 'Vertical video';
  if (req.method === 'DELETE') {
    delete now[kind];
    await env.DB.batch([keep(env, now), env.DB.prepare('DELETE FROM videos WHERE kind=?').bind(kind)]);
    note.action = 'settings'; note.detail = `${label} removed`;
    return now;
  }
  if (req.method !== 'PUT') throw new Bad('Not found', 404);
  const b = await req.json<{ at?: unknown; n?: unknown; size?: unknown; type?: unknown; name?: unknown; data?: unknown }>(), at = Number(b.at), n = Number(b.n), size = Number(b.size), type = String(b.type);
  if (!/^video\/(mp4|webm)$/.test(type)) throw new Bad('Choose an MP4 or WebM video.');
  if (!Number.isInteger(size) || size < 1 || size > MAX_VIDEO) throw new Bad('The video must be under 40 MB.');
  const last = partsOf(size) - 1, len = n === last ? size - last * PART : PART;
  if (!Number.isInteger(at) || at < 1 || !Number.isInteger(n) || n < 0 || n > last || typeof b.data !== 'string' || b.data.length !== Math.ceil(len / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.data)) throw new Bad('The video did not arrive complete. Try again.');
  // Parts of an upload that was never finished are cleared when a new one starts.
  if (n === 0) await env.DB.prepare('DELETE FROM videos WHERE kind=? AND at<>?').bind(kind, now[kind]?.at ?? 0).run();
  await env.DB.prepare('INSERT INTO videos VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET data=excluded.data').bind(kind, at, n, b.data).run();
  if (n < last) return { ok: true };
  const have = await env.DB.prepare('SELECT COUNT(*) n FROM videos WHERE kind=? AND at=?').bind(kind, at).first<{ n: number }>();
  if (have!.n !== last + 1) throw new Bad('The video did not arrive complete. Try again.');
  now[kind] = { at, size, type, name: String(b.name ?? '').slice(0, 120) };
  await env.DB.batch([keep(env, now), env.DB.prepare('DELETE FROM videos WHERE kind=? AND at<>?').bind(kind, at)]);
  note.action = 'settings'; note.detail = `${label} uploaded`;
  return now;
}
