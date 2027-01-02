import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { api, session, type Row } from './api.ts';
import { Icon } from './icons.tsx';
import type { Area } from './settings.tsx';
import { AreaPill, AreaTable } from './area-status.tsx';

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

/** The Area button of a phone: another protected area or station, without leaving the page. */
export function PickArea({ areas, area, stations, station, every, alerts, choose }: { areas: Area[]; area: Area; stations: Row[]; station?: Row; every: Row[]; alerts: Row[]; choose: (code: string, id?: string) => void }) {
  const line = (key: string, name: string, on: boolean, go: () => void, more?: ReactNode) => <li key={key}><button aria-current={on || undefined} onClick={go}><span>{name}</span>{more}{on && <Icon n="check" s={18} />}</button></li>;
  return <>{areas.length > 1 && <><h2>Protected area</h2><ul className="picks">{areas.map((p) => line(p.code, p.name, p.code === area.code, () => choose(p.code, p.code === area.code ? station?.id : ''), <AreaPill code={p.code} stations={every} alerts={alerts} />))}</ul></>}
    {stations.length > 1 && <><h2>Station</h2><ul className="picks">{stations.map((x) => line(x.id, x.name, x.id === station?.id, () => choose(area.code, x.id)))}</ul></>}</>;
}

const hello = () => { const h = new Date(Date.now() + 288e5).getUTCHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
/** The first page of an account that sees several protected areas. `to` is the page that opens after the choice. */
export function Areas({ areas, stations, alerts, last, to, choose, back, now: open }: { areas: Area[]; stations: Row[]; alerts: Row[]; last: string; to: string; choose: (code: string) => void; /** returns to the area in use, when there is one */ back?: () => void; now?: string }) {
  useEffect(() => { if (!back) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) back(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [back]);
  const who = (session.me?.name ?? '').trim().split(/\s+/)[0] || session.me?.username;
  return <section className="areas">{back ? <div className="ahead"><h1>Protected areas</h1><button onClick={back}>Cancel</button></div> : <><h1>{hello()}, {who}</h1><p className="soft">{to ? `Choose a protected area to open its ${to}.` : 'Choose a protected area to work on.'} You can change it any time <span className="wide">at the top</span><span className="slim">under More, below</span>.</p></>}
    <AreaTable areas={areas} stations={stations} alerts={alerts} open={open} last={last} pick={(c) => (c === open && back ? back() : choose(c))} shape={(c) => <Shape code={c} />} /></section>;
}
