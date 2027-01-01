import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, manila, session, useApi, type Row } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { Err, Modal } from './ui.tsx';
import { ROLE_NAME, seesAll, type Role } from '../shared/roles.ts';
import { Loading } from './loading.tsx';

/** What each type does with the default permissions. Role Manager can change them for all but Admin. */
const HELP: Record<Role, string> = { admin: 'manages everything, with accounts and settings', chief: 'oversees one protected area or all of them, with the same work as a PASu', pasu: 'Protected Area Superintendent. Does the work of an Encoder, and sets the alerts and the map', user: 'imports data, keeps records and edits reports', viewer: 'looks and downloads reports, and changes nothing' };
/** 16 random characters without look-alikes such as 0 and O, in groups that are easy to read out. */
const generate = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', out: string[] = []; while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 216 && out.length < 16) out.push(c[b % 54]); return out.join('').replace(/.{4}(?=.)/g, '$&-'); };
interface Invite { id: number; name: string; email: string | null; token: string }
type Act = [icon: IconName, label: string, run: () => void, bad?: boolean];

function RowMenu({ name, acts }: { name: string; acts: Act[] }) {
  const [open, setOpen] = useState(false), el = useRef<HTMLSpanElement>(null), menu = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; menu.current?.scrollIntoView({ block: 'nearest' }); const out = (e: PointerEvent) => { if (!el.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', out); return () => document.removeEventListener('pointerdown', out); }, [open]);
  return <span className="umenu" ref={el} onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); el.current!.querySelector('button')!.focus(); } }}>
    <button className="dots" aria-label={`Actions for ${name}`} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="dots" w={2.6} /></button>
    {open && <div className="umenu-l" ref={menu}>{acts.map(([i, t, run, bad]) => <button key={t} className={bad ? 'danger' : undefined} onClick={() => { setOpen(false); run(); }}><Icon n={i} s={18} />{t}</button>)}</div>}</span>;
}
/** Adds an account, or changes one. The own account keeps its type, so one administrator always remains. */
function UserForm({ u, areas, close, saved }: { u?: Row; areas: Row[]; close: () => void; saved: (made?: Invite) => void }) {
  const own = !!u && u.id === session.me?.id, [role, setRole] = useState<Role>(u?.role ?? 'user'), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const v = { role, ...Object.fromEntries(new FormData(e.currentTarget)) } as Record<string, string>;
    setErr(null); setBusy(true);
    try { const made = await (u ? api(`users/${u.id}`, 'PUT', v) : api('users', 'POST', v)); if (own) Object.assign(session.me!, { name: v.name.trim() || null, email: v.email.trim().toLowerCase() || null }); saved(u ? undefined : { ...made, name: v.name.trim() || v.username.trim(), email: v.email.trim().toLowerCase() }); } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return <Modal title={u ? 'Edit user' : 'Add new user'} sub={u ? u.username : 'You get an invitation link for them. They open it and set their own password.'} close={close}><form onSubmit={send}><div className="form">
    {!u && <label>Username<input name="username" autoComplete="off" autoCapitalize="none" required /></label>}<label>Full name<input name="name" autoComplete="off" defaultValue={u?.name ?? ''} /></label>
    <label>Email<input name="email" type="email" autoComplete="off" defaultValue={u?.email ?? ''} required={!u} /></label>
    <label>Account type<select name="role" value={role} disabled={own} onChange={(e) => setRole(e.target.value as Role)}>{Object.entries(ROLE_NAME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    {role !== 'admin' && <label>Protected area<select name="pa" key={role === 'chief' ? 'c' : 'o'} defaultValue={role === 'chief' && u?.all_pa ? '*' : u?.pa ?? ''} required><option value="">Choose…</option>{role === 'chief' && <option value="*">All protected areas</option>}{areas.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></label>}</div>
    <p className="soft">{ROLE_NAME[role]}: {HELP[role]}. The email receives the link when the password is forgotten.</p><Err e={err} /><div className="end"><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={busy}>{u ? 'Save' : 'Create invitation'}</button></div></form></Modal>;
}
function ResetForm({ u, close, saved }: { u: Row; close: () => void; saved: (made: { username: string; password: string }) => void }) {
  const [password, setPassword] = useState(generate), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), own = u.id === session.me?.id;
  const send = async () => { setErr(null); setBusy(true); try { await api(`users/${u.id}`, 'PUT', { password }); saved({ username: u.username, password }); } catch (x: any) { setErr(x.message); setBusy(false); } };
  return <Modal title="Reset password" sub={u.username} close={close}><label className="tmp">New temporary password<span><output>{password}</output><button type="button" onClick={() => setPassword(generate())}>Generate</button></span></label>
    <p className="soft">{own ? 'This is your own account. You are' : `${u.username} is`} signed out everywhere and must set a new password at the next sign-in.</p><Err e={err} /><div className="end"><button onClick={close}>Cancel</button><button className="primary" disabled={busy} onClick={send}>Reset password</button></div></Modal>;
}
/** Shown once, above the list. The link itself is not kept, so later only a new one can be made. */
function InviteBar({ v, close }: { v: Invite; close: () => void }) {
  const url = `${location.origin}/#/invite=${v.token}`, [said, setSaid] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const copy = () => navigator.clipboard.writeText(url).then(() => setSaid('Copied'), () => { input.current!.select(); setSaid('Copying is blocked here. The link is selected, copy it.'); });
  const mail = () => { setErr(null); setBusy(true); api(`users/${v.id}/invite`, 'POST', { token: v.token }).then(() => setSaid(`Sent to ${v.email}`), (x) => setErr(x.message)).finally(() => setBusy(false)); };
  return <div className="invite" ref={box}><p>Send this link to <b>{v.name}</b>. It works once and expires in 7 days. Anyone with the link can set the password, so share it privately.</p><button className="x" aria-label="Close" onClick={close}><Icon n="x" s={16} /></button>
    <div><input ref={input} readOnly value={url} aria-label="Invitation link" onFocus={(e) => e.target.select()} /><button className="primary" onClick={copy}><Icon n="link" s={16} />Copy link</button>{session.canReset && v.email && <button disabled={busy} onClick={mail}><Icon n="mail" s={16} />{busy ? 'Sending…' : 'Send by email'}</button>}</div>{said && <p className="said" role="status"><Icon n="check" s={15} />{said}</p>}<Err e={err} /></div>;
}
export function Accounts({ areas }: { areas: Row[] }) {
  const { data, error, reload } = useApi<Row[]>('users'), [err, setErr] = useState<string | null>(null), [open, setOpen] = useState<{ kind: 'add' | 'edit' | 'reset'; u?: Row } | null>(null), [made, setMade] = useState<{ username: string; password: string; own: boolean } | null>(null), [copied, setCopied] = useState(''), [inv, setInv] = useState<Invite | null>(null), now = Date.now() / 1000;
  const run = async (f: () => Promise<unknown>) => { setErr(null); try { await f(); reload(); } catch (e: any) { setErr(e.message); } };
  const added = (m?: Invite) => { if (m) setInv(m); else if (inv?.id === open?.u?.id) setInv(null); setOpen(null); reload(); };
  const relink = (u: Row) => run(async () => { const { token } = await api(`users/${u.id}/invite`, 'POST', {}); setInv({ id: u.id, name: u.name || u.username, email: u.email, token }); });
  const saved = (m?: { username: string; password: string }) => { const own = open?.kind === 'reset' && open.u!.id === session.me?.id; setOpen(null); setCopied(''); if (m) setMade({ ...m, own }); if (!own) reload(); };
  // The own password was reset: this session ends as soon as the new one has been read.
  const done = () => { if (made!.own) api('auth/logout', 'POST', {}).catch(() => {}).then(() => dispatchEvent(new Event('signed-out'))); setMade(null); };
  const text = made && `${document.title}\n${location.origin}\nUsername: ${made.username}\nTemporary password: ${made.password}`;
  const acts = (u: Row): Act[] => [['edit', 'Edit user', () => setOpen({ kind: 'edit', u })], u.invited != null ? ['link', 'New invitation link', () => relink(u)] : ['lock', 'Reset password', () => setOpen({ kind: 'reset', u })], ...(u.id === session.me?.id ? [] : [
    [u.disabled ? 'check' : 'ban', u.disabled ? 'Enable account' : 'Disable account', () => { if (inv?.id === u.id) setInv(null); run(() => api(`users/${u.id}`, 'PUT', { disabled: !u.disabled })); }],
    ['trash', 'Delete account', () => { if (confirm(`Delete the account ${u.username}? The station records stay.`)) { if (inv?.id === u.id) setInv(null); run(() => api(`users/${u.id}`, 'DELETE')); } }, true]] as Act[])];
  return <><p className="soft">Create an account, choose its type ({Object.values(ROLE_NAME).join(', ')}) and its protected area. Administrators see every protected area. A Chief can be given one or all of them.</p>
    <div className="ubar"><b>Users</b>{data && <span className="badge">{data.length}</span>}<span className="grow" /><button className="tbtn" onClick={reload}><Icon n="again" s={16} />Refresh</button><button className="primary" onClick={() => setOpen({ kind: 'add' })}><Icon n="plus" s={16} />Add new user</button></div>{inv && <InviteBar key={inv.token} v={inv} close={() => setInv(null)} />}<Err e={error ?? err} />
    {!data && !error && <Loading as="rows" />}{data && <table className="ulist"><thead><tr>{['Name', 'Type', 'Area', 'Status', 'Last sign-in'].map((h) => <th key={h}>{h}</th>)}<th aria-label="Actions" /></tr></thead><tbody>{data.map((u) => { const area = areas.find((p) => p.code === u.pa); return <tr key={u.id}>
      <td data-l="Name"><span><b>{u.name || u.username}</b><small>{u.username}{u.id === session.me?.id && ' · you'}</small><small>{u.email || 'No email yet'}</small></span></td><td data-l="Account type"><span className="badge">{ROLE_NAME[u.role as Role]}</span></td>
      <td data-l="Protected area"><span title={area?.name}>{seesAll(u as never) ? 'All' : area ? <><i className="full">{area.name}</i><i className="abbr">{area.short ?? area.code}</i></> : u.pa ?? 'Not chosen'}</span></td><td data-l="Status"><span className={`st ${u.disabled ? 'bad' : u.invited != null ? (u.invited > now ? 'off' : 'warn') : u.must_change ? 'off' : ''}`}>{u.disabled ? 'Disabled' : u.invited != null ? (u.invited > now ? 'Invited' : 'Invitation expired') : u.must_change ? 'New password due' : 'Active'}</span></td>
      <td data-l="Last sign-in"><span>{u.last_login ? manila(u.last_login) : 'Never'}</span></td><td><RowMenu name={u.username} acts={acts(u)} /></td></tr>; })}</tbody></table>}
    {open?.kind === 'reset' ? <ResetForm u={open.u!} close={() => setOpen(null)} saved={saved} /> : open && <UserForm u={open.u} areas={areas} close={() => setOpen(null)} saved={added} />}
    {made && <Modal title="Login details" sub={made.own ? 'Copy these first. Closing this window signs you out.' : 'Send these privately. The password is shown only now.'} close={done}><pre className="creds">{text}</pre><div className="end"><span role="status">{copied}</span><button onClick={() => navigator.clipboard.writeText(text!).then(() => setCopied('Copied'), () => setCopied('Copying is blocked here. Select the text and copy it.'))}>Copy</button><button className="primary" onClick={done}>{made.own ? 'Sign out' : 'Done'}</button></div></Modal>}</>;
}
