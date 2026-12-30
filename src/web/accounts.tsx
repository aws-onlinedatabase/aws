import { useState } from 'react';
import { api, manila, session, useApi, type Row } from './api.ts';
import { Err, Modal, Tbl } from './ui.tsx';
import { ROLE_NAME, type Role } from '../shared/roles.ts';

const HELP: Record<Role, string> = { admin: 'manages everything, with accounts and settings', user: 'imports data, keeps records and edits reports', viewer: 'only looks, and downloads reports' };
/** 16 random characters without look-alikes such as 0 and O. */
const generate = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', out: string[] = []; while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 216 && out.length < 16) out.push(c[b % 54]); return out.join(''); };

export function Accounts() {
  const { data, error, reload } = useApi<Row[]>('users'), [err, setErr] = useState<string | null>(null), [made, setMade] = useState<{ username: string; password: string } | null>(null), [copied, setCopied] = useState(''), [role, setRole] = useState<Role>('user');
  const run = async (f: () => Promise<unknown>) => { setErr(null); try { await f(); reload(); return true; } catch (e: any) { setErr(e.message); return false; } };
  const text = made && `${document.title}\n${location.origin}\nUsername: ${made.username}\nTemporary password: ${made.password}`;
  return <section className="card"><h2>Accounts</h2><p className="soft">New users get a temporary password and choose their own when they first sign in.</p><Err e={error ?? err} />
    {data && <Tbl head={['Username', 'Name', 'Account type', 'Status', 'Last sign-in', '']} rows={data.map((u) => { const self = u.id === session.me?.id; return [u.username, u.name ?? '–',
      self ? ROLE_NAME[u.role as Role] : <select aria-label={`Account type of ${u.username}`} value={u.role} onChange={(e) => run(() => api(`users/${u.id}`, 'PUT', { role: e.target.value }))}>{Object.entries(ROLE_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>,
      u.disabled ? 'Disabled' : u.must_change ? 'Waiting for first sign-in' : 'Active', u.last_login ? manila(u.last_login) : '–',
      self ? <span className="soft">You</span> : <span className="acts"><button onClick={async () => { const password = generate(); if (confirm(`Reset the password of ${u.username}? They are signed out everywhere.`) && (await run(() => api(`users/${u.id}`, 'PUT', { password })))) { setCopied(''); setMade({ username: u.username, password }); } }}>Reset password</button><button onClick={() => run(() => api(`users/${u.id}`, 'PUT', { disabled: !u.disabled }))}>{u.disabled ? 'Enable' : 'Disable'}</button><button onClick={() => confirm(`Delete the account ${u.username}? The station records stay.`) && run(() => api(`users/${u.id}`, 'DELETE'))}>Delete</button></span>]; })} />}
    <h3>Add an account</h3><form onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget, v = Object.fromEntries(new FormData(f)) as Record<string, string>, password = generate(); if (await run(() => api('users', 'POST', { ...v, password }))) { setCopied(''); setMade({ username: v.username, password }); f.reset(); setRole('user'); } }}><div className="form"><label>Username<input name="username" autoComplete="off" required /></label><label>Full name<input name="name" autoComplete="off" /></label><label>Account type<select name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{Object.entries(ROLE_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></div><p className="soft">{ROLE_NAME[role]}: {HELP[role]}.</p><button className="primary">Create account</button></form>
    {made && <Modal title="Login details" close={() => setMade(null)}><p>Send these privately. The password is shown only now.</p><pre className="creds">{text}</pre><button className="primary" onClick={() => navigator.clipboard.writeText(text!).then(() => setCopied('Copied'), () => setCopied('Copying is blocked here. Select the text and copy it.'))}>Copy</button> <span role="status">{copied}</span></Modal>}</section>;
}
