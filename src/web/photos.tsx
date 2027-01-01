import { useEffect, useRef, useState } from 'react';
import { api, longDay, session } from './api.ts';
import { Icon } from './icons.tsx';
import { Err, Modal } from './ui.tsx';
import type { Visit } from '../shared/care.ts';
import { MAX_PHOTOS, type Photo } from '../shared/photos.ts';

export const photoUrl = (p: Photo, small = false) => `/api/care/${p.uid}/photo?pa=${session.pa}${small ? '&size=small' : ''}`;
/** A photo that is chosen on this device and not sent yet */
export interface Pick { uid: string; blob: Blob; url: string; caption: string }

/** Phone photos are 3 to 10 MB. 2048 pixels are enough to print a full page, at about 0.5 MB. */
async function shrink(f: File): Promise<Blob> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${f.name} could not be opened. Use a JPG or PNG photo.`); });
  const k = Math.min(1, 2048 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob((r) => (r ? ok(r) : no(new Error('The photo could not be made smaller.'))), 'image/jpeg', 0.85));
}
const send = async (visit: number, p: Pick) => {
  const r = await fetch(`/api/care/${visit}/photo?pa=${session.pa}&uid=${p.uid}&caption=${encodeURIComponent(p.caption.trim())}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: p.blob }).catch(() => { throw new Error('No connection.'); });
  if (!r.ok) throw new Error((await r.json<{ error?: string }>().catch(() => null))?.error ?? `The server answered HTTP ${r.status}.`);
};
/** The chosen photos, and sending them one after another. What was sent leaves the list, so a second try sends only the rest. */
export function usePhotos() {
  const [list, setList] = useState<Pick[]>([]), [at, setAt] = useState(''), all = useRef<string[]>([]);
  useEffect(() => () => all.current.forEach((u) => URL.revokeObjectURL(u)), []);
  return { list, at, set: setList,
    add: async (files: File[], room: number) => { const out: Pick[] = [], bad: string[] = []; for (const f of files.slice(0, room)) try { const blob = await shrink(f), url = URL.createObjectURL(blob); all.current.push(url); out.push({ uid: crypto.randomUUID(), blob, url, caption: '' }); } catch (e: any) { bad.push(e.message); } setList((x) => [...x, ...out]); if (files.length > room) bad.push(`A visit can have ${MAX_PHOTOS} photos.`); if (bad.length) throw new Error(bad.join(' ')); },
    send: async (visit: number) => { const todo = list; try { for (const [i, p] of todo.entries()) { setAt(`Sending photo ${i + 1} of ${todo.length}…`); await send(visit, p); setList((x) => x.filter((y) => y.uid !== p.uid)); } } finally { setAt(''); } } };
}
export type Photos = ReturnType<typeof usePhotos>;

/** The photo part of a form */
export function PhotoPick({ p, have = 0, busy, fail }: { p: Photos; have?: number; busy: boolean; fail: (e: string | null) => void }) {
  const [opening, setOpening] = useState(false), room = MAX_PHOTOS - have - p.list.length;
  return <div className="ppick">{p.list.length > 0 && <ul>{p.list.map((x) => <li key={x.uid}><img src={x.url} alt="" /><input maxLength={120} disabled={busy} value={x.caption} aria-label="What the photo shows" placeholder="What it shows" onChange={(e) => p.set(p.list.map((y) => (y.uid === x.uid ? { ...y, caption: e.target.value } : y)))} /><button type="button" className="iconb" disabled={busy} aria-label="Remove this photo" title="Remove" onClick={() => p.set(p.list.filter((y) => y.uid !== x.uid))}><Icon n="x" s={16} /></button></li>)}</ul>}
    {room > 0 && <label className="btn" aria-disabled={busy || opening}><Icon n="image" s={17} />{opening ? 'Opening…' : p.list.length ? 'Add more' : 'Add photos'}<input type="file" accept="image/*" multiple disabled={busy || opening} aria-label="Photos" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (!f.length) return; setOpening(true); fail(null); p.add(f, room).catch((x) => fail(x.message)).finally(() => setOpening(false)); }} /></label>}</div>;
}
/** Adds photos to a visit that is already recorded */
export function AddPhotos({ v, done }: { v: Visit; done: () => void }) {
  const p = usePhotos(), [err, setErr] = useState<string | null>(null), busy = !!p.at;
  return <Modal title={`Photos of ${longDay(v.date)}`} close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); setErr(null); p.send(v.id).then(done, (x) => setErr(x.message)); }}>
    <PhotoPick p={p} have={v.photos?.length} busy={busy} fail={setErr} /><Err e={err} /><div className="row"><span className="soft" role="status">{p.at}</span><button className="primary" disabled={busy || !p.list.length}>Save photos</button></div></form></Modal>;
}
const Shot = ({ p, small }: { p: Photo; small?: boolean }) => { const [bad, setBad] = useState(false); return bad ? <span className="nopic"><Icon n="image" s={20} />{!small && 'The photo could not be loaded from Google Drive.'}</span> : <img src={photoUrl(p, small)} alt={p.caption ?? 'Photo of the visit'} loading="lazy" onError={() => setBad(true)} />; };
/** The photos of a visit in one row. Each opens large. */
export const Strip = ({ v, open }: { v: Visit; open: (i: number) => void }) => (v.photos?.length ? <div className="strip">{v.photos.map((p, i) => <button key={p.uid} aria-label={p.caption || `Photo ${i + 1}`} onClick={() => open(i)}><Shot p={p} small /></button>)}</div> : null);
export function Viewer({ v, start, edit, changed, close }: { v: Visit; start: number; edit: boolean; changed: () => void; close: () => void }) {
  const list = v.photos ?? [], [i, setI] = useState(start), p = list[Math.min(i, list.length - 1)], [text, setText] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const go = (n: number) => { setI((Math.min(i, list.length - 1) + n + list.length) % list.length); setText(null); setErr(null); }, run = (f: Promise<unknown>) => { setBusy(true); setErr(null); return f.then(changed, (e) => setErr(e.message)).finally(() => setBusy(false)); };
  if (!p) return null;
  return <Modal title={longDay(v.date)} close={close}><div className="pview" onKeyDown={(e) => { if ((e.target as HTMLElement).tagName !== 'INPUT' && list.length > 1) { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); } }}><Shot key={p.uid} p={p} />
    {list.length > 1 && <div className="pnav"><button className="iconb" aria-label="Photo before" onClick={() => go(-1)}><Icon n="chev" s={18} /></button><span className="soft">{list.indexOf(p) + 1} of {list.length}</span><button className="iconb" aria-label="Next photo" onClick={() => go(1)}><Icon n="chev" s={18} /></button></div>}
    {edit ? <form className="pcap" onSubmit={(e) => { e.preventDefault(); run(api(`care/${p.uid}/photo`, 'PUT', { caption: text ?? p.caption }).then(() => setText(null))); }}><input maxLength={120} value={text ?? p.caption ?? ''} aria-label="What the photo shows" placeholder="What it shows" onChange={(e) => setText(e.target.value)} />{text !== null && text !== (p.caption ?? '') ? <button className="primary" disabled={busy}>Save</button> : <button type="button" className="iconb" disabled={busy} aria-label="Delete this photo" title="Delete" onClick={() => confirm('Delete this photo? It stays in the trash of Google Drive for 30 days.') && run(api(`care/${p.uid}/photo`, 'DELETE').then(() => { if (list.length < 2) close(); }))}><Icon n="trash" s={17} /></button>}</form> : p.caption && <p>{p.caption}</p>}<Err e={err} /></div></Modal>;
}
