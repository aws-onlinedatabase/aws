import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';
import { api, session, type Me } from './api.ts';
import { accent, installed, isDark, setLook } from './look.ts';
import { Modal } from './ui.tsx';
import { InstallApp, installNow } from './push.tsx';
import { readSun, type Sun } from './sun.ts';
import { fly } from './sunpath.ts';
import { MIN_PASSWORD } from '../shared/roles.ts';
import { LAND_TEXT, type Slot } from '../shared/landing.ts';

const VERSION = '1.0.0';
export const DEV = 'Developed by John Paul V. Ibo';
const greeting = (h: number) => (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');
const line = (y: (x: number) => number, w: number, h: number, step: number) => { let d = `M0 ${h}`; for (let x = 0; x <= w; x += step) d += `L${x} ${y(x).toFixed(1)}`; return `${d}L${w} ${h}Z`; };
/** A far hill repeats every 1200 units, so it can slide by one length without a seam. */
const far = (a: number, p: number) => line((x) => { const t = (x / 1200) * 2 * Math.PI; return 70 + a * Math.sin(t + p) + a * 0.4 * Math.sin(t * 2 + p * 2); }, 2400, 140, 20);
/** The near hill, 5200 wide for the largest screens. Its top, 40 below the edge, is where the station stands. */
const near = (x: number) => { const d = x - 1600; return 112 + 18 * Math.sin(d / 210) + 6 * Math.sin(d / 85) - 72 * Math.exp(-((d / 330) ** 2)); };
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const HILLS = [far(38, 0.8), far(30, 3.1)], NEAR = line(near, 5200, 240, 10);
const GRASS = [0, 1, 2, 3].map((g) => { let d = ''; for (let i = g; i < 372; i += 4) { const x = i * 14 + rnd(i) * 9, y = near(x), h = 8 + rnd(i + 50) * 14, b = (rnd(i + 90) - 0.3) * 7; d += `M${x.toFixed(1)} ${(y + 3).toFixed(1)}q0 ${(-h * 0.6).toFixed(1)} ${b.toFixed(1)} ${(-h).toFixed(1)}`; } return d; });
const STARS = Array.from({ length: 80 }, (_, i) => ({ left: `${rnd(i + 400) * 100}%`, top: `${rnd(i + 800) * 66}%`, animationDelay: `-${(rnd(i) * 7).toFixed(1)}s` }));
/** Each line gets its link in Settings, About, Downloads. */
export const APPS: [icon: IconName, name: string, slot: Slot][] = [['phone', 'Android phone', 'android'], ['screen', 'Windows computer', 'win'], ['screen', 'Mac computer', 'mac']];
export function GetApp() {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => { const shut = (e: Event) => { const d = box.current; if (d?.open && (e instanceof KeyboardEvent ? e.key === 'Escape' : !d.contains(e.target as Node))) d.open = false; }; addEventListener('click', shut); addEventListener('keydown', shut); return () => { removeEventListener('click', shut); removeEventListener('keydown', shut); }; }, []);
  return <details className="getapp" ref={box}><summary><Icon n="download" s={20} /><span><b>AWS Database</b><small>Get the app</small></span><Icon n="chev" s={16} /></summary>
    <ul>{APPS.map(([i, name, slot]) => { const href = session.site.apps[slot]; return <li key={name}><Icon n={i} s={18} />{href ? <a href={href} rel="noreferrer">{name}</a> : <span>{name}</span>}{!href && <small>Coming soon</small>}</li>; })}</ul></details>;
}
/** Light or dark, kept on this device: the same choice as in Settings, Appearance. */
export function ModeButton({ cls = 'mode' }: { cls?: string }) {
  const [, redraw] = useState(0), dark = isDark(), label = dark ? 'Use light mode' : 'Use dark mode';
  useEffect(() => { const f = () => redraw((n) => n + 1); addEventListener('look', f); return () => removeEventListener('look', f); }, []);
  return <button type="button" className={cls} aria-label={label} title={label} onClick={() => setLook('look-theme', dark ? 'light' : 'dark')}><Icon n={dark ? 'moon' : 'sun'} s={18} /></button>;
}
/** The station on its hill, listening: by day in light mode, by night in dark mode. The landing page opens with it too, with `land` under the title. */
export function Stage({ children, after, land, h1, h2 }: { children: ReactNode; after?: ReactNode; land?: ReactNode; h1?: string; h2?: string }) {
  const [, redraw] = useState(0), dark = isDark();
  useEffect(() => { const f = () => redraw((n) => n + 1); addEventListener('look', f); return () => removeEventListener('look', f); }, []);
  // The drop that lands on the station jumps on into the logo and becomes its sun.
  const scene = useRef<HTMLDivElement>(null), logo = useRef<HTMLImageElement>(null), [sun, setSun] = useState<Sun | null>();
  useLayoutEffect(() => (sun === undefined ? undefined : fly(scene.current!, logo.current!, sun)), [sun]);
  // The first sentence, then the rest in a stronger color.
  const tag = (h2 || LAND_TEXT.h2).split(/(?<=[.!?])\s+(.+)/s);
  const Tag = land ? 'header' : 'main', Title = land ? 'h1' : 'b';
  return <Tag className={`login${land ? ' land' : accent() ? ' own' : ''}${sun === undefined ? '' : sun ? ' sunny-logo' : ' plain-logo'}`}>
    <div className="scene" aria-hidden="true" ref={scene}><div className="night" /><div className="stars">{STARS.map((s, i) => <i key={i} style={s} />)}</div><div className="sunup" /><div className="cloud" /><div className="cloud" />
      {HILLS.map((d, i) => <div key={i} className="far"><svg viewBox="0 0 2400 140" preserveAspectRatio="none"><path d={d} /></svg></div>)}
      <svg className="aws" viewBox="-120 -40 240 430">{[0, 1, 2, 3].map((i) => <path key={i} className="arc" vectorEffect="non-scaling-stroke" d="M-484 -133A500 500 0 0 1 484 -133" />)}</svg>
      <svg className="aws" viewBox="-120 -40 240 430">
        <g className="mast"><path d="M0 74V372M0 150H92V122M0 322L-66 386M0 322L66 386" /><rect x="-25" y="26" width="50" height="52" rx="9" /><path className="solid" d="M-21 22H21L12 8H-12Z" /><rect x="74" y="88" width="36" height="36" rx="5" /><rect x="-32" y="200" width="64" height="84" rx="9" /><rect className="lcd" x="-20" y="212" width="40" height="24" rx="4" /><circle className="led" cy="262" r="5" /></g></svg>
      <div className="halo" /><div className="hit" /><div className="fly"><div className="fly-y"><div className="orb" /></div></div>
      <div className="near">{GRASS.map((d, i) => <svg key={i} className="grass" viewBox="0 0 5200 240"><path d={d} /></svg>)}<svg viewBox="0 0 5200 240"><path d={NEAR} /></svg></div></div>
    <div className="brand"><img ref={logo} src={session.site.logo || '/logo.png'} alt="" onLoad={(e) => setSun(readSun(e.currentTarget))} onError={() => setSun(null)} style={sun ? { '--sx': `${sun.x * 100}%`, '--sy': `${sun.y * 100}%`, '--sr': `${sun.r * 118}%` } as CSSProperties : undefined} /><Title>{h1 || session.site.subtitle || session.site.name}</Title><span className="tag">{tag[0]}{tag[1] && <em>{tag[1]}</em>}</span>{land ?? <GetApp />}</div>
    {land ? children : <><div className="gate"><ModeButton />{children}</div><p className="dev">{DEV}</p></>}{after}
  </Tag>;
}
/** With an icon, the label is inside the box. */
function Input({ label, name, type = 'text', auto, value, icon }: { label: string; name: string; type?: string; auto: string; value?: string; icon?: IconName }) {
  const [show, setShow] = useState(false), pw = type === 'password';
  return <div className={`field${icon ? ' in' : ''}`}>{!icon && <label htmlFor={`f-${name}`}>{label}</label>}<span>{icon && <Icon n={icon} s={20} />}<input id={`f-${name}`} aria-label={icon && label} placeholder={icon && label} name={name} type={pw && show ? 'text' : type} autoComplete={auto} defaultValue={value} />{pw && <button type="button" className="eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}><Icon n={show ? 'eye' : 'eyeoff'} /></button>}</span></div>;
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

export const Privacy = ({ close }: { close: () => void }) => <Modal title="Privacy Notice" close={close}><p className="soft">Data Privacy Act of 2012 (Republic Act No. 10173)</p>
      <h3>What the app keeps about people</h3><ul><li><b>Accounts:</b> username, full name, email for password resets, account type, protected area and last sign-in. Passwords are stored scrambled, never as plain text.</li><li><b>Wrong sign-ins:</b> counted for 15 minutes to block guessing. The network address is stored scrambled.</li><li><b>Activity log:</b> sign-ins and changes, with who and when. Kept for one year.</li><li><b>Alert contacts:</b> name and email address or Telegram ID.</li><li><b>Notifications:</b> the address of each device where you turned on alerts.</li><li><b>Records:</b> names typed in the data request log and in event organizers.</li></ul>
      <h3>Why</h3><p>To monitor the weather stations, warn the protected area of problems and prepare the report for DENR.</p>
      <h3>Who can see it</h3><p>Signed-in users see the records of their own protected area. Only administrators see the accounts and the activity log. Alert contacts are seen by administrators and by the account types allowed to set alerts.</p>
      <h3>Outside services</h3><p>The data is stored with Cloudflare. Photos of station visits are kept in the Google Drive of the office, when it is connected. Emails, Telegram messages and phone notifications pass through the services that deliver them. If the AI Assistant is on, only weather totals, dates and types of events are sent to the chosen AI service, not names of people.</p>
      <h3>Your rights</h3><p>You may ask your administrator to see, correct or remove your personal data.{session.site.dpo && <> Data Protection Officer: {session.site.dpo}</>}</p></Modal>;
/** Asks for a link by email. The answer is the same for every address. */
function Forgot({ back }: { back: () => void }) {
  const [sent, setSent] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const who = String(new FormData(e.currentTarget).get('who')).trim();
    if (!who) return setErr('Enter your email or username.');
    setErr(''); setBusy(true);
    try { await api('auth/forgot', 'POST', { who }); setSent(who); } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };
  return <form className="lform mid" onSubmit={send} noValidate><h1>{sent ? 'Check your email' : 'Forgot password?'}</h1>
    {sent ? <><p className="sub" role="status">If <b>{sent}</b> belongs to an account with an email, a link to choose a new password is on its way to that email. It works once, for 30 minutes.</p><p className="sub">Nothing after a few minutes? Look in Spam, or ask your administrator to check the email of your account.</p></>
      : session.canReset ? <><p className="sub">Enter your email or username. We send a link to the email of your account.</p><Input icon="user" label="Email or username" name="who" auto="username" value={localStorage.getItem('username') ?? ''} />{err && <p className="err" role="alert">{err}</p>}<button className="primary big" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button></>
        : <p className="sub" role="status">Reset by email is not set up yet. Ask your administrator to reset your password.</p>}
    <button type="button" className="tlink" onClick={back}>Back to sign in</button></form>;
}
/** Opened by the link in the email. Saving signs the person in. */
export function NewPassword({ token, done, back }: { token: string; done: (u: Me) => void; back: () => void }) {
  const f = usePost((v) => api('auth/reset', 'POST', { token, password: v.password }), done, twice);
  return <Stage><form className="lform mid" onSubmit={f.submit} noValidate><h1>Choose a new password</h1><p className="sub">Use at least {MIN_PASSWORD} characters. Other devices will be signed out.</p>
    <Input icon="lock" label="New password" name="password" type="password" auto="new-password" /><Input icon="lock" label="Repeat new password" name="repeat" type="password" auto="new-password" />
    {f.err && <p className="err" role="alert">{f.err}</p>}<button className="primary big" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save and sign in'}</button><button type="button" className="tlink" onClick={back}>Back to sign in</button></form></Stage>;
}
/** Opened by the invitation link. It shows whose account it is, and saving the password signs the person in. */
export function Join({ token, done, back }: { token: string; done: (u: Me) => void; back: () => void }) {
  const [who, setWho] = useState<{ username: string; name: string | null; email: string | null } | null>(null), [bad, setBad] = useState('');
  useEffect(() => { let on = true; api('auth/invite', 'POST', { token }).then((x) => on && setWho(x), (x) => on && setBad(x.message)); return () => { on = false; }; }, [token]);
  // Sign in and Forgot password start with this name on this device.
  const f = usePost((v) => api('auth/join', 'POST', { token, password: v.password }), (u) => { localStorage.setItem('username', u.username); done(u); }, twice);
  if (bad) return <Stage><div className="lform mid"><h1>Link expired</h1><p className="sub" role="alert">{bad}</p><button type="button" className="tlink" onClick={back}>Go to sign in</button></div></Stage>;
  if (!who) return <Stage><div className="lform mid"><p className="sub" role="status">Opening your invitation…</p></div></Stage>;
  return <Stage><form className="lform mid" onSubmit={f.submit} noValidate><h1>Set your password</h1><p className="sub">Welcome, {who.name || who.username}. Choose a password to start. Use at least {MIN_PASSWORD} characters.</p>
    <dl className="whois"><div><dt>Username</dt><dd>{who.username}</dd></div>{who.email && <div><dt>Email</dt><dd>{who.email}</dd></div>}</dl><input type="text" name="username" autoComplete="username" value={who.username} readOnly hidden />
    <Input icon="lock" label="Password" name="password" type="password" auto="new-password" /><Input icon="lock" label="Repeat password" name="repeat" type="password" auto="new-password" />
    {f.err && <p className="err" role="alert">{f.err}</p>}<button className="primary big" disabled={f.busy}>{f.busy ? 'Saving…' : 'Set password and sign in'}</button><p className="pv">You sign in with this username. If you forget the password, use the username or the email.</p></form></Stage>;
}
export function Login({ setup, done }: { setup: boolean; done: (u: Me) => void }) {
  const saved = localStorage.getItem('username') ?? '', [forgot, setForgot] = useState(false), [privacy, setPrivacy] = useState(false), [steps, setSteps] = useState(false);
  const code = useRef(/^#setup=([\w-]+)/.exec(location.hash)?.[1] ?? '');
  const f = usePost((v) => { if (!setup) v.remember ? localStorage.setItem('username', v.username.trim()) : localStorage.removeItem('username'); return api(setup ? 'auth/setup' : 'auth/login', 'POST', { ...v, code: v.code ?? code.current }); },
    (u) => { if (setup) location.hash = ''; done(u); },
    (v) => (!v.username.trim() ? 'Enter a username.' : !v.password ? 'Enter a password.' : setup ? twice(v) : ''));
  const notice = <>{privacy && <Privacy close={() => setPrivacy(false)} />}{steps && <Modal title="Install the app" close={() => setSteps(false)}><InstallApp /></Modal>}</>;
  if (forgot) return <Stage><Forgot back={() => setForgot(false)} /></Stage>;
  return <Stage after={notice}><form className={`lform${setup ? '' : ' mid'}`} onSubmit={f.submit} noValidate>
      {setup ? <><h1>Set up the app</h1><p className="sub">Create the first administrator account. This screen appears only once, before anyone has signed in.</p>{!code.current && <Input label="Setup code" name="code" auto="off" />}<Input label="Full name" name="name" auto="name" /></>
        : <><h1>{greeting(new Date().getHours())}</h1><p className="sub">Sign in to see your station.</p></>}
      <Input icon={setup ? undefined : 'user'} label={setup ? 'Choose a username' : 'Enter your username'} name="username" auto="username" value={setup ? '' : saved} />
      <Input icon={setup ? undefined : 'lock'} label={setup ? `Password (at least ${MIN_PASSWORD} characters)` : 'Enter your password'} name="password" type="password" auto={setup ? 'new-password' : 'current-password'} />
      {setup && <Input label="Repeat password" name="repeat" type="password" auto="new-password" />}
      {f.err && <p className="err" role="alert">{f.err}</p>}
      {!setup && <div className="row"><label className="chk"><input type="checkbox" name="remember" defaultChecked={!!saved} />Remember username</label><button type="button" className="tlink" onClick={() => setForgot(true)}>Forgot password?</button></div>}
      <button className="primary big" disabled={f.busy}>{f.busy ? (setup ? 'Creating account…' : 'Signing in…') : setup ? 'Create administrator' : 'Sign in'}</button>
      <p className="pv">By {setup ? 'creating the account' : 'signing in'}, you agree to the <button type="button" className="tlink" onClick={() => setPrivacy(true)}>Privacy Notice</button> (RA 10173).</p>
      {!setup && <><p className="safe"><Icon n="shield" s={18} />Secure access to your weather station</p>
        {!installed() && <button type="button" className="tlink inst-l" onClick={async () => { if (!(await installNow())) setSteps(true); }}><Icon n="install" s={18} />Install the AWS app on your phone</button>}
        <p className="foot"><a href="#/welcome">About AWS</a><span>Version {VERSION}</span></p></>}<p className="mdev">{DEV}</p>
    </form></Stage>;
}

function PasswordForm({ done }: { done: (u: Me) => void }) {
  const f = usePost((v) => api('auth/password', 'POST', { current: v.current, password: v.password, email: v.email }), done, (v) => (!v.current ? 'Enter your current password.' : twice(v)));
  return <form className="lform" onSubmit={f.submit} noValidate><h1>Set your password</h1><p className="sub">Your administrator gave you a temporary password. Choose your own to continue.</p>
    <Input label="Temporary password" name="current" type="password" auto="current-password" />
    <Input label={`New password (at least ${MIN_PASSWORD} characters)`} name="password" type="password" auto="new-password" /><Input label="Repeat new password" name="repeat" type="password" auto="new-password" />
    {!session.me?.email && <Input label="Your email, for password resets" name="email" type="email" auto="email" />}
    {f.err && <p className="err" role="alert">{f.err}</p>}<button className="primary big" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save password'}</button></form>;
}
export const ForcedPassword = ({ done, out }: { done: (u: Me) => void; out: () => void }) => <Stage><PasswordForm done={done} /><button className="tlink" onClick={out}>Sign out</button></Stage>;
