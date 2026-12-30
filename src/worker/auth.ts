import { videos } from './video.ts';
import type { Env } from './env.ts';
import { Bad } from './errors.ts';
import { site } from './admin.ts';
import { log, type Note } from './audit.ts';
import { cleanRoles, MIN_PASSWORD, ROLE_NAME, type Perms, type Role } from '../shared/roles.ts';

export interface User { id: number; username: string; name: string | null; role: Role; must_change: number; pa: string | null; sid: string; perm?: Perms }
const COOKIE = 'aws_session', DAYS = 30, WINDOW = 900, enc = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n: number) => b64(crypto.getRandomValues(new Uint8Array(n)));
const sha = async (s: string) => b64(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const same = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
/** 100,000 rounds is the most that Cloudflare Workers allow. */
async function hash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100_000 }, key, 256));
}
const cookie = (token: string, age: number) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const tokenOf = (req: Request) => /(?:^|;\s*)aws_session=([\w-]+)/.exec(req.headers.get('Cookie') ?? '')?.[1];
const shown = (u: { id: number; username: string; name: string | null; role: Role; must_change: number; pa?: string | null; perm?: Perms }) => ({ id: u.id, username: u.username, name: u.name, role: u.role, must_change: !!u.must_change, pa: u.role === 'admin' ? null : u.pa ?? null, perm: u.role === 'admin' ? undefined : u.perm });
const str = (v: unknown) => (typeof v === 'string' ? v : '');

const withPerms = (u: User, roles?: string | null): User => (u.role === 'admin' ? u : { ...u, perm: cleanRoles(JSON.parse(roles ?? 'null'))[u.role] });
export async function currentUser(req: Request, env: Env): Promise<User | null> {
  const t = tokenOf(req);
  const u = t ? await env.DB.prepare("SELECT u.id, u.username, u.name, u.role, u.must_change, u.pa, s.id sid, (SELECT value FROM site_settings WHERE key='roles') roles FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>? AND u.disabled=0").bind(await sha(t), now()).first<User & { roles?: string | null }>() : null;
  if (!u) return null;
  const { roles, ...me } = u;
  return withPerms(me, roles);
}
async function signIn(env: Env, who: User, action = 'login') {
  const u = withPerms(who, (await env.DB.prepare("SELECT value FROM site_settings WHERE key='roles'").first<{ value: string }>())?.value);
  const t = rand(32);
  await env.DB.batch([env.DB.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await sha(t), u.id, now() + DAYS * 86400), env.DB.prepare('UPDATE users SET last_login=? WHERE id=?').bind(now(), u.id)]);
  await log(env, { action, who: u.name || u.username, pa: u.role === 'admin' ? null : u.pa });
  return Response.json({ user: shown(u) }, { headers: { 'Set-Cookie': cookie(t, DAYS * 86400), 'Cache-Control': 'no-store' } });
}
function checkUsername(v: unknown) { const s = str(v).trim(); if (!/^[A-Za-z0-9._-]{3,50}$/.test(s)) throw new Bad('Username: 3 to 50 letters, numbers, periods, underscores or hyphens.'); return s; }
function checkPassword(v: unknown) { const s = str(v); if (s.length < MIN_PASSWORD || s.length > 200) throw new Bad(`The password needs at least ${MIN_PASSWORD} characters.`); return s; }

/** Wrong passwords (or setup codes) are limited per account and address, and per address. */
async function limited<T>(req: Request, env: Env, name: string, check: () => Promise<T | null>, wrong: string): Promise<T> {
  const ip = await sha(req.headers.get('CF-Connecting-IP') ?? 'local'), keys = [`${name.toLowerCase().slice(0, 60)}|${ip}`, ip], since = now() - WINDOW;
  const [a, b] = await env.DB.batch<{ n: number }>(keys.map((k) => env.DB.prepare('SELECT COUNT(*) n FROM login_failures WHERE key=? AND at>?').bind(k, since)));
  if (a.results[0].n >= 8 || b.results[0].n >= 40) throw new Bad('Too many wrong tries. Wait 15 minutes, then try again.', 429);
  const ok = await check();
  if (!ok) { await env.DB.batch(keys.map((k) => env.DB.prepare('INSERT INTO login_failures VALUES (?,?)').bind(k, now()))); throw new Bad(wrong, 401); }
  return ok;
}

/** /api/auth/... : the only routes that work before signing in. */
export async function authRoute(req: Request, env: Env, action: string): Promise<Response> {
  const user = await currentUser(req, env);
  const look = action === 'state' && req.method === 'GET' ? await site(env) : null;
  if (look) return Response.json({
    setup_needed: !user && !(await env.DB.prepare('SELECT 1 FROM users LIMIT 1').first()), user: user && shown(user), site: look, videos: await videos(env),
    // The landing page lists the protected areas by name, and nothing else about them.
    areas: !look.land.areas ? [] : (await env.DB.prepare('SELECT name FROM protected_areas ORDER BY name').all<{ name: string }>()).results.map((r) => r.name),
  }, { headers: { 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST') throw new Bad('Not found', 404);
  const b = await req.json<Record<string, unknown>>();
  if (action === 'setup') {
    // The address is public, so the first administrator also needs the one-time code saved as a Worker secret.
    await limited(req, env, 'setup', async () => !!env.SETUP_CODE && same(await sha(str(b.code).trim()), await sha(env.SETUP_CODE)), 'The setup code is not correct.');
    const username = checkUsername(b.username), password = checkPassword(b.password), salt = rand(16);
    const u = await env.DB.prepare("INSERT INTO users (username,name,role,pass_hash,pass_salt,must_change,created_at) SELECT ?,?,'admin',?,?,0,? WHERE NOT EXISTS (SELECT 1 FROM users) RETURNING *").bind(username, str(b.name).trim().slice(0, 120) || null, await hash(password, salt), salt, now()).first<User>();
    if (!u) throw new Bad('Setup is already done. Sign in instead.', 409);
    return signIn(env, u, 'setup');
  }
  if (action === 'login') {
    const name = str(b.username).trim();
    const u = await limited(req, env, name, async () => {
      const x = await env.DB.prepare('SELECT * FROM users WHERE username=? AND disabled=0').bind(name).first<User & { pass_hash: string; pass_salt: string }>();
      const h = await hash(str(b.password).slice(0, 200), x?.pass_salt ?? 'unknown'); // same work for unknown names
      if (x && same(h, x.pass_hash)) return x;
      // An unknown name is not written down: people sometimes type their password there.
      await log(env, { action: 'login_failed', who: x ? x.name || x.username : 'Unknown username' });
      return null;
    }, 'Wrong username or password.');
    return signIn(env, u);
  }
  if (action === 'logout') {
    if (user) await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(user.sid).run();
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie('', 0) } });
  }
  if (action === 'password') {
    if (!user) throw new Bad('Please sign in.', 401);
    const x = (await env.DB.prepare('SELECT pass_hash, pass_salt FROM users WHERE id=?').bind(user.id).first<{ pass_hash: string; pass_salt: string }>())!;
    await limited(req, env, user.username, async () => same(await hash(str(b.current).slice(0, 200), x.pass_salt), x.pass_hash), 'The current password is not correct.');
    const password = checkPassword(b.password), salt = rand(16);
    if (password === b.current) throw new Bad('Choose a password different from the current one.');
    await env.DB.batch([env.DB.prepare('UPDATE users SET pass_hash=?, pass_salt=?, must_change=0 WHERE id=?').bind(await hash(password, salt), salt, user.id), env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').bind(user.id, user.sid)]);
    await log(env, { action: 'password_change', who: user.name || user.username, pa: user.pa });
    return Response.json({ user: shown({ ...user, must_change: 0 }) });
  }
  throw new Bad('Not found', 404);
}

/** /api/users : administrators manage accounts. Nobody can remove, disable or demote their own account, so one admin always remains. */
export async function users(req: Request, env: Env, me: User, id: string | undefined, note: Note) {
  const db = env.DB;
  if (req.method === 'GET') return (await db.prepare("SELECT id, username, name, role, pa, must_change, disabled, last_login FROM users ORDER BY role<>'admin', username").all()).results;
  if (req.method !== 'POST' && Number(id) === me.id) throw new Bad('You cannot change your own account here.');
  const target = id ? await db.prepare('SELECT username, pa FROM users WHERE id=?').bind(id).first<{ username: string; pa: string | null }>() : null;
  if (id && !target) throw new Bad('Unknown account.', 404);
  note.record = id; note.detail = target?.username; note.pa = target?.pa;
  if (req.method === 'DELETE') { note.action = 'user_delete'; await db.batch([db.prepare('DELETE FROM sessions WHERE user_id=?').bind(id), db.prepare('DELETE FROM users WHERE id=?').bind(id)]); return { ok: true }; }
  const b = await req.json<Record<string, unknown>>();
  const role = ['admin', 'user', 'viewer'].includes(str(b.role)) ? str(b.role) : null;
  const pa = str(b.pa) || null;
  if (pa && !(await db.prepare('SELECT 1 FROM protected_areas WHERE code=?').bind(pa).first())) throw new Bad('Unknown protected area.');
  const needPa = () => { throw new Bad('Choose the protected area of this account.'); };
  if (req.method === 'POST') {
    const username = checkUsername(b.username), password = checkPassword(b.password), salt = rand(16);
    if (role && role !== 'admin' && !pa) needPa();
    if (!role) throw new Bad('Choose an account type.');
    const r = await db.prepare('INSERT INTO users (username,name,role,pa,pass_hash,pass_salt,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(username, str(b.name).trim().slice(0, 120) || null, role, role === 'admin' ? null : pa, await hash(password, salt), salt, now()).run();
    if (!r.meta.changes) throw new Bad('That username is already used.');
    Object.assign(note, { action: 'user_create', detail: `${username}, ${ROLE_NAME[role as Role]}`, pa: role === 'admin' ? null : pa });
    return { ok: true };
  }
  if (b.password !== undefined) { const salt = rand(16); await db.prepare('UPDATE users SET pass_hash=?, pass_salt=?, must_change=1 WHERE id=?').bind(await hash(checkPassword(b.password), salt), salt, id).run(); }
  else if (role) {
    // Administrators see every area; everyone else belongs to exactly one.
    const r = role === 'admin' ? await db.prepare("UPDATE users SET role='admin', pa=NULL WHERE id=?").bind(id).run() : await db.prepare('UPDATE users SET role=?1, pa=COALESCE(?2, pa) WHERE id=?3 AND COALESCE(?2, pa) IS NOT NULL').bind(role, pa, id).run();
    if (!r.meta.changes) needPa();
  }
  else if (typeof b.disabled === 'boolean') await db.prepare('UPDATE users SET disabled=? WHERE id=?').bind(b.disabled ? 1 : 0, id).run();
  else throw new Bad('Nothing to save.');
  note.action = b.password !== undefined ? 'password_reset' : 'user_update';
  if (b.password === undefined) note.detail = `${target!.username}, ${role ? ROLE_NAME[role as Role] : b.disabled ? 'turned off' : 'turned on'}`;
  if (b.password !== undefined || b.disabled) await db.prepare('DELETE FROM sessions WHERE user_id=?').bind(id).run();
  return { ok: true };
}
export const cleanUp = (env: Env) => env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(now()), env.DB.prepare('DELETE FROM login_failures WHERE at<?').bind(now() - WINDOW)]);
