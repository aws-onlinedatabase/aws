import { useRef, useState, type FormEvent } from 'react';
import { Icon } from './icons.tsx';
import { api, session, type Me } from './api.ts';
import { Modal } from './ui.tsx';
import { MIN_PASSWORD } from '../shared/roles.ts';

export const DEV = 'Developed by John Paul V. Ibo';
/** The quiet side of the sign-in page: what the station measures, as icons. */
const Panel = () => <div className="panel" aria-hidden="true"><div>{(['sun', 'wind', 'temp', 'drop', 'rain', 'gauge', 'soil', 'moon', 'signal'] as const).map((n) => <Icon key={n} n={n} s={72} w={1} />)}</div></div>;
function Input({ label, name, type = 'text', auto, value }: { label: string; name: string; type?: string; auto: string; value?: string }) {
  const [show, setShow] = useState(false), pw = type === 'password';
  return <div className="field"><label htmlFor={`f-${name}`}>{label}</label><span><input id={`f-${name}`} name={name} type={pw && !show ? 'password' : 'text'} autoComplete={auto} defaultValue={value} />{pw && <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}><Icon n={show ? 'eye' : 'eyeoff'} /></button>}</span></div>;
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
  return <main className="login"><div className="side"><form className="lform" onSubmit={f.submit} noValidate>
      {setup ? <><span className="blue"><Icon n="rain" s={40} w={1.5} /></span><h1>Set up the app</h1><p className="sub">Create the first administrator account. This screen appears only once, before anyone has signed in.</p>{!code.current && <Input label="Setup code" name="code" auto="off" />}<Input label="Full name" name="name" auto="name" /></>
        : <><span className="blue">{session.site.logo ? <img src={session.site.logo} alt="" height={56} /> : <Icon n="rain" s={40} w={1.5} />}</span><h1>{saved ? 'Welcome back' : 'Sign in'}</h1><p className="sub">{session.site.subtitle || session.site.name}</p></>}
      <Input label={setup ? 'Choose a username' : 'Username'} name="username" auto="username" value={setup ? '' : saved} />
      <Input label={setup ? `Password (at least ${MIN_PASSWORD} characters)` : 'Password'} name="password" type="password" auto={setup ? 'new-password' : 'current-password'} />
      {setup && <Input label="Repeat password" name="repeat" type="password" auto="new-password" />}
      {f.err && <p className="err" role="alert">{f.err}</p>}
      {!setup && <div className="row"><label className="chk"><input type="checkbox" name="remember" defaultChecked={!!saved} />Remember username</label><button type="button" className="tlink" onClick={() => setForgot(true)}>Forgot password?</button></div>}
      {forgot && <p className="sub" role="status">Ask your administrator to reset your password.</p>}
      <button className="primary big" disabled={f.busy}>{f.busy ? (setup ? 'Creating account…' : 'Signing in…') : setup ? 'Create administrator' : 'Sign in'}</button>
      <p className="pv">{DEV}<br />By {setup ? 'creating the account' : 'signing in'}, you agree to the <button type="button" className="tlink" onClick={() => setPrivacy(true)}>Privacy Notice</button> (RA 10173).</p>
    </form></div><Panel />
    {privacy && <Modal title="Privacy Notice" close={() => setPrivacy(false)}><p className="soft">Data Privacy Act of 2012 (Republic Act No. 10173)</p>
      <h3>What the app keeps about people</h3><ul><li><b>Accounts:</b> username, full name, account type, protected area and last sign-in. Passwords are stored scrambled, never as plain text.</li><li><b>Wrong sign-ins:</b> counted for 15 minutes to block guessing. The network address is stored scrambled.</li><li><b>Alert contacts:</b> name and email address or Telegram ID.</li><li><b>Records:</b> names typed in the data request log and in event organizers.</li></ul>
      <h3>Why</h3><p>To monitor the weather stations, warn the protected area of problems and prepare the report for DENR.</p>
      <h3>Who can see it</h3><p>Signed-in users see the records of their own protected area. Only administrators see accounts and alert contacts. The data is stored with Cloudflare.</p>
      <h3>Your rights</h3><p>You may ask your administrator to see, correct or remove your personal data.{session.site.dpo && <> Data Protection Officer: {session.site.dpo}</>}</p></Modal>}
  </main>;
}

function PasswordForm({ done }: { done: (u: Me) => void }) {
  const f = usePost((v) => api('auth/password', 'POST', { current: v.current, password: v.password }), done, (v) => (!v.current ? 'Enter your current password.' : twice(v)));
  return <form className="lform" onSubmit={f.submit} noValidate><span className="blue"><Icon n="rain" s={40} w={1.5} /></span><h1>Set your password</h1><p className="sub">Your administrator gave you a temporary password. Choose your own to continue.</p>
    <Input label="Temporary password" name="current" type="password" auto="current-password" />
    <Input label={`New password (at least ${MIN_PASSWORD} characters)`} name="password" type="password" auto="new-password" /><Input label="Repeat new password" name="repeat" type="password" auto="new-password" />
    {f.err && <p className="err" role="alert">{f.err}</p>}<button className="primary big" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save password'}</button></form>;
}
export const ForcedPassword = ({ done, out }: { done: (u: Me) => void; out: () => void }) => <main className="login"><div className="side"><div><PasswordForm done={done} /><button className="tlink" onClick={out}>Sign out</button></div></div><Panel /></main>;
