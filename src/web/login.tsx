import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, type Me } from './api.ts';
import { Modal } from './ui.tsx';
import { MIN_PASSWORD } from '../shared/roles.ts';

export const APP = 'Automated Weather Station Monitoring', DEV = 'Developed by John Paul V. Ibo';
export const Logo = ({ size }: { size: number }) => <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true"><circle cx="32" cy="32" r="31" fill="#fff" /><circle cx="39" cy="24" r="9" fill="#f2b632" /><path d="M20 44a8 8 0 0 1 1-16 11 11 0 0 1 21 3 7 7 0 0 1 2 13z" fill="#2e8b57" /><path d="M24 49l-2 5M32 49l-2 5M40 49l-2 5" stroke="#257de0" strokeWidth="3" strokeLinecap="round" /></svg>;
const IC: Record<string, ReactNode> = {
  user: <><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>,
  lock: <><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  eye: <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></>,
  eyeoff: <path d="M17.9 17.9A10 10 0 0 1 12 20C5 20 1 12 1 12a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2M14.1 14.1a3 3 0 1 1-4.2-4.2M1 1l22 22" />,
  shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></>,
};
const Ic = ({ n }: { n: string }) => <svg className="i" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{IC[n]}</svg>;

/** Contour lines behind the sign-in card, as in the BMS. */
function Contours() {
  const lines = useMemo(() => { const out: string[] = []; let s = 1; for (let r = 26; r < 1500; r += 42, s += 0.11) { let d = ''; for (let a = 0; a <= 90; a++) { const t = (a / 90) * Math.PI * 2, n = 1 + 0.16 * Math.sin(3 * t + s) + 0.09 * Math.sin(5 * t + s * 2) + 0.05 * Math.sin(9 * t + r * 0.01); d += `${a ? 'L' : 'M'}${(460 + Math.cos(t) * r * n * 1.25).toFixed(0)} ${(500 + Math.sin(t) * r * n).toFixed(0)}`; } out.push(d + 'Z'); } return out; }, []);
  return <svg className="contours" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g>{lines.map((d, i) => <path key={i} d={d} style={{ animationDelay: `${(i * 0.22).toFixed(2)}s` }} />)}</g></svg>;
}
function Input({ icon, label, name, type = 'text', auto, value }: { icon: string; label: string; name: string; type?: string; auto: string; value?: string }) {
  const [show, setShow] = useState(false), pw = type === 'password';
  return <label className="field"><Ic n={icon} /><input name={name} type={pw && !show ? 'password' : 'text'} autoComplete={auto} placeholder={label} aria-label={label} defaultValue={value} />{pw && <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}><Ic n={show ? 'eye' : 'eyeoff'} /></button>}</label>;
}
function usePost(send: (v: Record<string, string>) => Promise<{ user: Me }>, done: (u: Me) => void, check: (v: Record<string, string>) => string) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, x]) => [k, String(x)])), bad = check(v);
    setErr(bad); if (bad) return;
    setBusy(true);
    try { done((await send(v)).user); } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return { err, busy, submit };
}
const twice = (v: Record<string, string>) => (v.password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters for the password.` : v.password !== v.repeat ? 'The two passwords do not match.' : '');

export function Login({ setup, done }: { setup: boolean; done: (u: Me) => void }) {
  const saved = localStorage.getItem('username') ?? '', [forgot, setForgot] = useState(false), [privacy, setPrivacy] = useState(false);
  const code = useRef(/^#setup=([\w-]+)/.exec(location.hash)?.[1] ?? '');
  const f = usePost((v) => { if (!setup) v.remember ? localStorage.setItem('username', v.username.trim()) : localStorage.removeItem('username'); return api(setup ? 'auth/setup' : 'auth/login', 'POST', { ...v, code: v.code ?? code.current }); },
    (u) => { if (setup) location.hash = ''; done(u); },
    (v) => (!v.username.trim() ? 'Enter a username.' : !v.password ? 'Enter a password.' : setup ? twice(v) : ''));
  return <main className="login"><Contours />
    <section className="hero"><Logo size={96} /><h1>{APP}</h1><p>Every reading counts. <b>From station to report.</b></p></section>
    <form className="lform" onSubmit={f.submit} noValidate>
      {setup ? <><h2>Set up the app</h2><p className="sub">Create the first administrator account. This screen appears only once, before anyone has signed in.</p>{!code.current && <Input icon="shield" label="Setup code" name="code" auto="off" />}<Input icon="user" label="Full name" name="name" auto="name" /></>
        : <><h2>{saved ? 'Welcome back' : 'Welcome'}</h2><p className="sub">{saved ? 'Sign in to open your weather stations.' : 'Sign in with the account your administrator gave you.'}</p></>}
      <Input icon="user" label={setup ? 'Choose a username' : 'Enter your username'} name="username" auto="username" value={setup ? '' : saved} />
      <Input icon="lock" label={setup ? `Password (at least ${MIN_PASSWORD} characters)` : 'Enter your password'} name="password" type="password" auto={setup ? 'new-password' : 'current-password'} />
      {setup && <Input icon="lock" label="Repeat password" name="repeat" type="password" auto="new-password" />}
      {f.err && <p className="err" role="alert">{f.err}</p>}
      {!setup && <div className="row"><label className="chk"><input type="checkbox" name="remember" defaultChecked={!!saved} />Remember username</label><button type="button" className="tlink" onClick={() => setForgot(true)}>Forgot password?</button></div>}
      {forgot && <p className="sub" role="status">Ask your administrator to reset your password.</p>}
      <button className="primary big" disabled={f.busy}>{f.busy ? (setup ? 'Creating account…' : 'Signing in…') : setup ? 'Create administrator' : 'Sign in'}</button>
      <p className="pv">By {setup ? 'creating the account' : 'signing in'}, you agree to the <button type="button" className="tlink" onClick={() => setPrivacy(true)}>Privacy Notice</button> (RA 10173).</p>
      <div className="secure"><Ic n="shield" />Secure access to your monitoring workspace</div>
    </form><div className="dev">{DEV}</div>
    {privacy && <Modal title="Privacy Notice" close={() => setPrivacy(false)}><p className="soft">Data Privacy Act of 2012 (Republic Act No. 10173)</p>
      <h3>What the app keeps about people</h3><ul><li><b>Accounts:</b> username, full name, account type, protected area and last sign-in. Passwords are stored scrambled, never as plain text.</li><li><b>Wrong sign-ins:</b> counted for 15 minutes to block guessing. The network address is stored scrambled.</li><li><b>Alert contacts:</b> name and email address or Telegram ID.</li><li><b>Records:</b> names typed in the data request log and in event organizers.</li></ul>
      <h3>Why</h3><p>To monitor the weather stations, warn the protected area of problems and prepare the report for DENR.</p>
      <h3>Who can see it</h3><p>Signed-in users see the records of their own protected area. Only administrators see accounts and alert contacts. The data is stored with Cloudflare.</p>
      <h3>Your rights</h3><p>You may ask your administrator to see, correct or remove your personal data.</p></Modal>}
  </main>;
}

export function PasswordForm({ forced, done }: { forced?: boolean; done: (u: Me) => void }) {
  const f = usePost((v) => api('auth/password', 'POST', { current: v.current, password: v.password }), done, (v) => (!v.current ? 'Enter your current password.' : twice(v)));
  return <form className="lform" onSubmit={f.submit} noValidate>{forced && <><h2>Set your password</h2><p className="sub">Your administrator gave you a temporary password. Choose your own to continue.</p></>}
    <Input icon="lock" label={forced ? 'Temporary password' : 'Current password'} name="current" type="password" auto="current-password" />
    <Input icon="lock" label={`New password (at least ${MIN_PASSWORD} characters)`} name="password" type="password" auto="new-password" /><Input icon="lock" label="Repeat new password" name="repeat" type="password" auto="new-password" />
    {f.err && <p className="err" role="alert">{f.err}</p>}<button className="primary big" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save password'}</button></form>;
}
export const ForcedPassword = ({ done, out }: { done: (u: Me) => void; out: () => void }) => <main className="login one"><Contours /><div><PasswordForm forced done={done} /><button className="tlink light" onClick={out}>Sign out</button></div></main>;
