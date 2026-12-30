import type { Env } from './env.ts';
import type { Note } from './audit.ts';
import { Bad } from './errors.ts';
import { MAX_VIDEO, PART, partsOf, slice, type Kind, type Videos } from '../shared/video.ts';

const isKind = (k: unknown): k is Kind => k === 'wide' || k === 'tall';
export async function videos(env: Env): Promise<Videos> { const r = await env.DB.prepare("SELECT value FROM site_settings WHERE key='videos'").first<{ value: string }>(); return r ? JSON.parse(r.value) : {}; }
const keep = (env: Env, v: Videos) => env.DB.prepare("INSERT INTO site_settings VALUES ('videos',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(JSON.stringify(v));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** GET /api/video/wide or /tall: open to everyone, because the landing page is. */
export async function videoFile(req: Request, env: Env, kind: string): Promise<Response> {
  const v = isKind(kind) ? (await videos(env))[kind] : undefined;
  if (!v) return new Response('Not found', { status: 404 });
  const part = async (n: number) => { const r = await env.DB.prepare('SELECT data FROM videos WHERE kind=? AND at=? AND n=?').bind(kind, v.at, n).first<{ data: string }>(); if (!r) throw new Error(`Video part ${n} is missing`); return bytes(r.data); };
  // The address carries the upload time, so a browser may keep the file for good.
  const head: Record<string, string> = { 'Content-Type': v.type, 'Accept-Ranges': 'bytes', 'Cache-Control': new URL(req.url).searchParams.get('v') === String(v.at) ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff', ETag: `"${kind}-${v.at}"` };
  const s = slice(req.headers.get('Range'), v.size);
  if (s === 'bad') return new Response(null, { status: 416, headers: { ...head, 'Content-Range': `bytes */${v.size}` } });
  if (s) {
    const n = Math.floor(s.from / PART), body = req.method === 'HEAD' ? null : (await part(n)).subarray(s.from - n * PART, s.to - n * PART + 1);
    return new Response(body, { status: 206, headers: { ...head, 'Content-Range': `bytes ${s.from}-${s.to}/${v.size}`, 'Content-Length': String(s.to - s.from + 1) } });
  }
  let n = 0;
  const all = req.method === 'HEAD' ? null : new ReadableStream<Uint8Array>({ async pull(c) { if (n >= partsOf(v.size)) return c.close(); c.enqueue(await part(n++)); } });
  return new Response(all, { headers: { ...head, 'Content-Length': String(v.size) } });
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
