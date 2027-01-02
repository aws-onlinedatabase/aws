import { useEffect, useState } from 'react';
import { api, longDay, mayEdit, openSettings, session, today, useApi, type Row } from './api.ts';
import { Loading } from './loading.tsx';
import { Icon, type IconName } from './icons.tsx';
import { AddPhotos, PhotoPick, usePhotos, Viewer } from './photos.tsx';
import { Err, Modal } from './ui.tsx';
import { Detail, Lines, Months, Quarter } from './history.tsx';
import { addMonths, clock, dayName, dueIn, EVERY, hasRung, isLeft, nextRing, ringText, USUAL, WEEK, type Remind, type Task, type Visit } from '../shared/care.ts';

export interface Care { tasks: Task[]; visits: Visit[]; /** Google Drive is connected, so photos can be added */ drive: boolean; remind: Remind }
const iconOf = (n: string): IconName => (/gauge|rain|funnel/i.test(n) ? 'drop' : /solar|sun/i.test(n) ? 'sun' : /level|tilt/i.test(n) ? 'gauge' : /cable|logger|box|mast/i.test(n) ? 'logger' : /plant|grass|soil/i.test(n) ? 'soil' : /batter/i.test(n) ? 'batt' : 'check');
const monthOf = (d: string, year = false) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(Date.parse(`${d.slice(0, 7)}-01`));
const and = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
/** How many things are left this month, for the menu, from the first alarm of the month. The page Maintenance tells when its list changed. */
export function useDue(s: Row | undefined) {
  const { data, reload } = useApi<Care>(s ? `care?station=${s.id}` : null);
  useEffect(() => { addEventListener('care', reload); return () => removeEventListener('care', reload); }, [reload]);
  return data && hasRung(data.remind, today()) ? data.tasks.filter((t) => isLeft(t, today())).length : 0;
}

function TaskForm({ s, t, done }: { s: Row; t: Task | null; done: () => void }) {
  const first = `${today().slice(0, 7)}-01`, [v, set] = useState({ name: t?.name ?? '', months: t?.months ?? 1, next_on: t?.next_on ?? first }), [err, setErr] = useState<string | null>(null);
  const run = (f: Promise<unknown>) => f.then(done, (e) => setErr(e.message));
  return <Modal title={t ? 'Change the task' : 'Add a task'} close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); run(api(t ? `care/${t.id}` : 'care', t ? 'PUT' : 'POST', { ...v, station: s.id })); }}>
    <label>What to do<input required maxLength={120} value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} /></label>
    <label>How often<select value={v.months} onChange={(e) => set({ ...v, months: +e.target.value })}>{EVERY.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
    {v.months > 1 && <label>Next time<select value={v.next_on < first ? first.slice(0, 7) : v.next_on.slice(0, 7)} onChange={(e) => set({ ...v, next_on: `${e.target.value}-01` })}>{Array.from({ length: 13 }, (_, i) => addMonths(first, i)).map((m) => <option key={m} value={m.slice(0, 7)}>{monthOf(m, true)}</option>)}</select></label>}<Err e={err} />
    <div className="row">{t ? <button type="button" onClick={() => confirm(`Remove "${t.name}" from the list? The visits already recorded stay.`) && run(api(`care/${t.id}`, 'DELETE'))}>Remove</button> : <span />}<button className="primary">Save</button></div></form></Modal>;
}
function VisitForm({ s, tasks, drive, done }: { s: Row; tasks: Task[]; drive: boolean; done: () => void }) {
  const [date, setDate] = useState(today()), [on, setOn] = useState(new Set(tasks.filter((t) => isLeft(t, today())).map((t) => t.id))), [other, setOther] = useState(''), [note, setNote] = useState(''), [people, setPeople] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), pics = usePhotos(), [saved, setSaved] = useState(0);
  const flip = (id: number) => { const x = new Set(on); if (!x.delete(id)) x.add(id); setOn(x); };
  // The visit is saved first. When a photo fails, only the photos are sent again.
  const save = async () => { setBusy(true); setErr(null); let id = saved; try { if (!id) { id = (await api('care/visit', 'POST', { station: s.id, date, tasks: [...on], other, note, people, t_from: from, t_to: to })).id; setSaved(id); } await pics.send(id); done(); } catch (x: any) { setErr(id ? `The visit is saved, but not all photos were sent. ${x.message}` : x.message); setBusy(false); } };
  if (saved && !busy) return <Modal title="Photos not sent" close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); save(); }}><PhotoPick p={pics} busy={busy} fail={setErr} /><Err e={err} /><p className="soft">You can also close this and add them later: open the visit in the list.</p><div className="row"><span /><button className="primary">Send again</button></div></form></Modal>;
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
  const [err, setErr] = useState<string | null>(null);
  return <section className="startc"><h2 className="sh2">Usual care of a weather station</h2><ul className="tasks">{USUAL.map((t) => <li key={t.name}><Icon n={iconOf(t.name)} s={20} /><span><b>{t.name}</b><small>{EVERY.find(([n]) => n === t.months)![1]}</small></span></li>)}</ul>
    <div className="tools"><button className="primary" onClick={() => api('care/usual', 'POST', { station: s.id, next_on: `${today().slice(0, 7)}-01` }).then(reload, (x) => setErr(x.message))}>Use this list</button></div><p className="soft">You can change each task and how often it is done.</p><Err e={err} /></section>;
}
const timeNow = () => new Date(Date.now() + 288e5).toISOString().slice(11, 16);
/** Works like an alarm clock. */
function RemindForm({ s, r, visited, done }: { s: Row; r: Remind; visited: boolean; done: () => void }) {
  const [v, set] = useState(r), [err, setErr] = useState<string | null>(null), none = v.repeat === 'week' && !v.days.length, at = v.time && !none ? nextRing(v, today(), timeNow(), visited) : null;
  const flip = (d: number) => set({ ...v, days: v.days.includes(d) ? v.days.filter((x) => x !== d) : [...v.days, d] });
  return <Modal title="Maintenance reminder" close={done}><form className="cform" onSubmit={(e) => { e.preventDefault(); api('care/remind', 'PUT', { ...v, station: s.id }).then(done, (x) => setErr(x.message)); }}>
    <div className="aclock"><input type="time" required aria-label="Time" value={v.time} onChange={(e) => set({ ...v, time: e.target.value })} /><input className="sw" type="checkbox" aria-label="Reminder on" checked={v.on} onChange={(e) => set({ ...v, on: e.target.checked })} /></div>
    <div className="arep" inert={!v.on}><div className="seg" role="group" aria-label="Repeat">{([['day', 'Every day'], ['week', 'Every week'], ['month', 'Every month']] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={v.repeat === k} onClick={() => set({ ...v, repeat: k })}>{l}</button>)}</div>
      {v.repeat === 'week' && <div className="adays" role="group" aria-label="Days of the week">{WEEK.map((n, d) => <button type="button" key={n} title={n} aria-label={n} aria-pressed={v.days.includes(d)} onClick={() => flip(d)}>{n[0]}</button>)}</div>}
      {v.repeat === 'month' && <select aria-label="Day of the month" value={v.day} onChange={(e) => set({ ...v, day: +e.target.value })}>{[...Array.from({ length: 28 }, (_, i) => i + 1), 31].map((d) => <option key={d} value={d}>{dayName(d)} of the month</option>)}</select>}</div>
    <p className="anext" role="status">{!v.on ? 'The reminder is off.' : none ? 'Choose at least one day.' : <><b>{ringText(v)}{v.time && ` at ${clock(v.time)}`}.</b>{at && ` Next: ${WEEK[new Date(at).getUTCDay()]}, ${longDay(at)}.`}<br />It stops for the month once a visit is recorded.</>}</p><Err e={err} />
    <div className="row"><span /><button className="primary" disabled={v.on && none}>Save</button></div></form></Modal>;
}
export function CarePage({ s, reload: all }: { s: Row; reload: () => void }) {
  const { data, error, reload } = useApi<Care>(`care?station=${s.id}`), edit = mayEdit('care'), now = today(), [open, setOpen] = useState<Task | 'new' | 'visit' | 'remind' | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(0), [pic, setPic] = useState<{ v: number; i: number } | null>(null), [add, setAdd] = useState(0), [see, setSee] = useState(0), [q, setQ] = useState(() => ({ y: +now.slice(0, 4), q: Math.ceil(+now.slice(5, 7) / 3) }));
  const again = () => { reload(); all(); dispatchEvent(new Event('care')); }, tasks = data?.tasks ?? [], visits = data?.visits ?? [], left = tasks.filter((t) => isLeft(t, now)), bring = [...new Set(left.map((t) => USUAL.find((u) => u.name === t.name)?.bring).filter((x): x is string => !!x))];
  const tick = (t: Task) => { if (!confirm(`${t.name}: done today?`)) return; setBusy(t.id); setErr(null); api('care/visit', 'POST', { station: s.id, date: now, tasks: [t.id], quick: true }).then(again, (e) => setErr(e.message)).finally(() => setBusy(0)); };
  const drop = (v: Visit) => confirm(`Delete the visit of ${longDay(v.date)}? ${v.photos?.length ? 'Its photos go to the trash of Google Drive. ' : ''}The tasks stay as they are.`) && api(`care/${v.id}/visit`, 'DELETE').then(() => { setSee(0); again(); }, (e) => { setSee(0); setErr(e.message); });
  const ends = s.subscription_ends as string | null, plan = ends ? dueIn({ next_on: ends }, now) : 99, been = visits.find((v) => v.date.slice(0, 7) === now.slice(0, 7)), month = monthOf(now), by = (id: number) => visits.find((v) => v.id === id);
  const from = `${q.y}-${String(q.q * 3 - 2).padStart(2, '0')}-01`, months = [0, 1, 2].map((i) => addMonths(from, i).slice(0, 7)), mine = visits.filter((v) => months.includes(v.date.slice(0, 7)));
  return <><div className="head"><div><h1>Maintenance</h1><p className="soft">{s.protected_area || s.name}</p></div>{edit && data && <div className="tools hidephone"><button className="primary" onClick={() => setOpen('visit')}><Icon n="plus" s={17} />Record a visit</button></div>}</div>
    <Err e={error ?? err} />{!data && !error && <Loading as="care" />}
    {data && !tasks.length && (edit ? <Start s={s} reload={again} /> : <section className="empty"><Icon n="shield" s={44} w={1.2} /><h2>No care list yet</h2><p className="soft">The team of this protected area has not set one.</p></section>)}
    {data && tasks.length > 0 && <section className={`tcard mstate${been && !left.length ? '' : ' wait'}`}><Icon n={been && !left.length ? 'check' : 'clock'} s={20} /><p><b>{!been ? `No maintenance yet for ${month}.` : left.length ? `${left.length} ${left.length === 1 ? 'task is' : 'tasks are'} left for ${month}.` : `Maintenance for ${month} is done.`}</b> {been && `Visited on ${longDay(been.date).replace(/, \d+$/, '')}.`}{left.length > 0 && bring.length > 0 && ` Bring ${and(bring)}.`}{ends && plan <= 60 && ` Renew the ZENTRA plan: it ${plan < 0 ? 'ended' : 'ends'} on ${longDay(ends)}.`}</p>
      {edit ? <button className="tlink" title="Change the reminder" onClick={() => setOpen('remind')}><Icon n="bell" s={15} />{data.remind.on ? `${ringText(data.remind, true)}, ${clock(data.remind.time)}` : 'Reminder is off'}</button> : null}</section>}
    {data && (tasks.length > 0 || visits.length > 0) && <><div className="mxtop"><h2 className="sh2">Tasks</h2><Quarter now={now} first={visits.at(-1)?.date ?? now} v={q} set={setQ} />{edit && tasks.length > 0 && <button className="tlink" onClick={() => setOpen('new')}>Add a task</button>}</div>
      {tasks.length > 0 && <Months tasks={tasks} visits={visits} months={months} now={now} icon={iconOf} busy={busy} change={edit ? setOpen : undefined} tick={edit ? tick : undefined} />}
      <div className="legend sl"><h2 className="sh2">Visits</h2>{!data.drive && session.me?.role === 'admin' ? <button className="tlink" onClick={() => openSettings('drive')}>Set up photos</button> : mine.length > 0 && <span className="soft">{mine.length} {mine.length === 1 ? 'visit' : 'visits'}</span>}</div>
      {mine.length ? <Lines visits={mine} see={setSee} pic={(v, i) => setPic({ v, i })} /> : <p className="soft nov">No visit in this quarter.{visits[0] && <> <button className="tlink" onClick={() => setQ({ y: +visits[0].date.slice(0, 4), q: Math.ceil(+visits[0].date.slice(5, 7) / 3) })}>See the last one, {longDay(visits[0].date)}</button></>}</p>}</>}
    {edit && tasks.length > 0 && <button className="primary bigb onlyphone" onClick={() => setOpen('visit')}><Icon n="plus" s={17} />Record a visit</button>}
    {pic && by(pic.v) ? <Viewer v={by(pic.v)!} start={pic.i} edit={edit} changed={reload} close={() => setPic(null)} /> : add > 0 && by(add) ? <AddPhotos v={by(add)!} done={() => { setAdd(0); reload(); }} /> : see > 0 && by(see) && <Detail v={by(see)!} close={() => setSee(0)} pic={(i) => setPic({ v: see, i })} add={edit && data?.drive ? () => setAdd(see) : undefined} drop={edit ? () => drop(by(see)!) : undefined} />}
    {open === 'visit' ? <VisitForm s={s} tasks={tasks} drive={data?.drive ?? false} done={() => { setOpen(null); again(); }} /> : open === 'remind' ? <RemindForm s={s} r={data!.remind} visited={!!been} done={() => { setOpen(null); again(); }} /> : open && <TaskForm s={s} t={open === 'new' ? null : open} done={() => { setOpen(null); again(); }} />}</>;
}
