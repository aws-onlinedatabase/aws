import { useState } from 'react';
import { addDays, api, manila, may, mayEdit, session, today, useApi, type Row } from './api.ts';
import { Icon } from './icons.tsx';
import { dayOf } from './station.ts';
import { Err, Head, RECORD_TITLES, RecordEditor, Tbl, type RecordKind } from './ui.tsx';
import { parseCsv, type Parsed } from '../shared/csv.ts';
import { KEYS, PARAMS } from '../shared/params.ts';

export const DB_PAGES: [id: string, label: string][] = [['zentra', 'Zentra'], ['disasters', RECORD_TITLES.disasters], ['programs', RECORD_TITLES.programs], ['requests', RECORD_TITLES.requests]];
export const dbPages = () => DB_PAGES.filter(([k]) => k === 'zentra' || may('GET', 'events') && session.me && (session.me.role === 'admin' || session.me.perm?.records));

function Import({ stations, close, reload }: { stations: Row[]; close: () => void; reload: () => void }) {
  const [p, setP] = useState<Parsed | null>(null), [st, setSt] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [file, setFile] = useState('');
  const pick = async (f?: File) => { setFile(f?.name ?? ''); setErr(null); setMsg(''); setP(null); if (!f) return; try { setP(parseCsv(await f.text())); setSt(stations.find((s) => f.name.includes(s.id))?.id ?? ''); } catch (e: any) { setErr(e.message); } };
  const serial = /z6-\d+/.exec(file)?.[0], wrong = !!st && !!serial && serial !== st;
  const save = async () => { if (wrong && !confirm(`This file is from logger ${serial}, not ${st}. Save it to ${st} anyway?`)) return; setBusy(true); setErr(null); try { for (let i = 0; i < p!.rows.length; i += 1000) { await api(`stations/${st}/readings`, 'POST', p!.rows.slice(i, i + 1000)); setMsg(`Saved ${Math.min(i + 1000, p!.rows.length).toLocaleString()} of ${p!.rows.length.toLocaleString()} readings`); } setP(null); reload(); } catch (e: any) { setErr(`${e.message} You can import the same file again safely.`); } setBusy(false); };
  return <section className="import"><div className="row"><h2>Import a CSV file</h2><button onClick={close}>Close</button></div><label className="drop"><Icon n="up" s={30} w={1.3} /><b>{file || 'Choose a CSV file'}</b><span className="soft">Use the file downloaded from ZENTRA Cloud. Importing it twice does not create duplicates.</span><input type="file" accept=".csv" aria-label="CSV file" onChange={(e) => pick(e.target.files?.[0])} /></label><Err e={err} />{msg && <p role="status">{msg}</p>}
    {p && <section className="check"><h2>Check before saving</h2><ul><li>{p.rows.length.toLocaleString()} readings, {manila(p.rows[0][0]!)} to {manila(p.rows.at(-1)![0]!)}</li><li>{p.found.length} measurements recognised</li><li>{p.missingIntervals} missing intervals, {p.duplicates} duplicates merged, {p.badRows} unreadable rows</li></ul>
      <div className="row"><label>Station <select value={st} onChange={(e) => setSt(e.target.value)}><option value="">Choose…</option>{stations.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}</select></label><button className="primary" disabled={!st || busy} onClick={save}>{busy ? 'Saving…' : 'Save readings'}</button></div>{wrong && <p className="note"><Icon n="bell" />The file name says logger {serial}, but the chosen station is {st}. Check that the data belongs to this protected area.</p>}{serial && !stations.some((s) => s.id === serial) && <p className="note"><Icon n="bell" />Logger {serial} is not a station of this protected area.</p>}</section>}</section>;
}

const PAGE = 100;
function Zentra({ s, stations, reload }: { s: Row; stations: Row[]; reload: () => void }) {
  const last = s.ts ? dayOf(s.ts) : today(), [from, setFrom] = useState(last), [to, setTo] = useState(last), [open, setOpen] = useState(false), [page, setPage] = useState(0);
  const long = (Date.parse(to) - Date.parse(from)) / 864e5, bad = !from || !to || long < 0 ? 'Choose a start date before the end date.' : long > 30 ? 'Choose at most 31 days at a time.' : '';
  const { data, error, reload: again } = useApi<Row[]>(bad ? null : `stations/${s.id}/readings?from=${from}&to=${to}`);
  const cols = KEYS.filter((k) => data?.some((r) => r[k] != null)), pages = Math.max(1, Math.ceil((data?.length ?? 0) / PAGE)), n = Math.min(page, pages - 1);
  const csv = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [['Date and time', ...cols.map((k) => `${PARAMS[k][0]}${PARAMS[k][1] ? ` (${PARAMS[k][1]})` : ''}`)], ...data!.map((r) => [new Date((r.ts + 28800) * 1000).toISOString().slice(0, 16).replace('T', ' '), ...cols.map((k) => r[k] ?? '')])].map((r) => r.join(',')).join('\n')], { type: 'text/csv' })); a.download = `${s.id}_${from}_${to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return <><div className="head"><div><h1>Zentra</h1><p className="soft">15-minute readings of {s.name}, logger {s.id}</p></div>{mayEdit('stations', 'readings') && !open && <button className="primary" onClick={() => setOpen(true)}><Icon n="up" s={18} />Import CSV</button>}</div>
    {open && <Import stations={stations} close={() => setOpen(false)} reload={() => { reload(); again(); }} />}
    <div className="tools"><label>From<input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); setPage(0); }} /></label><label>To<input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></label><button disabled={bad !== ''} onClick={() => { setFrom(addDays(from, -1)); setTo(addDays(to, -1)); setPage(0); }}>Day before</button><button disabled={bad !== ''} onClick={() => { setFrom(addDays(from, 1)); setTo(addDays(to, 1)); setPage(0); }}>Day after</button>{!!data?.length && <button onClick={csv}><Icon n="down" s={18} />Download CSV</button>}</div>
    <section>{bad && <p className="err">{bad}</p>}<Err e={error} />{!bad && data && (data.length ? <><p className="soft">{data.length.toLocaleString()} readings</p><Tbl head={['Date and time', ...cols.map((k) => `${PARAMS[k][0]}${PARAMS[k][1] ? ` ${PARAMS[k][1]}` : ''}`)]} rows={data.slice(n * PAGE, (n + 1) * PAGE).map((r) => [<span className="nowrap">{manila(r.ts)}</span>, ...cols.map((k) => (r[k] == null ? '–' : Number(r[k]).toFixed(PARAMS[k][2])))])} />
      {pages > 1 && <div className="tools pager"><button disabled={n === 0} onClick={() => setPage(n - 1)}>Previous</button><span>Page {n + 1} of {pages}</span><button disabled={n >= pages - 1} onClick={() => setPage(n + 1)}>Next</button></div>}</> : <p className="soft">No readings on these dates.</p>)}</section></>;
}
export function Database({ page, s, stations, reload }: { page: string; s: Row; stations: Row[]; reload: () => void }) {
  if (page === 'zentra') return <Zentra s={s} stations={stations} reload={reload} />;
  const k = page as RecordKind;
  return <><Head t={RECORD_TITLES[k]} sub={`${s.protected_area || s.name}. These entries fill the matching table of the report.`} /><RecordEditor kind={k} station={s.id} /></>;
}
