import { KINDS } from '../shared/notices.ts';
import { useEffect, useState } from 'react';
import { api, openSettings, session } from './api.ts';
import { Icon } from './icons.tsx';
import { Err } from './ui.tsx';

interface Ask extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let ask: Ask | null = null;
const changed = new EventTarget(), tell = () => changed.dispatchEvent(new Event('x'));
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as Ask; tell(); });
addEventListener('appinstalled', () => { ask = null; tell(); });
const ready = 'serviceWorker' in navigator ? navigator.serviceWorker.register('/sw.js').catch(() => null) : Promise.resolve(null);
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const current = async () => (able ? (await (await ready)?.pushManager.getSubscription()) ?? null : null);
const save = async (s: PushSubscription, critical_only = false, muted: string[] = []) => { await api('push', 'POST', { ...s.toJSON(), critical_only, muted }); localStorage.setItem('push-user', String(session.me!.id)); };

/** The device belongs to whoever is signed in: another account on it takes over the alerts. */
export async function claimDevice() { const s = await current(); if (s && localStorage.getItem('push-user') !== String(session.me!.id)) await save(s); }
/** Called before signing out, so a shared phone stops receiving alerts. */
export async function releaseDevice() { const s = await current(); if (!s) return; await api('push/off', 'POST', { endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe().catch(() => {}); localStorage.removeItem('push-user'); }

async function turnOn() {
  const reg = await ready; if (!reg) throw new Error('This browser did not start the notification service. Refresh the page and try again.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in the site settings of your browser, then try again.');
  const { key } = await api('push'); await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  // A subscription made with another key cannot be used.
  if (s && btoa(String.fromCharCode(...new Uint8Array(s.options.applicationServerKey ?? new ArrayBuffer(0)))) !== btoa(String.fromCharCode(...bytes(key)))) { await s.unsubscribe(); s = null; }
  s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  await save(s);
}

/** Opens the browser's own install window. False when the browser has none, so the steps must be shown instead. */
export async function installNow() { const a = ask; if (!a) return false; await a.prompt(); if ((await a.userChoice).outcome === 'accepted') ask = null; tell(); return true; }
export function InstallApp() {
  const [, redraw] = useState(0);
  useEffect(() => { const f = () => redraw((n) => n + 1); changed.addEventListener('x', f); return () => changed.removeEventListener('x', f); }, []);
  return <>{installed() ? <p>The app is installed on this device.</p> : ask ? <div className="line-r"><span>Opens from your home screen or desktop, in its own window.</span><button className="primary" onClick={installNow}>Install app</button></div>
      : apple ? <ol><li>Open this page in <b>Safari</b>.</li><li>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</li><li>Open the app from your home screen and turn on alerts under Settings, Notifications.</li></ol>
        : <p className="soft">Open the menu of your browser and choose <b>Install app</b> or <b>Add to Home screen</b>. Chrome and Edge support this. If the app is already installed, open it from your home screen or desktop.</p>}</>;
}
export function Notifications() {
  const [on, setOn] = useState<boolean | null>(null), [crit, setCrit] = useState(false), [muted, setMuted] = useState<string[]>([]), [err, setErr] = useState<string | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { current().then(async (s) => { if (!s || Notification.permission !== 'granted') return setOn(false); const r = await api('push/state', 'POST', { endpoint: s.endpoint }); setOn(r.on); setCrit(r.critical_only); setMuted(r.muted); }).catch((e) => { setOn(false); setErr(e.message); }); }, []);
  const run = async (f: () => Promise<string>) => { setErr(null); setMsg(''); setBusy(true); try { setMsg(await f()); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const flip = (v: boolean) => run(async () => { if (v) { await turnOn(); setOn(true); setCrit(false); setMuted([]); return 'Notifications are on for this device'; } await releaseDevice(); setOn(false); return 'Notifications are off for this device'; });
  const choose = (c: boolean, m: string[]) => run(async () => { await save((await current())!, c, m); setCrit(c); setMuted(m); return m.length === KINDS.length ? 'Saved. No kind is on, so this device gets no alerts.' : 'Saved'; });
  return <>{!able ? <p>{apple ? 'On iPhone and iPad, notifications work only in the installed app. Install it first.' : 'This browser does not support notifications. Use Chrome, Edge or Firefox.'}</p> : <>
      <label className="line-r sw-r"><span><b>Alerts on this device</b><small>Tells you when a problem starts and when it is solved, even while the app is closed.</small></span><input className="sw" type="checkbox" aria-label="Alerts on this device" checked={!!on} disabled={busy || on === null} onChange={(e) => flip(e.target.checked)} /></label>
      {on && <><hr /><div className="line-r"><b>Notify me about</b><span className="acts"><button disabled={busy || !muted.length} onClick={() => choose(crit, [])}>All on</button><button disabled={busy || muted.length === KINDS.length} onClick={() => choose(crit, KINDS.map((k) => k.id))}>All off</button></span></div>
        {(['Logger', 'Instruments', 'Weather', 'Reminders'] as const).map((g) => <div className="kinds" key={g}><span className="lb">{g}</span>{KINDS.filter((k) => k.group === g).map((k) => <label className="line-r sw-r" key={k.id}><span><b>{k.name}</b><small>{k.note}</small></span><input className="sw" type="checkbox" aria-label={k.name} checked={!muted.includes(k.id)} disabled={busy} onChange={(e) => choose(crit, e.target.checked ? muted.filter((x) => x !== k.id) : [...muted, k.id])} /></label>)}</div>)}<hr />
        <label className="line-r sw-r"><span><b>Critical alerts only</b><small>For the kinds above, skips warnings and sends only serious problems.</small></span><input className="sw" type="checkbox" aria-label="Critical alerts only" checked={crit} disabled={busy} onChange={(e) => choose(e.target.checked, muted)} /></label>
        <div className="line-r"><span className="soft">Repeat this on each phone or computer that should receive alerts.</span><button disabled={busy} onClick={() => run(async () => { await api('push/test', 'POST', { endpoint: (await current())!.endpoint }); return 'Sent. It should appear in a few seconds.'; })}>Send a test</button></div></>}</>}
    <Err e={err} />{msg && <p role="status">{msg}</p>}</>;
}
/** One line on Overview until alerts are on or the line is closed. */
export function AskPush() {
  const [hide, setHide] = useState(() => !!localStorage.getItem('push-ask') || (able && Notification.permission !== 'default'));
  return hide ? null : <div className="note askp"><Icon n="bell" /><span>Get alerts on this device, even when the app is closed.</span><button className="sm" onClick={() => openSettings('notify')}>Set up</button><button className="iconb" aria-label="Close" onClick={() => { localStorage.setItem('push-ask', '1'); setHide(true); }}><Icon n="x" s={14} /></button></div>;
}
