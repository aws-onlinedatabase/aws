import { useEffect, useMemo, useState } from 'react';
import { pickGauge, type Daily } from '../shared/analysis.ts';
import { advice, FORM, summary, type Form, type MonthIn } from '../shared/monthly.ts';
import { lastDay, monthName, moveMonth } from '../shared/month.ts';
import { api, mayEdit, session, today, useApi, type Row } from './api.ts';
import { MonthBar } from './calendar.tsx';
import type { Care } from './care.tsx';
import { Icon, iconPath } from './icons.tsx';
import { INK, PAGE, sheets, type Op } from './sheet.ts';
import { dayOf } from './station.ts';
import { Err, Modal } from './ui.tsx';

/** Quarterly or monthly, at the top of the Report page */
export const Kinds = ({ at }: { at: 'quarterly' | 'monthly' }) => <div className="seg full2 vtabs" role="group" aria-label="Kind of report">{([['quarterly', 'Quarterly', '#/report'], ['monthly', 'Monthly', '#/report/monthly']] as const).map(([k, l, h]) => <button key={k} aria-pressed={at === k} onClick={() => { location.hash = h; }}>{l}</button>)}</div>;
const family = "'Inter Variable'";
let ctx: CanvasRenderingContext2D | null = null;
const measure = (s: string, z: number, b = false) => { ctx ??= document.createElement('canvas').getContext('2d')!; ctx.font = `${b ? 600 : 400} ${z}px ${family}`; return ctx.measureText(s).width; };
const logoUrl = () => session.site.logo || '/logo.png';

function Sheet({ ops, n }: { ops: Op[]; n: number }) {
  const at = (p: [number, number][]) => p.map((q) => q.join(' ')).join('L');
  return <svg className="a4" viewBox={`0 0 ${PAGE.w} ${PAGE.h}`} role="img" aria-label={`Page ${n}`} fontFamily={family}><rect width={PAGE.w} height={PAGE.h} fill="#fff" />{ops.map((o, i) => o.k === 't' ? <text key={i} x={o.x} y={o.y} fontSize={o.z} fontWeight={o.b ? 600 : 400} fill={o.c ?? INK} textAnchor={o.a}>{o.s}</text> : o.k === 'l' ? <path key={i} d={`M${at(o.p)}`} fill="none" stroke={o.c} strokeWidth={o.w} strokeLinejoin="round" /> : o.k === 'f' ? <path key={i} d={`M${at(o.p)}Z`} fill={o.c} />
    : o.k === 'r' ? <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} rx={o.r} fill={o.fill ?? 'none'} stroke={o.line} /> : o.k === 'o' ? <circle key={i} cx={o.x} cy={o.y} r={o.r} fill={o.c} /> : o.k === 'i' ? <svg key={i} x={o.x} y={o.y} width={o.z} height={o.z} viewBox="0 0 24 24" fill="none" stroke="#56687a" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d={iconPath(o.n)} /></svg> : <image key={i} href={logoUrl()} x={o.x} y={o.y} width={o.z} height={o.z} />)}</svg>;
}
/** A picture for the PDF, large enough to print sharp */
function png(w: number, draw: (c: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = c.height = w; draw(c.getContext('2d')!); return c.toDataURL('image/png'); }
async function logoPng() {
  const i = new Image(); i.src = logoUrl(); await i.decode();
  const w = i.naturalWidth || 300, h = i.naturalHeight || 300, k = 300 / Math.max(w, h); return png(300, (c) => c.drawImage(i, (300 - w * k) / 2, (300 - h * k) / 2, w * k, h * k));
}
const b64 = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error('a font could not be loaded'); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
/** The same drawing as a PDF with real text, made on this device. */
async function makePdf(pages: Op[][], title: string): Promise<Blob> {
  const [{ jsPDF }, f4, f6, logo] = await Promise.all([import('jspdf'), import('./fonts/inter-400.ttf?url').then((m) => b64(m.default)), import('./fonts/inter-600.ttf?url').then((m) => b64(m.default)), logoPng().catch(() => '')]);
  const d = new jsPDF({ unit: 'pt', format: 'a4', compress: true }), K = d.internal.pageSize.getWidth() / PAGE.w, icons = new Map<string, string>();
  d.addFileToVFS('i4.ttf', f4); d.addFont('i4.ttf', 'Inter', 'normal'); d.addFileToVFS('i6.ttf', f6); d.addFont('i6.ttf', 'Inter', 'bold'); d.setProperties({ title, creator: session.site.name });
  const poly = (p: [number, number][]) => p.slice(1).map((q, i) => [(q[0] - p[i][0]) * K, (q[1] - p[i][1]) * K]);
  pages.forEach((ops, n) => { if (n) d.addPage(); for (const o of ops) {
    if (o.k === 't') { d.setFont('Inter', o.b ? 'bold' : 'normal').setFontSize(o.z * K).setTextColor(o.c ?? INK); d.text(o.s, o.x * K, o.y * K, { align: o.a === 'end' ? 'right' : o.a === 'middle' ? 'center' : 'left' }); }
    else if (o.k === 'l') { d.setDrawColor(o.c).setLineWidth(o.w * K).setLineJoin('round'); d.lines(poly(o.p), o.p[0][0] * K, o.p[0][1] * K, [1, 1], 'S', false); }
    else if (o.k === 'f') { d.setFillColor(o.c); d.lines(poly(o.p), o.p[0][0] * K, o.p[0][1] * K, [1, 1], 'F', true); }
    else if (o.k === 'r') { if (o.fill) d.setFillColor(o.fill); if (o.line) d.setDrawColor(o.line).setLineWidth(K); d.roundedRect(o.x * K, o.y * K, o.w * K, o.h * K, o.r * K, o.r * K, o.fill ? 'F' : 'S'); }
    else if (o.k === 'o') { d.setFillColor(o.c); d.circle(o.x * K, o.y * K, o.r * K, 'F'); }
    else if (o.k === 'i') { let u = icons.get(o.n); if (!u) icons.set(o.n, (u = png(120, (c) => { c.scale(5, 5); c.strokeStyle = '#56687a'; c.lineWidth = 1.7; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(iconPath(o.n))); }))); d.addImage(u, 'PNG', o.x * K, o.y * K, o.z * K, o.z * K, o.n); }
    else if (logo) d.addImage(logo, 'PNG', o.x * K, o.y * K, o.z * K, o.z * K, 'logo'); } });
  return d.output('blob');
}

function TextForm({ say, todo, auto, save, close }: { say: string; todo: string; auto: { say: string; todo: string }; save: (say: string, todo: string) => Promise<void>; close: () => void }) {
  const [a, setA] = useState(say), [b, setB] = useState(todo), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  return <Modal title="Edit the text" close={close}><form className="cform" onSubmit={(e) => { e.preventDefault(); setBusy(true); save(a.trim() === auto.say.trim() ? '' : a.trim(), b.trim() === auto.todo.trim() ? '' : b.trim()).catch((x) => { setErr(x.message); setBusy(false); }); }}>
    <label>Summary<textarea rows={6} maxLength={900} value={a} onChange={(e) => setA(e.target.value)} /></label><label>What to do, one on each line<textarea rows={6} maxLength={1200} value={b} onChange={(e) => setB(e.target.value)} /></label><p className="soft">Saved for this month only. The first sentence of the summary is printed bold.</p><Err e={err} />
    <div className="row"><button type="button" onClick={() => { setA(auto.say); setB(auto.todo); }}>Use automatic text</button><button className="primary" disabled={busy}>Save</button></div></form></Modal>;
}
function SetUp({ form, save, close }: { form: Form; save: (f: Form) => Promise<void>; close: () => void }) {
  const [v, set] = useState(form), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), field = (k: keyof Form, l: string, req = false) => <label>{l}<input maxLength={k === 'title' ? 90 : 70} required={req} value={v[k]} onChange={(e) => set({ ...v, [k]: e.target.value })} /></label>;
  return <Modal title="Set up the monthly report" close={close}><form className="cform" onSubmit={(e) => { e.preventDefault(); setBusy(true); save(v).catch((x) => { setErr(x.message); setBusy(false); }); }}>{field('title', 'Title', true)}<div className="pairf">{field('by', 'Prepared by, name')}{field('byRole', 'Position')}{field('noted', 'Noted by, name')}{field('notedRole', 'Position')}</div><p className="soft">Kept for every monthly report of this station.</p><Err e={err} /><div className="row"><span /><button className="primary" disabled={busy}>Save</button></div></form></Modal>;
}
export function MonthlyPage({ s }: { s: Row }) {
  const last = s.ts ? dayOf(s.ts).slice(0, 7) : today().slice(0, 7), done = moveMonth(today().slice(0, 7), -1), [m, setM] = useState(last < done ? last : done), before = moveMonth(m, -1), from = `${m}-01`, to = lastDay(m), st = `station=${s.id}`, edit = mayEdit('report-texts');
  const days = useApi<Daily[]>(`stations/${s.id}/daily?from=${before}-01&to=${to}`), ev = useApi<Row[]>(`events?${st}`), rq = useApi<Row[]>(`data_requests?${st}`), care = useApi<Care>(`care?${st}&from=${from}&to=${to}`), al = useApi<Row[]>('alerts'), inst = useApi<Row[]>(`instruments?${st}`), own = useApi<Row[]>(`report-texts?${st}&period=${m}`), form = useApi<Row[]>(`report-texts?${st}&period=all&section=monthly_form`);
  const [open, setOpen] = useState<'' | 'text' | 'form'>(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [font, setFont] = useState(false);
  useEffect(() => { let live = true; const f = () => live && setFont(true); Promise.all([400, 600].map((w) => document.fonts.load(`${w} 12px ${family}`))).then(f, f); return () => { live = false; }; }, []);
  const x = useMemo(() => {
    if (!days.data || !ev.data || !rq.data || !care.data || !al.data || !inst.data || !own.data || !form.data) return null;
    const d = days.data.filter((r) => r.day >= from), i: MonthIn = { month: m, days: d, prev: days.data.filter((r) => r.day < from), gauge: pickGauge(d), today: today(), visits: care.data.visits, tasks: care.data.tasks, requests: rq.data.filter((r) => r.date >= from && r.date <= to).length,
      events: (ev.data as MonthIn['events']).filter((e) => e.date_from <= to && (e.date_to || e.date_from) >= from).sort((a, b) => a.date_from.localeCompare(b.date_from)), troubles: al.data.filter((a) => a.station_id === s.id && dayOf(a.opened_at) <= to && (!a.resolved_at || dayOf(a.resolved_at) >= from)).map((a) => ({ title: a.title, opened: dayOf(a.opened_at), resolved: a.resolved_at ? dayOf(a.resolved_at) : null })) };
    const text = (k: string) => own.data!.find((t) => t.section === k)?.body as string | undefined, auto = { say: summary(i), todo: advice(i).join('\n') };
    return { i, auto, say: text('monthly_say') ?? auto.say, todo: text('monthly_do') ?? auto.todo, form: { ...FORM, ...JSON.parse(form.data[0]?.body ?? '{}') } as Form, kit: inst.data.map((q) => /^(atmos \d+( g\d)?|ecrn-?\d+|teros \d+)/i.exec(q.name)?.[0]).filter(Boolean).join(', ') || 'weather station' };
  }, [days.data, ev.data, rq.data, care.data, al.data, inst.data, own.data, form.data, m, from, to, s.id]);
  const pages = useMemo(() => (x && font && x.i.days.length ? sheets(x.i, { area: s.protected_area || s.name, say: x.say, todo: x.todo.split('\n').map((q) => q.trim()).filter(Boolean), form: x.form, app: session.site.name, kit: x.kit }, measure) : null), [x, font, s.protected_area, s.name]);
  const put = (period: string, section: string, body: string) => api('report-texts', 'PUT', { station: s.id, period, section, body }), error = [days, ev, rq, care, al, inst, own, form].map((q) => q.error).find(Boolean) ?? err;
  const pdf = async () => { setBusy(true); setErr(null); try { const name = `${s.name} ${monthName(m)} report`, b = await makePdf(pages!, `${x!.form.title}, ${s.protected_area || s.name}, ${monthName(m)}`), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${name.replace(/[\\/:*?"<>|]/g, ' ')}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); } catch (e: any) { setErr(`The PDF could not be made: ${e.message}`); } setBusy(false); };
  return <><Kinds at="monthly" /><div className="head"><div><h1>Monthly report</h1><p className="soft">{s.protected_area || s.name}. Weather and station maintenance.</p></div></div>
    <div className="mrep"><MonthBar m={m} set={(n) => setM(moveMonth(m, n))} /><Err e={error} />{!x && !error && <p className="soft">Loading…</p>}
      {x && !x.i.days.length && <section className="empty"><Icon n="file" s={44} w={1.2} /><h2>No readings in {monthName(m)}</h2><p className="soft">Use the arrows to choose another month.</p></section>}
      {pages && <><div className="mbtns"><button className="primary" disabled={busy} onClick={pdf}><Icon n="down" s={17} />{busy ? 'Creating…' : 'Download PDF'}</button>{edit && <><button onClick={() => setOpen('text')}><Icon n="edit" s={16} />Edit text</button><button onClick={() => setOpen('form')}><Icon n="gear" s={16} />Names</button></>}</div>
        {edit && !x!.i.visits.length && <p className="note"><Icon n="info" /><span>No maintenance visit is recorded in {monthName(m)}. If there was one, add it in <a href="#/care">Station care</a> and it appears here.</span></p>}
        {pages.map((p, n) => <Sheet key={n} ops={p} n={n + 1} />)}</>}</div>
    {x && open === 'text' && <TextForm say={x.say} todo={x.todo} auto={x.auto} close={() => setOpen('')} save={async (a, b) => { await put(m, 'monthly_say', a); await put(m, 'monthly_do', b); own.reload(); setOpen(''); }} />}
    {x && open === 'form' && <SetUp form={x.form} close={() => setOpen('')} save={async (f) => { await put('all', 'monthly_form', JSON.stringify(f)); form.reload(); setOpen(''); }} />}</>;
}
