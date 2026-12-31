import { useEffect, useMemo, useState } from 'react';
import { periodRange, type Daily } from '../shared/analysis.ts';
import { complete, lastDay, moveMonth } from '../shared/month.ts';
import { meaning, monthOf, say, shortArea, type Tab } from '../shared/areas.ts';
import { dueDay, finished, lastQuarter, moveQuarter, quarterName, quarterOf, type ReportState } from '../shared/quarter.ts';
import { dueIn } from '../shared/care.ts';
import { api, longDay, manila, mayEdit, session, today, useApi, type Row, type Site } from './api.ts';
import { MonthBar } from './calendar.tsx';
import { build } from './content.ts';
import { Icon } from './icons.tsx';
import { loadReport } from './report-load.ts';
import { parts } from './report.ts';
import type { Area } from './settings.tsx';
import { Err } from './ui.tsx';

const TABS: [Tab, string][] = [['rain', 'Rain'], ['mean', 'Temperature'], ['hi', 'Heat index'], ['data', 'Data']];
let kept: Tab = 'rain';
export function CompareAreas({ areas, stations }: { areas: Area[]; stations: Row[] }) {
  const last = Math.max(0, ...stations.map((s) => s.ts ?? 0)), [m, setM] = useState(/* a month that has only begun says little */ last ? new Date((last + 28800 - 3 * 86400) * 1000).toISOString().slice(0, 7) : today().slice(0, 7)), [t, setT] = useState<Tab>(kept), from = `${m}-01`, to = lastDay(m);
  const { data, error } = useApi<{ pa: string; days: (Daily & { station_id: string })[] }[]>(`all-areas?from=${from}&to=${to}`);
  const rows = useMemo(() => (!data ? null : areas.flatMap((a) => { const own = stations.filter((s) => s.pa === a.code), d = data.find((x) => x.pa === a.code)?.days ?? []; return own.map((s) => monthOf(s, a.name, d.filter((r) => r.station_id === s.id), from, to, today(), own.length > 1)); })), [data, areas, stations, from, to]);
  const bare = areas.filter((a) => !stations.some((s) => s.pa === a.code)), order = [...(rows ?? [])].sort((a, b) => (b[t] ?? -99) - (a[t] ?? -99)), top = t === 'data' ? 100 : Math.max(...order.map((r) => r[t] ?? 0), 0.1), mean = rows && meaning(t, rows), few = (rows ?? []).filter((r) => r.data != null && r.data < 80);
  return <><Err e={error} /><div className="bcal"><div><div className="seg full2" role="group" aria-label="Show">{TABS.map(([k, l]) => <button key={k} aria-pressed={t === k} onClick={() => { kept = k; setT(k); }}>{l}</button>)}</div>
      <MonthBar m={m} set={(n) => setM(moveMonth(m, n))} />{!rows && !error && <p className="soft">Loading…</p>}
      <section className="abars" key={m + t}>{order.map((r) => <div key={r.key}><span><b>{r.name}</b><b>{r[t] == null ? 'No data' : say(t, r[t]!)}</b></span><i><i style={{ width: `${r[t] != null ? Math.max(0, Math.min(100, ((r[t] ?? 0) / top) * 100)) : 0}%` }} /></i></div>)}{bare.map((a) => <div key={a.code}><span><b>{shortArea(a.name)}</b><b className="soft">No station yet</b></span><i /></div>)}</section>
      <p className="soft">{{ rain: 'Total rain of the month', mean: 'Average temperature of the month', hi: 'Highest heat index of the month', data: 'Readings received, of all that were expected' }[t]}.</p></div>
    <div>{mean && <section className="tcard"><h2><Icon n="info" s={17} />What it means</h2><p><b>{mean[0]}</b> {mean[1]}</p></section>}
      {rows && rows.some((r) => r.has) && <table className="atbl"><thead><tr><th>Area</th><th>Mean</th><th>Rain</th><th>Data</th></tr></thead><tbody>{rows.map((r) => <tr key={r.key}><td>{r.name}</td><td>{r.mean == null ? '–' : say('mean', r.mean)}</td><td>{r.rain == null ? '–' : say('rain', r.rain)}</td><td className={r.data != null && r.data < 80 ? 'late' : ''}>{r.data == null ? '–' : `${r.data}%`}</td></tr>)}</tbody></table>}
      {few.map((r) => <p className="soft" key={r.key}>{r.name} has only {r.data}% of its readings, so its rain total may be too low.</p>)}
      {rows && !rows.some((r) => r.has) && <p className="soft">No readings in this month. Use the arrows to choose another one.</p>}</div></div></>;
}

interface Line { s: Row; name: string; state: ReportState; left: number; of: number; miss: string[]; data: number; none: boolean }
/** Reads one report. A finished one is not worked out again. */
async function lineOf(s: Row, area: Area, own: Row[], p: string): Promise<Line> {
  const at = `&pa=${area.code}`, state = await api<ReportState>(`report-state?station=${s.id}&period=${p}${at}`), base = { s, name: own.length > 1 ? `${shortArea(area.name)}, ${s.name}` : shortArea(area.name), state };
  if (finished(state)) return { ...base, left: 0, of: 1, miss: [], data: 100, none: false };
  const { from, to } = periodRange(p), x = await loadReport(s, own, p, area.code), data = complete(x.input.daily, from, to, today()) ?? 0;
  if (!x.input.daily.length) return { ...base, left: 0, of: 1, miss: [], data: 0, none: true };
  const items = parts(x.input, build(x.input), x.saved, new Set(), []).flatMap((q) => q.items), miss = items.filter((i) => !i.ok).map((i) => i.label);
  return { ...base, left: miss.length, of: items.length, miss, data, none: false };
}
export const daysLeft = (n: number) => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'Due today' : `${n} ${n === 1 ? 'day' : 'days'} left`);
const dayOfTs = (t: number) => manila(t, { month: 'long', day: 'numeric' });
/** The quarterly reports of all areas: how far each one is, and what is missing. */
export function Tracker({ areas, stations, open, setSite }: { areas: Area[]; stations: Row[]; open: (code: string, id: string, period: string) => void; setSite: (x: Site) => void }) {
  const [p, setP] = useState(lastQuarter(today())), [got, setGot] = useState<{ p: string; lines: Line[] } | null>(null), [err, setErr] = useState<string | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [edit, setEdit] = useState<string | null>(null);
  const with_ = areas.filter((a) => stations.some((s) => s.pa === a.code)), key = stations.map((s) => `${s.pa}${s.id}${s.ts}`).join();
  useEffect(() => { let live = true; setErr(null); setMsg('');
    Promise.all(with_.flatMap((a) => { const own = stations.filter((s) => s.pa === a.code); return own.map((s) => lineOf(s, a, own, p)); })).then((lines) => live && setGot({ p, lines }), (e) => live && setErr(e.message)); return () => { live = false; }; }, [p, key]);
  const lines = got?.p === p ? got.lines : null, due = dueDay(p, session.site.due), n = dueIn({ next_on: due }, today()), ok = (lines ?? []).filter((l) => finished(l.state)).length, todo = (lines ?? []).filter((l) => !finished(l.state) && !l.none), over = p < quarterOf(today());
  const remind = async () => {
    if (!confirm(`Send a reminder to the ${todo.length === 1 ? 'team' : 'teams'} of ${todo.map((l) => l.name).join(', ')}?`)) return;
    setBusy(true); setErr(null); setMsg('');
    const r = await Promise.allSettled(todo.map((l) => api<{ sent: number }>(`report-state/remind?pa=${l.s.pa}`, 'POST', { station: l.s.id, period: p, left: l.left })));
    const good = todo.filter((_, i) => r[i].status === 'fulfilled'), bad = r.flatMap((x, i) => (x.status === 'rejected' ? [`${todo[i].name}: ${x.reason.message}`] : []));
    if (good.length) setMsg(`Reminder sent: ${good.map((l) => l.name).join(', ')}.`); if (bad.length) setErr(bad.join(' ')); setBusy(false);
  };
  const saveDue = () => api<Site>('site', 'PUT', { due: Math.floor(Number(edit)) }).then((x) => { setSite(x); setEdit(null); }, (e) => setErr(e.message));
  return <div className="track"><MonthBar m={p} name={quarterName(p)} set={(x) => setP(moveQuarter(p, x))} end={p >= quarterOf(today())} />
    <section className="tcard"><h2><Icon n="calendar" s={17} />Due {longDay(due)}{session.me?.role === 'admin' && edit === null && <button className="tlink" onClick={() => setEdit(String(session.site.due))}>Change</button>}</h2>
      {edit !== null ? <form className="dform" onSubmit={(e) => { e.preventDefault(); saveDue(); }}><label>Days after the quarter ends <input type="number" min={1} max={90} required value={edit} onChange={(e) => setEdit(e.target.value)} /></label><button className="primary">Save</button><button type="button" onClick={() => setEdit(null)}>Cancel</button></form>
        : <p>{!over && <b>The quarter is not over yet. </b>}{over && ok < (lines?.length ?? 1) && <b className={n < 0 ? 'late' : ''}>{daysLeft(n)}. </b>}{lines && (ok === lines.length && ok ? <b>All reports are finished.</b> : `${ok} of ${lines.length} ${lines.length === 1 ? 'report is' : 'reports are'} finished.`)}</p>}</section>
    <Err e={err} />{!lines && !err && <p className="soft">Loading…</p>}
    {lines && <ul className="rlist">{lines.map((l) => { const f = finished(l.state), pc = f ? 100 : l.none ? 0 : Math.round(((l.of - l.left) / l.of) * 100);
      return <li key={l.s.pa + l.s.id}><button onClick={() => open(l.s.pa, l.s.id, p)}><span><b>{l.name}</b><em className={f || !l.left ? '' : 'late'}>{f && <Icon n="check" s={14} />}{f ? 'Finished' : l.none ? 'No data' : l.left ? `${l.left} ${l.left === 1 ? 'detail' : 'details'} left` : 'Ready to download'}</em></span><i><i style={{ width: `${pc}%` }} /></i>
        <small>{l.state.submitted ? `Submitted on ${dayOfTs(l.state.submitted.at)} by ${l.state.submitted.by}` : f ? `Downloaded on ${dayOfTs(l.state.downloaded!.at)} by ${l.state.downloaded!.by}` : l.none ? 'No readings in this quarter' : `${l.miss.length ? `${l.miss.slice(0, 3).join(', ')}${l.miss.length > 3 ? ` and ${l.miss.length - 3} more` : ''}. ` : ''}Data is ${l.data}% complete`}</small></button></li>; })}
      {areas.filter((a) => !with_.includes(a)).map((a) => <li key={a.code}><div><span><b>{shortArea(a.name)}</b><em className="off">No station yet</em></span></div></li>)}</ul>}
    {todo.length > 0 && mayEdit('report-state') && <button className="bigb" disabled={busy} onClick={remind}><Icon n="bell" s={17} />{busy ? 'Sending…' : 'Remind the team'}</button>}{msg && <p role="status">{msg}</p>}</div>;
}
