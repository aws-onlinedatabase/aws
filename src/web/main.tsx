import { StrictMode, useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { Accounts } from './accounts.tsx';
import { APP, DEV, ForcedPassword, Login, Logo, PasswordForm } from './login.tsx';
import { ROLE_NAME } from '../shared/roles.ts';
import { addDays, ago, api, longDay, manila, mayEdit, session, today, useApi, type Me, type Row } from './api.ts';
import { Chart, corr, pairs, scatterOption, trendOption, trendSpecs, type Spec } from './charts.tsx';
import { ReportPage } from './report-page.tsx';
import { Err, Form, List, Modal, RECORD_TITLES, RecordEditor, Tbl, type Field, type RecordKind } from './ui.tsx';
import { parseCsv, type Parsed } from '../shared/csv.ts';
import { compass, heatBand, heatIndex, rhBand, tempBand, vwcBand, windBand } from '../shared/classify.ts';
import { describeR, dropBadSolar, pickGauge, solarFaults, type Daily } from '../shared/analysis.ts';
import { DEFAULT_LIMITS } from '../shared/rules.ts';
import { PARAMS, type Key } from '../shared/params.ts';

const num = (v: any, k: Key) => (v == null ? '–' : Number(v).toFixed(PARAMS[k][2]));
const Sev = ({ s }: { s: string }) => <span className={'sev ' + s}>{s === 'critical' ? '⛔ Critical' : s === 'warning' ? '⚠ Warning' : '✓ ' + s}</span>;
type Ov = { areas: { code: string; name: string }[]; stations: Row[]; alerts: Row[]; configured: Record<string, boolean> };

function Overview({ ov, choose }: { ov: Ov; choose: (pa: string, id: string) => void }) {
  return <><h1>Dashboard</h1>{!ov.stations.length && <p>No weather station has been added yet.</p>}<div className="cards">{ov.stations.map((s) => {
    const al = ov.alerts.filter((a) => a.station_id === s.id && a.pa === s.pa), worst = al.some((a) => a.severity === 'critical') ? 'critical' : al.length ? 'warning' : '';
    return <a className="card station" key={s.id} href="#/analysis" onClick={() => choose(s.pa, s.id)}>
      <div className="row"><h2>{s.name}</h2>{!s.ts ? <span className="sev">No data yet</span> : !s.auto_sync ? <span className="sev">Manual import</span> : worst ? <Sev s={worst} /> : <Sev s="Normal" />}</div>
      <p className="soft">{s.protected_area || s.office || 'Protected area not set'}</p>
      {s.ts && <><div className="tiles"><Tile l="Air temperature" v={num(s.temp, 'temp')} u="°C" /><Tile l="Humidity" v={num(s.rh, 'rh')} u="%" /><Tile l="Signal" v={num(s.signal, 'signal')} u="%" /><Tile l="Battery" v={num(s.batt, 'batt')} u="%" /></div>
        <p className="soft">Last reading {manila(s.ts)} ({ago(s.ts)})</p></>}
      {al.map((a) => <p key={a.id}><Sev s={a.severity} /> {a.title}</p>)}{s.last_sync_error && <p className="err">Sync: {s.last_sync_error}</p>}
    </a>; })}</div></>;
}
const Tile = ({ l, v, u, n }: { l: string; v: string; u: string; n?: string }) => <div className="tile"><span className="soft">{l}</span><strong>{v}<small> {u}</small></strong>{n && <span className="soft">{n}</span>}</div>;

function Trend({ spec, d }: { spec: Spec; d: Daily[] }) {
  const make = useCallback((t: any) => trendOption(spec, d, t), [spec, d]);
  return <figure className="card"><figcaption>{spec.title}</figcaption><Chart make={make} label={`${spec.title} by day in ${spec.unit}`} /></figure>;
}
function Scatter({ p, d }: { p: ReturnType<typeof pairs>[number]; d: Daily[] }) {
  const make = useCallback((t: any) => scatterOption(p, d, t), [p.x, p.y, d]);
  const c = corr(p, d);
  return <figure className="card"><figcaption>{p.title}</figcaption><p className="soft">{c ? `${describeR(c.r)}, r = ${c.r.toFixed(2)}, ${c.n} days` : 'Not enough data'}</p><Chart make={make} label={p.title} /></figure>;
}

function StationPage({ s }: { s: Row }) {
  const end = s.ts ? manila(s.ts, { dateStyle: 'short' }) && new Date((s.ts + 28800) * 1000).toISOString().slice(0, 10) : today();
  const [to, setTo] = useState(end), [from, setFrom] = useState(addDays(end, -89));
  const { data, error } = useApi<Daily[]>(from && to ? `stations/${s.id}/daily?from=${from}&to=${to}` : null);
  const d = useMemo(() => dropBadSolar(data ?? []), [data]), sunBad = solarFaults(data ?? []), hi = s.temp != null && s.rh != null ? heatIndex(s.temp, s.rh) : null;
  return <><h1>Analysis</h1><p className="soft">{[s.protected_area || s.name, s.location, s.id].filter(Boolean).join(' · ')}</p>
    {s.ts ? <section className="card"><h2>Latest reading</h2><p className="soft">{manila(s.ts)} ({ago(s.ts)})</p><div className="tiles">
      <Tile l="Air temperature" v={num(s.temp, 'temp')} u="°C" n={s.temp != null ? tempBand(s.temp) : ''} /><Tile l="Heat index" v={hi === null ? '–' : hi.toFixed(1)} u="°C" n={hi === null ? '' : heatBand(hi)} />
      <Tile l="Humidity" v={num(s.rh, 'rh')} u="%" n={s.rh != null ? rhBand(s.rh) : ''} /><Tile l="Wind" v={num(s.wspd, 'wspd')} u="km/h" n={s.wspd != null ? `${windBand(s.wspd)}, ${s.wdir != null ? compass(s.wdir) : ''}` : 'no data'} />
      <Tile l="Pressure" v={num(s.press, 'press')} u="hPa" /><Tile l="Solar" v={num(s.solar, 'solar')} u="W/m²" /><Tile l="Soil moisture" v={num(s.vwc, 'vwc')} u="%" n={s.vwc != null ? vwcBand(s.vwc) : ''} /><Tile l="Signal" v={num(s.signal, 'signal')} u="%" /><Tile l="Battery" v={num(s.batt, 'batt')} u="%" /></div></section>
      : <p>No data yet. <a href="#/import">Import a ZENTRA CSV file</a>.</p>}
    <div className="row filters"><label>From <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label><label>To <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label></div>
    <Err e={error} />
    {sunBad.length > 0 && <p className="note">⚠ The solar radiation sensor recorded no midday sunlight on {sunBad.length} days (last: {longDay(sunBad.at(-1)!)}). Those days are left out of the solar graphs.</p>}
    {d.length > 0 && <><div className="grid">{trendSpecs.map((x) => <Trend key={x.title} spec={x} d={d} />)}</div><h2>Correlation</h2><div className="grid">{pairs(pickGauge(d)).map((p) => <Scatter key={p.title} p={p} d={d} />)}</div>
      <details className="card"><summary>Show the daily values as a table</summary><Tbl head={['Date', 'Mean °C', 'Max °C', 'Min °C', 'ATMOS mm', 'ECRN mm', 'RH %', 'hPa', 'Gust km/h', 'Readings']} rows={d.map((r) => [r.day, ...[r.temp, r.tmax, r.tmin, r.rain_atmos, r.rain_ecrn, r.rh, r.press, r.gust].map((v) => (v == null ? '–' : v.toFixed(1))), String(r.n)])} /></details></>}
    {data && !d.length && <p>No data between these dates.</p>}</>;
}

function Alerts({ ov }: { ov: Ov }) {
  const { data, error } = useApi<Row[]>('alerts'), name = (id: string) => ov.stations.find((s) => s.id === id)?.name ?? id;
  return <><h1>Alerts</h1><Err e={error} />{!ov.stations.some((s) => s.auto_sync) && <p className="note">Automatic checks are off. Add the ZENTRA API key, then switch on automatic sync for a station in Settings.</p>}
    {data?.length ? <Tbl head={['Status', 'Station', 'Problem', 'Opened', 'Resolved']} rows={data.map((a) => [a.resolved_at ? '✓ Resolved' : <Sev s={a.severity} />, name(a.station_id), <><b>{a.title}</b><br />{a.detail}</>, manila(a.opened_at), a.resolved_at ? manila(a.resolved_at) : '–'])} /> : data && <p>No alerts recorded.</p>}</>;
}

function Import({ ov, reload }: { ov: Ov; reload: () => void }) {
  const [p, setP] = useState<Parsed | null>(null), [st, setSt] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [file, setFile] = useState('');
  const pick = async (f?: File) => { setFile(f?.name ?? ''); setErr(null); setMsg(''); setP(null); if (!f) return; try { setP(parseCsv(await f.text())); setSt(ov.stations.find((s) => f.name.includes(s.id))?.id ?? ''); } catch (e: any) { setErr(e.message); } };
  const serial = /z6-\d+/.exec(file)?.[0], wrong = !!st && !!serial && serial !== st;
  const save = async () => { if (wrong && !confirm(`This file is from logger ${serial}, not ${st}. Save it to ${st} anyway?`)) return; setBusy(true); setErr(null); try { for (let i = 0; i < p!.rows.length; i += 1000) { await api(`stations/${st}/readings`, 'POST', p!.rows.slice(i, i + 1000)); setMsg(`Saved ${Math.min(i + 1000, p!.rows.length).toLocaleString()} of ${p!.rows.length.toLocaleString()} readings`); } setP(null); reload(); } catch (e: any) { setErr(`${e.message} You can import the same file again safely.`); } setBusy(false); };
  return <><h1>Import data</h1><p>Use the CSV file downloaded from ZENTRA Cloud. Importing a file twice does not create duplicates.</p><input type="file" accept=".csv" aria-label="CSV file" onChange={(e) => pick(e.target.files?.[0])} /><Err e={err} />{msg && <p role="status">{msg}</p>}
    {p && <section className="card"><h2>Check before saving</h2><ul><li>{p.rows.length.toLocaleString()} readings, {manila(p.rows[0][0]!)} to {manila(p.rows.at(-1)![0]!)}</li><li>{p.found.length} measurements recognised</li><li>{p.missingIntervals} missing intervals, {p.duplicates} duplicates merged, {p.badRows} unreadable rows</li></ul>
      <div className="row"><label>Station <select value={st} onChange={(e) => setSt(e.target.value)}><option value="">Choose…</option>{ov.stations.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}</select></label><button className="primary" disabled={!st || busy} onClick={save}>{busy ? 'Saving…' : 'Save readings'}</button></div>{wrong && <p className="note">⚠ The file name says logger {serial}, but the chosen station is {st}. Check that the data belongs to this protected area.</p>}{serial && !ov.stations.some((s) => s.id === serial) && <p className="note">⚠ Logger {serial} is not a station of this protected area.</p>}</section>}</>;
}

function Records({ s }: { s: Row }) {
  return <><h1>Records</h1><p className="soft">These entries fill the event, instrument and data request tables of the report for {s.protected_area || s.name}.</p>
    {(Object.keys(RECORD_TITLES) as RecordKind[]).map((k) => <section className="card" key={k + s.id}><h2>{RECORD_TITLES[k]}</h2><RecordEditor kind={k} station={s.id} /></section>)}</>;
}
function Settings({ ov, areas, reload }: { ov: Ov; areas: Ov['areas']; reload: () => void }) {
  const names = Object.fromEntries(ov.stations.map((s) => [s.id, s.name]));
  const F: Field[] = [['name', 'Station name'], ['office', 'Office'], ['location', 'Location'], ['lat', 'Latitude', 'number'], ['lon', 'Longitude', 'number'], ['elevation_m', 'Elevation (m)', 'number'], ['installed_on', 'Date installed', 'date'], ['subscription_ends', 'ZENTRA subscription ends', 'date'], ['auto_sync', 'Automatic sync and checks every 15 minutes', 'check'], ['background', 'Background for the report introduction', 'long']];
  const L: Field[] = [['signalWarn', 'Signal warning below %', 'number'], ['signalCrit', 'Signal critical below %', 'number'], ['battWarn', 'Battery warning below %', 'number'], ['battCrit', 'Battery critical below %', 'number'], ['offlineMin', 'Offline after minutes', 'number'], ['tiltDeg', 'Tilt warning above °', 'number']];
  const on = (b: boolean) => (b ? '✓ set' : '✕ not set');
  return <><h1>Settings</h1><p className="note">ZENTRA API key: {on(ov.configured.zentra)} · Telegram: {on(ov.configured.telegram)} · Email: {on(ov.configured.email)}</p>
    <Accounts areas={areas} />
    <h2>{ov.areas[0]?.name}</h2>
    <section className="card"><h2>Who receives alerts</h2><List table="contacts" show={(r) => <><b>{r.name}</b> {r.channel}: {r.address} ({r.station_id ? names[r.station_id] : 'all stations of this area'}{r.critical_only ? ', critical only' : ''})</>} extra={{}} fields={[['name', 'Name'], ['channel', 'Channel', ['', 'telegram', 'email']], ['address', 'Telegram chat ID or email'], ['station_id', 'Station ID (empty = all)', ['', ...ov.stations.map((s) => s.id)]], ['critical_only', 'Critical alerts only', 'check']]} /></section>
    {ov.stations.map((s) => <details className="card" key={s.id}><summary><b>{s.name}</b> {s.id}</summary><Form button="Save" fields={F} init={Object.fromEntries(F.map(([k]) => [k, s[k]]))} onSave={async (v) => { await api(`stations/${s.id}`, 'PUT', v); reload(); }} /><h3>Alert limits</h3><Form button="Save" fields={L} init={{ ...DEFAULT_LIMITS, ...JSON.parse(s.limits) }} onSave={async (v) => { if (L.some(([k]) => typeof v[k] !== 'number')) throw new Error('Every limit needs a number.'); await api(`stations/${s.id}`, 'PUT', { limits: JSON.stringify(v) }); reload(); }} /></details>)}
    <details className="card"><summary><b>Add a station</b></summary><Form fields={[['id', 'Logger serial, for example z6-29571'], ['name', 'Station name']]} onSave={async (v) => { await api('stations', 'POST', v); reload(); }} /></details></>;
}

const NAV: [string, string, string][] = [['', 'Dashboard', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'], ['analysis', 'Analysis', 'M4 4v16h16M9 16v-4M13 16V8M17 16v-6'], ['report', 'Report', 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6'], ['records', 'Records', 'M5 4h14v16H5zM9 9h6M9 13h6'], ['import', 'Import data', 'M12 4v11M8 11l4 4 4-4M5 20h14'], ['alerts', 'Alerts', 'M6 17V11a6 6 0 0 1 12 0v6l1 1H5zM10 21h4'], ['settings', 'Settings', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4']];
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const allowed = (page: string) => (page === 'settings' ? mayEdit('contacts') : page === 'import' ? mayEdit('stations', 'readings') : true);
function App({ me, out }: { me: Me; out: () => void }) {
  const [pw, setPw] = useState(false), [note, setNote] = useState('');
  const [hash, setHash] = useState(location.hash), { data: ov, error, reload } = useApi<Ov>('overview'), [menu, setMenu] = useState(false), [sid, setSid] = useState(localStorage.getItem('station') ?? ''), [area, setArea] = useState(localStorage.getItem('pa') ?? '');
  useEffect(() => { const f = () => { setHash(location.hash); setMenu(false); scrollTo(0, 0); }; addEventListener('hashchange', f); const t = setInterval(() => document.hidden || reload(), 3e5); return () => { removeEventListener('hashchange', f); clearInterval(t); }; }, []);
  const want = hash.split('/')[1] ?? '', page = allowed(want) ? want : '';
  // An account of one protected area gets only that area from the server. Administrators choose one here.
  const pa = ov?.areas.find((p) => p.code === area) ?? ov?.areas.find((p) => ov.stations.some((x) => x.pa === p.code)) ?? ov?.areas[0];
  session.pa = pa?.code ?? '';
  const here: Ov | null = !ov || !pa ? null : { ...ov, areas: [pa], stations: ov.stations.filter((x) => x.pa === pa.code), alerts: ov.alerts.filter((x) => x.pa === pa.code) };
  const s = here?.stations.find((x) => x.id === sid) ?? here?.stations.find((x) => x.ts) ?? here?.stations[0], k = `${pa?.code} ${s?.id}`;
  const choose = (code: string, id = '') => { localStorage.setItem('pa', code); localStorage.setItem('station', id); setArea(code); setSid(id); };
  return <div className={menu ? 'app open' : 'app'}>
    <aside id="menu"><div className="brand"><Logo size={56} /><b>{APP}</b><small>{DEV}</small></div>
      <nav>{NAV.filter(([p]) => allowed(p)).map(([p, l, d]) => <a key={p} href={`#/${p}`} aria-current={page === p ? 'page' : undefined}><Icon d={d} />{l}{p === 'alerts' && ov?.alerts.length ? <span className="count">{ov.alerts.length}</span> : null}</a>)}</nav></aside>
    <div className="shade" onClick={() => setMenu(false)} />
    <div className="body"><header><button className="burger" aria-label="Menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}><Icon d="M4 7h16M4 12h16M4 17h16" /></button>
      {ov && pa && (ov.areas.length > 1 ? <select className="pa" aria-label="Protected area" value={pa.code} onChange={(e) => choose(e.target.value)}>{ov.areas.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select> : <b>{pa.name}</b>)}{here && s && here.stations.length > 1 && <select aria-label="Station" value={s.id} onChange={(e) => choose(pa!.code, e.target.value)}>{here.stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      <details className="me"><summary>{me.name || me.username}</summary><div><p><b>{me.username}</b><br /><span className="soft">{ROLE_NAME[me.role]}</span></p><button onClick={() => { setNote(''); setPw(true); }}>Change password</button><button onClick={out}>Sign out</button></div></details></header>
      {pw && <Modal title="Change password" close={() => setPw(false)}>{note ? <p role="status">{note}</p> : <PasswordForm done={() => setNote('Password changed. Other devices were signed out.')} />}</Modal>}
      <main><Err e={error} />{ov && !pa && <p className="note">Your account has no protected area yet. Ask an administrator to choose one.</p>}
        {ov && here && (page === '' ? <Overview ov={ov} choose={choose} /> : page === 'settings' ? <Settings key={k} ov={here} areas={ov.areas} reload={reload} /> : !s ? <p className="note">{pa!.name} has no weather station yet.{mayEdit('stations') && <> <a href="#/settings">Add one in Settings</a>.</>}</p> : page === 'analysis' ? <StationPage key={k} s={s} /> : page === 'report' ? <ReportPage key={k} s={s} stations={here.stations} /> : page === 'alerts' ? <Alerts key={k} ov={here} /> : page === 'records' ? <Records key={k} s={s} /> : <Import key={k} ov={here} reload={reload} />)}{!ov && !error && <p>Loading…</p>}</main></div></div>;
}
function Root() {
  const [st, setSt] = useState<{ setup_needed: boolean; user: Me | null } | null>(null), [err, setErr] = useState<string | null>(null);
  const enter = (user: Me | null) => { session.me = user; setErr(null); setSt({ setup_needed: false, user }); };
  useEffect(() => {
    api('auth/state').then((s) => { session.me = s.user; setSt(s); }, (e) => setErr(e.message));
    const f = () => enter(null); addEventListener('signed-out', f); return () => removeEventListener('signed-out', f);
  }, []);
  const out = () => api('auth/logout', 'POST', {}).then(() => enter(null), (e) => alert(`Not signed out: ${e.message}`));
  if (!st) return <main><Err e={err} />{!err && <p>Loading…</p>}</main>;
  if (!st.user) return <Login setup={st.setup_needed} done={enter} />;
  return st.user.must_change ? <ForcedPassword done={enter} out={out} /> : <App key={st.user.id} me={st.user} out={out} />;
}
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
