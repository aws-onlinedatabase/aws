import { Fragment, useEffect, useMemo, useState } from 'react';
import { pickGauge, type Daily } from '../shared/analysis.ts';
import { modelOf } from '../shared/instruments.ts';
import { battText, FILL, firstMonth, FORM, LOW_SIGNAL, openIn, report, shortDay, startOf, tiltText, weatherMonth, pagesOf, type Form, type Report } from '../shared/monthly.ts';
import { lastDay, monthName, moveMonth } from '../shared/month.ts';
import { api, mayEdit, today, useApi, type Row } from './api.ts';
import { MonthBar } from './calendar.tsx';
import type { Care } from './care.tsx';
import { Icon } from './icons.tsx';
import { weatherPicture, type Shot } from './sheet.ts';
import { check, dayOf, type Problem } from './station.ts';
import { photoUrl } from './photos.tsx';
import { ON_PAGE } from '../shared/photos.ts';
import { ReportShell, type Section } from './report-ui.tsx';
import { Err, Modal, RecordEditor } from './ui.tsx';
import iso from './letterhead/iso.jpg';
import bagong from './letterhead/bagong-pilipinas.png';
import denr from './letterhead/denr.png';

const Fill = ({ t }: { t: string }) => <>{t.split(/(\[TO FILL IN\])/).map((x, i) => (x === FILL ? <mark key={i}>{x}</mark> : x))}</>;
const Say = ({ t }: { t: string }) => { const m = /^(.*?[.!?])(\s+|$)/s.exec(t); return <p className="msay"><b><Fill t={m ? m[1] : t} /></b>{m && <> <Fill t={t.slice(m[0].length)} /></>}</p>; };

/** The pages as they will be in Word. Drawn at the size of A4 and made smaller to fit the screen. */
function Pages({ r, shot, on }: { r: Report; shot: Shot | null; on: Set<string> }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null), [z, setZ] = useState(1), f = r.form;
  useEffect(() => { if (!box) return; const o = new ResizeObserver(([e]) => setZ(Math.min(1, e.contentRect.width / 794))); o.observe(box); return () => o.disconnect(); }, [box]);
  const list = pagesOf(on, r.photos.length), page = (id: string, body: React.ReactNode) => { const n = list.indexOf(id) + 1; return n > 0 && <section className="mpage" aria-label={`Page ${n}`}><header><img src={denr} alt="" /><div><b>DEPARTMENT OF ENVIRONMENT AND NATURAL RESOURCES</b><span>KAGAWARAN NG KAPALIGIRAN AT LIKAS NA YAMAN</span></div><img src={bagong} alt="" /></header>{body}<footer><span>Page {n} of {list.length}</span><div>{f.address}<br />{f.email}</div><img src={iso} alt="" /></footer></section>; };
  const sign = (l: string, n: string, role: string) => <div>{l}<b>{n || '\u00a0'}</b>{role || (n ? '' : 'Name and position')}</div>, low = (v: number | null) => v != null && v < LOW_SIGNAL;
  return <div ref={setBox} className="mwrap"><div style={{ zoom: z }}>
    {page('memo', <div className="memo"><b>MEMORANDUM</b><dl><dt>FOR</dt><dd><b>{f.to || <mark>{FILL}</mark>}</b><br />{f.toPlace}</dd><dt>FROM</dt><dd><b>{f.from || <mark>{FILL}</mark>}</b><br /><span className="lines">{f.fromPlace}</span></dd><dt>SUBJECT</dt><dd><b>{r.subject}</b></dd><dt>DATE</dt><dd>{r.date}</dd></dl>{r.memo.map((x, i) => <p key={i}><Fill t={x} /></p>)}<p className="msig"><b>{f.signer || <mark>{FILL}</mark>}</b></p></div>)}
    {page('report', <><h3>Monthly AWS Maintenance Report, {monthName(r.month)}</h3><p className="msoft">{[r.area, r.place].filter(Boolean).join('. ')}</p><Say t={r.say} />
      {on.has('care') && <div className="mtwo"><div><h4>{r.days ? `Done on ${r.days}` : 'What was done'}</h4>{r.done.length ? <ul>{r.done.map((x) => <li key={x}>{x}</li>)}</ul> : <p><mark>{FILL}</mark></p>}{r.people && <p className="msoft">By: {r.people}</p>}{r.notes && <p className="msoft">Remarks: {r.notes}</p>}</div>
        <div><h4>Condition on each visit</h4>{r.checks.length ? <table><thead><tr><th />{r.checks.map((c) => <th key={c.day}>{shortDay(c.day)}</th>)}</tr></thead><tbody><tr><td>Battery</td>{r.checks.map((c) => <td key={c.day}>{battText(c.batt)}</td>)}</tr><tr><td>Tilt</td>{r.checks.map((c) => <td key={c.day}>{tiltText(c.tilt)}</td>)}</tr><tr><td>Signal</td>{r.checks.map((c) => <td key={c.day} className={low(c.signal) ? 'mwarn' : ''}>{battText(c.signal)}</td>)}</tr></tbody></table> : <p className="msoft">No visit recorded yet.</p>}</div></div>}
      {on.has('tools') && r.tools.length > 0 && <><h4>Instruments</h4><table><thead><tr><th style={{ width: '32%' }}>Instrument</th><th>What it does</th><th style={{ width: '19%' }}>Status</th></tr></thead><tbody>{r.tools.map((t, i) => <tr key={i}><td><b>{t.name}</b></td><td>{t.what}</td><td className={t.ok ? 'mok' : 'mwarn'}>{t.status}</td></tr>)}</tbody></table></>}
      {on.has('weather') && <><h4>Weather in {monthName(r.weather)}</h4>{shot ? <img className="mshot" src={shot.url} alt={`Rain and temperature in ${monthName(r.weather)}`} /> : <p className="msoft">The station has no readings in this month.</p>}</>}
      <div className="msigns">{sign('Prepared by', f.by, f.byRole)}{sign('Reviewed by', f.reviewed, f.reviewedRole)}{sign('Noted by', f.noted, f.notedRole)}</div></>)}
    {list.filter((x) => x.startsWith('photos')).map((id, k) => <Fragment key={id}>{page(id, <><h3>Photo documentation</h3><p className="msoft">Monthly inspection and maintenance{r.days && `, ${r.days}, ${r.month.slice(0, 4)}`}</p><div className="mphotos">{r.photos.length ? r.photos.slice(k * ON_PAGE, (k + 1) * ON_PAGE).map((x, i) => <div key={x.uid}><span><img src={photoUrl(x)} alt="" /></span>Photo {k * ON_PAGE + i + 1}. {x.caption}</div>) : [1, 2, 3, 4, 5, 6].map((n) => <div key={n}><span>Paste a photo here in Word</span>Photo {n}.</div>)}</div></>)}</Fragment>)}</div></div>;
}

function TextForm({ r, save, close }: { r: Report; save: (memo: string, say: string) => Promise<void>; close: () => void }) {
  const [a, setA] = useState(r.memo.join('\n\n')), [b, setB] = useState(r.say), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), auto = r.auto.memo.replace(/\n/g, '\n\n'), own = (x: string, y: string) => (x.trim() === y.trim() ? '' : x.trim());
  return <Modal title="Edit the text" close={close}><form className="cform" onSubmit={(e) => { e.preventDefault(); setBusy(true); save(own(a, auto), own(b, r.auto.say)).catch((x) => { setErr(x.message); setBusy(false); }); }}>
    <label>Memorandum<textarea rows={10} maxLength={3000} value={a} onChange={(e) => setA(e.target.value)} /></label><label>Summary on page 2<textarea rows={4} maxLength={900} value={b} onChange={(e) => setB(e.target.value)} /></label><p className="soft">Saved for this month only.</p><Err e={err} />
    <div className="row"><button type="button" onClick={() => { setA(auto); setB(r.auto.say); }}>Use automatic text</button><button className="primary" disabled={busy}>Save</button></div></form></Modal>;
}
const FIELDS: [string, [keyof Form, string][]][] = [['Memorandum', [['to', 'For'], ['toPlace', 'Place'], ['from', 'From, position'], ['signer', 'Name of the signatory'], ['fromPlace', 'Office and place under From']]], ['Signatures', [['by', 'Prepared by'], ['byRole', 'Position'], ['reviewed', 'Reviewed by'], ['reviewedRole', 'Position'], ['noted', 'Noted by'], ['notedRole', 'Position']]], ['Bottom of each page', [['address', 'Office address'], ['email', 'Office email']]]];
function SetUp({ form, save, close }: { form: Form; save: (f: Form) => Promise<void>; close: () => void }) {
  const [v, set] = useState(form), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return <Modal title="Names and office" close={close}><form className="cform" onSubmit={(e) => { e.preventDefault(); setBusy(true); save(v).catch((x) => { setErr(x.message); setBusy(false); }); }}><p className="soft">Kept for every monthly report of this station. Change only what is new.</p>
    {FIELDS.map(([t, list]) => <fieldset key={t}><legend>{t}</legend><div className="pairf">{list.map(([k, l]) => <label key={k} className={k === 'fromPlace' ? 'whole' : ''}>{l}{k === 'fromPlace' ? <textarea rows={2} maxLength={160} value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} /> : <input maxLength={100} value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} />}</label>)}</div></fieldset>)}
    <Err e={err} /><div className="row"><span /><button className="primary" disabled={busy}>Save</button></div></form></Modal>;
}

const PARTS = ['memo', 'care', 'tools', 'weather', 'photos'];
export function MonthlyPage({ s }: { s: Row }) {
  const st = `station=${s.id}`, edit = mayEdit('report-texts'), [pick, setPick] = useState(''), care = useApi<Care>(`care?${st}`), visits = care.data?.visits, m = pick || (visits ? firstMonth(visits, today()) : ''), wm = m && weatherMonth(m);
  const days = useApi<Daily[]>(m && visits ? `stations/${s.id}/daily?from=${startOf(visits, m)}&to=${lastDay(m)}` : null), al = useApi<Row[]>('alerts'), inst = useApi<Row[]>(`instruments?${st}`), own = useApi<Row[]>(m ? `report-texts?${st}&period=${m}` : null), form = useApi<Row[]>(`report-texts?${st}&period=all&section=monthly_form`);
  const [open, setOpen] = useState<'' | 'text' | 'form' | 'tools'>(''), [on, setOn] = useState(new Set(PARTS)), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [shot, setShot] = useState<{ of: unknown; v: Shot | null } | null>(null);
  const gauge = useMemo(() => pickGauge(days.data?.filter((d) => d.day.startsWith(wm)) ?? []), [days.data, wm]);
  const r = useMemo(() => {
    if (!m || !visits || !days.data || !al.data || !inst.data || !own.data || !form.data) return null;
    const mine = al.data.filter((a) => a.station_id === s.id), times = mine.map((a) => ({ ...a, title: a.title as string, opened: dayOf(a.opened_at), resolved: a.resolved_at ? dayOf(a.resolved_at) : null })), now = openIn(times, m, today()) as unknown as Problem[], text = (k: string) => own.data!.find((t) => t.section === k)?.body as string | undefined;
    return report({ month: m, area: s.protected_area || s.name, place: s.location || '', days: days.data, gauge, visits, today: today(), form: { ...FORM, address: s.office || '', ...JSON.parse(form.data[0]?.body ?? '{}') }, say: text('monthly_say'), memo: text('monthly_memo'),
      tools: inst.data.map((x) => { const p = check(x.name, now).problem, status = p ? p.title.replace(/^.*: (.)/, (_, c: string) => c.toUpperCase()) : x.status || 'Operational'; return { name: x.name, what: x.purpose || modelOf(x.name)?.purpose || '', status, ok: !p && /^operational$/i.test(status) }; }), troubles: times });
  }, [m, visits, days.data, al.data, inst.data, own.data, form.data, gauge, s]);
  useEffect(() => { if (!days.data) return; let live = true; const of = days.data; weatherPicture(of, wm, gauge, today()).then((v) => live && setShot({ of, v }), (e) => live && setErr(e.message)); return () => { live = false; }; }, [days.data, wm, gauge]);
  const ready = r && shot && shot.of === days.data, put = (period: string, section: string, body: string) => api('report-texts', 'PUT', { station: s.id, period, section, body }), error = [care, days, al, inst, own, form].map((q) => q.error).find(Boolean) ?? err;
  const word = async () => { setBusy(true); setErr(null); try { const { monthlyDocx } = await import('./monthly-docx.ts'), b = await monthlyDocx(r!, shot!.v, on), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${s.name} ${monthName(m)} AWS maintenance report.docx`.replace(/[\\/:*?"<>|]/g, ' '); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); } catch (e: any) { setErr(`The Word file could not be created: ${e.message}`); } setBusy(false); };
  const ed = (x: typeof open) => (edit ? { edit: () => setOpen(x) } : {}), off = r?.tools.filter((t) => !t.ok).length ?? 0, f = r?.form, signed = f ? [f.by, f.reviewed, f.noted].filter(Boolean).length : 0;
  const sections: Section[] = r && f ? [
    { id: 'memo', label: 'Memorandum', lines: [{ id: 'names', label: 'From and signatory', note: f.from && f.signer ? f.signer : 'Names missing', todo: !f.from || !f.signer, ...ed('form') }, { id: 'text', label: 'Text', note: own.data?.some((t) => t.section === 'monthly_memo') ? 'Edited' : 'Automatic', todo: r.memo.some((x) => x.includes(FILL)), ...ed('text') }] },
    { id: 'care', label: 'Station maintenance', lines: [{ id: 'visit', label: 'Visit', note: r.days || `None in ${monthName(m).split(' ')[0]}`, todo: !r.days, ...(mayEdit('care') ? { edit: () => { location.hash = '#/care'; } } : {}) }, { id: 'signs', label: 'Signatures', note: signed === 3 ? '3 names' : `${3 - signed} missing`, todo: signed < 3, ...ed('form') }] },
    { id: 'tools', label: 'Instruments', lines: [{ id: 'tools', label: 'Status', note: !r.tools.length ? 'None listed' : off ? `${off} of ${r.tools.length} need attention` : `All ${r.tools.length} operational`, todo: !r.tools.length, ...(mayEdit('instruments') ? { edit: () => setOpen('tools') } : {}) }] },
    { id: 'weather', label: 'Weather', lines: [{ id: 'weather', label: 'Month', note: shot?.v === null ? `${monthName(wm)}, no readings` : monthName(wm) }] },
    { id: 'photos', label: 'Photo documentation', lines: [{ id: 'photos', label: 'Photos', ...(r.photos.length || (care.data?.drive && r.days) ? { note: r.photos.length ? String(r.photos.length) : 'None yet', todo: !r.photos.length, ...(mayEdit('care') ? { edit: () => { location.hash = '#/care'; } } : {}) } : { note: 'Paste them in Word' }) }] }] : [];
  const pages = pagesOf(on, r?.photos.length).length, left = sections.filter((x) => on.has(x.id)).flatMap((x) => x.lines).filter((l) => l.todo).length;
  return <><ReportShell at="monthly" title="Monthly report" about={!ready ? 'Station maintenance, with the weather of the month before.' : left ? `${left} ${left === 1 ? 'detail' : 'details'} left to fill in.` : 'Ready to download.'} s={s} period={m ? <MonthBar m={m} set={(n) => setPick(moveMonth(m, n))} /> : null} busy={busy} word={ready && on.size ? word : null} under={<Err e={error} />} empty={ready ? undefined : error ? <></> : <p className="soft">Loading…</p>}
    sections={sections} on={on} setOn={setOn} label={m && monthName(m)} badge={`${pages} ${pages === 1 ? 'page' : 'pages'}`}><div className="desk">{ready && on.size ? <Pages r={r} shot={shot.v} on={on} /> : <p className="soft">Select at least one part.</p>}</div></ReportShell>
    {open === 'tools' && <Modal title="Monitoring instruments" close={() => { setOpen(''); inst.reload(); }}><RecordEditor kind="instruments" station={s.id} onChange={inst.reload} /></Modal>}
    {r && open === 'text' && <TextForm r={r} close={() => setOpen('')} save={async (a, b) => { await put(m, 'monthly_memo', a); await put(m, 'monthly_say', b); own.reload(); setOpen(''); }} />}
    {r && open === 'form' && <SetUp form={r.form} close={() => setOpen('')} save={async (f) => { await put('all', 'monthly_form', JSON.stringify(f)); form.reload(); setOpen(''); }} />}</>;
}
