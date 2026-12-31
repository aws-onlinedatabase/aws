import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dropBadSolar, periodRange } from '../shared/analysis.ts';
import { api, longDay, manila, mayEdit, openSettings, session, today, useApi, type Row } from './api.ts';
import { toDataUrl } from './charts.tsx';
import { Icon } from './icons.tsx';
import { build } from './content.ts';
import { cover, FILL, parts, PERMANENT, type Block, type Item } from './report.ts';
import { DraftBox } from './ai.tsx';
import { dueDay, finished, isQuarter, quarterOf, type ReportState } from '../shared/quarter.ts';
import { dueIn } from '../shared/care.ts';
import { daysLeft } from './all-areas.tsx';
import { loadReport, type Loaded } from './report-load.ts';
import { AI_PARTS, reportFacts } from '../shared/report-facts.ts';
import { Kinds } from './monthly.tsx';
import { usePeriod } from './period.tsx';
import { Err, Modal, RECORD_TITLES, RecordEditor, type RecordKind } from './ui.tsx';

const Fill = ({ t }: { t: string }) => <>{t.split(/(\[TO FILL IN\])/).map((x, i) => (x === FILL ? <mark key={i}>{x}</mark> : x))}</>;
/** Graphs are drawn only when they come near the visible area. */
function Figure({ b }: { b: Extract<Block, { k: 'chart' }> }) {
  const el = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), url = useMemo(() => (near ? toDataUrl(b.make, b.w, b.h) : null), [near, b]);
  useEffect(() => { const o = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && (setNear(true), o.disconnect()), { root: el.current!.closest('.desk'), rootMargin: '800px' }); o.observe(el.current!); return () => o.disconnect(); }, []);
  return <div ref={el} className="fig" style={{ aspectRatio: `${b.w} / ${b.h}` }}>{url && <img src={url} alt={b.title} />}</div>;
}
function Draw({ b }: { b: Block }) {
  switch (b.k) {
    case 'h1': return <h2>{b.t}</h2>;
    case 'h2': return <h3>{b.t}</h3>;
    case 'center': return <p className="mid" style={{ fontSize: `${b.pt}pt`, fontWeight: b.bold ? 700 : 400 }}><Fill t={b.t} /></p>;
    case 'cap': return <p className="cap">{b.t}</p>;
    case 'p': return <>{b.t.split('\n').filter((x) => x.trim()).map((x, i) => <p key={i}><Fill t={x} /></p>)}</>;
    case 'table': { const sum = b.w.reduce((a, x) => a + x, 0); return <table style={{ fontSize: `${b.pt ?? 10}pt` }}><colgroup>{b.w.map((x, i) => <col key={i} style={{ width: `${(x / sum) * 100}%` }} />)}</colgroup><thead><tr>{b.head.map((x, i) => <th key={i}>{x}</th>)}</tr></thead><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}><Fill t={x || '\u00a0'} /></td>)}</tr>)}</tbody></table>; }
    case 'chart': return <Figure b={b} />;
    case 'image': return <div className="fig"><img src={b.url} alt={b.title} /></div>;
  }
}
function TextEdit({ value, auto, permanent, save, ai }: { value: string; auto: string; permanent: boolean; save: (v: string) => Promise<void>; /** the button of the AI, for the parts it may draft */ ai?: ReactNode }) {
  const [v, set] = useState(value), [err, setErr] = useState<string | null>(null);
  const go = (x: string) => save(x).catch((e) => setErr(`Not saved: ${e.message}`));
  return <><p className="soft">{permanent ? 'This text is kept for every report of this protected area.' : 'This text is saved for this report period only.'}</p><textarea autoFocus rows={ai ? 9 : 14} value={v} onChange={(e) => set(e.target.value)} aria-label="Text" /><Err e={err} />{ai}
    <div className="row"><button onClick={() => set(auto)} disabled={v === auto}>Use automatic text</button><button className="primary" onClick={() => go(v.trim() === auto.trim() ? '' : v)}>Save</button></div></>;
}
async function shrink(f: File): Promise<string> {
  const b = await createImageBitmap(f), k = Math.min(1, 1500 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
  return JSON.stringify({ url: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
}
function MapEdit({ has, save }: { has: boolean; save: (v: string) => Promise<void> }) {
  const [err, setErr] = useState<string | null>(null);
  return <><p>Choose a JPG or PNG image of the map. It is kept for every report of this protected area.</p><input type="file" accept="image/png,image/jpeg" aria-label="Map image" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { await save(await shrink(f)); } catch (x: any) { setErr(`The image could not be saved: ${x.message}`); } }} /><Err e={err} />{has && <p><button onClick={() => save('').catch((x) => setErr(x.message))}>Remove image</button></p>}</>;
}

const ALL = ['I', 'II', 'III', 'IV', 'V'];
export function ReportPage({ s, stations, start, all }: { s: Row; stations: Row[]; /** the quarter to open */ start: string; /** the way to the reports of all areas */ all: boolean }) {
  const f = usePeriod(s, start), period = f.key, r = f.ok ? periodRange(period) : null;
  const [data, setData] = useState<Loaded | null>(null), [n, bump] = useState(0), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [on, setOn] = useState(new Set(ALL)), [open, setOpen] = useState(''), [edit, setEdit] = useState<Item | null>(null);
  useEffect(() => { let live = true; setErr(null); if (!r) return;
    loadReport(s, stations, period).then((x) => live && setData(x), (e) => live && setErr(e.message)); return () => { live = false; }; }, [JSON.stringify(s), period, n]); // not on every refresh of the overview
  const ready = data?.period === period && data.input.daily.length > 0 ? data : null;
  const c = useMemo(() => (ready ? build(ready.input) : null), [ready]);
  const ps = useMemo(() => (ready && c ? parts(ready.input, c, ready.saved, on, ready.ai.drafts) : []), [ready, c, on]), shown = ps.filter((p) => on.has(p.id));
  const save = (id: string, approve?: boolean) => async (body: string) => { await api('report-texts', 'PUT', { station: s.id, period: PERMANENT.includes(id) ? 'all' : period, section: id, body, approve }); setEdit(null); bump((x) => x + 1); };
  /** The numbers of this report for the AI, without any names. */
  const facts = (id: string) => { const i = ready!.input; return reportFacts(id, { label: c!.label, covered: c!.covered, from: i.daily[0].day, to: i.daily.at(-1)!.day, texts: c!.texts, monthly: c!.monthlyTable, ranges: c!.ranges, events: i.events as any, daily: dropBadSolar(i.daily), gauge: c!.gauge, hide: { station: [s.name, s.id], area: [s.protected_area], other: [s.office, s.location] } }); };
  const todo = shown.reduce((a, p) => a + p.items.filter((x) => !x.ok).length, 0);
  const qr = isQuarter(period), editable = mayEdit('report-texts'), st = useApi<ReportState>(qr ? `report-state?station=${s.id}&period=${period}` : null), all5 = ps.reduce((a, p) => a + p.items.filter((x) => !x.ok).length, 0);
  const submit = (yes: boolean) => (yes || confirm('Mark this report as not submitted?')) && api('report-state', 'PUT', { station: s.id, period, submitted: yes }).then(st.reload, (e) => setErr(e.message));
  const due = qr ? dueDay(period, session.site.due) : '', left = due ? dueIn({ next_on: due }, today()) : 0, at = (t: number) => manila(t, { month: 'long', day: 'numeric' });
  const word = async () => { setBusy(true); setErr(null); try {
    const { makeDocx } = await import('./docx.ts');
    const b = await makeDocx([...cover(ready!.input, c!), ...shown.flatMap((p): Block[] => [{ k: 'h1', t: p.title.toUpperCase() }, ...p.items.flatMap((x) => x.blocks)])], `${s.protected_area || s.name}, AWS Report, ${c!.label}`);
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${s.name}_AWS-Report_${period}.docx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    if (qr && editable) await api('report-state', 'PUT', { station: s.id, period, downloaded: true, left: all5 }).then(st.reload, () => {});
  } catch (e: any) { setErr(`The Word file could not be created: ${e.message}`); } setBusy(false); };
  const flip = (id: string) => { const x = new Set(on); x.has(id) ? x.delete(id) : x.add(id); setOn(x); };

  const show = (id: string) => document.getElementById(`r-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return <><Kinds at="quarterly" /><div className="head"><div><h1>{f.own ? 'Report for chosen dates' : /Q/.test(period) ? 'Quarterly report' : 'Annual report'}</h1><p className="soft">{s.protected_area || s.name}. DENR Region 1 format.{ready ? (todo ? ` ${todo} ${todo === 1 ? 'detail' : 'details'} left to fill in.` : ' Ready to download.') : ''}</p></div>
      <div className="tools">{f.bar}
        <button className="primary" disabled={!ready || busy || !shown.length} onClick={word}><Icon n="down" s={18} />{busy ? 'Creating…' : 'Download Word'}</button></div></div>
    {f.dates}
    {qr && (st.data || all) && <p className="dueline">{st.data && <><Icon n={finished(st.data) ? 'check' : 'calendar'} s={17} /><span>{st.data.submitted ? `Submitted on ${at(st.data.submitted.at)} by ${st.data.submitted.by}` : <>Due {longDay(due)}{period < quarterOf(today()) && !finished(st.data) && <>, <b className={left < 0 ? 'late' : ''}>{daysLeft(left).toLowerCase()}</b></>}{st.data.downloaded && `. Downloaded on ${at(st.data.downloaded.at)}`}</>}</span>{editable && ready && <button className="tlink" onClick={() => submit(!st.data!.submitted)}>{st.data.submitted ? 'Undo' : 'Mark as submitted'}</button>}</>}{all && <a className="tlink" href="#/areas/reports">Reports of all areas</a>}</p>}
    <Err e={err} />{!r && <p className="soft">Choose both dates.</p>}{r && data?.period !== period && !err && <p className="soft">Loading…</p>}
    {r && data?.period === period && !ready && <section className="empty"><Icon n="file" s={44} w={1.2} /><h2>No data for {r.label}</h2><p className="soft">Choose another period{mayEdit('stations', 'readings') ? <> or <a href="#/database/zentra">import data</a></> : ''}.</p></section>}
    {ready && c && <div className="report"><aside>
      {todo > 0 && <><h2>To fill in</h2><div className="todo">{shown.flatMap((p) => p.items.filter((x) => !x.ok)).map((x) => <button key={x.id} onClick={() => { show(x.id); if (editable && x.edit) setEdit(x); }}><span><b>{x.label}</b><br /><span className="soft">{x.status}</span></span><Icon n="arrow" s={18} /></button>)}</div></>}
      <h2>Parts</h2><p className="soft">Untick a part to leave it out. Open it to see or edit what is inside.</p>
      {ps.map((p) => <div className="part" key={p.id}><div className="row"><label><input type="checkbox" checked={on.has(p.id)} onChange={() => flip(p.id)} />{p.title.replace(/^\d+\. /, '')}</label><button className="text" aria-expanded={open === p.id} aria-label={`${open === p.id ? 'Close' : 'Open'} ${p.title}`} onClick={() => setOpen(open === p.id ? '' : p.id)}>{open === p.id ? 'Close' : 'Open'}</button></div>
        {open === p.id && <ul>{p.items.map((x) => <li key={x.id} className={x.ok ? '' : 'todo-i'}><button className="link" disabled={!on.has(p.id)} onClick={() => show(x.id)}>{x.label}<br /><span className="soft">{x.status}</span></button>{x.edit && editable && <button className="pen" aria-label={`Edit ${x.label}`} title="Edit" onClick={() => setEdit(x)}><Icon n="edit" s={18} /></button>}</li>)}</ul>}</div>)}</aside>
      <div className="desk" tabIndex={0} role="region" aria-label="Report preview">{shown.length ? shown.map((p, i) => <article className="paper" key={p.id}>{i === 0 && cover(ready.input, c).map((b, j) => <Draw key={j} b={b} />)}<Draw b={{ k: 'h1', t: p.title.toUpperCase() }} />{p.items.map((x) => <section id={`r-${x.id}`} key={x.id}>{x.blocks.map((b, j) => <Draw key={j} b={b} />)}</section>)}</article>) : <p className="soft">Select at least one part.</p>}</div></div>}
    {edit && ready && c && <Modal title={edit.edit !== 'text' && edit.edit !== 'map' ? RECORD_TITLES[edit.edit as RecordKind] : edit.label} close={() => setEdit(null)}>
      {edit.edit === 'text' ? (() => { const form = (ai?: ReactNode) => <TextEdit value={ready.saved[edit.id] ?? c.texts[edit.id] ?? ''} auto={c.texts[edit.id] ?? ''} permanent={PERMANENT.includes(edit.id)} save={save(edit.id)} ai={ai} />, d = ready.ai.drafts.find((x) => x.section === edit.id); return Object.hasOwn(AI_PARTS, edit.id) && (ready.ai.ready || d) ? <DraftBox station={s.id} period={period} section={edit.id} data={facts(edit.id)} ready={ready.ai.ready} first={d} approve={save(edit.id, true)} changed={() => bump((x) => x + 1)}>{form}</DraftBox> : form(); })() : edit.edit === 'map' ? <MapEdit has={!!ready.saved.map} save={save('map')} />
        : <>{edit.edit === 'instruments' && <p className="soft">Without its own location, an instrument uses the station location from <button type="button" className="tlink" onClick={() => openSettings("stations")}>Settings</button>.</p>}<p className="soft">{['disasters', 'programs', 'requests'].includes(edit.edit!) && `Only entries dated within ${r!.label} appear in this report.`}</p><RecordEditor kind={edit.edit as RecordKind} station={s.id} onChange={() => bump((x) => x + 1)} /></>}</Modal>}</>;
}
