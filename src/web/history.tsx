import type { ReactNode } from 'react';
import { longDay } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { photoUrl } from './photos.tsx';
import { Modal } from './ui.tsx';
import { cellOf, EVERY, type Task, type Visit } from '../shared/care.ts';
import { MAX_PHOTOS } from '../shared/photos.ts';

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(Date.parse(d));
const clock = (t: string) => { const [h, m] = t.split(':'); return `${+h % 12 || 12}:${m} ${+h < 12 ? 'AM' : 'PM'}`; };
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);
const took = (v: Visit) => { if (!v.t_from || !v.t_to) return ''; const n = mins(v.t_to) - mins(v.t_from), h = Math.floor(n / 60); return [h && `${h} h`, n % 60 && `${n % 60} min`].filter(Boolean).join(' '); };
const crew = (v: Visit) => (v.people || v.by_name || '').split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
const every = (m: number) => EVERY.find(([n]) => n === m)?.[1] ?? `Every ${m} months`;

/** The same quarters as the report. A quarter still to come cannot be chosen. */
export function Quarter({ now, first, v, set }: { now: string; first: string; v: { y: number; q: number }; set: (v: { y: number; q: number }) => void }) {
  const y = +now.slice(0, 4), last = Math.ceil(+now.slice(5, 7) / 3), from = Math.min(+first.slice(0, 4), y - 1);
  return <div className="qpick"><select aria-label="Year" value={v.y} onChange={(e) => set({ y: +e.target.value, q: +e.target.value === y ? Math.min(v.q, last) : v.q })}>{Array.from({ length: y - from + 1 }, (_, i) => y - i).map((n) => <option key={n}>{n}</option>)}</select>
    <div className="seg" role="group" aria-label="Quarter">{[1, 2, 3, 4].map((n) => <button key={n} aria-pressed={v.q === n} disabled={v.y === y && n > last} title={`${['1st', '2nd', '3rd', '4th'][n - 1]} quarter`} onClick={() => set({ ...v, q: n })}>Q{n}</button>)}</div></div>;
}
/** Every task and the three months of a quarter. */
export function Months({ tasks, visits, months, now, icon, busy, change, tick }: { tasks: Task[]; visits: Visit[]; months: string[]; now: string; icon: (n: string) => IconName; busy: number; change?: (t: Task) => void; tick?: (t: Task) => void }) {
  const seen = new Set<string>();
  const cell = (t: Task, m: string): ReactNode => { const c = cellOf(t, visits, m, now), name = fmt(`${m}-01`, { month: 'long' }); if (typeof c === 'string' && c) seen.add(c);
    if (c === 'left') return tick ? <button key={m} className="mxc mtick" disabled={busy === t.id} title="Not yet done. Click when it is." aria-label={`${t.name}: mark as done for ${name}`} onClick={() => tick(t)}><span><Icon n="check" s={14} /></span></button> : <span key={m} className="mxc mtick" title="Not yet done"><span /><span className="sr">{name}: not yet done</span></span>;
    if (c === 'missed') return <span key={m} className="mxc mmiss" title={`Not done in ${name}`}><Icon n="x" s={13} /><span className="sr">{name}: not done</span></span>;
    return c ? <span key={m} className="mxc mdone" title={`Done on ${longDay(c.day)}`}><Icon n="check" s={14} />{+c.day.slice(8)}<span className="sr">{name}: done</span></span> : <span key={m} className="mxc">{m <= now.slice(0, 7) && <i />}</span>; };
  const rows = tasks.map((t) => { const inner = <><Icon n={icon(t.name)} s={19} /><span><b>{t.name}</b><small>{every(t.months)}</small></span></>; return <div className="mxr" key={t.id}>{change ? <button className="mxt" title="Change" onClick={() => change(t)}>{inner}</button> : <span className="mxt">{inner}</span>}<span className="mxe">{every(t.months)}</span>{months.map((m) => cell(t, m))}</div>; });
  return <><div className="mx" key={months[0]}><div className="mxr mxh"><span>Task</span><span>How often</span>{months.map((m) => <span key={m} className={m === now.slice(0, 7) ? 'now' : ''}>{fmt(`${m}-01`, { month: 'short' })}</span>)}</div>{rows}</div>
    <p className="mkey"><span><Icon n="check" s={13} />Done, with the day</span>{seen.has('missed') && <span className="mk2"><Icon n="x" s={12} />Missed</span>}{seen.has('left') && <span><i className="mring" />Not yet{tick && '. Tap when done'}</span>}</p></>;
}
const Shots = ({ v, pic, max }: { v: Visit; pic: (i: number) => void; max: number }) => (v.photos?.length ? <span className="hshots">{v.photos.slice(0, max).map((p, i) => <button key={p.uid} aria-label={p.caption || `Photo ${i + 1}`} onClick={() => pic(i)}><img src={photoUrl(p, true)} alt="" loading="lazy" />{i === max - 1 && v.photos!.length > max && <b>+{v.photos!.length - max}</b>}</button>)}</span> : null);
export function Lines({ visits, see, pic }: { visits: Visit[]; see: (id: number) => void; pic: (id: number, i: number) => void }) {
  return <ul className="hlines" key={visits[0].date}>{visits.map((v) => { const who = crew(v); return <li key={v.id}><button className="hgo" onClick={() => see(v.id)}><b>{fmt(v.date, { month: 'short', day: 'numeric', year: 'numeric' })}</b><span>{v.done.length} {v.done.length === 1 ? 'task' : 'tasks'}{took(v) && ` · ${took(v)}`}</span><span className="hw">{who[0]}{who.length > 1 && ` and ${who.length - 1} more`}</span><span className="hn">{v.note}</span></button><span className="hph"><Shots v={v} pic={(i) => pic(v.id, i)} max={3} /></span><Icon n="chev" s={15} /></li>; })}</ul>;
}
/** Everything about one visit. */
export function Detail({ v, close, pic, add, drop }: { v: Visit; close: () => void; pic: (i: number) => void; add?: () => void; drop?: () => void }) {
  return <Modal title={longDay(v.date)} close={close}><div className="vdet"><ul>{v.done.map((d) => <li key={d}><Icon n="check" s={16} />{d}</li>)}</ul>{v.t_from && v.t_to && <p><Icon n="clock" s={16} />{clock(v.t_from)} to {clock(v.t_to)} ({took(v)})</p>}{crew(v).length > 0 && <p><Icon n="users" s={16} />{crew(v).join(', ')}</p>}{v.note && <p><Icon n="edit" s={16} />{v.note}</p>}<Shots v={v} pic={pic} max={MAX_PHOTOS} />
    {(add || drop) && <div className="row">{drop ? <button onClick={drop}><Icon n="trash" s={15} />Delete</button> : <span />}{add && (v.photos?.length ?? 0) < MAX_PHOTOS && <button onClick={add}><Icon n="image" s={15} />Add photos</button>}</div>}</div></Modal>;
}
