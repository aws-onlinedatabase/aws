import { useEffect, useState } from 'react';
import { addDays, api, longDay, mayEdit, openSettings, session, today, useApi, type Row } from './api.ts';
import { Loading } from './loading.tsx';
import { Icon, type IconName } from './icons.tsx';
import { AddPhotos, PhotoPick, Strip, usePhotos, Viewer } from './photos.tsx';
import { Err, Modal } from './ui.tsx';
import { MAX_PHOTOS } from '../shared/photos.ts';
import { dueIn, dueText, EVERY, SOON, USUAL, type Task, type Visit } from '../shared/care.ts';

export interface Care { tasks: Task[]; visits: Visit[]; /** Google Drive is connected, so photos can be added */ drive: boolean }
const iconOf = (n: string): IconName => (/gauge|rain|funnel/i.test(n) ? 'drop' : /solar|sun/i.test(n) ? 'sun' : /level|tilt/i.test(n) ? 'gauge' : /cable|logger|box|mast/i.test(n) ? 'logger' : /plant|grass|soil/i.test(n) ? 'soil' : /batter/i.test(n) ? 'batt' : 'check');
const every = (m: number) => (EVERY.find(([n]) => n === m)?.[1] ?? `Every ${m} months`).toLowerCase();
const noYear = (d: string) => (d.slice(0, 4) === today().slice(0, 4) ? longDay(d).replace(/, \d+$/, '') : longDay(d));
const clock = (t: string) => { const [h, m] = t.split(':'); return `${+h % 12 || 12}:${m} ${+h < 12 ? 'AM' : 'PM'}`; };
const and = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
/** How many things are due today or late, for the menu. The page Maintenance tells when its list changed. */
export function useDue(s: Row | undefined) {
  const { data, reload } = useApi<Care>(s ? `care?station=${s.id}` : null);
  useEffect(() => { addEventListener('care', reload); return () => removeEventListener('care', reload); }, [reload]);
  return data?.tasks.filter((t) => dueIn(t, today()) <= 0).length ?? 0;
}

function TaskForm({ s, t, done }: { s: Row; t: Task | null; done: () => void }) {
  const [v, set] = useState({ name: t?.name ?? '', months: t?.months ?? 3, next_on: t?.next_on ?? addDays(today(), 7) }), [err, setErr] = useState<string | null>(null);
  const run = (f: Promise<unknown>) => f.then(done, (e) => setErr(e.message));
  return <Modal title={t ? 'Change the task' : 'Add a task'} close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); run(api(t ? `care/${t.id}` : 'care', t ? 'PUT' : 'POST', { ...v, station: s.id })); }}>
    <label>What to do<input required maxLength={120} value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} /></label>
    <label>How often<select value={v.months} onChange={(e) => set({ ...v, months: +e.target.value })}>{EVERY.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
    <label>Next date<input type="date" required value={v.next_on} onChange={(e) => set({ ...v, next_on: e.target.value })} /></label><Err e={err} />
    <div className="row">{t ? <button type="button" onClick={() => confirm(`Remove "${t.name}" from the list? The visits already recorded stay.`) && run(api(`care/${t.id}`, 'DELETE'))}>Remove</button> : <span />}<button className="primary">Save</button></div></form></Modal>;
}
function VisitForm({ s, tasks, drive, done }: { s: Row; tasks: Task[]; drive: boolean; done: () => void }) {
  const [date, setDate] = useState(today()), [on, setOn] = useState(new Set(tasks.filter((t) => dueIn(t, today()) <= SOON).map((t) => t.id))), [other, setOther] = useState(''), [note, setNote] = useState(''), [people, setPeople] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), pics = usePhotos(), [saved, setSaved] = useState(0);
  const flip = (id: number) => { const x = new Set(on); if (!x.delete(id)) x.add(id); setOn(x); };
  // The visit is saved first. When a photo fails, only the photos are sent again.
  const save = async () => { setBusy(true); setErr(null); let id = saved; try { if (!id) { id = (await api('care/visit', 'POST', { station: s.id, date, tasks: [...on], other, note, people, t_from: from, t_to: to })).id; setSaved(id); } await pics.send(id); done(); } catch (x: any) { setErr(id ? `The visit is saved, but not all photos were sent. ${x.message}` : x.message); setBusy(false); } };
  if (saved && !busy) return <Modal title="Photos not sent" close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); save(); }}><PhotoPick p={pics} busy={busy} fail={setErr} /><Err e={err} /><p className="soft">You can also close this and add them later, in History.</p><div className="row"><span /><button className="primary">Send again</button></div></form></Modal>;
  return <Modal title="Record a visit" close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); save(); }}>
    <label>Date of the visit<input type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
    <div className="pairf"><label>Work started<input type="time" required={!!to} value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>Work ended<input type="time" required={!!from} value={to} onChange={(e) => setTo(e.target.value)} /></label></div><p className="soft hint">With the times, rain counted while cleaning the gauges is marked to check.</p>
    {tasks.length > 0 && <fieldset><legend>What was done</legend>{tasks.map((t) => <label className="tick" key={t.id}><input type="checkbox" checked={on.has(t.id)} onChange={() => flip(t.id)} />{t.name}</label>)}</fieldset>}
    <label>{tasks.length ? 'Something else' : 'What was done'}<input maxLength={120} value={other} placeholder="For example, changed the batteries" onChange={(e) => setOther(e.target.value)} /></label>
    <label>Who joined<textarea rows={2} maxLength={500} value={people} placeholder="Names and positions, for the monthly report" onChange={(e) => setPeople(e.target.value)} /></label>
    <label>Note<textarea rows={3} maxLength={1000} value={note} placeholder="For example, leaves inside the funnel" onChange={(e) => setNote(e.target.value)} /></label>{drive && <fieldset><legend>Photos</legend><PhotoPick p={pics} busy={busy} fail={setErr} /></fieldset>}<Err e={err} />
    <div className="row"><span className="soft" role="status">{pics.at}</span><button className="primary" disabled={busy}>Save the visit</button></div></form></Modal>;
}
function Start({ s, reload }: { s: Row; reload: () => void }) {
  const [day, setDay] = useState(addDays(today(), 7)), [err, setErr] = useState<string | null>(null);
  return <section className="startc"><h2 className="sh2">Usual care of a weather station</h2><ul className="tasks">{USUAL.map((t) => <li key={t.name}><Icon n={iconOf(t.name)} s={20} /><span><b>{t.name}</b><small>{EVERY.find(([n]) => n === t.months)![1]}</small></span></li>)}</ul>
    <form className="tools" onSubmit={(e) => { e.preventDefault(); api('care/usual', 'POST', { station: s.id, next_on: day }).then(() => { reload(); dispatchEvent(new Event('care')); }, (x) => setErr(x.message)); }}><label>First visit <input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label><button className="primary">Use this list</button></form><p className="soft">You can change each task and how often it is done.</p><Err e={err} /></section>;
}
export function CarePage({ s, reload: all }: { s: Row; reload: () => void }) {
  const { data, error, reload } = useApi<Care>(`care?station=${s.id}`), edit = mayEdit('care'), [open, setOpen] = useState<Task | 'new' | 'visit' | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(0), [pic, setPic] = useState<{ v: number; i: number } | null>(null), [add, setAdd] = useState(0);
  const again = () => { reload(); all(); dispatchEvent(new Event('care')); }, now = today(), tasks = data?.tasks ?? [], due = tasks.filter((t) => dueIn(t, now) <= SOON), bring = [...new Set(due.map((t) => USUAL.find((u) => u.name === t.name)?.bring).filter((x): x is string => !!x))];
  const done = (t: Task) => { if (!confirm(`${t.name}: done today? The next date is set by itself.`)) return; setBusy(t.id); setErr(null); api('care/visit', 'POST', { station: s.id, date: now, tasks: [t.id] }).then(again, (e) => setErr(e.message)).finally(() => setBusy(0)); };
  const ends = s.subscription_ends as string | null, left = ends ? dueIn({ next_on: ends }, now) : 0;
  return <><div className="head"><div><h1>Maintenance</h1><p className="soft">{s.protected_area || s.name}</p></div>{edit && data && <div className="tools hidephone"><button className="primary" onClick={() => setOpen('visit')}><Icon n="plus" s={17} />Record a visit</button></div>}</div>
    <Err e={error ?? err} />{!data && !error && <Loading as="care" />}
    {data && !tasks.length && (edit ? <Start s={s} reload={again} /> : <section className="empty"><Icon n="shield" s={44} w={1.2} /><h2>No care list yet</h2><p className="soft">The team of this protected area has not set one.</p></section>)}
    {data && <div className="carecols"><div>{tasks.length > 0 && <><section className="tcard"><h2><Icon n="clock" s={17} />Next visit</h2><p>{due.length ? <><b>{due.length === 1 ? '1 thing is' : `${due.length} things are`} due{due.some((t) => dueIn(t, now) < 0) ? '' : ' within 7 days'}.</b>{bring.length > 0 && ` Bring ${and(bring)}.`}</> : <><b>Nothing is due this week.</b> The next is on {longDay(tasks[0].next_on)}.</>}</p></section>
      <div className="legend sl"><h2 className="sh2">To do</h2>{edit && <button className="tlink" onClick={() => setOpen('new')}>Add a task</button>}</div>
      <ul className="tasks">{tasks.map((t) => { const n = dueIn(t, now), hot = n <= SOON, inner = <><Icon n={iconOf(t.name)} s={20} /><span><b>{t.name}</b><small className={hot ? 'late' : ''}>{n < 0 ? dueText(n) : hot && n < 2 ? dueText(n) : `Due ${noYear(t.next_on)}`}, {every(t.months)}</small></span></>;
        return <li key={t.id}>{edit ? <button className="tk" title="Change" onClick={() => setOpen(t)}>{inner}</button> : inner}{edit && hot && <button className="ok" disabled={busy === t.id} onClick={() => done(t)}>Done</button>}</li>; })}
        {ends && <li><Icon n="calendar" s={20} /><span><b>Renew the ZENTRA plan</b><small className={left <= 60 ? 'late' : ''}>{left < 0 ? 'Ended ' : 'Before '}{longDay(ends)}</small></span></li>}</ul></>}</div>
      <div>{(tasks.length > 0 || data.visits.length > 0) && <><div className="legend sl"><h2 className="sh2">History</h2>{!data.drive && session.me?.role === 'admin' && <button className="tlink" onClick={() => openSettings('drive')}>Set up photos</button>}</div>{data.visits.length ? <ul className="tasks hist">{data.visits.map((v) => <li key={v.id}><Icon n="check" s={20} /><span><b>{longDay(v.date)}{v.t_from && v.t_to && <span className="soft">, {clock(v.t_from)} to {clock(v.t_to)}</span>}</b><small className="what">{v.done.join(', ')}</small>{(v.people || v.by_name || v.note) && <small>{[(v.people || v.by_name) && `By ${v.people || v.by_name}`, v.note].filter(Boolean).join('. ')}</small>}<Strip v={v} open={(i) => setPic({ v: v.id, i })} /></span>{edit && data.drive && (v.photos?.length ?? 0) < MAX_PHOTOS && <button className="iconb" aria-label={`Add photos to the visit of ${longDay(v.date)}`} title="Add photos" onClick={() => setAdd(v.id)}><Icon n="image" s={17} /></button>}{edit && <button className="iconb" aria-label={`Delete the visit of ${longDay(v.date)}`} title="Delete" onClick={() => confirm(`Delete the visit of ${longDay(v.date)}? ${v.photos?.length ? 'Its photos go to the trash of Google Drive. ' : ''}The next dates of the tasks do not change.`) && api(`care/${v.id}/visit`, 'DELETE').then(again, (e) => setErr(e.message))}><Icon n="trash" s={16} /></button>}</li>)}</ul> : <p className="soft">No visit recorded yet.</p>}</>}</div></div>}
    {edit && tasks.length > 0 && <button className="primary bigb onlyphone" onClick={() => setOpen('visit')}><Icon n="plus" s={17} />Record a visit</button>}
    {data && pic && (() => { const v = data.visits.find((x) => x.id === pic.v); return v && <Viewer v={v} start={pic.i} edit={edit} changed={reload} close={() => setPic(null)} />; })()}
    {data && add > 0 && (() => { const v = data.visits.find((x) => x.id === add); return v && <AddPhotos v={v} done={() => { setAdd(0); reload(); }} />; })()}
    {open === 'visit' ? <VisitForm s={s} tasks={tasks} drive={data?.drive ?? false} done={() => { setOpen(null); again(); }} /> : open && <TaskForm s={s} t={open === 'new' ? null : open} done={() => { setOpen(null); again(); }} />}</>;
}
