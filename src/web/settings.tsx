import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Accounts } from './accounts.tsx';
import { ago, api, longDay, manila, may, session, today, useApi, type Me as User, type Row, type Site } from './api.ts';
import { forgetShapes } from './areas.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Activity, Backup, Storage, Usage } from './system.tsx';
import { Err, Form, List, RecordEditor, type Field } from './ui.tsx';
import { MODELS } from '../shared/instruments.ts';
import { allow, MIN_PASSWORD, ROLE_NAME, SET_ROLES, type Perm, type Roles } from '../shared/roles.ts';
import { DEFAULT_LIMITS } from '../shared/rules.ts';

import { AiSet } from './ai.tsx';
import { DriveSet } from './drive.tsx';
import { InstallApp, Notifications } from './push.tsx';
import { Import } from './database.tsx';
import { CHECK_EVERY, SYNC_AT, SYNC_EVERY } from '../shared/params.ts';
import { MAX_VIDEO, PART, partsOf, type Kind, type Videos } from '../shared/video.ts';
import { ACCENTS, EDGE, EDGES, accent, mode, setLook, type Mode } from './look.ts';
import { LAND_LIMIT, LAND_TEXT } from '../shared/landing.ts';
import { Loading } from './loading.tsx';
const StationMap = lazy(() => import('./map.tsx')), Landing = lazy(() => import('./landing.tsx'));
export interface Area { code: string; name: string; short: string | null; zentra: boolean }
export interface Ctx { /** About opens as a page to read, not to edit. */ read?: boolean; areas: Area[]; area?: Area; /** of the chosen area */ stations: Row[]; /** of every area this account may see */ all: Row[]; /** databases waiting for a new protected area */ spare: number; configured: Record<string, boolean>; reload: () => void; choose: (pa: string) => void; setSite: (s: Site) => void }
export const initials = (n: string) => (n.trim().split(/[\s.]+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('') || '?').toUpperCase();
const admin = () => session.me?.role === 'admin', has = (...p: Perm[]) => !!session.me && allow(session.me, ...p);
export const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Runs a save and shows its result beside the button. */
export function useRun() {
  const [err, setErr] = useState<string | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<string | void>) => { setErr(null); setMsg(''); setBusy(true); try { setMsg((await f()) || 'Saved'); } catch (e: any) { setErr(e.message); } setBusy(false); };
  return { err, msg, busy, run, note: <><Err e={err} />{msg && <p role="status">{msg}</p>}</> };
}
const Text = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="f"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
export function Secret({ label, value, set, auto, hint }: { label: string; value: string; set: (v: string) => void; auto: string; hint?: string }) {
  const [show, setShow] = useState(false);
  return <div className="f"><label htmlFor={`s-${label}`}>{label}</label><span className="pw"><input id={`s-${label}`} type={show ? 'text' : 'password'} autoComplete={auto} value={value} onChange={(e) => set(e.target.value)} /><button type="button" className="eye" aria-label={show ? 'Hide' : 'Show'} onClick={() => setShow(!show)}><Icon n={show ? 'eye' : 'eyeoff'} s={16} /></button></span>{hint && <small>{hint}</small>}</div>;
}
const Sub = ({ i, t }: { i: IconName; t: string }) => <h3 className="seth"><Icon n={i} s={16} />{t}</h3>;
const Me = () => { const m = session.me!; return <div className="mecard"><span className="av">{initials(m.name || m.username)}</span><span><b>{m.name || m.username}</b><small>{m.username} · {m.all ? 'All protected areas' : session.area || 'No protected area'}</small></span><span className="badge">{ROLE_NAME[m.role]}</span></div>; };

/** The address that receives password reset links. */
function MyEmail() {
  const [email, setEmail] = useState(session.me!.email ?? ''), [current, setCurrent] = useState(''), r = useRun(), was = session.me!.email ?? '';
  return <><Sub i="mail" t="Email" /><p className="soft">{was ? 'Receives the link when you forget your password.' : 'Add your email, so you can choose a new password when you forget it.'}</p><form noValidate onSubmit={(e) => { e.preventDefault(); r.run(async () => { const x = await api<{ user: User }>('auth/email', 'POST', { email, current }); session.me = x.user; setEmail(x.user.email ?? ''); setCurrent(''); return x.user.email ? 'Email saved' : 'Email removed'; }); }}><Text label="Your email"><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Text>{email.trim().toLowerCase() !== was && <Secret label="Your password, to confirm" auto="current-password" value={current} set={setCurrent} />}<Err e={r.err} /><div className="end">{r.msg && <span role="status">{r.msg}</span>}<button className="primary" disabled={r.busy || !current || email.trim().toLowerCase() === was}>Save email</button></div></form><hr /></>;
}
/** The Google account that sends the password links. */
function MailSet() {
  const { data, error, reload } = useApi<{ from: string | null }>('mail'), [from, setFrom] = useState(''), [password, setPassword] = useState(''), r = useRun();
  if (!data) return error ? <Err e={error} /> : <Loading as="rows" />;
  return <><p className="soft">{data.from ? <>Password reset links are sent from <b>{data.from}</b>.</> : 'Add one Gmail account to send the password reset links. It is free, up to about 500 emails a day.'}</p>
    <form noValidate onSubmit={(e) => { e.preventDefault(); r.run(async () => { await api('mail', 'PUT', { from, password }); setFrom(''); setPassword(''); session.canReset = true; reload(); return 'Saved. A test email was sent to that address.'; }); }}>
      <Sub i="mail" t={data.from ? 'Use another account' : 'Connect Gmail'} /><Text label="Gmail address"><input type="email" autoComplete="off" value={from} onChange={(e) => setFrom(e.target.value)} /></Text><Secret label="App password" auto="off" value={password} set={setPassword} hint="16 letters from Google, not your normal password. Stored encrypted and never shown again." />
      <details className="how"><summary>How do I get an app password?</summary><ol><li>Sign in to that Google account and turn on <a href="https://myaccount.google.com/signinoptions/two-step-verification" target="_blank" rel="noreferrer">2-Step Verification</a>.</li><li>Open <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">App passwords</a>, type a name such as AWS and select Create.</li><li>Copy the 16 letters and paste them here.</li></ol></details>
      <Err e={r.err} /><div className="end">{r.msg && <span role="status">{r.msg}</span>}{data.from && <button type="button" className="danger" disabled={r.busy} onClick={() => confirm('Remove this account? Nobody can reset a password by email until another one is added.') && r.run(async () => { await api('mail', 'DELETE'); session.canReset = false; reload(); return 'Removed'; })}>Remove</button>}<button className="primary" disabled={r.busy || !from.trim() || !password.trim()}>{r.busy ? 'Sending a test…' : 'Connect'}</button></div></form></>;
}
function Account() {
  const [v, set] = useState({ current: '', password: '', repeat: '' }), { err, msg, busy, run } = useRun();
  return <><Me /><MyEmail /><Sub i="key" t="Change password" /><form noValidate onSubmit={(e) => { e.preventDefault(); run(async () => {
    if (!v.current) throw new Error('Enter your current password.');
    if (v.password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters for the password.`);
    if (v.password !== v.repeat) throw new Error('The two passwords do not match.');
    await api('auth/password', 'POST', { current: v.current, password: v.password }); set({ current: '', password: '', repeat: '' }); return 'Password changed. Other devices were signed out.';
  }); }}><Secret label="Current password" auto="current-password" value={v.current} set={(x) => set({ ...v, current: x })} /><Secret label="New password" auto="new-password" value={v.password} set={(x) => set({ ...v, password: x })} hint={`At least ${MIN_PASSWORD} characters. You stay signed in here; other devices are signed out.`} /><Secret label="Repeat new password" auto="new-password" value={v.repeat} set={(x) => set({ ...v, repeat: x })} />
    <Err e={err} /><div className="end">{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy}>Change password</button></div></form></>;
}
function Title({ c }: { c: Ctx }) {
  const [v, set] = useState(session.site), { err, msg, busy, run } = useRun();
  const pick = (f?: File) => f && run(async () => { if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)) throw new Error('Use an SVG, PNG, JPG or WebP image.'); if (f.size > 200 * 1024) throw new Error('The logo must be under 200 KB.'); const logo = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The file could not be read.')); r.readAsDataURL(f); }); set({ ...v, logo }); return 'Logo ready. Save to use it.'; });
  return <form onSubmit={(e) => { e.preventDefault(); run(async () => c.setSite(await api('site', 'PUT', { name: v.name, subtitle: v.subtitle, logo: v.logo }))); }}>
    <div className="f"><span className="lb">Logo</span><div className="logo-r"><span className="logo-b"><img src={v.logo || '/logo.png'} alt="Logo" /></span><span><span className="acts"><label className="btn">Upload logo<input type="file" accept=".svg,.png,.jpg,.jpeg,.webp" aria-label="Upload logo" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>{v.logo && <button type="button" onClick={() => set({ ...v, logo: '' })}>Remove</button>}</span><small>SVG, PNG, JPG or WebP, up to 200 KB.</small></span></div></div>
    <Text label="Portal name"><input value={v.name} maxLength={60} required onChange={(e) => set({ ...v, name: e.target.value })} /></Text><Text label="Second title" hint="Shown on the sign-in page and in the browser tab."><input value={v.subtitle} maxLength={120} onChange={(e) => set({ ...v, subtitle: e.target.value })} /></Text>
    <Err e={err} /><div className="end">{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy}>Save settings</button></div></form>;
}
const Rich = ({ t }: { t: string }) => <div className="rich">{t.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p.split(/\*\*(.+?)\*\*/).map((x, j) => (j % 2 ? <b key={j}>{x}</b> : x))}</p>)}</div>;
/** The video of the landing page. It is sent in small parts, so the free database can keep it. */
function VideoSet() {
  const [v, set] = useState(session.videos), { err, msg, busy, run } = useRun(), [at, setAt] = useState('');
  const save = (x: Videos) => { session.videos = x; set(x); };
  const send = (kind: Kind, f?: File) => f && run(async () => {
    const type = f.type || (/\.webm$/i.test(f.name) ? 'video/webm' : 'video/mp4');
    if (!/^video\/(mp4|webm)$/.test(type)) throw new Error('Choose an MP4 or WebM video.');
    if (f.size > MAX_VIDEO) throw new Error('The video must be under 40 MB.');
    const id = Date.now(), of = partsOf(f.size); let got: Videos = v;
    try {
      for (let n = 0; n < of; n++) {
        setAt(`Uploading, ${Math.round((n / of) * 100)}%`);
        const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The file could not be read.')); r.readAsDataURL(f.slice(n * PART, (n + 1) * PART)); });
        got = await api(`video/${kind}`, 'PUT', { at: id, n, size: f.size, type, name: f.name, data: url.slice(url.indexOf(',') + 1) });
      }
    } finally { setAt(''); }
    save(got); return 'Video saved';
  });
  return <section className="vset"><Sub i="screen" t="Promotional video" /><p className="soft">Shown on the landing page, to everyone. MP4 or WebM, up to 40 MB each.</p>
    <div className="vids">{([['wide', 'Horizontal', 'For computers'], ['tall', 'Vertical', 'For phones held upright']] as const).map(([k, t, d]) => { const x = v[k]; return <div key={k}><b>{t}</b><small className="soft">{d}</small>
      <div className="vbox">{x ? <video key={x.at} src={`/api/video/${k}?v=${x.at}#t=6`} controls playsInline preload="metadata" /> : <span className="soft">No video</span>}</div>{x && <small className="soft">{x.name}, {(x.size / 1048576).toFixed(1)} MB</small>}
      <span className="acts"><label className="btn" aria-disabled={busy}>{x ? 'Replace' : 'Upload'}<input type="file" disabled={busy} accept="video/mp4,video/webm,.mp4,.webm" aria-label={`${t} video`} onChange={(e) => { send(k, e.target.files?.[0]); e.target.value = ''; }} /></label>{x && <button type="button" disabled={busy} onClick={() => confirm(`Remove the ${t.toLowerCase()} video from the landing page?`) && run(async () => { save(await api(`video/${k}`, 'DELETE')); return 'Video removed'; })}>Remove</button>}</span></div>; })}</div>
    <Err e={err} />{(at || msg) && <p role="status" className="soft">{at || msg}</p>}</section>;
}
const ABOUT = [['about', 'About'], ['landing', 'Landing page'], ['apps', 'Downloads']] as const;
function About({ c }: { c: Ctx }) {
  const [tab, setTab] = useState<(typeof ABOUT)[number][0]>('about'), [v, set] = useState(session.site), [see, setSee] = useState(!!c.read), { err, msg, busy, run } = useRun(), [saved, setSaved] = useState('');
  const show = <><Rich t={v.about} />{v.dpo && <p className="soft">Data Protection Officer: {v.dpo}</p>}<p className="soft">Developed by John Paul V. Ibo</p></>;
  if (!admin()) return show;
  const land = (x: Partial<Site['land']>) => set({ ...v, land: { ...v.land, ...x } });
  const save = () => run(async () => {
    const x: Site = await api('site', 'PUT', tab === 'about' ? { about: v.about, dpo: v.dpo } : tab === 'landing' ? { land: v.land } : { apps: v.apps });
    c.setSite(x); setSaved(tab); set((o) => (tab === 'about' ? { ...o, about: x.about, dpo: x.dpo } : tab === 'landing' ? { ...o, land: x.land } : { ...o, apps: x.apps }));
  });
  const flip = (k: 'show' | 'areas', t: string, d: string) => <label className="line-r sw-r"><span><b>{t}</b><small>{d}</small></span><input className="sw" type="checkbox" checked={v.land[k]} onChange={(e) => land({ [k]: e.target.checked })} /></label>;
  return <><div className="utabs" role="tablist">{ABOUT.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setSee(false); setSaved(''); }}>{t}</button>)}</div>
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      {tab === 'about' && (see ? show : <><Text label="About this system" hint="Leave an empty line between paragraphs. Put **two stars** around bold words."><textarea rows={11} maxLength={6000} value={v.about} onChange={(e) => set({ ...v, about: e.target.value })} /></Text><Text label="Data Protection Officer contact" hint="Shown in the Privacy Notice."><input maxLength={300} value={v.dpo} onChange={(e) => set({ ...v, dpo: e.target.value })} /></Text></>)}
      {tab === 'landing' && <><p className="soft">The page people see the first time they open the system on a device. After that it opens on the sign-in page. <b>About AWS</b> on the sign-in page and <b>Landing page</b> in the account menu open it again.</p>
        {flip('show', 'Show the landing page on the first visit', 'Off: the system always opens on the sign-in page')}
        <Text label="Headline"><input maxLength={LAND_LIMIT.h1} placeholder={session.site.subtitle || session.site.name} value={v.land.h1} onChange={(e) => land({ h1: e.target.value })} /></Text>
        <Text label="Tagline (a second sentence is shown in blue)"><input maxLength={LAND_LIMIT.h2} placeholder={LAND_TEXT.h2} value={v.land.h2} onChange={(e) => land({ h2: e.target.value })} /></Text>
        <Text label="Introduction" hint="Leave a box empty to use the text shown in it."><textarea rows={3} maxLength={LAND_LIMIT.intro} placeholder={LAND_TEXT.intro} value={v.land.intro} onChange={(e) => land({ intro: e.target.value })} /></Text>
        {flip('areas', 'Show the protected areas', 'Their names, at the end of the page')}</>}
      {tab === 'apps' && <><p className="soft">Links in the <b>Get the app</b> menu, on the landing page and the sign-in page. Upload each installer to Google Drive, set sharing to <b>Anyone with the link</b>, then paste the link here. An empty box shows Coming soon.</p>
        {([['android', 'Android (.apk)'], ['win', 'Windows (.exe or .zip)'], ['mac', 'Mac (.dmg or .zip)']] as const).map(([k, t]) => <Text key={k} label={t}><input type="url" inputMode="url" maxLength={1000} placeholder="https://drive.google.com/file/d/…/view" value={v.apps[k]} onChange={(e) => set({ ...v, apps: { ...v.apps, [k]: e.target.value } })} /></Text>)}</>}
      <Err e={err} /><div className="end">{msg && saved === tab && <span role="status">{msg}</span>}{tab !== 'apps' && <button type="button" onClick={() => setSee(!see)}>{see && tab === 'about' ? 'Edit' : 'Preview'}</button>}{!(c.read && see && tab === 'about') && <button className="primary" disabled={busy}>Save</button>}</div></form>
    {tab === 'landing' && <VideoSet />}{tab === 'landing' && see && createPortal(<Peek close={() => setSee(false)}><Landing land={v.land} areas={c.areas.map((a) => a.name)} videos={session.videos} still /></Peek>, document.body)}</>;
}
/** The landing page with texts that are not saved yet, over the whole screen. */
function Peek({ close, children }: { close: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => { el.current!.showModal(); el.current!.scrollTop = 0; }, []);
  return <dialog ref={el} className="lp-peek" aria-label="Preview of the landing page" onCancel={(e) => { e.stopPropagation(); if (e.target !== el.current) return; e.preventDefault(); close(); }}><button type="button" className="lp-x" aria-label="Close" title="Close" onClick={close}><Icon n="x" s={20} /></button><Suspense>{children}</Suspense></dialog>;
}
/** Which protected area the section changes. Administrators can switch here. */
const AreaPick = ({ c }: { c: Ctx }) => <div className="areabar"><Icon n="pin" s={16} />{c.areas.length > 1 ? <select aria-label="Protected area of these settings" value={c.area?.code} onChange={(e) => c.choose(e.target.value)}>{c.areas.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</select> : <b>{c.area?.name ?? 'No protected area'}</b>}</div>;
const NoStation = () => <p className="soft">This protected area has no station yet.{admin() ? ' Add it under Stations and instruments.' : ''}</p>;

interface Seen { sensors: string[]; readings: number }
const seenText = (r: Seen) => (r.sensors.length ? `Connected. Sensors found: ${r.sensors.join(', ')}. ${count(r.readings, 'reading')} in the last 24 hours.` : 'Connected, but this logger sent nothing in the last 24 hours.');
const KeyHelp = () => <details className="how"><summary>Where do I find this?</summary><ol><li>Sign in to <a href="https://app.zentracloud.io/" target="_blank" rel="noreferrer">ZENTRA Cloud</a> with the account that owns the logger.</li><li>Open the API page and copy the key.</li><li>Paste it here. It is stored encrypted and is never shown again.</li></ol></details>;
/** The key and the loggers of one protected area. Every call names the area, whatever is chosen in the top bar. */
function ZentraArea({ c, area, hello, add }: { c: Ctx; area: Area; hello: string; add: () => void }) {
  const pa = `?pa=${area.code}`, stations = c.all.filter((s) => s.pa === area.code);
  const { data, error, reload } = useApi<{ key: 'own' | 'shared' | null; hint: string | null }>(`zentra${pa}`), [key, setKey] = useState(''), [edit, setEdit] = useState(false), k = useRun(), t = useRun(), [spot, setSpot] = useState(''), [set, setSet] = useState<Record<string, number>>({}), [step, setStep] = useState(''), [csv, setCsv] = useState<Row | null>(null), halt = useRef(false);
  const upTo = (s: Row) => (s.ts ? `Saved up to ${longDay(new Date((s.ts + 28800) * 1000).toISOString().slice(0, 10))}.` : 'Nothing saved yet.');
  /** Runs an action and shows its result where it was started. */
  const go = (at: string, f: () => Promise<string | void>) => { setSpot(at); return t.run(f); };
  const note = (at: string) => spot === at && (t.busy ? <p role="status" className="soft">Working…</p> : t.note);
  /** Ends the catching up, here and on the timer. A CSV file or Sync now takes it up again. */
  const stop = async (s: Row) => { halt.current = true; await api(`zentra/stop${pa}`, 'POST', { station: s.id }); c.reload(); };
  const open = edit || data?.key === null;
  return <>{hello && !spot && <p role="status" className="hello"><Icon n="check" s={18} />{hello}</p>}<Err e={error} />
    {stations.map((s) => <section className="zlog" key={s.id}><div className="line-r"><span className="who"><Icon n="rain" s={22} /><span><b>{s.name}</b><small>Logger {s.id}</small></span></span><button disabled={t.busy} onClick={() => go(`${s.id} test`, async () => seenText(await api<Seen>(`zentra/test${pa}`, 'POST', { station: s.id })))}>Test</button></div>{note(`${s.id} test`)}
      {([['check', 'Status check', 'Battery, signal and instruments, with alerts', CHECK_EVERY, 'Check now', 'Checked'], ['sync', 'Data sync', 'Saves new readings', SYNC_EVERY, 'Sync now', 'Synced']] as const).map(([k, name, about, times, press, did]) => {
        const a = `auto_${k}`, e = `${k}_every`, at = s[`last_${k}_at`], bad = s[`last_${k}_error`], here = `${s.id} ${k}`, val = (f: string) => set[`${s.id} ${f}`] ?? s[f];
        const save = (f: string, v: number, msg: string) => { const was = val(f), put = (x: number) => setSet((o) => ({ ...o, [`${s.id} ${f}`]: x })); put(v); go(here, async () => { try { await api(`stations/${s.id}${pa}`, 'PUT', { [f]: v }); } catch (x) { put(was); throw x; } c.reload(); return msg; }); };
        return <div className="job" key={k}><label className="line-r sw-r"><span><b>{name}</b><small>{about}</small><small>{k === 'sync' && step ? step : at ? `Last: ${ago(at)}` : 'Not done yet'}</small></span><input className="sw" type="checkbox" aria-label={name} checked={!!val(a)} disabled={t.busy} onChange={(x) => save(a, x.target.checked ? 1 : 0, `${name} is ${x.target.checked ? 'on' : 'off'}`)} /></label>
          <div className="line-r"><select aria-label={`${name}: how often`} value={val(e)} disabled={t.busy} onChange={(x) => save(e, +x.target.value, 'Saved')}>{times.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>{k === 'sync' && val(e) === 1440 && <select aria-label="Time of the daily sync" value={val('sync_at')} disabled={t.busy} onChange={(x) => save('sync_at', +x.target.value, 'Saved')}>{SYNC_AT.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>}<button disabled={t.busy} onClick={() => go(here, async () => { let from = 0; halt.current = false;
            // One week per request. Go on until the newest reading, or until ZENTRA asks for a pause.
            try { for (;;) { const r = await api(`zentra/${k}${pa}`, 'POST', { station: s.id, more: !!from }); if (k === 'check' || !r.behind) return did; if (halt.current || r.behind === 2) return `Stopped. Saved up to ${manila(r.last)}.`; from = r.last; setStep(`Syncing, saved up to ${manila(r.last)}`); await new Promise((ok) => setTimeout(ok, 1500)); if (halt.current) return `Stopped. Saved up to ${manila(from)}.`; } } catch (e) { if (!from) throw e; return `Saved up to ${manila(from)}. ZENTRA asked for a pause. ${s.auto_sync ? 'The sync goes on in 5 minutes.' : 'Select Sync now later to go on.'}`; } finally { setStep(''); c.reload(); } })}>{press}</button></div>
          {k === 'sync' && (step || s.behind > 0) && (() => { const on = !!step || (s.behind === 1 && s.auto_sync); return <div className="line-r older"><span><b>{on ? 'Syncing older readings' : 'Sync stopped'}</b><small>{step ? 'One week at a time.' : upTo(s)}{on ? '' : ' Upload a CSV file, or select Sync now to go on.'}</small></span><span className="acts">{has('import') && <button onClick={() => { if (on) stop(s).catch(() => {}); setCsv(s); }}>Upload CSV</button>}{on && <button onClick={() => { stop(s).catch((x) => alert(x.message)); }}>Stop</button>}</span></div>; })()}{bad && <p className="err">{bad}</p>}{note(here)}</div>; })}
      <label className="line-r row"><span><b>Subscription ends</b><small>ZENTRA fills this in. You are reminded 60 days before.</small></span><input type="date" key={s.subscription_ends ?? ''} defaultValue={s.subscription_ends ?? ''} onBlur={(e) => { const d = e.target.value; if (d !== (s.subscription_ends ?? '')) go(`${s.id} ends`, async () => { await api(`stations/${s.id}${pa}`, 'PUT', { subscription_ends: d }); c.reload(); }); }} /></label>{note(`${s.id} ends`)}
      {admin() && !s.ts && <button className="tbtn bad" disabled={t.busy} onClick={() => confirm(`Remove ${s.name}, ${s.id}? It has no readings yet.`) && go(`${s.id} gone`, async () => { await api(`stations/${s.id}${pa}`, 'DELETE'); c.reload(); return 'Logger removed'; })}>Remove logger</button>}{note(`${s.id} gone`)}</section>)}
    {data && <section className="zlog"><div className="line-r row"><span><b>API key</b><small>{data.key === 'own' ? `Saved, ending in ${data.hint}` : data.key === 'shared' ? 'Using the key shared by all areas' : 'No key saved'}</small></span>{data.key && <button type="button" onClick={() => { setEdit(!edit); setKey(''); }}>{edit ? 'Cancel' : 'Change'}</button>}</div>
      {open && <form onSubmit={(e) => { e.preventDefault(); k.run(async () => { await api(`zentra${pa}`, 'PUT', { key }); setKey(''); setEdit(false); reload(); c.reload(); return 'Key saved'; }); }}><Secret label={data.key === 'own' ? 'New key' : 'ZENTRA Cloud API key'} auto="off" value={key} set={setKey} /><KeyHelp /><div className="end">{data.key === 'own' && <button type="button" className="danger" disabled={k.busy} onClick={() => confirm(`Remove the ZENTRA key of ${area.name}? The status check and the data sync stop.`) && k.run(async () => { await api(`zentra${pa}`, 'DELETE'); setEdit(false); reload(); c.reload(); return 'Key removed'; })}>Remove key</button>}<button className="primary" disabled={!key.trim() || k.busy}>Save key</button></div></form>}{k.note}</section>}
    {admin() && <button className="tbtn plus" onClick={add}><Icon n="plus" s={16} />Add another logger</button>}{csv && <Import stations={stations} pa={pa} close={() => setCsv(null)} reload={c.reload} />}</>;
}
/** The instruments most stations have. They start ticked. */
const USUAL = /ATMOS 41|ECRN|TEROS 12|ZL6/;
/** "Tirad Pass Protected Landscape" gives "Tirad Pass". */
const shortName = (area: string) => area.replace(/\s+(protected|natural|national|watershed|wildlife)\b.*$/i, '');
/** One form and one button: checks the logger, saves it, and turns on the status check and the data sync. */
function Connect({ c, area, more, done, cancel }: { c: Ctx; area?: Area; more: boolean; done: (code: string, msg: string) => void; cancel?: () => void }) {
  const [name, setName] = useState(''), [id, setId] = useState(''), [st, setSt] = useState<string | null>(more ? '' : null), [key, setKey] = useState(''), [pick, setPick] = useState(MODELS.map((m) => m.name).filter((n) => USUAL.test(n))), r = useRun(), gone = useRun();
  const title = area?.name ?? name.trim(), station = st ?? shortName(title);
  const send = () => r.run(async () => { const x = await api<{ code: string; seen: Seen | null }>('zentra-add', 'POST', { area: title, id, name: station, key, instruments: pick }); c.reload(); done(x.code, x.seen ? `${seenText(x.seen)} The status check and the data sync are on.` : 'Logger added'); });
  return <form className="connect" onSubmit={(e) => { e.preventDefault(); send(); }}><h3>{area ? more ? 'Add another logger' : 'Connect the logger' : 'New protected area'}</h3><p className="soft">{area ? '' : 'It gets its own database. '}Fill in the boxes, then select Connect.</p>
    {!area && <Text label="Name of the protected area"><input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} /></Text>}
    <div className="form"><Text label="Logger serial" hint="Printed on the label of the ZL6."><input value={id} placeholder="z6-00000" autoComplete="off" autoCapitalize="none" onChange={(e) => setId(e.target.value)} /></Text><Text label="Station name"><input value={station} autoComplete="off" onChange={(e) => setSt(e.target.value)} /></Text></div>
    <Secret label="ZENTRA Cloud API key" auto="off" value={key} set={setKey} hint={area?.zentra ? 'This area already has a key. Leave this empty to keep it.' : undefined} /><KeyHelp />
    <fieldset className="chips"><legend>Instruments installed</legend>{MODELS.map((m) => <label key={m.name} title={m.name}><input type="checkbox" checked={pick.includes(m.name)} onChange={(e) => setPick(e.target.checked ? [...pick, m.name] : pick.filter((x) => x !== m.name))} />{m.name.match(/^ATMOS 41 G2|^\S+ \d+|^\S+/)![0]}</label>)}</fieldset>
    <Err e={r.err} /><div className="end">{cancel && <button type="button" onClick={cancel}>Cancel</button>}<button className="primary" disabled={r.busy || !title || !id.trim() || !station.trim() || (!area?.zentra && !key.trim())}><Icon n="cloud" s={18} />{r.busy ? 'Connecting…' : 'Connect'}</button></div>
    <p className="soft auto"><Icon n="info" s={16} /><span>Connect also tests the logger and turns on the status check (every 15 minutes) and the data sync (once a day).</span></p>
    {area && !more && <><button type="button" className="tbtn bad" disabled={gone.busy} onClick={() => confirm(`Remove ${area.name} from the list of protected areas?`) && gone.run(async () => { await api(`area-name/${area.code}`, 'DELETE'); c.reload(); return 'Removed'; })}>Remove this protected area</button>{gone.note}</>}</form>;
}
const link = (a: Area, all: Row[]): [string, string] => { const mine = all.filter((s) => s.pa === a.code); return !mine.length ? ['off', 'Not set up'] : !a.zentra ? ['warn', 'No API key'] : mine.some((s) => (s.auto_check && s.last_check_error) || (s.auto_sync && s.last_sync_error)) ? ['warn', 'Needs attention'] : mine.some((s) => s.auto_check || s.auto_sync) ? ['', 'Connected'] : ['off', 'Status check and data sync are off']; };
const NEW = '+';
/** The protected area the page is about, with the state of each one. */
function AreaMenu({ c, area, pick }: { c: Ctx; area?: Area; pick: (code: string) => void }) {
  const [open, setOpen] = useState(false), el = useRef<HTMLDivElement>(null), many = c.areas.length > 1 || admin();
  useEffect(() => { if (!open) return; const out = (e: PointerEvent) => { if (!el.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', out); return () => document.removeEventListener('pointerdown', out); }, [open]);
  const row = (a: Area) => { const [tone, t] = link(a, c.all); return <span><b>{a.name}</b><small className={`st ${tone}`}>{t}</small></span>; }, choose = (x: string) => { setOpen(false); pick(x); };
  const top = <><Icon n="pin" s={18} />{area ? row(area) : <span><b>New protected area</b></span>}</>;
  if (!many) return <div className="zpick"><div className="one">{top}</div></div>;
  return <div className="zpick" ref={el} onKeyDown={(e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); el.current!.querySelector('button')!.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const b = [...el.current!.querySelectorAll<HTMLButtonElement>('button:enabled')]; b[(b.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length].focus(); }
  }}><button type="button" className="one" aria-label={`Protected area: ${area?.name ?? 'new'}`} aria-expanded={open} onClick={() => setOpen(!open)}>{top}<Icon n="chev" s={16} /></button>
    {open && <div className="zmenu">{c.areas.map((a) => <button type="button" key={a.code} aria-current={a.code === area?.code || undefined} onClick={() => choose(a.code)}>{row(a)}{a.code === area?.code && <Icon n="check" s={16} />}</button>)}
      {admin() && <button type="button" className="new" disabled={!c.spare} onClick={() => choose(NEW)}><Icon n="plus" s={16} /><span><b>New protected area</b>{!c.spare && <small>No spare database is ready. One must be created first.</small>}</span></button>}</div>}</div>;
}
function Zentra({ c }: { c: Ctx }) {
  const [at, setAt] = useState(c.area?.code ?? c.areas[0]?.code ?? ''), [more, setMore] = useState(false), [hello, setHello] = useState('');
  const area = at === NEW ? undefined : c.areas.find((a) => a.code === at) ?? c.areas[0], any = !!area && c.all.some((s) => s.pa === area.code);
  const pick = (code: string, msg = '') => { setAt(code); setMore(false); setHello(msg); };
  if (!area && !admin()) return <p className="soft">No protected area</p>;
  return <><AreaMenu c={c} area={area} pick={pick} />{any && !more ? <ZentraArea key={area!.code} c={c} area={area!} hello={hello} add={() => setMore(true)} />
    : admin() ? <Connect key={`${at} ${more}`} c={c} area={area} more={more} done={pick} cancel={more ? () => setMore(false) : !area && c.areas.length ? () => pick(c.area?.code ?? c.areas[0].code) : undefined} /> : <p className="soft">No logger yet. An administrator can connect one.</p>}</>;
}
const STATION: Field[] = [['name', 'Station name'], ['office', 'Office'], ['location', 'Location'], ['elevation_m', 'Elevation (m)', 'number'], ['installed_on', 'Date installed', 'date'], ['background', 'Background for the report introduction', 'long']];
function Stations({ c }: { c: Ctx }) {
  const [pick, setPick] = useState(['ZL6 Data Logger']), a = useRun(), n = useRun(), [name, setName] = useState(c.area?.name ?? ''), [id, setId] = useState(''), [st, setSt] = useState('');
  return <>{admin() && <><Sub i="pin" t="Protected area" /><form onSubmit={(e) => { e.preventDefault(); n.run(async () => { await api(`area-name/${c.area!.code}`, 'PUT', { name }); c.reload(); }); }}><Text label={`Full name of ${c.area?.short || c.area?.code}`} hint="Used in the menus and in the report."><input value={name} onChange={(e) => setName(e.target.value)} /></Text><Err e={n.err} /><div className="end">{n.msg && <span role="status">{n.msg}</span>}<button className="primary" disabled={n.busy || name.trim() === c.area?.name}>Save name</button></div></form><hr /></>}
    {!c.stations.length && !admin() && <NoStation />}{c.stations.map((s) => <div key={s.id}><Sub i="rain" t={`${s.name}, ${s.id}`} /><Form button="Save station" fields={STATION} init={Object.fromEntries(STATION.map(([k]) => [k, s[k]]))} onSave={async (v) => { await api(`stations/${s.id}`, 'PUT', v); c.reload(); }} /><Sub i="gauge" t="Instruments of this station" /><p className="soft">List only what is installed here. The pages and the report follow this list.</p><RecordEditor kind="instruments" station={s.id} /><hr /></div>)}
    {admin() && <><Sub i="plus" t="Add a station" /><form onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api('stations', 'POST', { id: id.trim(), name: st, instruments: pick }); setId(''); setSt(''); c.reload(); return 'Station added'; }); }}><div className="form"><Text label="Logger serial"><input value={id} placeholder="z6-00000" onChange={(e) => setId(e.target.value)} /></Text><Text label="Station name"><input value={st} onChange={(e) => setSt(e.target.value)} /></Text></div><fieldset><legend>Instruments installed</legend>{MODELS.map((m) => <label key={m.name}><input type="checkbox" checked={pick.includes(m.name)} onChange={(e) => setPick(e.target.checked ? [...pick, m.name] : pick.filter((x) => x !== m.name))} />{m.name}</label>)}</fieldset><Err e={a.err} /><div className="end">{a.msg && <span role="status">{a.msg}</span>}<button className="primary" disabled={!id.trim() || !st.trim() || a.busy}>Add station</button></div></form></>}</>;
}
const LIMITS: Field[] = [['signalWarn', 'Signal warning below %', 'number'], ['signalCrit', 'Signal critical below %', 'number'], ['battWarn', 'Battery warning below %', 'number'], ['battCrit', 'Battery critical below %', 'number'], ['offlineMin', 'Offline after minutes', 'number'], ['tiltDeg', 'Tilt warning above °', 'number']];
function AlertSet({ c }: { c: Ctx }) {
  const names = Object.fromEntries(c.stations.map((s) => [s.id, s.name])), on = (l: string, b: boolean) => <div className="line-r"><span>{l}</span><span className="badge">{b ? 'Ready' : 'Not set up'}</span></div>;
  return <><Sub i="bell" t="Who receives alerts" /><List table="contacts" add="Add a contact" show={(r) => <><b>{r.name}</b><br /><span className="soft">{r.channel}: {r.address} ({r.station_id ? names[r.station_id] : 'all stations of this area'}{r.critical_only ? ', critical only' : ''})</span></>} fields={[['name', 'Name'], ['channel', 'Channel', ['', 'telegram', 'email']], ['address', 'Telegram chat ID or email'], ['station_id', 'Station (empty = all)', ['', ...c.stations.map((s) => s.id)]], ['critical_only', 'Critical alerts only', 'check']]} /><hr />
    <Sub i="signal" t="Sending" />{on('Telegram', c.configured.telegram)}{on('Email', c.configured.email)}<hr />
    {!c.stations.length && <NoStation />}{c.stations.map((s) => <div key={s.id}><Sub i="gauge" t={`Limits of ${s.name}`} /><Form button="Save limits" fields={LIMITS} init={{ ...DEFAULT_LIMITS, ...JSON.parse(s.limits) }} onSave={async (v) => { if (LIMITS.some(([k]) => typeof v[k] !== 'number')) throw new Error('Every limit needs a number.'); await api(`stations/${s.id}`, 'PUT', { limits: JSON.stringify(v) }); c.reload(); }} /></div>)}</>;
}
function MapSet({ c }: { c: Ctx }) {
  const s0 = c.stations[0], [sid, setSid] = useState(s0?.id), s = c.stations.find((x) => x.id === sid) ?? s0, saved = useApi<{ base?: string; boundary?: string; line?: string }>('area');
  const [at, setAt] = useState<{ lat: number | null; lon: number | null }>({ lat: s?.lat ?? null, lon: s?.lon ?? null }), [base, setBase] = useState<string>(), [edge, setEdge] = useState<string>(), [ink, setInk] = useState<string>(), r = useRun();
  if (!s) return <NoStation />;
  const n = (v: string) => (v === '' ? null : Number(v)), line = edge ?? saved.data?.boundary ?? '', color = ink ?? saved.data?.line ?? EDGE, own = !EDGES.some(([, c]) => c === color);
  const save = () => r.run(async () => { if ((at.lat == null) !== (at.lon == null) || Math.abs(at.lat ?? 0) > 90 || Math.abs(at.lon ?? 0) > 180) throw new Error('Enter both latitude and longitude.'); await api(`stations/${s.id}`, 'PUT', at); if (base !== undefined || edge !== undefined || ink !== undefined) { await api('area', 'PUT', { ...(base && { base }), ...(edge !== undefined && { boundary: edge }), ...(ink && { line: ink }) }); forgetShapes(); saved.reload(); } c.reload(); });
  return <form onSubmit={(e) => { e.preventDefault(); save(); }}>{c.stations.length > 1 && <Text label="Station"><select value={s.id} onChange={(e) => { const x = c.stations.find((y) => y.id === e.target.value)!; setSid(x.id); setAt({ lat: x.lat, lon: x.lon }); }}>{c.stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Text>}
    <p className="soft">Click the map or drag the marker to place the station.</p><Suspense fallback={<div className="map" />}><StationMap key={s.id} lat={at.lat} lon={at.lon} base={base ?? saved.data?.base ?? 'satellite'} boundary={line} color={color} onMove={(lat, lon) => setAt({ lat, lon })} /></Suspense>
    <div className="form three"><Text label="Latitude"><input type="number" step="any" value={at.lat ?? ''} onChange={(e) => setAt({ ...at, lat: n(e.target.value) })} /></Text><Text label="Longitude"><input type="number" step="any" value={at.lon ?? ''} onChange={(e) => setAt({ ...at, lon: n(e.target.value) })} /></Text><Text label="Background"><select value={base ?? saved.data?.base ?? 'satellite'} onChange={(e) => setBase(e.target.value)}><option value="satellite">Satellite</option><option value="street">Street</option></select></Text></div>
    <div className="f"><span className="lb">Boundary of the protected area</span><span className="acts"><label className="btn">{line ? 'Replace file' : 'Upload file'}<input type="file" accept=".geojson,.json,.kml" aria-label="Boundary file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) r.run(async () => { setEdge((await import('./map.tsx')).readBoundary(f.name, await f.text())); return 'Boundary read. Save to keep it.'; }); }} /></label>{line && <button type="button" onClick={() => setEdge('')}>Remove</button>}</span><small>GeoJSON or KML, in latitude and longitude (WGS 84).</small></div>
    {line && <div className="f"><span className="lb">Color of the boundary</span><div className="inks">{EDGES.map(([n, x]) => <button key={x} type="button" title={n} aria-label={n} aria-pressed={color === x} onClick={() => setInk(x)}><i style={{ background: x }} /></button>)}<label className={own ? 'on' : ''} title="Another color"><i style={{ background: own ? color : 'conic-gradient(#ff3b30,#ffd400,#4cf06a,#3fd8ff,#2f8bff,#ff4fa3,#ff3b30)' }} /><input type="color" aria-label="Another color" value={color} onChange={(e) => setInk(e.target.value)} /></label></div><small>Everyone in this protected area sees this color.</small></div>}
    <Err e={r.err} /><div className="end">{r.msg && <span role="status">{r.msg}</span>}<button className="primary" disabled={r.busy}>Save map</button></div></form>;
}

const MATRIX: [group: string, icon: IconName, rows: [Perm, string][]][] = [
  ['Database', 'db', [['records', 'See disasters, programs and data requests'], ['add', 'Add and edit records'], ['delete', 'Remove records'], ['import', 'Import readings from a CSV file']]],
  ['Report', 'file', [['reports', 'Open and download reports'], ['genreport', 'Edit report text and images']]],
  ['Station', 'rain', [['fix', 'Maintenance, data check, and notify the team'], ['st_station', 'Settings: station and instruments'], ['st_zentra', 'Settings: ZENTRA'], ['st_alerts', 'Settings: alerts'], ['st_map', 'Settings: map']]],
];
function RoleManager() {
  const { data, error } = useApi<Roles>('roles'), [mine, setMine] = useState<Roles | null>(null), v = mine ?? data, { err, msg, busy, run } = useRun();
  if (!v) return error ? <Err e={error} /> : <Loading as="rows" />;
  return <><p className="soft">Choose what each account type can do in its own protected areas, then save. Accounts and system settings always stay with administrators.</p>
    <div className="matrix"><table><thead><tr><th>Actions</th>{SET_ROLES.map((r) => <th key={r}>{ROLE_NAME[r]}</th>)}<th>Admin</th></tr></thead>{MATRIX.map(([g, i, rows]) => <tbody key={g}><tr className="grp"><th colSpan={SET_ROLES.length + 2} scope="rowgroup"><span><Icon n={i} s={15} />{g}</span></th></tr>{rows.map(([p, l]) => <tr key={p}><td>{l}</td>{SET_ROLES.map((r) => <td key={r}><input type="checkbox" aria-label={`${l}: ${ROLE_NAME[r]}`} checked={v[r][p]} onChange={(e) => setMine({ ...v, [r]: { ...v[r], [p]: e.target.checked } })} /></td>)}<td><input type="checkbox" checked disabled aria-label={`${l}: Admin, always on`} /></td></tr>)}</tbody>)}</table></div>
    <Err e={err} /><div className="end"><button className="tbtn" disabled={busy} onClick={() => confirm('Put every role back to the default permissions?') && run(async () => setMine(await api('roles', 'PUT', { reset: true })))}>Reset to defaults</button><span className="grow" />{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy || !mine} onClick={() => run(async () => setMine(await api('roles', 'PUT', { roles: v })))}>Save roles</button></div></>;
}

function Appearance() {
  const [, redraw] = useState(0), set = (k: 'look-accent' | 'look-theme', v: string) => { setLook(k, v); redraw((n) => n + 1); }, a = accent(), own = a && !ACCENTS.some(([, c]) => c === a);
  return <><p className="soft">The color of buttons, links and selected items, and light or dark mode. Only for you, saved on this device. Graphs follow it too. The report keeps the standard colors, so every copy looks the same.</p>
    <span className="lb">Accent color</span><div className="accents">{ACCENTS.map(([n, c]) => <button key={n} aria-pressed={a === c} onClick={() => set('look-accent', c)}><i style={{ background: c || 'linear-gradient(135deg,#015892 50%,#fd8312 50%)' }} />{n}</button>)}</div>
    <label className="custom"><input type="color" aria-label="Custom color" value={a || '#0b6fb3'} onChange={(e) => set('look-accent', e.target.value)} />{own ? `Custom color, ${a}` : 'Custom color…'}</label><hr />
    <span className="lb">Theme</span><div className="themes">{([['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as device']] as [Mode, string][]).map(([k, l]) => <button key={k} aria-pressed={mode() === k} onClick={() => set('look-theme', k)}>{l}</button>)}</div></>;
}

interface Section { id: string; label: string; icon: IconName; ok: () => boolean; area?: boolean; wide?: boolean; el: (c: Ctx) => ReactNode }
const GROUPS: Section[][] = [
  [{ id: 'account', label: 'Account', icon: 'user', ok: () => true, el: () => <Account /> }, { id: 'look', label: 'Appearance', icon: 'palette', ok: () => true, el: () => <Appearance /> }, { id: 'app', label: 'Install app', icon: 'down', ok: () => true, el: () => <InstallApp /> }, { id: 'notify', label: 'Notifications', icon: 'phone', ok: () => true, el: () => <Notifications /> }],
  [{ id: 'title', label: 'Title and Logo', icon: 'image', ok: admin, el: (c) => <Title c={c} /> }, { id: 'about', label: 'About', icon: 'info', ok: () => true, el: (c) => <About c={c} /> }],
  [{ id: 'zentra', label: 'ZENTRA', icon: 'cloud', ok: () => has('st_zentra'), el: (c) => <Zentra c={c} /> }, { id: 'ai', label: 'AI Assistant', icon: 'ai', ok: admin, el: () => <AiSet /> }, { id: 'drive', label: 'Google Drive', icon: 'layers', ok: admin, el: () => <DriveSet /> }, { id: 'stations', label: 'Stations and instruments', icon: 'rain', area: true, ok: () => has('st_station'), el: (c) => <Stations c={c} /> }, { id: 'alerts', label: 'Alerts', icon: 'bell', area: true, ok: () => has('st_alerts'), el: (c) => <AlertSet c={c} /> }, { id: 'map', label: 'Map', icon: 'pin', area: true, ok: () => has('st_map'), el: (c) => <MapSet c={c} /> }],
  [{ id: 'users', label: 'Users', icon: 'users', wide: true, ok: admin, el: (c) => <Accounts areas={c.areas} /> }, { id: 'roles', label: 'Role Manager', icon: 'shield', ok: admin, el: () => <RoleManager /> }, { id: 'mail', label: 'Email', icon: 'mail', ok: admin, el: () => <MailSet /> }],
  [{ id: 'usage', label: 'Usage', icon: 'gauge', ok: admin, el: () => <Usage /> }, { id: 'storage', label: 'Storage', icon: 'db', ok: admin, el: () => <Storage /> }, { id: 'backup', label: 'Backup & Restore', icon: 'box', area: true, ok: admin, el: (c) => <Backup c={c} /> }, { id: 'activity', label: 'Activity log', icon: 'clock', ok: admin, el: (c) => <Activity c={c} /> }],
];
/** The Settings window: 920 × 720 on a computer, full screen with a list first on a phone. */
export function Settings({ start, close, c }: { start: string; close: () => void; c: Ctx }) {
  const el = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null), [sec, setSec] = useState(start === 'about-read' ? 'about' : start), [read, setRead] = useState(start === 'about-read'), groups = GROUPS.map((g) => g.filter((s) => s.ok())).filter((g) => g.length);
  useEffect(() => { el.current!.showModal(); }, []);
  const s = groups.flat().find((x) => x.id === sec) ?? groups[0][0], go = (id: string) => { setSec(id); setRead(false); body.current?.scrollTo(0, 0); };
  return <dialog ref={el} className={sec ? 'set' : 'set hub'} aria-label="Settings" onCancel={(e) => { if (e.target !== el.current) return; e.preventDefault(); close(); }}>
    <header><button className="iconb back" aria-label="Back to all settings" onClick={() => setSec('')}><Icon n="chev" /></button><div><h2>Settings</h2><p>Your account, the system and your stations.</p></div><h2 className="ph">{sec ? s.label : 'Settings'}</h2><button className="iconb" aria-label="Close settings" onClick={close}><Icon n="x" /></button></header>
    <div className="cols"><nav aria-label="Settings sections"><div className="ph-me"><Me /></div>{groups.map((g) => <div key={g[0].id}>{g.map((x) => <button key={x.id} aria-current={x.id === s.id ? 'page' : undefined} onClick={() => go(x.id)}><Icon n={x.icon} s={15} /><span>{x.label}</span><Icon n="chev" s={14} /></button>)}</div>)}</nav>
      <div className={s.wide ? 'body wide-b' : 'body'} ref={body}><div><h2 className="sd-t">{s.label}</h2>{s.area && <AreaPick c={c} />}{s.area && !c.area ? null : <div key={s.id + (s.area ? c.area?.code : '')}>{s.el({ ...c, read })}</div>}</div></div></div></dialog>;
}
