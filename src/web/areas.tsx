import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ago, api, session, type Row } from './api.ts';
import { Icon } from './icons.tsx';
import type { Area } from './settings.tsx';
import { latest, level, state } from './station.ts';

/** "Automated Weather Station" becomes AWS. A title of one word stays as it is. */
export function shortTitle(name: string) {
  const w = name.trim().split(/[\s-]+/).filter((x) => /^[\p{L}\p{N}]/u.test(x) && !/^(of|the|and|for|in|on|at|a|an|to)$/i.test(x));
  return w.length < 2 ? name : w.map((x) => (/^[A-Z]{2,}$|^\d+$/.test(x) ? x : x[0].toUpperCase())).join('');
}
/** The title of the app: in full when there is room for it, else its first letters. */
export function Title() {
  const box = useRef<HTMLElement>(null), full = useRef<HTMLSpanElement>(null), [tight, setTight] = useState(false), name = session.site.name;
  useLayoutEffect(() => {
    const fit = () => setTight(full.current!.offsetWidth > box.current!.clientWidth), seen = new ResizeObserver(fit);
    fit(); seen.observe(box.current!); seen.observe(full.current!); return () => seen.disconnect();
  }, [name]);
  return <b className="apt" ref={box} title={name}><span className="ghost" ref={full} aria-hidden="true">{name}</span>{tight ? <><span aria-hidden="true">{shortTitle(name)}</span><span className="sr">{name}</span></> : name}</b>;
}

/** Draws a saved boundary as a small shape, about 100 wide and high, without a map behind it. */
export function outline(text?: string): string {
  if (!text) return '';
  try {
    const rings: number[][][] = JSON.parse(text).features.flatMap((f: any) => (f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat())), all = rings.flat();
    if (!all.length) return '';
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of all) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // A degree of longitude is shorter than a degree of latitude.
    const k = Math.cos(((y0 + y1) / 2) * (Math.PI / 180)), w = (x1 - x0) * k, h = y1 - y0, z = 100 / Math.max(w, h);
    if (!Number.isFinite(z)) return '';
    return rings.map((r) => {
      let last = [Infinity, Infinity]; const p: string[] = [];
      for (const [x, y] of r) { const q = [((x - x0) * k - w / 2) * z + 60, (h / 2 - (y - y0)) * z + 60]; if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= 0.8) { p.push(`${q[0].toFixed(1)} ${q[1].toFixed(1)}`); last = q; } }
      return p.length > 2 ? `M${p.join('L')}Z` : '';
    }).join('');
  } catch { return ''; }
}
/** Loaded once for as long as the app is open. */
const shapes = new Map<string, Promise<string>>();
const shapeOf = (code: string) => { let p = shapes.get(code); if (!p) shapes.set(code, (p = api<{ boundary?: string }>(`area?pa=${code}`).then((a) => outline(a.boundary)).catch(() => { shapes.delete(code); return ''; }))); return p; };
/** A boundary saved in Settings is read again the next time. */
export const forgetShapes = () => shapes.clear();
function Shape({ code }: { code: string }) {
  const [d, setD] = useState('');
  useEffect(() => { let live = true; shapeOf(code).then((x) => live && setD(x)); return () => { live = false; }; }, [code]);
  return <span className="ashape" aria-hidden="true">{d ? <svg viewBox="0 0 120 120"><path d={d} fillRule="evenodd" /></svg> : <Icon n="pin" s={34} w={1.4} />}</span>;
}

/** The More menu of a phone: the protected area and the station, then Settings and Sign out. */
export function More({ areas, area, stations, station, choose, all, settings, out }: { areas: Area[]; area?: Area; stations: Row[]; station?: Row; choose: (code: string, id?: string) => void; all: () => void; settings: () => void; out: () => void }) {
  const [open, setOpen] = useState<'area' | 'station' | ''>(''), admin = session.me?.role === 'admin';
  const card = (k: 'area' | 'station', label: string, now: string, icon: 'pin' | 'rain', list: [key: string, name: string, on: boolean, go: () => void][]) => <div className={`mopt${open === k ? ' open' : ''}`}><button aria-expanded={open === k} onClick={() => setOpen(open === k ? '' : k)}><Icon n={icon} s={21} /><span><small>{label}</small><b>{now}</b></span><Icon n="chev" s={17} /></button>
    {open === k && <ul>{list.map(([id, name, on, go]) => <li key={id}><button aria-current={on || undefined} onClick={go}><span>{name}</span>{on && <Icon n="check" s={17} />}</button></li>)}</ul>}</div>;
  return <><i className="grab" aria-hidden="true" />
    {area && areas.length > 1 && card('area', 'Protected area', area.name, 'pin', [...areas.map((p): [string, string, boolean, () => void] => [p.code, p.name, p.code === area.code, () => choose(p.code)]), ['', 'See all protected areas', false, all]])}
    {area && station && stations.length > 1 && card('station', 'Station', station.name, 'rain', stations.map((x) => [x.id, x.name, x.id === station.id, () => choose(area.code, x.id)]))}
    <div className="mopt"><button onClick={settings}><Icon n="cog" s={21} /><span><b>Settings</b><small>{admin ? 'Account, ZENTRA, map, users, backup' : 'Account, appearance, notifications'}</small></span><Icon n="chev" s={17} /></button></div>
    <div className="mopt"><button onClick={out}><Icon n="exit" s={21} /><span><b>Sign out</b></span></button></div></>;
}

const hello = () => { const h = new Date(Date.now() + 288e5).getUTCHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
/** The first page of an account that sees several protected areas. `to` is the page that opens after the choice. */
export function Areas({ areas, stations, alerts, last, to, choose }: { areas: Area[]; stations: Row[]; alerts: Row[]; last: string; to: string; choose: (code: string) => void }) {
  const who = (session.me?.name ?? '').trim().split(/\s+/)[0] || session.me?.username;
  return <section className="areas"><h1>{hello()}, {who}</h1><p className="soft">{to ? `Choose a protected area to open its ${to}.` : 'Choose a protected area to work on.'} You can change it any time <span className="wide">at the top</span><span className="slim">in More</span>.</p>
    <ul>{areas.map((p) => {
      const own = stations.filter((x) => x.pa === p.code), s = own.reduce<Row | undefined>((a, x) => (!a || (x.ts ?? 0) > (a.ts ?? 0) ? x : a), undefined), st = s && state(s), n = alerts.filter((x) => own.some((o) => o.auto_check && o.pa === x.pa && o.id === x.station_id)).length, now = s && latest(s), at = now?.ts;
      return <li key={p.code}><button className="acard" onClick={() => choose(p.code)}><Shape code={p.code} /><span className="abody">
        <span className="aname"><b>{p.name}</b>{p.code === last && <em>Last opened</em>}</span><span className="acode">{[p.name !== p.code && p.code, own.length > 1 && `${own.length} stations`].filter(Boolean).join(' · ')}</span>
        {s && at ? <span className={`astat ${st === 'offline' ? 'bad' : st === 'online' ? 'ok' : ''}`}><b><Icon n={st === 'online' ? 'check' : st === 'offline' ? 'signal' : 'info'} s={16} />{st === 'online' ? 'Online' : st === 'offline' ? 'Offline' : 'Check off'}</b>
          {now?.batt != null && <span className={level(now, 'batt').tone}><i className="cellb" aria-hidden="true"><i style={{ width: `${now.batt}%` }} /></i><span className="sr">Battery</span>{Math.round(now.batt)}%</span>}{now?.signal != null && <span className={level(now, 'signal').tone}><i className="bars" aria-hidden="true">{[1, 25, 50, 75].map((x) => <i key={x} className={now.signal! >= x ? 'on' : ''} />)}</i><span className="sr">Signal</span>{Math.round(now.signal)}%</span>}</span> : <span className="anone">{s ? 'No readings yet' : 'No weather station yet'}</span>}
        <span className="afoot"><span>{n > 0 && <b className="bad">{n} {n === 1 ? 'problem' : 'problems'}</b>}{at ? `${n ? ' · ' : 'Last data '}${ago(at)}` : s ? 'Waiting for data' : 'Open to add one'}</span><span className="aopen">Open<Icon n="chev" s={15} /></span></span></span></button></li>;
    })}</ul></section>;
}
