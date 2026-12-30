import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Accounts } from './accounts.tsx';
import { api, manila, may, session, today, useApi, type Row, type Site } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { Err, Form, List, RecordEditor, type Field } from './ui.tsx';
import { MODELS } from '../shared/instruments.ts';
import { allow, MIN_PASSWORD, ROLE_NAME, type Perm, type Roles } from '../shared/roles.ts';
import { DEFAULT_LIMITS } from '../shared/rules.ts';

const StationMap = lazy(() => import('./map.tsx'));
export interface Area { code: string; name: string; short: string | null; zentra: boolean }
export interface Ctx { areas: Area[]; area?: Area; /** of the chosen area */ stations: Row[]; /** of every area this account may see */ all: Row[]; configured: Record<string, boolean>; reload: () => void; choose: (pa: string) => void; setSite: (s: Site) => void }
export const initials = (n: string) => (n.trim().split(/[\s.]+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join('') || '?').toUpperCase();
const admin = () => session.me?.role === 'admin', has = (...p: Perm[]) => !!session.me && allow(session.me, ...p);
const count = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Runs a save and shows its result beside the button. */
function useRun() {
  const [err, setErr] = useState<string | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<string | void>) => { setErr(null); setMsg(''); setBusy(true); try { setMsg((await f()) || 'Saved'); } catch (e: any) { setErr(e.message); } setBusy(false); };
  return { err, msg, busy, run, note: <><Err e={err} />{msg && <p role="status">{msg}</p>}</> };
}
const Text = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="f"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
function Secret({ label, value, set, auto, hint }: { label: string; value: string; set: (v: string) => void; auto: string; hint?: string }) {
  const [show, setShow] = useState(false);
  return <div className="f"><label htmlFor={`s-${label}`}>{label}</label><span className="pw"><input id={`s-${label}`} type={show ? 'text' : 'password'} autoComplete={auto} value={value} onChange={(e) => set(e.target.value)} /><button type="button" className="eye" aria-label={show ? 'Hide' : 'Show'} onClick={() => setShow(!show)}><Icon n={show ? 'eye' : 'eyeoff'} s={16} /></button></span>{hint && <small>{hint}</small>}</div>;
}
const Sub = ({ i, t }: { i: IconName; t: string }) => <h3 className="seth"><Icon n={i} s={16} />{t}</h3>;
const Me = () => { const m = session.me!; return <div className="mecard"><span className="av">{initials(m.name || m.username)}</span><span><b>{m.name || m.username}</b><small>{m.username} · {m.role === 'admin' ? 'All protected areas' : session.area || 'No protected area'}</small></span><span className="badge">{ROLE_NAME[m.role]}</span></div>; };

function Account() {
  const [v, set] = useState({ current: '', password: '', repeat: '' }), { err, msg, busy, run } = useRun();
  return <><Me /><Sub i="key" t="Change password" /><form noValidate onSubmit={(e) => { e.preventDefault(); run(async () => {
    if (!v.current) throw new Error('Enter your current password.');
    if (v.password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters for the password.`);
    if (v.password !== v.repeat) throw new Error('The two passwords do not match.');
    await api('auth/password', 'POST', { current: v.current, password: v.password }); set({ current: '', password: '', repeat: '' }); return 'Password changed. Other devices were signed out.';
  }); }}><Secret label="Current password" auto="current-password" value={v.current} set={(x) => set({ ...v, current: x })} /><Secret label="New password" auto="new-password" value={v.password} set={(x) => set({ ...v, password: x })} hint={`At least ${MIN_PASSWORD} characters. You stay signed in here; other devices are signed out.`} /><Secret label="Repeat new password" auto="new-password" value={v.repeat} set={(x) => set({ ...v, repeat: x })} />
    <Err e={err} /><div className="end">{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy}>Change password</button></div></form></>;
}
function Title({ c }: { c: Ctx }) {
  const [v, set] = useState(session.site), { err, msg, busy, run } = useRun();
  const pick = (f?: File) => f && run(async () => { if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type)) throw new Error('Use an SVG, PNG, JPG or WebP image.'); if (f.size > 200 * 1024) throw new Error('The logo must be under 200 KB.'); const logo = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The file could not be read.')); r.readAsDataURL(f); }); set({ ...v, logo }); return 'Logo ready. Save to use it.'; });
  return <form onSubmit={(e) => { e.preventDefault(); run(async () => c.setSite(await api('site', 'PUT', { name: v.name, subtitle: v.subtitle, logo: v.logo }))); }}>
    <div className="f"><span className="lb">Logo</span><div className="logo-r"><span className="logo-b">{v.logo ? <img src={v.logo} alt="Logo" /> : <Icon n="rain" s={34} />}</span><span><span className="acts"><label className="btn">Upload logo<input type="file" accept=".svg,.png,.jpg,.jpeg,.webp" aria-label="Upload logo" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>{v.logo && <button type="button" onClick={() => set({ ...v, logo: '' })}>Remove</button>}</span><small>SVG, PNG, JPG or WebP, up to 200 KB.</small></span></div></div>
    <Text label="Portal name"><input value={v.name} maxLength={60} required onChange={(e) => set({ ...v, name: e.target.value })} /></Text><Text label="Second title" hint="Shown on the sign-in page and in the browser tab."><input value={v.subtitle} maxLength={120} onChange={(e) => set({ ...v, subtitle: e.target.value })} /></Text>
    <Err e={err} /><div className="end">{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy}>Save settings</button></div></form>;
}
const Rich = ({ t }: { t: string }) => <div className="rich">{t.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p.split(/\*\*(.+?)\*\*/).map((x, j) => (j % 2 ? <b key={j}>{x}</b> : x))}</p>)}</div>;
function About({ c }: { c: Ctx }) {
  const [v, set] = useState(session.site), [see, setSee] = useState(false), { err, msg, busy, run } = useRun();
  const show = <><Rich t={v.about} />{v.dpo && <p className="soft">Data Protection Officer: {v.dpo}</p>}<p className="soft">Developed by John Paul V. Ibo</p></>;
  if (!admin()) return show;
  return <form onSubmit={(e) => { e.preventDefault(); run(async () => c.setSite(await api('site', 'PUT', { about: v.about, dpo: v.dpo }))); }}>{see ? show : <><Text label="About this system" hint="Leave an empty line between paragraphs. Put **two stars** around bold words."><textarea rows={11} maxLength={6000} value={v.about} onChange={(e) => set({ ...v, about: e.target.value })} /></Text><Text label="Data Protection Officer contact" hint="Shown in the Privacy Notice."><input maxLength={300} value={v.dpo} onChange={(e) => set({ ...v, dpo: e.target.value })} /></Text></>}
    <Err e={err} /><div className="end">{msg && <span role="status">{msg}</span>}<button type="button" onClick={() => setSee(!see)}>{see ? 'Edit' : 'Preview'}</button><button className="primary" disabled={busy}>Save</button></div></form>;
}
/** Which protected area the section changes. Administrators can switch here. */
const AreaPick = ({ c }: { c: Ctx }) => <div className="areabar"><Icon n="pin" s={16} />{c.areas.length > 1 ? <select aria-label="Protected area of these settings" value={c.area?.code} onChange={(e) => c.choose(e.target.value)}>{c.areas.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</select> : <b>{c.area?.name ?? 'No protected area'}</b>}</div>;
const NoStation = () => <p className="soft">This protected area has no station yet.{admin() ? ' Add it under Stations and instruments.' : ''}</p>;

/** The key and the loggers of one protected area. Every call names the area, whatever is chosen in the top bar. */
function ZentraArea({ c, area }: { c: Ctx; area: Area }) {
  const pa = `?pa=${area.code}`, stations = c.all.filter((s) => s.pa === area.code);
  const { data, error, reload } = useApi<{ key: 'own' | 'shared' | null; hint: string | null }>(`zentra${pa}`), [key, setKey] = useState(''), k = useRun(), t = useRun(), [auto, setAuto] = useState<Record<string, boolean>>({});
  return <><Sub i="key" t="API key" /><p className="soft">This key reads every logger of {area.name}. It is stored encrypted and is never shown again.</p><Err e={error} />
    {data && <div className="line-r"><span>{data.key === 'own' ? <>Key saved, ending in <b>{data.hint}</b></> : data.key === 'shared' ? 'Using the key shared by all areas' : 'No key saved'}</span>{data.key === 'own' && <button type="button" disabled={k.busy} onClick={() => confirm(`Remove the ZENTRA key of ${area.name}? Automatic sync stops.`) && k.run(async () => { await api(`zentra${pa}`, 'DELETE'); reload(); c.reload(); return 'Key removed'; })}>Remove</button>}</div>}
    <form onSubmit={(e) => { e.preventDefault(); k.run(async () => { await api(`zentra${pa}`, 'PUT', { key }); setKey(''); reload(); c.reload(); return 'Key saved'; }); }}><Secret label={data?.key === 'own' ? 'Replace the key' : 'ZENTRA Cloud API key'} auto="off" value={key} set={setKey} hint="Copy it from the API page of your ZENTRA Cloud account." /><Err e={k.err} /><div className="end">{k.msg && <span role="status">{k.msg}</span>}<button className="primary" disabled={!key.trim() || k.busy}>Save key</button></div></form>
    <hr /><Sub i="cloud" t="Loggers" />{!stations.length && <p className="soft">No logger yet.</p>}{stations.map((s) => <div className="box" key={s.id}><div className="line-r"><span><b>{s.name}</b><small>{s.id}{s.last_sync_at ? `, last synced ${manila(s.last_sync_at)}` : ', not synced yet'}</small></span><span className="acts"><button disabled={t.busy} onClick={() => t.run(async () => { const r = await api<{ sensors: string[]; readings: number; last: number | null }>(`zentra/test${pa}`, 'POST', { station: s.id }); return r.sensors.length ? `Connected. Sensors found: ${r.sensors.join(', ')}. ${count(r.readings, 'reading')} in the last 24 hours.` : 'Connected, but this logger sent nothing in the last 24 hours.'; })}>Test connection</button><button disabled={t.busy} onClick={() => t.run(async () => { await api(`zentra/sync${pa}`, 'POST', { station: s.id }); c.reload(); return 'Synced'; })}>Sync now</button></span></div>
      {s.last_sync_error && <p className="err">{s.last_sync_error}</p>}
      <label className="line-r sw-r"><span><b>Automatic sync</b><small>Reads new data and checks the station every 15 minutes.</small></span><input className="sw" type="checkbox" checked={auto[s.id] ?? !!s.auto_sync} disabled={t.busy} onChange={(e) => { const on = e.target.checked; setAuto({ ...auto, [s.id]: on }); t.run(async () => { try { await api(`stations/${s.id}${pa}`, 'PUT', { auto_sync: on ? 1 : 0 }); } catch (x) { setAuto({ ...auto, [s.id]: !on }); throw x; } c.reload(); return on ? 'Automatic sync is on' : 'Automatic sync is off'; }); }} /></label>
      <Text label="Subscription ends"><input type="date" defaultValue={s.subscription_ends ?? ''} onBlur={(e) => { const d = e.target.value; if (d !== (s.subscription_ends ?? '')) t.run(async () => { await api(`stations/${s.id}${pa}`, 'PUT', { subscription_ends: d }); c.reload(); }); }} /></Text>{admin() && !s.ts && <div className="end"><button className="danger" disabled={t.busy} onClick={() => confirm(`Remove ${s.name}, ${s.id}? It has no readings yet.`) && t.run(async () => { await api(`stations/${s.id}${pa}`, 'DELETE'); c.reload(); return 'Logger removed'; })}>Remove logger</button></div>}</div>)}{t.busy ? <p role="status">Working…</p> : t.note}</>;
}
const NONE = { area: '', id: '', name: '', key: '' };
function AddZentra({ c, start, done, cancel }: { c: Ctx; start: string; done: (code: string) => void; cancel: () => void }) {
  const [v, set] = useState({ ...NONE, area: start }), [pick, setPick] = useState(['ZL6 Data Logger']), r = useRun(), on = (k: keyof typeof NONE) => (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value });
  const old = c.areas.find((a) => a.name.toLowerCase() === v.area.trim().toLowerCase() || a.short?.toLowerCase() === v.area.trim().toLowerCase());
  return <form onSubmit={(e) => { e.preventDefault(); r.run(async () => { const x = await api<{ code: string }>('zentra-add', 'POST', { ...v, instruments: pick }); c.reload(); done(x.code); }); }}><Sub i="plus" t="Add ZENTRA" />
    <Text label="Protected area" hint={!v.area.trim() ? 'Type a new name, or pick one already listed.' : old ? `Adds a logger to ${old.name}.` : 'New protected area. It gets its own database.'}><input list="zentra-areas" value={v.area} autoComplete="off" onChange={on('area')} /></Text><datalist id="zentra-areas">{c.areas.map((a) => <option key={a.code} value={a.name} />)}</datalist>
    <div className="form"><Text label="Logger serial"><input value={v.id} placeholder="z6-00000" autoComplete="off" onChange={on('id')} /></Text><Text label="Station name"><input value={v.name} autoComplete="off" onChange={on('name')} /></Text></div>
    <Secret label="ZENTRA Cloud API key" auto="off" value={v.key} set={(key) => set({ ...v, key })} hint={old?.zentra ? 'This area already has a key. Leave this empty to keep it.' : 'You can also add it later.'} />
    <fieldset><legend>Instruments installed</legend>{MODELS.map((m) => <label key={m.name}><input type="checkbox" checked={pick.includes(m.name)} onChange={(e) => setPick(e.target.checked ? [...pick, m.name] : pick.filter((x) => x !== m.name))} />{m.name}</label>)}</fieldset>
    <Err e={r.err} /><div className="end"><button type="button" onClick={cancel}>Cancel</button><button className="primary" disabled={r.busy || !v.area.trim() || !v.id.trim() || !v.name.trim()}>{r.busy ? 'Adding…' : 'Add ZENTRA'}</button></div></form>;
}
function Zentra({ c }: { c: Ctx }) {
  const [open, setOpen] = useState(c.areas.length === 1 ? c.areas[0].code : ''), [add, setAdd] = useState<string | null>(null), r = useRun(), area = c.areas.find((a) => a.code === open);
  if (add !== null) return <AddZentra c={c} start={add} cancel={() => setAdd(null)} done={(code) => { setAdd(null); setOpen(code); }} />;
  if (area) return <>{c.areas.length > 1 && <button className="tbtn backto" onClick={() => setOpen('')}><Icon n="chev" s={14} />All ZENTRA connections</button>}<h3 className="za">{area.name}</h3><ZentraArea key={area.code} c={c} area={area} /></>;
  return <><div className="line-r"><p className="soft">Each protected area has its own loggers and its own ZENTRA Cloud key.</p>{admin() && <button className="primary" onClick={() => setAdd('')}><Icon n="plus" s={16} />Add ZENTRA</button>}</div>
    <ul className="list zlist">{c.areas.map((a) => { const mine = c.all.filter((s) => s.pa === a.code); return <li key={a.code}><span><b>{a.name}</b><br /><span className="soft">{mine.length ? mine.map((s) => `${s.name}, ${s.id}`).join(' · ') : 'No logger yet'}</span></span><span className="acts">{mine.length > 0 && <span className="badge">{!a.zentra ? 'No key' : mine.some((s) => s.auto_sync) ? 'Syncing' : 'Key saved'}</span>}{mine.length ? <button onClick={() => setOpen(a.code)}>Open</button> : admin() && <><button onClick={() => setAdd(a.name)}>Add logger</button><button className="danger" disabled={r.busy} onClick={() => confirm(`Remove ${a.name} from the list of protected areas?`) && r.run(async () => { await api(`area-name/${a.code}`, 'DELETE'); c.reload(); return 'Removed'; })}>Remove</button></>}</span></li>; })}</ul>{r.note}</>;
}
const STATION: Field[] = [['name', 'Station name'], ['office', 'Office'], ['location', 'Location'], ['elevation_m', 'Elevation (m)', 'number'], ['installed_on', 'Date installed', 'date'], ['background', 'Background for the report introduction', 'long']];
function Stations({ c }: { c: Ctx }) {
  const [pick, setPick] = useState(['ZL6 Data Logger']), a = useRun(), n = useRun(), [name, setName] = useState(c.area?.name ?? ''), [id, setId] = useState(''), [st, setSt] = useState('');
  return <>{admin() && <><Sub i="pin" t="Protected area" /><form onSubmit={(e) => { e.preventDefault(); n.run(async () => { await api(`area-name/${c.area!.code}`, 'PUT', { name }); c.reload(); }); }}><Text label={`Full name of ${c.area?.short || c.area?.code}`} hint="Used in the menus and in the report."><input value={name} onChange={(e) => setName(e.target.value)} /></Text><Err e={n.err} /><div className="end">{n.msg && <span role="status">{n.msg}</span>}<button className="primary" disabled={n.busy || name.trim() === c.area?.name}>Save name</button></div></form><hr /></>}
    {!c.stations.length && !admin() && <NoStation />}{c.stations.map((s) => <div key={s.id}><Sub i="rain" t={`${s.name}, ${s.id}`} /><Form button="Save station" fields={STATION} init={Object.fromEntries(STATION.map(([k]) => [k, s[k]]))} onSave={async (v) => { await api(`stations/${s.id}`, 'PUT', v); c.reload(); }} /><Sub i="gauge" t="Instruments of this station" /><p className="soft">List only what is installed here. The pages and the report follow this list.</p><RecordEditor kind="instruments" station={s.id} /><hr /></div>)}
    {admin() && <><Sub i="plus" t="Add a station" /><form onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api('stations', 'POST', { id: id.trim(), name: st, instruments: pick }); setId(''); setSt(''); c.reload(); return 'Station added'; }); }}><div className="form"><Text label="Logger serial"><input value={id} placeholder="z6-00000" onChange={(e) => setId(e.target.value)} /></Text><Text label="Station name"><input value={st} onChange={(e) => setSt(e.target.value)} /></Text></div><fieldset><legend>Instruments installed</legend>{MODELS.map((m) => <label key={m.name}><input type="checkbox" checked={pick.includes(m.name)} onChange={(e) => setPick(e.target.checked ? [...pick, m.name] : pick.filter((x) => x !== m.name))} />{m.name}</label>)}</fieldset><Err e={a.err} /><div className="end">{a.msg && <span role="status">{a.msg}</span>}<button className="primary" disabled={!id.trim() || !st.trim() || a.busy}>Add station</button></div></form></>}</>;
}
const LIMITS: Field[] = [['signalWarn', 'Signal warning below %', 'number'], ['signalCrit', 'Signal critical below %', 'number'], ['battWarn', 'Battery warning below %', 'number'], ['battCrit', 'Battery critical below %', 'number'], ['offlineMin', 'Offline after minutes', 'number'], ['tiltDeg', 'Tilt warning above °', 'number']];
function AlertSet({ c }: { c: Ctx }) {
  const names = Object.fromEntries(c.stations.map((s) => [s.id, s.name])), on = (l: string, b: boolean) => <div className="line-r"><span>{l}</span><span className="badge">{b ? 'Ready' : 'Not set up'}</span></div>;
  return <><Sub i="bell" t="Who receives alerts" /><List table="contacts" add="Add a contact" show={(r) => <><b>{r.name}</b><br /><span className="soft">{r.channel}: {r.address} ({r.station_id ? names[r.station_id] : 'all stations of this area'}{r.critical_only ? ', critical only' : ''})</span></>} fields={[['name', 'Name'], ['channel', 'Channel', ['', 'telegram', 'email']], ['address', 'Telegram chat ID or email'], ['station_id', 'Station (empty = all)', ['', ...c.stations.map((s) => s.id)]], ['critical_only', 'Critical alerts only', 'check']]} /><hr />
    <Sub i="signal" t="Sending" />{on('Telegram', c.configured.telegram)}{on('Email', c.configured.email)}<hr />
    {!c.stations.length && <NoStation />}{c.stations.map((s) => <div key={s.id}><Sub i="gauge" t={`Limits of ${s.name}`} /><Form button="Save limits" fields={LIMITS} init={{ ...DEFAULT_LIMITS, ...JSON.parse(s.limits) }} onSave={async (v) => { if (LIMITS.some(([k]) => typeof v[k] !== 'number')) throw new Error('Every limit needs a number.'); await api(`stations/${s.id}`, 'PUT', { limits: JSON.stringify(v) }); c.reload(); }} /></div>)}</>;
}
function MapSet({ c }: { c: Ctx }) {
  const s0 = c.stations[0], [sid, setSid] = useState(s0?.id), s = c.stations.find((x) => x.id === sid) ?? s0, saved = useApi<{ base?: string; boundary?: string }>('area');
  const [at, setAt] = useState<{ lat: number | null; lon: number | null }>({ lat: s?.lat ?? null, lon: s?.lon ?? null }), [base, setBase] = useState<string>(), [edge, setEdge] = useState<string>(), r = useRun();
  if (!s) return <NoStation />;
  const n = (v: string) => (v === '' ? null : Number(v)), line = edge ?? saved.data?.boundary ?? '';
  const save = () => r.run(async () => { if ((at.lat == null) !== (at.lon == null) || Math.abs(at.lat ?? 0) > 90 || Math.abs(at.lon ?? 0) > 180) throw new Error('Enter both latitude and longitude.'); await api(`stations/${s.id}`, 'PUT', at); if (base !== undefined || edge !== undefined) { await api('area', 'PUT', { ...(base && { base }), ...(edge !== undefined && { boundary: edge }) }); saved.reload(); } c.reload(); });
  return <form onSubmit={(e) => { e.preventDefault(); save(); }}>{c.stations.length > 1 && <Text label="Station"><select value={s.id} onChange={(e) => { const x = c.stations.find((y) => y.id === e.target.value)!; setSid(x.id); setAt({ lat: x.lat, lon: x.lon }); }}>{c.stations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Text>}
    <p className="soft">Click the map or drag the marker to place the station.</p><Suspense fallback={<div className="map" />}><StationMap key={s.id} lat={at.lat} lon={at.lon} base={base ?? saved.data?.base ?? 'satellite'} boundary={line} onMove={(lat, lon) => setAt({ lat, lon })} /></Suspense>
    <div className="form three"><Text label="Latitude"><input type="number" step="any" value={at.lat ?? ''} onChange={(e) => setAt({ ...at, lat: n(e.target.value) })} /></Text><Text label="Longitude"><input type="number" step="any" value={at.lon ?? ''} onChange={(e) => setAt({ ...at, lon: n(e.target.value) })} /></Text><Text label="Background"><select value={base ?? saved.data?.base ?? 'satellite'} onChange={(e) => setBase(e.target.value)}><option value="satellite">Satellite</option><option value="street">Street</option></select></Text></div>
    <div className="f"><span className="lb">Boundary of the protected area</span><span className="acts"><label className="btn">{line ? 'Replace file' : 'Upload file'}<input type="file" accept=".geojson,.json,.kml" aria-label="Boundary file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) r.run(async () => { setEdge((await import('./map.tsx')).readBoundary(f.name, await f.text())); return 'Boundary read. Save to keep it.'; }); }} /></label>{line && <button type="button" onClick={() => setEdge('')}>Remove</button>}</span><small>GeoJSON or KML, in latitude and longitude (WGS 84).</small></div>
    <Err e={r.err} /><div className="end">{r.msg && <span role="status">{r.msg}</span>}<button className="primary" disabled={r.busy}>Save map</button></div></form>;
}

const MATRIX: [group: string, icon: IconName, rows: [Perm, string][]][] = [
  ['Database', 'db', [['records', 'See disasters, programs and data requests'], ['add', 'Add and edit records'], ['delete', 'Remove records'], ['import', 'Import readings from a CSV file']]],
  ['Report', 'file', [['reports', 'Open and download reports'], ['genreport', 'Edit report text and images']]],
  ['Station', 'rain', [['fix', 'Mark a gauge as cleaned and notify the team'], ['st_station', 'Settings: station and instruments'], ['st_zentra', 'Settings: ZENTRA'], ['st_alerts', 'Settings: alerts'], ['st_map', 'Settings: map']]],
];
function RoleManager() {
  const { data, error } = useApi<Roles>('roles'), [mine, setMine] = useState<Roles | null>(null), v = mine ?? data, { err, msg, busy, run } = useRun(), R = ['viewer', 'user'] as const;
  if (!v) return <Err e={error} />;
  return <><p className="soft">Choose what encoders and viewers can do in their own protected area. Accounts and system settings always stay with administrators.</p>
    <div className="matrix"><table><thead><tr><th>Actions</th><th>Viewer</th><th>Encoder</th><th>Admin</th></tr></thead>{MATRIX.map(([g, i, rows]) => <tbody key={g}><tr className="grp"><th colSpan={4} scope="rowgroup"><span><Icon n={i} s={15} />{g}</span></th></tr>{rows.map(([p, l]) => <tr key={p}><td>{l}</td>{R.map((r) => <td key={r}><input type="checkbox" aria-label={`${l}: ${ROLE_NAME[r]}`} checked={v[r][p]} onChange={(e) => setMine({ ...v, [r]: { ...v[r], [p]: e.target.checked } })} /></td>)}<td><input type="checkbox" checked disabled aria-label={`${l}: Admin, always on`} /></td></tr>)}</tbody>)}</table></div>
    <Err e={err} /><div className="end"><button className="tbtn" disabled={busy} onClick={() => confirm('Put every role back to the default permissions?') && run(async () => setMine(await api('roles', 'PUT', { reset: true })))}>Reset to defaults</button><span className="grow" />{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy || !mine} onClick={() => run(async () => setMine(await api('roles', 'PUT', { roles: v })))}>Save roles</button></div></>;
}

const size = (b: number) => (b < 1e6 ? `${(b / 1e3).toFixed(0)} KB` : `${(b / 1e6).toFixed(1)} MB`), pct = (a: number, b: number) => (a / b) * 100;
const Meter = ({ v, of, sm, label }: { v: number; of: number; sm?: boolean; label: string }) => <div className={`meter${sm ? ' sm' : ''}${pct(v, of) >= 90 ? ' bad' : pct(v, of) >= 70 ? ' warn' : ''}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={of} aria-valuenow={v}><i style={{ width: `${Math.max(v ? 1 : 0, Math.min(100, pct(v, of)))}%` }} /></div>;
const share = (v: number, of: number) => { const p = pct(v, of); return p > 0 && p < 1 ? 'under 1%' : `${p.toFixed(0)}%`; };
const NAMES: Record<string, string> = { readings: 'readings', events: 'disasters and programs', data_requests: 'data requests', instruments: 'instruments', alerts: 'alerts', report_texts: 'report texts', users: 'accounts', sessions: 'sign-ins', protected_areas: 'protected areas', site_settings: 'settings' };
function Storage() {
  const { data, error, reload } = useApi<{ checked: number; databases: { code: string | null; name: string; bytes: number; tables: Record<string, number> }[] }>('storage');
  if (!data) return error ? <Err e={error} /> : <p className="soft">Counting records…</p>;
  const all = data.databases.reduce((a, d) => a + d.bytes, 0);
  return <><div className="card2"><span className="soft">Used by this system</span><strong>{size(all)}<small> of 5 GB</small></strong><Meter v={all} of={5e9} label="Total storage" /><small>{share(all, 5e9)} of the free storage of the Cloudflare account.</small></div><h3>Databases</h3>
    {data.databases.map((d) => <div className="card2" key={d.name}><div className="line-r"><b>{d.name}</b><span>{size(d.bytes)} of 500 MB</span></div><Meter sm v={d.bytes} of={5e8} label={`Storage of ${d.name}`} /><small>{Object.entries(d.tables).filter(([, n]) => n).map(([t, n]) => `${NAMES[t] ?? t}: ${n.toLocaleString()}`).join(', ').replace(/^./, (x) => x.toUpperCase()) || 'No records yet'}</small></div>)}
    <div className="end"><span className="soft">Checked {manila(data.checked)}</span><button onClick={reload}>Refresh</button></div></>;
}
interface Use { connected: boolean; hint?: string; today: string; free: Record<'requests' | 'rowsRead' | 'rowsWritten', number>; days: Record<string, Record<'requests' | 'errors' | 'rowsRead' | 'rowsWritten', number>> }
function Usage() {
  const { data, error, reload } = useApi<Use>('usage'), [token, setToken] = useState(''), { err, msg, busy, run } = useRun();
  const form = <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api('usage', 'PUT', { token }); setToken(''); reload(); return 'Connected'; }); }}><Secret label="Cloudflare API token" auto="off" value={token} set={setToken} hint="Stored encrypted and never shown again." /><Err e={err} /><div className="end">{msg && <span role="status">{msg}</span>}<button className="primary" disabled={busy || !token.trim()}>{busy ? 'Checking…' : 'Connect'}</button></div></form>;
  if (!data) return error ? <><Err e={error} />{form}</> : <p className="soft">Asking Cloudflare…</p>;
  if (!data.connected) return <><p>Usage comes from Cloudflare and needs a token that can only read statistics.</p><ol><li>In Cloudflare, open <b>My Profile</b>, then <b>API Tokens</b>, then <b>Create Token</b>.</li><li>Choose <b>Create Custom Token</b>.</li><li>Permission: <b>Account</b>, <b>Account Analytics</b>, <b>Read</b>.</li><li>Create it, copy the token and save it here.</li></ol>{form}</>;
  const t = data.days[data.today], L = { requests: 'Requests', rowsRead: 'Database rows read', rowsWritten: 'Database rows written' } as const;
  return <><p className="soft">Whole Cloudflare account, today. The counts start again at 8:00 AM.</p>{(Object.keys(L) as (keyof typeof L)[]).map((k) => <div className="card2" key={k}><span className="soft">{L[k]}</span><strong>{t[k].toLocaleString()}<small> of {data.free[k].toLocaleString()}</small></strong><Meter v={t[k]} of={data.free[k]} label={L[k]} /><small>{share(t[k], data.free[k])} of the free daily limit</small></div>)}
    <h3>Last 7 days</h3><div className="scroll"><table><thead><tr>{['Day', 'Requests', 'Errors', 'Rows read', 'Rows written'].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{Object.entries(data.days).sort(([a], [b]) => (a < b ? 1 : -1)).map(([d, x]) => <tr key={d}><td>{d}</td><td>{x.requests.toLocaleString()}</td><td>{x.errors.toLocaleString()}</td><td>{x.rowsRead.toLocaleString()}</td><td>{x.rowsWritten.toLocaleString()}</td></tr>)}</tbody></table></div>
    <Err e={err} /><div className="end"><button className="tbtn" onClick={() => confirm('Remove the saved Cloudflare token?') && run(async () => { await api('usage', 'DELETE'); reload(); })}>Remove token</button><span className="grow" /><button onClick={reload}>Refresh</button></div></>;
}
const RESTORE = ['stations', 'instruments', 'events', 'data_requests', 'contacts', 'alerts', 'report_texts', 'readings'];
function Backup({ c }: { c: Ctx }) {
  const bin = useApi<Row[]>('bin'), b = useRun(), r = useRun(), [step, setStep] = useState(''), [file, setFile] = useState<{ name: string; pa: string; made: string; tables: Record<string, Row[]> } | null>(null);
  const down = () => b.run(async () => {
    const plan = await api<{ pa: string; tables: Record<string, number>; page: Record<string, number> }>('backup'), tables: Record<string, Row[]> = {}; let total = 0;
    for (const [t, n] of Object.entries(plan.tables)) { tables[t] = []; for (let p = 0; p * plan.page[t] < n; p++) { tables[t].push(...await api<Row[]>(`backup?table=${t}&n=${p}`)); setStep(`Reading ${NAMES[t] ?? t}: ${tables[t].length.toLocaleString()} of ${n.toLocaleString()}`); } total += tables[t].length; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'aws-backup', pa: plan.pa, made: new Date().toISOString(), tables })], { type: 'application/json' })); a.download = `aws-backup-${plan.pa}-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    setStep(''); return `Backup downloaded: ${count(total, 'record')}.`;
  });
  const pick = (f?: File) => f && r.run(async () => { setFile(null); let j: any; try { j = JSON.parse(await f.text()); } catch { throw new Error('This is not a backup file of this system.'); } if (j?.kind !== 'aws-backup' || !j.tables) throw new Error('This is not a backup file of this system.'); if (j.pa !== c.area?.code) throw new Error(`This backup is of ${j.pa}. Choose that protected area first.`); setFile({ name: f.name, ...j }); return ' '; });
  const restore = () => confirm(`Restore ${file!.name} into ${c.area?.name}? Records with the same number or time are replaced by those in the file. Records added since then stay.`) && r.run(async () => {
    let n = 0; for (const t of RESTORE) { const rows = file!.tables[t] ?? [], by = t === 'report_texts' ? 2 : 1000; for (let i = 0; i < rows.length; i += by) { n += (await api<{ restored: number }>('backup', 'POST', { pa: file!.pa, table: t, rows: rows.slice(i, i + by) })).restored; setStep(`Restoring ${NAMES[t] ?? t}: ${Math.min(i + by, rows.length).toLocaleString()} of ${rows.length.toLocaleString()}`); } }
    setStep(''); setFile(null); c.reload(); return `Restored ${count(n, 'record')}.`;
  });
  const what = (x: Row) => { const o = JSON.parse(x.row); return o.name ?? o.requester ?? 'Entry'; }, kind = (x: Row) => { const o = JSON.parse(x.row); return x.tbl === 'events' ? (o.kind === 'disaster' ? 'Disaster' : 'Program') : x.tbl === 'data_requests' ? 'Data request' : x.tbl === 'contacts' ? 'Alert contact' : 'Instrument'; };
  return <><Sub i="down" t="Back up" /><p className="soft">Saves the readings, records, report texts and contacts of this protected area in one file on your computer. Passwords and keys are not included.</p><div className="end left"><button className="primary" disabled={b.busy} onClick={down}>{b.busy ? 'Working…' : 'Back up now'}</button>{b.busy && <span className="soft">{step}</span>}</div>{b.note}<hr />
    <Sub i="up" t="Restore from a file" /><div className="end left"><label className="btn">Choose backup file<input type="file" accept=".json" aria-label="Backup file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label></div>{file && <div className="box"><b>{file.name}</b><p className="soft">Made {manila(Date.parse(file.made) / 1000)}: {Object.entries(file.tables).filter(([, x]) => x.length).map(([t, x]) => `${x.length.toLocaleString()} ${NAMES[t] ?? t}`).join(', ')}</p><button className="primary" disabled={r.busy} onClick={restore}>Restore</button></div>}{r.busy && <p className="soft">{step}</p>}{r.err || r.msg.trim() ? r.note : null}<hr />
    <Sub i="trash" t="Recycle bin" /><p className="soft">Removed records stay here for 30 days.</p><Err e={bin.error} />{bin.data && !bin.data.length && <p>The recycle bin is empty.</p>}<ul className="list">{bin.data?.map((x) => <li key={x.id}><span><b>{what(x)}</b><br /><span className="soft">{kind(x)}, removed {manila(x.deleted_at)}{x.deleted_by ? ` by ${x.deleted_by}` : ''}</span></span><span className="acts"><button onClick={() => r.run(async () => { await api(`bin/${x.id}`, 'POST', {}); bin.reload(); return 'Record restored.'; })}>Restore</button><button onClick={() => confirm('Delete this record forever?') && r.run(async () => { await api(`bin/${x.id}`, 'DELETE'); bin.reload(); return 'Deleted.'; })}>Delete forever</button></span></li>)}</ul></>;
}

interface Section { id: string; label: string; icon: IconName; ok: () => boolean; area?: boolean; wide?: boolean; el: (c: Ctx) => ReactNode }
const GROUPS: Section[][] = [
  [{ id: 'account', label: 'Account', icon: 'user', ok: () => true, el: () => <Account /> }],
  [{ id: 'title', label: 'Title and Logo', icon: 'image', ok: admin, el: (c) => <Title c={c} /> }, { id: 'about', label: 'About', icon: 'info', ok: () => true, el: (c) => <About c={c} /> }],
  [{ id: 'zentra', label: 'ZENTRA', icon: 'cloud', ok: () => has('st_zentra'), el: (c) => <Zentra c={c} /> }, { id: 'stations', label: 'Stations and instruments', icon: 'rain', area: true, ok: () => has('st_station'), el: (c) => <Stations c={c} /> }, { id: 'alerts', label: 'Alerts', icon: 'bell', area: true, ok: () => has('st_alerts'), el: (c) => <AlertSet c={c} /> }, { id: 'map', label: 'Map', icon: 'pin', area: true, ok: () => has('st_map'), el: (c) => <MapSet c={c} /> }],
  [{ id: 'users', label: 'Users', icon: 'users', wide: true, ok: admin, el: (c) => <Accounts areas={c.areas} /> }, { id: 'roles', label: 'Role Manager', icon: 'shield', ok: admin, el: () => <RoleManager /> }],
  [{ id: 'storage', label: 'Data Storage', icon: 'db', ok: admin, el: () => <Storage /> }, { id: 'usage', label: 'Usage', icon: 'pulse', ok: admin, el: () => <Usage /> }, { id: 'backup', label: 'Backup and Restore', icon: 'box', area: true, ok: admin, el: (c) => <Backup c={c} /> }],
];
/** The Settings window: 920 × 720 on a computer, full screen with a list first on a phone. */
export function Settings({ start, close, c }: { start: string; close: () => void; c: Ctx }) {
  const el = useRef<HTMLDialogElement>(null), body = useRef<HTMLDivElement>(null), [sec, setSec] = useState(start), groups = GROUPS.map((g) => g.filter((s) => s.ok())).filter((g) => g.length);
  useEffect(() => { el.current!.showModal(); }, []);
  const s = groups.flat().find((x) => x.id === sec) ?? groups[0][0], go = (id: string) => { setSec(id); body.current?.scrollTo(0, 0); };
  return <dialog ref={el} className={sec ? 'set' : 'set hub'} aria-label="Settings" onCancel={(e) => { if (e.target !== el.current) return; e.preventDefault(); close(); }}>
    <header><button className="iconb back" aria-label="Back to all settings" onClick={() => setSec('')}><Icon n="chev" /></button><div><h2>Settings</h2><p>Your account, the system and your stations.</p></div><h2 className="ph">{sec ? s.label : 'Settings'}</h2><button className="iconb" aria-label="Close settings" onClick={close}><Icon n="x" /></button></header>
    <div className="cols"><nav aria-label="Settings sections"><div className="ph-me"><Me /></div>{groups.map((g) => <div key={g[0].id}>{g.map((x) => <button key={x.id} aria-current={x.id === s.id ? 'page' : undefined} onClick={() => go(x.id)}><Icon n={x.icon} s={15} /><span>{x.label}</span><Icon n="chev" s={14} /></button>)}</div>)}</nav>
      <div className={s.wide ? 'body wide-b' : 'body'} ref={body}><div><h2 className="sd-t">{s.label}</h2>{s.area && <AreaPick c={c} />}{s.area && !c.area ? null : <div key={s.id + (s.area ? c.area?.code : '')}>{s.el(c)}</div>}</div></div></div></dialog>;
}
