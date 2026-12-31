import { KINDS, kindOf } from '../shared/notices.ts';
import type { User } from './auth.ts';
import type { Env, PaEnv } from './env.ts';
import { Bad } from './errors.ts';
import { seal, unseal } from './secrets.ts';

/** Web Push without an outside account: RFC 8291 (encryption), RFC 8188 (aes128gcm) and RFC 8292 (VAPID). */
export interface Sub { endpoint: string; p256dh: string; auth: string }
export interface Message { title: string; body: string; tag: string; url: string; critical: boolean }
type Bytes = Uint8Array<ArrayBuffer>;
const enc = { encode: (s: string) => new TextEncoder().encode(s) as Bytes }, P256 = { name: 'ECDH', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', namedCurve: 'P-256' };
export const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const un64u = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...p: Uint8Array[]): Bytes => { const out = new Uint8Array(p.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of p) { out.set(x, i); i += x.length; } return out; };
const hkdf = async (salt: Bytes, ikm: Bytes, info: Bytes, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

export async function encrypt(sub: Sub, text: string): Promise<Bytes> {
  const pair = (await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair, mine = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer), theirs = un64u(sub.p256dh);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, P256, false, []) } as never, pair.privateKey, 256));
  const salt = crypto.getRandomValues(new Uint8Array(16)), ikm = await hkdf(un64u(sub.auth), shared, join(enc.encode('WebPush: info\0'), theirs, mine), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}

/** Made on first use, then kept: a new pair would silence every device. */
async function vapid(env: Env): Promise<{ public: string; sealed: string }> {
  const get = () => env.DB.prepare('SELECT public, sealed FROM push_key WHERE id=1').first<{ public: string; sealed: string }>();
  const old = await get(); if (old) return old;
  const pair = (await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])) as CryptoKeyPair;
  await env.DB.prepare('INSERT INTO push_key VALUES (1,?,?) ON CONFLICT DO NOTHING').bind(b64u((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer), await seal(env, 'push', JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)))).run();
  return (await get())!;
}
/** The push services of Chrome, Edge, Firefox and Safari. Nothing else may be called with an address that a browser sent. */
const known = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)$/.test(x.hostname); } catch { return false; } };

/** Sends to each device its own message. A device that is gone is forgotten. */
async function deliver(env: Env, subs: (Sub & { m: Message })[]): Promise<{ sent: number; failed: string[] }> {
  if (!subs.length) return { sent: 0, failed: [] };
  const v = await vapid(env), key = await crypto.subtle.importKey('jwk', JSON.parse(await unseal(env, 'push', v.sealed)), SIGN, false, ['sign']), tokens = new Map<string, Promise<string>>(), gone: string[] = [], failed: string[] = [];
  const token = (aud: string) => { let t = tokens.get(aud); if (!t) tokens.set(aud, (t = (async () => { const h = `${b64u(enc.encode('{"typ":"JWT","alg":"ES256"}'))}.${b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://github.com/aws-onlinedatabase/aws' })))}`; return `${h}.${b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(h)))}`; })())); return t; };
  await Promise.all(subs.map(async (s) => {
    try {
      const r = await fetch(s.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: await encrypt(s, JSON.stringify(s.m)), headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: s.m.critical ? 'high' : 'normal', Authorization: `vapid t=${await token(new URL(s.endpoint).origin)}, k=${v.public}` } });
      if (r.status === 404 || r.status === 410) { gone.push(s.endpoint); failed.push('this device is no longer registered. Turn notifications off and on again'); } else if (!r.ok) failed.push(`the push service answered HTTP ${r.status}`);
    } catch (e) { failed.push(e instanceof Error ? e.message : String(e)); }
  }));
  if (gone.length) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint IN (SELECT value FROM json_each(?))').bind(JSON.stringify(gone)).run();
  for (const f of failed) console.error('push', f);
  return { sent: subs.length - failed.length, failed };
}
/** To everyone who may see this protected area: its own accounts and the administrators. One run can call 50 outside addresses. */
export async function pushArea(env: PaEnv, m: Message | ((wants: (rule: string, critical: boolean) => boolean) => Message | null)) {
  const subs = (await env.central.prepare("SELECT endpoint, p256dh, auth, critical_only, muted FROM push_subs p JOIN users u ON u.id=p.user_id WHERE u.disabled=0 AND (u.role='admin' OR (u.role='chief' AND u.all_pa=1) OR u.pa=?) ORDER BY p.created_at DESC LIMIT 40").bind(env.pa).all<Sub & { critical_only: number; muted: string }>()).results;
  return deliver({ ...env, DB: env.central }, subs.flatMap((s) => {
    if (typeof m !== 'function') return m.critical || !s.critical_only ? [{ ...s, m }] : [];
    // Each person chooses the kinds of alerts for each device. A rule without a kind is always sent.
    const muted: string[] = JSON.parse(s.muted), own = m((rule, critical) => (critical || !s.critical_only) && !muted.includes(kindOf(rule) ?? ''));
    return own ? [{ ...s, m: own }] : [];
  }));
}

export async function pushRoute(req: Request, env: Env, me: User, action: string | undefined) {
  if (req.method === 'GET') return { key: (await vapid(env)).public };
  if (req.method !== 'POST') return undefined;
  const b = await req.json<{ endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; critical_only?: unknown; muted?: unknown }>(), endpoint = String(b.endpoint ?? '');
  if (endpoint.length > 1000 || !known(endpoint)) throw new Bad('This browser uses a push service that is not supported.');
  const mine = () => env.DB.prepare('SELECT endpoint, p256dh, auth, critical_only, muted FROM push_subs WHERE endpoint=? AND user_id=?').bind(endpoint, me.id).first<Sub & { critical_only: number; muted: string }>();
  if (action === 'state') { const s = await mine(); return { on: !!s, critical_only: !!s?.critical_only, muted: s ? JSON.parse(s.muted) : [] }; }
  if (action === 'off') { await env.DB.prepare('DELETE FROM push_subs WHERE endpoint=? AND user_id=?').bind(endpoint, me.id).run(); return { ok: true }; }
  if (action === 'test') {
    const s = await mine(); if (!s) throw new Bad('Turn on notifications first.');
    const r = await deliver(env, [{ ...s, m: { title: 'Test notification', body: 'Alerts of your weather station will arrive like this.', tag: 'test', url: '/#/alerts', critical: false } }]);
    if (r.failed.length) throw new Bad(`Not sent: ${r.failed[0]}.`);
    return { ok: true };
  }
  if (action) return undefined;
  const p = String(b.keys?.p256dh ?? ''), a = String(b.keys?.auth ?? '');
  try { if (un64u(p).length !== 65 || un64u(a).length !== 16) throw 0; await crypto.subtle.importKey('raw', un64u(p), P256, false, []); } catch { throw new Bad('The browser sent an invalid key.'); }
  const muted = KINDS.map((k) => k.id).filter((k) => Array.isArray(b.muted) && b.muted.includes(k));
  await env.DB.batch([
    env.DB.prepare('INSERT INTO push_subs (endpoint, user_id, p256dh, auth, critical_only, created_at, muted) VALUES (?,?,?,?,?,?,?) ON CONFLICT (endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, critical_only=excluded.critical_only, muted=excluded.muted').bind(endpoint, me.id, p, a, b.critical_only ? 1 : 0, Math.floor(Date.now() / 1000), JSON.stringify(muted)),
    // Ten devices per account; the oldest make room.
    env.DB.prepare('DELETE FROM push_subs WHERE user_id=?1 AND endpoint NOT IN (SELECT endpoint FROM push_subs WHERE user_id=?1 ORDER BY created_at DESC, rowid DESC LIMIT 10)').bind(me.id),
  ]);
  return { ok: true };
}
