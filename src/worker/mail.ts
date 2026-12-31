import type { Env } from './env.ts';
import { Bad } from './errors.ts';
import type { Note } from './audit.ts';
import { seal, unseal } from './secrets.ts';

/** Email goes out through one Google account that an administrator saves in Settings, Email. */
interface Saved { from: string; sealed: string }
export interface Mail { to: string; subject: string; text: string; html: string }
export interface Pipe { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>; close(): Promise<unknown> }
export const isEmail = (s: string) => s.length <= 200 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(s);
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))), fold = (s: string) => b64(s).replace(/.{76}/g, '$&\r\n');
const word = (s: string) => `=?UTF-8?B?${b64(s.replace(/[\r\n]+/g, ' ').slice(0, 40))}?=`;

export function compose(from: string, name: string, m: Mail, id = crypto.randomUUID()): string {
  const part = (type: string, body: string) => `--${id}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${fold(body)}\r\n`;
  return [`From: ${word(name)} <${from}>`, `To: <${m.to}>`, `Subject: ${word(m.subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${id}@${from.split('@')[1]}>`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${id}"`, '', part('text/plain', m.text) + part('text/html', m.html) + `--${id}--`].join('\r\n');
}
/** One message over an open, encrypted SMTP connection. */
export async function deliver(pipe: Pipe, from: string, password: string, to: string, message: string) {
  const r = pipe.readable.getReader(), w = pipe.writable.getWriter(), dec = new TextDecoder(), enc = new TextEncoder();
  let buf = '';
  const answer = async () => { for (;;) { const m = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\n/.exec(buf); if (m) { buf = buf.slice(m[0].length); return +m[1]; } const { value, done } = await r.read(); if (done) throw new Error('The mail server closed the connection.'); buf += dec.decode(value, { stream: true }); } };
  const say = async (line: string | null, want: number) => { if (line !== null) await w.write(enc.encode(line + '\r\n')); const got = await answer(); if (got === want) return; throw new Bad(got === 535 || got === 534 ? 'Google did not accept this address and app password. Check both, then try again.' : got === 550 || got === 553 ? 'The mail server refused the address.' : `The mail server answered with code ${got}.`); };
  await say(null, 220); await say('EHLO aws.local', 250); await say(`AUTH PLAIN ${b64(`\0${from}\0${password}`)}`, 235);
  await say(`MAIL FROM:<${from}>`, 250); await say(`RCPT TO:<${to}>`, 250); await say('DATA', 354); await say(`${message}\r\n.`, 250);
  await w.write(enc.encode('QUIT\r\n')).catch(() => {});
}
async function open(env: Env): Promise<Pipe> {
  if (env.MAIL_PIPE) return env.MAIL_PIPE();
  const { connect } = await import('cloudflare:sockets'), [hostname, port] = (env.MAIL_HOST ?? 'smtp.gmail.com:465').split(':');
  return connect({ hostname, port: +port }, { secureTransport: env.MAIL_HOST ? 'off' : 'on', allowHalfOpen: false });
}
async function post(env: Env, from: string, password: string, m: Mail) {
  const name = JSON.parse((await env.DB.prepare("SELECT value FROM site_settings WHERE key='site'").first<{ value: string }>())?.value ?? '{}').name || 'Weather Station', pipe = await open(env);
  let t: ReturnType<typeof setTimeout> | undefined;
  try { await Promise.race([deliver(pipe, from, password, m.to, compose(from, name, { ...m, html: m.html.replaceAll(SITE, safe(name)) })), new Promise((_, no) => { t = setTimeout(() => no(new Bad('The mail server did not answer. Try again.')), 20000); })]); }
  finally { clearTimeout(t); pipe.close().catch(() => {}); }
}
const saved = async (env: Env): Promise<Saved | null> => JSON.parse((await env.DB.prepare("SELECT value FROM site_settings WHERE key='mail'").first<{ value: string }>())?.value ?? 'null');
export const mailReady = async (env: Env) => !!(await saved(env));
export async function sendMail(env: Env, m: Mail) { const s = await saved(env); if (!s) throw new Bad('Email is not set up.'); await post(env, s.from, await unseal(env, 'mail', s.sealed), m); }

const safe = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const SITE = '{{site}}';
interface Letter { to: string; origin: string; subject: string; intro: string; /** one highlighted fact */ fact?: [label: string, value: string]; button?: { label: string; url: string }; notes?: string[] }
/** The look of the sign-in page, in the simple tables and inline styles that mail programs understand. Every text is real text, so it reads well with pictures switched off. */
export function letter({ to, origin, subject, intro, fact, button, notes = [] }: Letter): Mail {
  const row = (html: string, pad: string) => `<tr><td align="center" style="padding:${pad}">${html}</td></tr>`, p = (t: string, css: string) => `<p style="margin:0;${css}">${t}</p>`;
  return { to, subject, text: [intro, fact && `${fact[0]}: ${fact[1]}`, button && `${button.label}: ${button.url}`, ...notes].filter(Boolean).join('\n\n'),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${safe(subject)}</title></head><body style="margin:0;background:#e4f1fa"><div style="display:none;max-height:0;overflow:hidden">${safe(intro)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e4f1fa;font-family:Inter,'Segoe UI',Roboto,Arial,sans-serif;color:#0f2233"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px;overflow:hidden">
<tr><td style="background:#c9e6f7;border-radius:20px 20px 0 0;font-size:0;line-height:0"><img src="${origin}/email/banner.jpg" width="520" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:20px 20px 0 0"></td></tr>
${row(`<img src="${origin}/api/auth/logo" width="60" height="60" alt="" style="display:block;border:0">${p(SITE, 'padding-top:8px;font-size:14px;font-weight:600;color:#015892')}`, '24px 28px 0')}
${row(`<h1 style="margin:0;font-size:24px;line-height:1.25;letter-spacing:-.02em;color:#0f2233">${safe(subject)}</h1>${p(safe(intro), 'padding-top:10px;font-size:15px;line-height:1.55;color:#56687a')}`, '20px 28px 0')}
${fact ? row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef6fc;border-radius:12px"><tr><td style="padding:13px 16px;font-size:14px;color:#56687a">${safe(fact[0])}</td><td align="right" style="padding:13px 16px;font-size:15px;font-weight:600;color:#0f2233">${safe(fact[1])}</td></tr></table>`, '20px 28px 0') : ''}
${button ? row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#015892;border-radius:12px"><a href="${safe(button.url)}" style="display:block;padding:15px 20px;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none">${safe(button.label)}</a></td></tr></table>`, '20px 28px 0') : ''}
${notes.length ? row(notes.map((n) => p(safe(n), 'padding-top:6px;font-size:13px;line-height:1.5;color:#56687a')).join(''), '14px 28px 0') : ''}
${row(`<div style="border-top:1px solid #e1e8ef;padding-top:16px;font-size:12px;line-height:1.6;color:#56687a"><a href="${origin}" style="color:#015892;text-decoration:none">${origin.replace(/^https?:\/\//, '')}</a></div>`, '26px 28px 26px')}
</table></td></tr></table></body></html>` };
}
/** /api/mail : administrators only. The password is never sent back. */
export async function mailRoute(req: Request, env: Env, note: Note) {
  if (req.method === 'GET') return { from: (await saved(env))?.from ?? null };
  note.action = 'settings';
  if (req.method === 'DELETE') { note.detail = 'Email account removed'; await env.DB.prepare("DELETE FROM site_settings WHERE key='mail'").run(); return { from: null }; }
  if (req.method !== 'PUT') return undefined;
  const b = await req.json<{ from?: unknown; password?: unknown }>(), from = String(b.from ?? '').trim().toLowerCase(), password = String(b.password ?? '').replace(/\s+/g, '');
  if (!isEmail(from)) throw new Bad('Enter the full Gmail address.');
  if (!/^[a-z]{16}$/i.test(password)) throw new Bad('An app password has 16 letters. It is not the normal password of the account.');
  const sealed = await seal(env, 'mail', password);
  // Saved only after a real message went out.
  try { await post(env, from, password, letter({ to: from, origin: new URL(req.url).origin, subject: 'Email is ready', intro: 'This address now sends the password reset links of your weather station system.' })); }
  catch (e) { throw e instanceof Bad ? e : new Bad('The mail server could not be reached. Try again.'); }
  await env.DB.prepare("INSERT INTO site_settings VALUES ('mail',?) ON CONFLICT (key) DO UPDATE SET value=excluded.value").bind(JSON.stringify({ from, sealed: JSON.stringify({ ...JSON.parse(sealed), hint: '' }) } satisfies Saved)).run();
  note.detail = 'Email account saved';
  return { from };
}
