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
const save = async (s: PushSubscription, critical_only: boolean) => { await api('push', 'POST', { ...s.toJSON(), critical_only }); localStorage.setItem('push-user', String(session.me!.id)); };

/** The device belongs to whoever is signed in: another account on it takes over the alerts. */
export async function claimDevice() { const s = await current(); if (s && localStorage.getItem('push-user') !== String(session.me!.id)) await save(s, false); }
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
  await save(s, false);
}

export function AppSettings() {
  const [, redraw] = useState(0), [on, setOn] = useState<boolean | null>(null), [crit, setCrit] = useState(false), [err, setErr] = useState<string | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const f = () => redraw((n) => n + 1); changed.addEventListener('x', f); return () => changed.removeEventListener('x', f); }, []);
  useEffect(() => { current().then(async (s) => { if (!s || Notification.permission !== 'granted') return setOn(false); const r = await api('push/state', 'POST', { endpoint: s.endpoint }); setOn(r.on); setCrit(r.critical_only); }).catch((e) => { setOn(false); setErr(e.message); }); }, []);
  const run = async (f: () => Promise<string>) => { setErr(null); setMsg(''); setBusy(true); try { setMsg(await f()); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const flip = (v: boolean) => run(async () => { if (v) { await turnOn(); setOn(true); setCrit(false); return 'Notifications are on for this device'; } await releaseDevice(); setOn(false); return 'Notifications are off for this device'; });
  return <><h3 className="seth"><Icon n="phone" s={16} />Install the app</h3>
    {installed() ? <p>The app is installed on this device.</p> : ask ? <div className="line-r"><span>Opens from your home screen or desktop, in its own window.</span><button className="primary" onClick={async () => { const a = ask!; await a.prompt(); if ((await a.userChoice).outcome === 'accepted') ask = null; redraw((n) => n + 1); }}>Install app</button></div>
      : apple ? <ol><li>Open this page in <b>Safari</b>.</li><li>Tap <b>Share</b>, then <b>Add to Home Screen</b>.</li><li>Open the app from your home screen and return here to turn on notifications.</li></ol>
        : <p className="soft">Open the menu of your browser and choose <b>Install app</b> or <b>Add to Home screen</b>. Chrome and Edge support this. If the app is already installed, open it from your home screen or desktop.</p>}<hr />
    <h3 className="seth"><Icon n="bell" s={16} />Notifications</h3>
    {!able ? <p>{apple ? 'On iPhone and iPad, notifications work only in the installed app. Follow the steps above first.' : 'This browser does not support notifications. Use Chrome, Edge or Firefox.'}</p> : <>
      <label className="line-r sw-r"><span><b>Alerts on this device</b><small>Station offline, weak signal, low battery and instrument problems, and when they are solved. Works while the app is closed.</small></span><input className="sw" type="checkbox" aria-label="Alerts on this device" checked={!!on} disabled={busy || on === null} onChange={(e) => flip(e.target.checked)} /></label>
      {on && <><label className="line-r sw-r"><span><b>Critical alerts only</b><small>Skips warnings, like a weak signal.</small></span><input className="sw" type="checkbox" aria-label="Critical alerts only" checked={crit} disabled={busy} onChange={(e) => { const v = e.target.checked; run(async () => { await save((await current())!, v); setCrit(v); return 'Saved'; }); }} /></label>
        <div className="line-r"><span className="soft">Repeat this on each phone or computer that should receive alerts.</span><button disabled={busy} onClick={() => run(async () => { await api('push/test', 'POST', { endpoint: (await current())!.endpoint }); return 'Sent. It should appear in a few seconds.'; })}>Send a test</button></div></>}</>}
    <Err e={err} />{msg && <p role="status">{msg}</p>}</>;
}
/** One line on Overview until alerts are on or the line is closed. */
export function AskPush() {
  const [hide, setHide] = useState(() => !!localStorage.getItem('push-ask') || (able && Notification.permission !== 'default'));
  return hide ? null : <div className="note askp"><Icon n="bell" /><span>Get alerts on this device, even when the app is closed.</span><button className="sm" onClick={() => openSettings('app')}>Set up</button><button className="iconb" aria-label="Close" onClick={() => { localStorage.setItem('push-ask', '1'); setHide(true); }}><Icon n="x" s={14} /></button></div>;
}
