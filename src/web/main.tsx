import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import './style.css';
import { Accounts } from './accounts.tsx';
import { ForcedPassword, Login, PasswordForm } from './login.tsx';
import { Analysis } from './analysis.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Overview, Problems } from './overview.tsx';
import { useProblems, type Problem } from './station.ts';
import { ROLE_NAME } from '../shared/roles.ts';
import { api, manila, mayEdit, session, useApi, type Me, type Row } from './api.ts';
import { ReportPage } from './report-page.tsx';
import { Err, Form, Head, List, Modal, RECORD_TITLES, RecordEditor, Tbl, type Field, type RecordKind } from './ui.tsx';
import { parseCsv, type Parsed } from '../shared/csv.ts';
import { DEFAULT_LIMITS } from '../shared/rules.ts';

const Sev = ({ s }: { s: string }) => <span className={'sev ' + s}>{s === 'critical' ? 'Critical' : 'Warning'}</span>;
type Ov = { areas: { code: string; name: string }[]; stations: Row[]; alerts: Row[]; configured: Record<string, boolean> };

function Alerts({ ov, s, problems, reload }: { ov: Ov; s: Row; problems: Problem[]; reload: () => void }) {
  const { data, error, reload: again } = useApi<Row[]>('alerts'), name = (id: string) => ov.stations.find((x) => x.id === id)?.name ?? id;
  return <><Head t="Alerts" sub={s.protected_area || s.name} />
    {!s.auto_sync && <p className="note"><Icon n="bell" />Automatic checks are off. Problems below come from the imported data only. To check every 15 minutes, add the ZENTRA API key and switch on automatic sync in Settings.</p>}
    <section className="narrow"><h2>Open now</h2><Problems s={s} problems={problems} reload={() => { reload(); again(); }} /></section>
    <section><h2 className="gap">History</h2><Err e={error} />{data?.length ? <Tbl head={['Status', 'Station', 'Problem', 'Opened', 'Resolved']} rows={data.map((a) => [a.resolved_at ? 'Resolved' : <Sev s={a.severity} />, name(a.station_id), <><b>{a.title}</b><br /><span className="soft">{a.detail}</span></>, manila(a.opened_at), a.resolved_at ? manila(a.resolved_at) : '–'])} /> : data && <p className="soft">No alerts recorded.</p>}</section></>;
}

function Import({ ov, reload }: { ov: Ov; reload: () => void }) {
  const [p, setP] = useState<Parsed | null>(null), [st, setSt] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [file, setFile] = useState('');
  const pick = async (f?: File) => { setFile(f?.name ?? ''); setErr(null); setMsg(''); setP(null); if (!f) return; try { setP(parseCsv(await f.text())); setSt(ov.stations.find((s) => f.name.includes(s.id))?.id ?? ''); } catch (e: any) { setErr(e.message); } };
  const serial = /z6-\d+/.exec(file)?.[0], wrong = !!st && !!serial && serial !== st;
  const save = async () => { if (wrong && !confirm(`This file is from logger ${serial}, not ${st}. Save it to ${st} anyway?`)) return; setBusy(true); setErr(null); try { for (let i = 0; i < p!.rows.length; i += 1000) { await api(`stations/${st}/readings`, 'POST', p!.rows.slice(i, i + 1000)); setMsg(`Saved ${Math.min(i + 1000, p!.rows.length).toLocaleString()} of ${p!.rows.length.toLocaleString()} readings`); } setP(null); reload(); } catch (e: any) { setErr(`${e.message} You can import the same file again safely.`); } setBusy(false); };
  return <><Head t="Import data" sub={ov.areas[0]?.name} /><label className="drop"><Icon n="up" s={30} w={1.3} /><b>{file || 'Choose a CSV file'}</b><span className="soft">Use the file downloaded from ZENTRA Cloud. Importing it twice does not create duplicates.</span><input type="file" accept=".csv" aria-label="CSV file" onChange={(e) => pick(e.target.files?.[0])} /></label><Err e={err} />{msg && <p role="status">{msg}</p>}
    {p && <section className="check"><h2>Check before saving</h2><ul><li>{p.rows.length.toLocaleString()} readings, {manila(p.rows[0][0]!)} to {manila(p.rows.at(-1)![0]!)}</li><li>{p.found.length} measurements recognised</li><li>{p.missingIntervals} missing intervals, {p.duplicates} duplicates merged, {p.badRows} unreadable rows</li></ul>
      <div className="row"><label>Station <select value={st} onChange={(e) => setSt(e.target.value)}><option value="">Choose…</option>{ov.stations.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}</select></label><button className="primary" disabled={!st || busy} onClick={save}>{busy ? 'Saving…' : 'Save readings'}</button></div>{wrong && <p className="note"><Icon n="bell" />The file name says logger {serial}, but the chosen station is {st}. Check that the data belongs to this protected area.</p>}{serial && !ov.stations.some((s) => s.id === serial) && <p className="note"><Icon n="bell" />Logger {serial} is not a station of this protected area.</p>}</section>}</>;
}

function Records({ s }: { s: Row }) {
  return <><Head t="Records" sub={`${s.protected_area || s.name}. These entries fill the event, instrument and data request tables of the report.`} />
    {(Object.keys(RECORD_TITLES) as RecordKind[]).map((k) => <section className="card" key={k + s.id}><h2>{RECORD_TITLES[k]}</h2><RecordEditor kind={k} station={s.id} /></section>)}</>;
}
function Settings({ ov, areas, reload }: { ov: Ov; areas: Ov['areas']; reload: () => void }) {
  const names = Object.fromEntries(ov.stations.map((s) => [s.id, s.name]));
  const F: Field[] = [['name', 'Station name'], ['office', 'Office'], ['location', 'Location'], ['lat', 'Latitude', 'number'], ['lon', 'Longitude', 'number'], ['elevation_m', 'Elevation (m)', 'number'], ['installed_on', 'Date installed', 'date'], ['subscription_ends', 'ZENTRA subscription ends', 'date'], ['auto_sync', 'Automatic sync and checks every 15 minutes', 'check'], ['background', 'Background for the report introduction', 'long']];
  const L: Field[] = [['signalWarn', 'Signal warning below %', 'number'], ['signalCrit', 'Signal critical below %', 'number'], ['battWarn', 'Battery warning below %', 'number'], ['battCrit', 'Battery critical below %', 'number'], ['offlineMin', 'Offline after minutes', 'number'], ['tiltDeg', 'Tilt warning above °', 'number']];
  const on = (l: string, b: boolean) => <div className="inst"><span>{l}</span><span>{b ? 'Set' : 'Not set'}</span></div>;
  return <><Head t="Settings" sub={`Accounts and connections are for the whole system. Alerts and stations are for ${ov.areas[0]?.name}.`} />
    <Accounts areas={areas} />
    <section className="card"><h2>Connections</h2>{on('ZENTRA Cloud, for automatic data', ov.configured.zentra)}{on('Telegram, for alerts', ov.configured.telegram)}{on('Email, for alerts', ov.configured.email)}</section>
    <section className="card"><h2>Who receives alerts</h2><List table="contacts" show={(r) => <><b>{r.name}</b> {r.channel}: {r.address} ({r.station_id ? names[r.station_id] : 'all stations of this area'}{r.critical_only ? ', critical only' : ''})</>} extra={{}} fields={[['name', 'Name'], ['channel', 'Channel', ['', 'telegram', 'email']], ['address', 'Telegram chat ID or email'], ['station_id', 'Station ID (empty = all)', ['', ...ov.stations.map((s) => s.id)]], ['critical_only', 'Critical alerts only', 'check']]} /></section>
    {ov.stations.map((s) => <details className="card" key={s.id}><summary><b>{s.name}</b> {s.id}</summary><Form button="Save" fields={F} init={Object.fromEntries(F.map(([k]) => [k, s[k]]))} onSave={async (v) => { await api(`stations/${s.id}`, 'PUT', v); reload(); }} /><h3>Alert limits</h3><Form button="Save" fields={L} init={{ ...DEFAULT_LIMITS, ...JSON.parse(s.limits) }} onSave={async (v) => { if (L.some(([k]) => typeof v[k] !== 'number')) throw new Error('Every limit needs a number.'); await api(`stations/${s.id}`, 'PUT', { limits: JSON.stringify(v) }); reload(); }} /></details>)}
    <details className="card"><summary><b>Add a station</b></summary><Form fields={[['id', 'Logger serial, for example z6-29571'], ['name', 'Station name']]} onSave={async (v) => { await api('stations', 'POST', v); reload(); }} /></details></>;
}

const NAV: [page: string, label: string, icon: IconName][] = [['', 'Overview', 'home'], ['analysis', 'Analysis', 'chart'], ['report', 'Report', 'file'], ['records', 'Records', 'table'], ['alerts', 'Alerts', 'bell']];
const MORE: [page: string, label: string, icon: IconName][] = [['import', 'Import data', 'up'], ['settings', 'Settings', 'gear']];
const initials = (n: string) => (n.trim().split(/[\s.]+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('') || '?').toUpperCase();
const allowed = (page: string) => (page === 'settings' ? mayEdit('contacts') : page === 'import' ? mayEdit('stations', 'readings') : true);
const NONE: Row[] = [];
function App({ me, out }: { me: Me; out: () => void }) {
  const [pw, setPw] = useState(false), [note, setNote] = useState('');
  const [hash, setHash] = useState(location.hash), { data: ov, error, reload } = useApi<Ov>('overview'), [sid, setSid] = useState(localStorage.getItem('station') ?? ''), [area, setArea] = useState(localStorage.getItem('pa') ?? '');
  useEffect(() => { const f = () => { setHash(location.hash); scrollTo(0, 0); }; addEventListener('hashchange', f); const t = setInterval(() => document.hidden || reload(), 3e5); return () => { removeEventListener('hashchange', f); clearInterval(t); }; }, []);
  const want = hash.split('/')[1] ?? '', page = allowed(want) ? want : '';
  // An account of one protected area gets only that area from the server. Administrators choose one here.
  const pa = ov?.areas.find((p) => p.code === area) ?? ov?.areas.find((p) => ov.stations.some((x) => x.pa === p.code)) ?? ov?.areas[0];
  session.pa = pa?.code ?? '';
  const here: Ov | null = !ov || !pa ? null : { ...ov, areas: [pa], stations: ov.stations.filter((x) => x.pa === pa.code), alerts: ov.alerts.filter((x) => x.pa === pa.code) };
  const s = here?.stations.find((x) => x.id === sid) ?? here?.stations.find((x) => x.ts) ?? here?.stations[0], k = `${pa?.code} ${s?.id}`;
  const { problems, gauge } = useProblems(s, here?.alerts ?? NONE);
  const choose = (code: string, id = '') => { localStorage.setItem('pa', code); localStorage.setItem('station', id); setArea(code); setSid(id); };
  return <><header className="top"><a className="logo" href="#/"><Icon n="rain" s={24} w={1.9} /><span>Weather Station</span></a>
      <nav aria-label="Main">{NAV.map(([p, l, i]) => <a key={p} href={`#/${p}`} aria-current={page === p ? 'page' : undefined}><Icon n={i} s={18} />{l}{p === 'alerts' && problems.length ? <span className="count">{problems.length}</span> : null}</a>)}</nav>
      <div className="right">{ov && pa && ov.areas.length > 1 && <select className="pa" aria-label="Protected area" value={pa.code} onChange={(e) => choose(e.target.value)}>{ov.areas.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select>}{here && s && here.stations.length > 1 && <select aria-label="Station" value={s.id} onChange={(e) => choose(pa!.code, e.target.value)}>{here.stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
        <details className="me" key={hash}><summary aria-label={`Account: ${me.name || me.username}`}>{initials(me.name || me.username)}</summary><div><p><b>{me.name || me.username}</b><br /><span className="soft">{me.username}, {ROLE_NAME[me.role]}</span></p>{MORE.filter(([p]) => allowed(p)).map(([p, l, i]) => <a key={p} href={`#/${p}`} aria-current={page === p ? 'page' : undefined}><Icon n={i} s={18} />{l}</a>)}<button onClick={() => { setNote(''); setPw(true); }}>Change password</button><button onClick={out}>Sign out</button></div></details></div></header>
      {pw && <Modal title="Change password" close={() => setPw(false)}>{note ? <p role="status">{note}</p> : <PasswordForm done={() => setNote('Password changed. Other devices were signed out.')} />}</Modal>}
      <main><Err e={error} />{ov && !pa && <p className="note">Your account has no protected area yet. Ask an administrator to choose one.</p>}
        {ov && here && (page === 'settings' ? <Settings key={k} ov={here} areas={ov.areas} reload={reload} /> : !s ? <section className="empty"><Icon n="rain" s={48} w={1.2} /><h1>{pa!.name}</h1><p className="soft">{pa!.name} has no weather station yet.</p>{mayEdit('stations') && <a className="btn primary" href="#/settings">Add a station</a>}</section> : page === '' ? <Overview key={k} s={s} problems={problems} gauge={gauge} reload={reload} all={ov.stations} choose={choose} /> : page === 'analysis' ? <Analysis key={k} s={s} /> : page === 'report' ? <ReportPage key={k} s={s} stations={here.stations} /> : page === 'alerts' ? <Alerts key={k} ov={here} s={s} problems={problems} reload={reload} /> : page === 'records' ? <Records key={k} s={s} /> : <Import key={k} ov={here} reload={reload} />)}{!ov && !error && <p>Loading…</p>}</main></>;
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
