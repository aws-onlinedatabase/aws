import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dropBadSolar, periodRange } from '../shared/analysis.ts';
import { api, longDay, manila, mayEdit, openSettings, session, today, useApi, type Row, type Site } from './api.ts';
import { toDataUrl } from './charts.tsx';
import { Icon } from './icons.tsx';
import { build } from './content.ts';
import { cover, FILL, parts, PERMANENT, type Block, type Item } from './report.ts';
import { photoUrl } from './photos.tsx';
import { DraftBox } from './ai.tsx';
import { dueDay, finished, isQuarter, LEAD, quarterOf, signers, type ReportState, type Signers } from '../shared/quarter.ts';
import { dueIn } from '../shared/care.ts';
import { loadReport, type Loaded } from './report-load.ts';
import { AI_PARTS, reportFacts } from '../shared/report-facts.ts';
import { ReportShell, type Section } from './report-ui.tsx';
import { showDays } from './analysis.tsx';
import { useChecks, within } from './check.tsx';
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
    case 'h3': return <h4>{b.t}</h4>;
    case 'photos': return <div className="pshots">{b.list.map((x) => <figure key={x.p.uid}><img src={photoUrl(x.p)} alt="" loading="lazy" /><figcaption>{x.cap}</figcaption></figure>)}</div>;
    case 'signs': return <div className="psigns">{b.rows.flat().map(([l, n, role], i) => <div key={i}>{l || '\u00a0'}<b><Fill t={n} /></b>{role}</div>)}</div>;
    case 'center': return <p className="mid" style={{ fontSize: `${b.pt}pt`, fontWeight: b.bold ? 700 : 400 }}><Fill t={b.t} /></p>;
    case 'cap': return <p className="cap">{b.t}</p>;
    case 'p': return <>{b.t.split('\n').filter((x) => x.trim()).map((x, i) => <p key={i}>{LEAD.test(x) && <i>{LEAD.exec(x)![1]}: </i>}<Fill t={x.replace(LEAD, '')} /></p>)}</>;
    case 'table': { const sum = b.w.reduce((a, x) => a + x, 0); return <table style={{ fontSize: `${b.pt ?? 10}pt` }}><colgroup>{b.w.map((x, i) => <col key={i} style={{ width: `${(x / sum) * 100}%` }} />)}</colgroup><thead><tr>{b.head.map((x, i) => <th key={i}>{x}</th>)}</tr></thead><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}><Fill t={x || '\u00a0'} /></td>)}</tr>)}</tbody></table>; }
    case 'chart': return <Figure b={b} />;
    case 'image': return <div className="fig"><img src={b.url} alt={b.title} /></div>;
  }
}
function TextEdit({ hint, value, auto, permanent, save, ai }: { /** what to write */ hint?: string; value: string; auto: string; permanent: boolean; save: (v: string) => Promise<void>; /** the button of the AI, for the parts it may draft */ ai?: ReactNode }) {
  const [v, set] = useState(value), [err, setErr] = useState<string | null>(null);
  const go = (x: string) => save(x).catch((e) => setErr(`Not saved: ${e.message}`));
  return <>{hint && <p>{hint}</p>}<p className="soft">{permanent ? 'This text is kept for every report of this protected area.' : 'This text is saved for this report period only.'}</p><textarea autoFocus rows={ai ? 9 : 14} value={v} onChange={(e) => set(e.target.value)} aria-label="Text" /><Err e={err} />{ai}
    <div className="row">{auto ? <button onClick={() => set(auto)} disabled={v === auto}>Use automatic text</button> : <span />}<button className="primary" onClick={() => go(v.trim() === auto.trim() ? '' : v)}>Save</button></div></>;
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

const SIGNS: [keyof Signers, string][] = [['by', 'Prepared by'], ['byRole', 'Position'], ['by2', 'Prepared by, second person (optional)'], ['by2Role', 'Position'], ['reviewed', 'Reviewed by'], ['reviewedRole', 'Position'], ['noted', 'Noted by'], ['notedRole', 'Position']];
function SignEdit({ value, save }: { value: Signers; save: (v: string) => Promise<void> }) {
  const [v, set] = useState(value), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return <form className="cform" onSubmit={(e) => { e.preventDefault(); setBusy(true); save(JSON.stringify(v)).catch((x) => { setErr(`Not saved: ${x.message}`); setBusy(false); }); }}><p className="soft">Kept for every quarterly and annual report of this station.</p>
    <div className="pairf">{SIGNS.map(([k, l]) => <label key={k}>{l}<input maxLength={100} value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>)}</div><Err e={err} /><div className="row"><span /><button className="primary" disabled={busy}>Save</button></div></form>;
}
const ALL = ['I', 'II', 'III', 'IV', 'V'];
const daysLeft = (n: number) => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'Due today' : `${n} ${n === 1 ? 'day' : 'days'} left`);
export function ReportPage({ s, stations, start, setSite }: { s: Row; stations: Row[]; /** the quarter to open */ start: string; setSite: (x: Site) => void }) {
  const f = usePeriod(s, start, 'CY '), period = f.key, r = f.ok ? periodRange(period) : null;
  const [data, setData] = useState<Loaded | null>(null), [n, bump] = useState(0), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [on, setOn] = useState(new Set(ALL)), [edit, setEdit] = useState<Item | null>(null), [days, setDays] = useState<string | null>(null);
  useEffect(() => { let live = true; setErr(null); if (!r) return;
    loadReport(s, stations, period).then((x) => live && setData(x), (e) => live && setErr(e.message)); return () => { live = false; }; }, [JSON.stringify(s), period, n]); // not on every refresh of the overview
  const ready = data?.period === period && data.input.daily.length > 0 ? data : null;
  const c = useMemo(() => (ready ? build(ready.input) : null), [ready]);
  const ps = useMemo(() => (ready && c ? parts(ready.input, c, ready.saved, on, ready.ai.drafts) : []), [ready, c, on]), shown = ps.filter((p) => on.has(p.id));
  const save = (id: string, approve?: boolean) => async (body: string) => { await api('report-texts', 'PUT', { station: s.id, period: PERMANENT.includes(id) ? 'all' : period, section: id, body, approve }); setEdit(null); bump((x) => x + 1); };
  /** The numbers of this report for the AI, without any names. */
  const facts = (id: string) => { const i = ready!.input; return reportFacts(id, { label: c!.label, covered: c!.covered, from: i.daily[0].day, to: i.daily.at(-1)!.day, texts: c!.texts, monthly: c!.monthlyTable, ranges: c!.ranges, events: i.events as any, daily: dropBadSolar(i.daily), gauge: c!.gauge, hide: { station: [s.name, s.id], area: [s.protected_area], other: [s.office, s.location] } }); };
  const todo = shown.reduce((a, p) => a + p.items.filter((x) => !x.ok).length, 0);
  const marks = useChecks(s), doubt = r ? within(marks.data, r.from, r.to).filter((x) => x.state === 'check').length : 0;
  const qr = isQuarter(period), editable = mayEdit('report-texts'), st = useApi<ReportState>(qr ? `report-state?station=${s.id}&period=${period}` : null), all5 = ps.reduce((a, p) => a + p.items.filter((x) => !x.ok).length, 0);
  const submit = (yes: boolean) => (yes || confirm('Mark this report as not submitted?')) && api('report-state', 'PUT', { station: s.id, period, submitted: yes }).then(st.reload, (e) => setErr(e.message));
  const due = qr ? dueDay(period, session.site.due) : '', left = due ? dueIn({ next_on: due }, today()) : 0, at = (t: number) => manila(t, { month: 'long', day: 'numeric' });
  const word = async () => { setBusy(true); setErr(null); try {
    const { makeDocx } = await import('./docx.ts');
    const b = await makeDocx([...cover(ready!.input, c!), ...shown.flatMap((p): Block[] => [{ k: 'h1', t: p.title.toUpperCase() }, ...p.items.flatMap((x) => x.blocks)])], `${s.protected_area || s.name}, AWS Report, ${c!.label}`);
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${s.name}_AWS-Report_${period}.docx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    if (qr && editable) await api('report-state', 'PUT', { station: s.id, period, downloaded: true, left: all5 }).then(st.reload, () => {});
  } catch (e: any) { setErr(`The Word file could not be created: ${e.message}`); } setBusy(false); };
  const show = (id: string) => document.getElementById(`r-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const lines = (p: (typeof ps)[0]): Section => ({ id: p.id, label: p.title.replace(/^\d+\. /, ''), fold: true, lines: p.items.map((x) => ({ id: x.id, label: x.label, note: x.status, todo: !x.ok, show: () => show(x.id), ...(x.edit === 'photos' ? (mayEdit('care') ? { edit: () => { location.hash = '#/care'; } } : {}) : x.edit && editable ? { edit: () => setEdit(x) } : {}) })) });
  const empty = !r ? <p className="soft">Choose both dates.</p> : data?.period !== period ? (err ? <></> : <p className="soft">Loading…</p>) : !ready ? <section className="empty"><Icon n="file" s={44} w={1.2} /><h2>No data for {r.label}</h2><p className="soft">Choose another period{mayEdit('stations', 'readings') ? <> or <a href="#/database/zentra">import data</a></> : ''}.</p></section> : undefined;
  return <><ReportShell at="quarterly" title={f.own ? 'Report for chosen dates' : /Q/.test(period) ? 'Quarterly report' : 'Annual report'} about={ready ? (todo ? `${todo} ${todo === 1 ? 'detail' : 'details'} left to fill in.` : 'Ready to download.') : 'Choose the period, then the parts to include.'} s={s} period={f.bar} busy={busy} word={ready && shown.length ? word : null}
    sections={ps.map(lines)} on={on} setOn={setOn} label={c?.label ?? ''} badge="DENR Region 1 format" empty={empty} under={<>{f.dates}
    {ready && doubt > 0 && <div className="dueline"><Icon n="alert" s={17} c="amb" /><span>{doubt} unusual {doubt === 1 ? 'reading' : 'readings'} to check before you submit. {doubt === 1 ? 'It still counts' : 'They still count'} in this report.</span><a className="tlink" href="#/analysis" onClick={() => showDays(r!.from, r!.to)}>Open Analysis</a></div>}
    {qr && st.data && <div className="dueline"><Icon n={finished(st.data) ? 'check' : 'calendar'} s={17} /><span>{st.data.submitted ? `Submitted on ${at(st.data.submitted.at)} by ${st.data.submitted.by}` : <>Due {longDay(due)}{period < quarterOf(today()) && !finished(st.data) && <>, <b className={left < 0 ? 'late' : ''}>{daysLeft(left).toLowerCase()}</b></>}{st.data.downloaded && `. Downloaded on ${at(st.data.downloaded.at)}`}</>}</span>{editable && ready && <button className="tlink" onClick={() => submit(!st.data!.submitted)}>{st.data.submitted ? 'Undo' : 'Mark as submitted'}</button>}{session.me?.role === 'admin' && !st.data.submitted && days === null && <button className="tlink" onClick={() => setDays(String(session.site.due))}>Change due date</button>}</div>}
    {qr && days !== null && <form className="dform" onSubmit={(e) => { e.preventDefault(); api<Site>('site', 'PUT', { due: Math.floor(Number(days)) }).then((x) => { setSite(x); setDays(null); }, (x) => setErr(x.message)); }}><label>Days after the quarter ends <input type="number" min={1} max={90} required value={days} onChange={(e) => setDays(e.target.value)} /></label><button className="primary">Save</button><button type="button" onClick={() => setDays(null)}>Cancel</button><small className="soft">For the reports of all protected areas.</small></form>}<Err e={err} /></>}>
      <div className="desk" tabIndex={0} role="region" aria-label="Report preview">{ready && c && shown.length ? shown.map((p, i) => <article className="paper" key={p.id}>{i === 0 && cover(ready.input, c).map((b, j) => <Draw key={j} b={b} />)}<Draw b={{ k: 'h1', t: p.title.toUpperCase() }} />{p.items.map((x) => <section id={`r-${x.id}`} key={x.id}>{x.blocks.map((b, j) => <Draw key={j} b={b} />)}</section>)}</article>) : <p className="soft">Select at least one part.</p>}</div></ReportShell>
    {edit && ready && c && <Modal title={RECORD_TITLES[edit.edit as RecordKind] ?? edit.label} close={() => setEdit(null)}>
      {edit.edit === 'text' ? (() => { const form = (ai?: ReactNode) => <TextEdit hint={edit.id === 'history' ? 'Optional. Write the past data and the projections from existing master plans, and how the present data compare with them. Without a text, this part is left out of the report.' : undefined} value={ready.saved[edit.id] ?? c.texts[edit.id] ?? ''} auto={c.texts[edit.id] ?? ''} permanent={PERMANENT.includes(edit.id)} save={save(edit.id)} ai={ai} />, d = ready.ai.drafts.find((x) => x.section === edit.id); return Object.hasOwn(AI_PARTS, edit.id) && (ready.ai.ready || d) ? <DraftBox station={s.id} period={period} section={edit.id} data={facts(edit.id)} ready={ready.ai.ready} first={d} approve={save(edit.id, true)} changed={() => bump((x) => x + 1)}>{form}</DraftBox> : form(); })() : edit.edit === 'signs' ? <SignEdit value={signers(ready.saved)} save={save('signs')} /> : edit.edit === 'map' ? <MapEdit has={!!ready.saved.map} save={save('map')} />
        : <>{edit.edit === 'instruments' && <p className="soft">Without its own location, an instrument uses the station location from <button type="button" className="tlink" onClick={() => openSettings("stations")}>Settings</button>.</p>}<p className="soft">{['disasters', 'programs', 'requests'].includes(edit.edit!) && `Only entries dated within ${r!.label} appear in this report.`}</p><RecordEditor kind={edit.edit as RecordKind} station={s.id} onChange={() => bump((x) => x + 1)} /></>}</Modal>}</>;
}
