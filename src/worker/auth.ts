import { videos } from './video.ts';
import type { Env } from './env.ts';
import { Bad } from './errors.ts';
import { site } from './admin.ts';
import { log, logError, type Note } from './audit.ts';
import { isEmail, letter, mailReady, sendMail } from './mail.ts';
import { cleanRoles, MIN_PASSWORD, ROLE_NAME, seesAll, type Perms, type Role } from '../shared/roles.ts';

export interface User { id: number; username: string; name: string | null; role: Role; must_change: number; pa: string | null; all_pa?: number; email?: string | null; sid: string; perm?: Perms }
const COOKIE = 'aws_session', DAYS = 30, WINDOW = 900, LINK = 1800, INVITE = 7 * 86400, enc = new TextEncoder();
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
const shown = (u: { id: number; username: string; name: string | null; role: Role; must_change: number; pa?: string | null; all_pa?: number; email?: string | null; perm?: Perms }) => ({ id: u.id, email: u.email ?? null, username: u.username, name: u.name, role: u.role, must_change: !!u.must_change, pa: seesAll(u) ? null : u.pa ?? null, all: seesAll(u), perm: u.role === 'admin' ? undefined : u.perm });
const str = (v: unknown) => (typeof v === 'string' ? v : '');

const withPerms = (u: User, roles?: string | null): User => (u.role === 'admin' ? u : { ...u, perm: cleanRoles(JSON.parse(roles ?? 'null'))[u.role] });
export async function currentUser(req: Request, env: Env): Promise<User | null> {
  const t = tokenOf(req);
  const u = t ? await env.DB.prepare("SELECT u.id, u.username, u.name, u.role, u.must_change, u.pa, u.all_pa, u.email, s.id sid, (SELECT value FROM site_settings WHERE key='roles') roles FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>? AND u.disabled=0").bind(await sha(t), now()).first<User & { roles?: string | null }>() : null;
  if (!u) return null;
  const { roles, ...me } = u;
  return withPerms(me, roles);
}
async function signIn(env: Env, who: User, action = 'login') {
  const u = withPerms(who, (await env.DB.prepare("SELECT value FROM site_settings WHERE key='roles'").first<{ value: string }>())?.value);
  const t = rand(32);
  await env.DB.batch([env.DB.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await sha(t), u.id, now() + DAYS * 86400), env.DB.prepare('UPDATE users SET last_login=? WHERE id=?').bind(now(), u.id)]);
  await log(env, { action, who: u.name || u.username, pa: seesAll(u) ? null : u.pa });
  return Response.json({ user: shown(u) }, { headers: { 'Set-Cookie': cookie(t, DAYS * 86400), 'Cache-Control': 'no-store' } });
}
function checkUsername(v: unknown) { const s = str(v).trim(); if (!/^[A-Za-z0-9._-]{3,50}$/.test(s)) throw new Bad('Username: 3 to 50 letters, numbers, periods, underscores or hyphens.'); return s; }
/** The address for password links. Empty removes it. */
function checkEmail(v: unknown) { const s = str(v).trim().toLowerCase(); if (s && !isEmail(s)) throw new Bad('Enter a full email address, such as name@gmail.com.'); return s || null; }
const taken = (e: unknown): never => { throw /UNIQUE/.test(String(e)) ? new Bad('Another account already uses this email.') : e; };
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
export async function authRoute(req: Request, env: Env, action: string, ctx?: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  const user = await currentUser(req, env);
  const look = action === 'state' && req.method === 'GET' ? await site(env) : null;
  if (look) return Response.json({
    setup_needed: !user && !(await env.DB.prepare('SELECT 1 FROM users LIMIT 1').first()), user: user && shown(user), site: look, can_reset: await mailReady(env), videos: await videos(env),
    // The landing page lists the protected areas by name, and nothing else about them.
    areas: !look.land.areas ? [] : (await env.DB.prepare('SELECT name FROM protected_areas ORDER BY name').all<{ name: string }>()).results.map((r) => r.name),
  }, { headers: { 'Cache-Control': 'no-store' } });
  // The logo as a picture of its own, for emails. Mail programs do not draw SVG, so that one falls back to the built-in logo.
  if (action === 'logo' && req.method === 'GET') {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s.exec((await site(env)).logo);
    return m ? new Response(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)), { headers: { 'Content-Type': m[1], 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } }) : Response.redirect(new URL('/logo.png', req.url).href, 302);
  }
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
  if (action === 'forgot') {
    if (!(await mailReady(env))) throw new Bad('Reset by email is not set up yet. Ask your administrator to reset your password.');
    // A username never holds an @, so one box takes both.
    const typed = str(b.who ?? b.email).trim().toLowerCase(), byMail = typed.includes('@');
    if (!typed) throw new Bad('Enter your email or username.');
    if (byMail) checkEmail(typed); else checkUsername(typed);
    // Counted and answered the same for everyone, so nobody learns which accounts exist or have an email.
    const ip = await sha(req.headers.get('CF-Connecting-IP') ?? 'local'), keys: [string, number][] = [[`forgot|${await sha(typed)}`, 3], [`forgot|${ip}`, 10]];
    const n = await env.DB.batch<{ n: number }>(keys.map(([k]) => env.DB.prepare('SELECT COUNT(*) n FROM login_failures WHERE key=? AND at>?').bind(k, now() - WINDOW)));
    if (n.some((r, i) => r.results[0].n >= keys[i][1])) throw new Bad('Too many requests. Wait 15 minutes, then try again.', 429);
    await env.DB.batch(keys.map(([k]) => env.DB.prepare('INSERT INTO login_failures VALUES (?,?)').bind(k, now())));
    const work = (async () => {
      const u = await env.DB.prepare(`SELECT id, username, name, pa, email FROM users WHERE ${byMail ? 'email' : 'username'}=? COLLATE NOCASE AND disabled=0`).bind(typed).first<User>();
      if (!u?.email) return;
      const t = rand(32), origin = new URL(req.url).origin;
      await env.DB.prepare('INSERT INTO password_resets (user_id,id,expires_at) VALUES (?,?,?) ON CONFLICT (user_id) DO UPDATE SET id=excluded.id, expires_at=excluded.expires_at').bind(u.id, await sha(t), now() + LINK).run();
      await sendMail(env, letter({ to: u.email, origin, subject: 'Reset your password', intro: `Hello ${u.name || u.username}. Choose a new password to get back into your account.`, fact: ['Username', u.username], button: { label: 'Choose a new password', url: `${origin}/#/reset=${t}` }, notes: ['The link works once, for 30 minutes.', 'If you did not ask for this, ignore this email. Your password stays the same.'] }));
      await log(env, { action: 'password_ask', who: u.name || u.username, pa: u.pa });
    })().catch((e) => logError(env, 'POST', '/api/auth/forgot', e));
    // The answer does not wait: its timing would tell which addresses have an account.
    if (ctx?.waitUntil) ctx.waitUntil(work); else await work;
    return Response.json({ ok: true });
  }
  if (action === 'invite') {
    const u = await env.DB.prepare('SELECT u.username, u.name, u.email FROM invites i JOIN users u ON u.id=i.user_id WHERE i.id=? AND i.expires_at>? AND u.disabled=0').bind(await sha(str(b.token)), now()).first();
    if (!u) throw new Bad(NO_INVITE);
    return Response.json(u, { headers: { 'Cache-Control': 'no-store' } });
  }
  // The same step for both links: the secret is used up, and the person is signed in with the password of their choice.
  if (action === 'reset' || action === 'join') {
    const join = action === 'join', password = checkPassword(b.password), id = await sha(str(b.token)), gone = join ? NO_INVITE : 'This link has expired or was already used. Ask for a new one.';
    const r = await env.DB.prepare(`DELETE FROM ${join ? 'invites' : 'password_resets'} WHERE id=? AND expires_at>? RETURNING user_id`).bind(id, now()).first<{ user_id: number }>();
    if (!r) throw new Bad(gone);
    const salt = rand(16), u = await env.DB.prepare('UPDATE users SET pass_hash=?, pass_salt=?, must_change=0 WHERE id=? AND disabled=0 RETURNING *').bind(await hash(password, salt), salt, r.user_id).first<User>();
    if (!u) throw new Bad(gone);
    await env.DB.batch(['sessions', 'invites', 'password_resets'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id=?`).bind(u.id)));
    return signIn(env, u, join ? 'join' : 'password_email');
  }
  if (action === 'email') {
    if (!user) throw new Bad('Please sign in.', 401);
    const email = checkEmail(b.email), x = (await env.DB.prepare('SELECT pass_hash, pass_salt FROM users WHERE id=?').bind(user.id).first<{ pass_hash: string; pass_salt: string }>())!;
    // This address can open the account, so changing it needs the password.
    await limited(req, env, user.username, async () => same(await hash(str(b.current).slice(0, 200), x.pass_salt), x.pass_hash), 'The current password is not correct.');
    await env.DB.batch([env.DB.prepare('UPDATE users SET email=? WHERE id=?').bind(email, user.id), env.DB.prepare('DELETE FROM password_resets WHERE user_id=?').bind(user.id)]).catch(taken);
    await log(env, { action: 'email_change', who: user.name || user.username, pa: user.pa });
    return Response.json({ user: shown({ ...user, email }) });
  }
  if (action === 'logout') {
    if (user) await env.DB.prepare('DELETE FROM sessions WHERE id=?').bind(user.sid).run();
    return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie('', 0) } });
  }
  if (action === 'password') {
    if (!user) throw new Bad('Please sign in.', 401);
    const x = (await env.DB.prepare('SELECT pass_hash, pass_salt FROM users WHERE id=?').bind(user.id).first<{ pass_hash: string; pass_salt: string }>())!;
    await limited(req, env, user.username, async () => same(await hash(str(b.current).slice(0, 200), x.pass_salt), x.pass_hash), 'The current password is not correct.');
    const password = checkPassword(b.password), salt = rand(16), email = checkEmail(b.email) ?? user.email ?? null;
    if (password === b.current) throw new Bad('Choose a password different from the current one.');
    await env.DB.batch([env.DB.prepare('UPDATE users SET pass_hash=?, pass_salt=?, email=?, must_change=0 WHERE id=?').bind(await hash(password, salt), salt, email, user.id), env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').bind(user.id, user.sid), env.DB.prepare('DELETE FROM password_resets WHERE user_id=?').bind(user.id)]).catch(taken);
    await log(env, { action: 'password_change', who: user.name || user.username, pa: user.pa });
    return Response.json({ user: shown({ ...user, email, must_change: 0 }) });
  }
  throw new Bad('Not found', 404);
}

const NO_INVITE = 'This invitation has expired or was already used. Ask your administrator for a new link.';
/** A new invitation link replaces the older one of that account. Returns the secret part, which is not kept. */
async function invite(env: Env, id: number | string) {
  const t = rand(32);
  await env.DB.prepare('INSERT INTO invites (user_id,id,expires_at) VALUES (?,?,?) ON CONFLICT (user_id) DO UPDATE SET id=excluded.id, expires_at=excluded.expires_at').bind(id, await sha(t), now() + INVITE).run();
  return t;
}
/** /api/users : administrators manage accounts, their own too. Nobody can remove, disable or demote their own account, so one admin always remains. */
export async function users(req: Request, env: Env, me: User, id: string | undefined, note: Note, sub?: string) {
  const db = env.DB;
  if (req.method === 'GET') return (await db.prepare("SELECT id, username, name, email, role, pa, all_pa, must_change, disabled, last_login, (SELECT expires_at FROM invites WHERE user_id=users.id) invited FROM users ORDER BY INSTR('admin chief pasu user viewer', role), username").all()).results;
  const own = Number(id) === me.id;
  if (own && req.method === 'DELETE') throw new Bad('You cannot delete your own account.');
  const target = id ? await db.prepare('SELECT u.username, u.name, u.email, u.pa, u.disabled, i.id invite, i.expires_at FROM users u LEFT JOIN invites i ON i.user_id=u.id WHERE u.id=?').bind(id).first<{ username: string; name: string | null; email: string | null; pa: string | null; disabled: number; invite: string | null; expires_at: number }>() : null;
  if (id && !target) throw new Bad('Unknown account.', 404);
  note.record = id; note.detail = target?.username; note.pa = target?.pa;
  if (req.method === 'DELETE') { note.action = 'user_delete'; await db.batch([db.prepare('DELETE FROM sessions WHERE user_id=?').bind(id), db.prepare('DELETE FROM users WHERE id=?').bind(id)]); return { ok: true }; }
  const b = await req.json<Record<string, unknown>>();
  // /api/users/:id/invite : a new link, or an email with the link that was just made.
  if (id && req.method === 'POST') {
    if (sub !== 'invite') return undefined;
    const u = target!;
    if (!u.invite) throw new Bad('This person has already set a password. Use Reset password instead.');
    if (u.disabled) throw new Bad('This account is disabled. Enable it first.');
    if (b.token === undefined) { note.action = 'invite'; return { token: await invite(env, id) }; }
    if (!u.email) throw new Bad('This account has no email yet.');
    if (!same(await sha(str(b.token)), u.invite) || u.expires_at <= now()) throw new Bad('This link was replaced or has expired. Make a new one.');
    const origin = new URL(req.url).origin;
    await sendMail(env, letter({ to: u.email, origin, subject: 'You are invited', intro: `Hello ${u.name || u.username}. An account was made for you. Set your password to start.`, fact: ['Username', u.username], button: { label: 'Set your password', url: `${origin}/#/invite=${b.token}` }, notes: ['The link works once, for 7 days.', 'If you do not know this system, ignore this email.'] }))
      .catch((e) => { throw e instanceof Bad ? e : new Bad('The email could not be sent. Copy the link instead.'); });
    note.action = 'invite_mail'; return { ok: true };
  }
  const role = Object.hasOwn(ROLE_NAME, str(b.role)) ? (b.role as Role) : null;
  // '*' is every protected area, for a Chief only.
  const all = b.pa === '*', pa = all ? null : str(b.pa) || null;
  if (all && role !== 'chief') throw new Bad('Only a Chief can be given all protected areas.');
  if (own && (b.disabled !== undefined || (role && role !== me.role))) throw new Bad('You cannot disable your own account or change its type.');
  if (pa && !(await db.prepare('SELECT 1 FROM protected_areas WHERE code=?').bind(pa).first())) throw new Bad('Unknown protected area.');
  const needPa = () => { throw new Bad('Choose the protected area of this account.'); };
  if (req.method === 'POST') {
    // Without a password the person gets an invitation link. Until it is used, nobody knows the password of the account.
    const username = checkUsername(b.username), byLink = b.password === undefined, password = byLink ? rand(32) : checkPassword(b.password), salt = rand(16);
    if (role && role !== 'admin' && !pa && !all) needPa();
    if (!role) throw new Bad('Choose an account type.');
    const r = await db.prepare('INSERT INTO users (username,name,role,pa,pass_hash,pass_salt,created_at,email,all_pa) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (username) DO NOTHING').bind(username, str(b.name).trim().slice(0, 120) || null, role, role === 'admin' ? null : pa, await hash(password, salt), salt, now(), checkEmail(b.email), all ? 1 : 0).run().catch(taken);
    if (!r.meta.changes) throw new Bad('That username is already used.');
    Object.assign(note, { action: 'user_create', detail: `${username}, ${ROLE_NAME[role]}`, pa: role === 'admin' ? null : pa });
    if (!byLink) return { ok: true };
    return { id: r.meta.last_row_id, token: await invite(env, r.meta.last_row_id) };
  }
  if (b.password !== undefined) { const salt = rand(16); await db.prepare('UPDATE users SET pass_hash=?, pass_salt=?, must_change=1 WHERE id=?').bind(await hash(checkPassword(b.password), salt), salt, id).run(); }
  else if (role) {
    if (b.name !== undefined) await db.prepare('UPDATE users SET name=? WHERE id=?').bind(str(b.name).trim().slice(0, 120) || null, id).run();
    if (b.email !== undefined) { const email = checkEmail(b.email); await db.batch([db.prepare('UPDATE invites SET expires_at=0 WHERE user_id=?1 AND ?2 IS NOT (SELECT email FROM users WHERE id=?1)').bind(id, email), db.prepare('DELETE FROM password_resets WHERE user_id=?1 AND ?2 IS NOT (SELECT email FROM users WHERE id=?1)').bind(id, email), db.prepare('UPDATE users SET email=? WHERE id=?').bind(email, id)]).catch(taken); }
    // Administrators and Chiefs of all areas have no area of their own; everyone else belongs to exactly one.
    const r = role === 'admin' || all ? await db.prepare('UPDATE users SET role=?, all_pa=?, pa=NULL WHERE id=?').bind(role, all ? 1 : 0, id).run() : await db.prepare('UPDATE users SET role=?1, all_pa=0, pa=COALESCE(?2, pa) WHERE id=?3 AND COALESCE(?2, pa) IS NOT NULL').bind(role, pa, id).run();
    if (!r.meta.changes) needPa();
  }
  else if (typeof b.disabled === 'boolean') await db.prepare('UPDATE users SET disabled=? WHERE id=?').bind(b.disabled ? 1 : 0, id).run();
  else throw new Bad('Nothing to save.');
  note.action = b.password !== undefined ? 'password_reset' : 'user_update';
  if (b.password === undefined) note.detail = `${target!.username}, ${role ? ROLE_NAME[role] : b.disabled ? 'turned off' : 'turned on'}`;
  // After resetting the own password this page stays open, so the new one can still be copied. Everything else already asks for it.
  if (b.password !== undefined) await db.prepare('DELETE FROM invites WHERE user_id=?').bind(id).run();
  if (b.password !== undefined || b.disabled) await db.batch([db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').bind(id, own ? me.sid : ''), db.prepare('DELETE FROM password_resets WHERE user_id=?').bind(id)]);
  return { ok: true };
}
export const cleanUp = (env: Env) => env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(now()), env.DB.prepare('DELETE FROM password_resets WHERE expires_at<?').bind(now()), env.DB.prepare('DELETE FROM login_failures WHERE at<?').bind(now() - WINDOW)]);
