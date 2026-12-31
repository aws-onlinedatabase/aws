import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { ago, api, longDay, manila, mayEdit, openSettings, today, useApi, addDays, type Row } from './api.ts';
import { Chart, weatherOption, type Slot } from './charts.tsx';
import { Icon, type IconName } from './icons.tsx';
import { check, dayOf, latest, level, state, STATE, type Tone, type Problem } from './station.ts';
import { Err } from './ui.tsx';
import { Count } from './motion.tsx';
import { modelOf } from '../shared/instruments.ts';
import { compass, heatBand, heatIndex, rhBand, vwcBand, windBand } from '../shared/classify.ts';
import type { Gauge } from '../shared/analysis.ts';
import { CHECK_EVERY, PARAMS, SYNC_EVERY, type Key } from '../shared/params.ts';

const NO_ROWS: Row[] = [];
const StationMap = lazy(() => import('./map.tsx'));
const num = (v: any, k: Key) => (v == null ? '–' : Number(v).toFixed(PARAMS[k][2]));
/** PAGASA intensity classes for the rain of one hour. */
const rainName = (mm: number) => (mm > 30 ? 'Torrential rain' : mm >= 15 ? 'Intense rain' : mm >= 7.5 ? 'Heavy rain' : mm >= 2.5 ? 'Moderate rain' : mm > 0 ? 'Light rain' : 'No rain');
const Cell = ({ i, n, v, u, s }: { i: IconName; n: string; v: string; u: string; s?: string }) => <div className="cell"><span className="soft lab"><Icon n={i} s={19} />{n}</span><strong><Count>{v}</Count><small> {u}</small></strong><span className="soft">{s || '\u00a0'}</span></div>;

const iconOf = (r: string): IconName => (/gauge|ecrn/.test(r) ? 'drop' : /solar|heat/.test(r) ? 'sun' : /rain/.test(r) ? 'rain' : /signal|offline/.test(r) ? 'signal' : /batt/.test(r) ? 'batt' : /wind/.test(r) ? 'wind' : /teros|vwc|stemp/.test(r) ? 'soil' : 'bell');
export function Problems({ s, problems, reload }: { s: Row; problems: Problem[]; reload: () => void }) {
  const [msg, setMsg] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<string>) => { setBusy(true); setErr(null); setMsg(''); try { setMsg(await f()); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const cleaned = () => confirm('Mark the rain gauge as cleaned today? The warning returns if the two gauges disagree again.') && run(async () => { await api(`stations/${s.id}/gauge-cleaned`, 'POST', {}); reload(); return 'Marked as cleaned today.'; });
  const notify = () => confirm(`Send ${problems.length === 1 ? 'this problem' : `these ${problems.length} problems`} to everyone who receives alerts for ${s.name}?`) && run(async () => { const r = await api<{ sent: number; failed: number }>(`stations/${s.id}/notify`, 'POST', {}); return `Sent to ${r.sent} ${r.sent === 1 ? 'person' : 'people'}.${r.failed ? ` ${r.failed} could not be reached.` : ''}`; });
  const edit = mayEdit('stations', 'notify');
  return <>{!problems.length && <p className="soft line">No open problems.</p>}
    {problems.map((p) => <div className={'problem ' + p.severity} key={p.rule}><Icon n={iconOf(p.rule)} s={22} /><div><b>{p.title}</b>{p.severity === 'critical' && <span className="sev critical">Critical</span>}<p className="soft">{p.detail}</p>{edit && p.rule === 'rain_gauge' && <button disabled={busy} onClick={cleaned}>Mark as cleaned</button>}</div></div>)}
    {edit && problems.length > 0 && <p><button disabled={busy} onClick={notify}>Notify the team</button></p>}
    {msg && <p role="status">{msg}</p>}<Err e={err} /></>;
}

const KIT: Record<string, IconName> = { ecrn: 'drop', teros: 'soil', zl6: 'signal', atmos: 'rain' };
interface Port { n: number; name: string; serial: string | null; fw: number | null; pos: number | null; cal: string | null }
interface Device { firmware?: number | null; module?: string | null; every?: number | null; upload?: number | null; hours?: number | null; plan?: string | null; ends?: number | null; lat?: number | null; lon?: number | null; elev?: number | null; since?: number | null; ports?: Port[] }
const deviceOf = (s: Row): Device => (s.device ? JSON.parse(s.device) : {});
/** The port, serial number and height of each instrument, as ZENTRA knows them. */
function fittings(s: Row, inst: Row[]): [string, string][] {
  const d = deviceOf(s), left = [...(d.ports ?? [])];
  return inst.map((x) => {
    const m = modelOf(x.name), at = left.findIndex((q) => m?.match.test(q.name)), port = at < 0 ? null : left.splice(at, 1)[0];
    const more = /zl6/i.test(x.name) ? [s.id, d.firmware && `Firmware ${d.firmware}`] : port ? [`Port ${port.n}`, port.serial, port.pos != null && port.pos !== 0 && (/teros/i.test(x.name) ? `${Math.abs(port.pos)} cm deep` : `${port.pos} cm high`)] : [];
    return [x.name, more.filter(Boolean).join(' · ')] as [string, string];
  }).filter(([, v]) => v);
}
/** Each instrument once. Words appear only when something needs them; the port and serial number are under Station details. */
function Kit({ s, problems, inst }: { s: Row; problems: Problem[]; inst: Row[] }) {
  const live = state(s) === 'online';
  return <ul className="kit" aria-label="Instruments">{inst.map((x) => {
    const { kind: k, problem: p } = check(x.name, problems), idle = x.status && x.status !== 'Operational', ok = !p && !idle && live;
    const word = p ? p.title : idle ? x.status : live ? 'No problem found' : s.auto_check ? 'No new data' : x.status || 'No status';
    return <li key={x.id} title={word}><Icon n={KIT[k] ?? 'gauge'} s={17} /><b>{x.name}</b><span className={`st ${p ? (p.severity === 'critical' ? 'bad' : 'warn') : ok ? 'ok' : 'off'}`}><span className={ok ? 'sr' : undefined}>{word}</span></span></li>;
  })}</ul>;
}
/** Where the station is and how it is set up, as in ZENTRA Cloud. */
function Site({ s, inst }: { s: Row; inst: Row[] }) {
  const d = deviceOf(s), lat = s.lat ?? d.lat, lon = s.lon ?? d.lon, day = (t: number) => longDay(dayOf(t)), ends = s.subscription_ends as string | null, left = ends ? Math.round((Date.parse(ends) - Date.parse(today())) / 864e5) : 0;
  const every = (m: number) => (m % 60 ? `Every ${m} minutes` : m === 60 ? 'Every hour' : `Every ${m / 60} hours`), elev = s.elevation_m ?? d.elev;
  const rows = ([['Place', s.location], ['Coordinates', lat != null && lon != null && `${(+lat).toFixed(5)}, ${(+lon).toFixed(5)}`], ['Elevation', elev != null && `${elev} m`], ['Records', d.every && every(d.every)], ['Uploads', d.upload && `${every(d.upload)}${d.hours ? `, ${Math.round((d.hours * 60) / d.upload)} a day` : ''}`],
    ['Network', d.module?.replace(/\s*\([^)]*\)$/, '')], ['Data since', d.since && day(d.since)], ['ZENTRA subscription', ends && (left < 0 ? `Ended ${longDay(ends)}` : `Until ${longDay(ends)}`)], ...fittings(s, inst)] as [string, string | false | null | undefined][]).filter(([, v]) => v);
  const map = lat != null && lon != null;
  return !map && !rows.length ? null : <section className="others"><h2>Station details</h2><div className={map && rows.length ? 'site' : 'site solo'}>{map && <Suspense fallback={<div className="map" />}><StationMap lat={+lat} lon={+lon} /></Suspense>}{rows.length > 0 && <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}</div></section>;
}

/** The state of the logger and its instruments, as ZENTRA Cloud shows it, so its website is not needed. */
function Status({ s, problems, inst }: { s: Row; problems: Problem[]; inst: Row[] }) {
  const st = state(s), Item = ({ l, v, n, tone }: { l: string; v: string; n: string; tone: Tone }) => <div title={n}><span className="soft">{l}</span><b className={`st ${tone}`}>{v}</b><span className={tone === 'ok' ? 'sr' : 'soft'}>{n}</span></div>;
  if (!s.auto_check) return <section className="status"><div className="offline"><div><b className="st off">Status check is off</b><span className="soft">Alerts for battery, signal and instruments start when it is on.{mayEdit('zentra') ? '' : ' Ask your administrator to switch it on.'}</span></div>{mayEdit('zentra') && <button onClick={() => openSettings('zentra')}>Set up ZENTRA</button>}</div>{inst.length > 0 && <Kit s={s} problems={problems} inst={inst} />}</section>;
  const now = latest(s), every = (list: readonly (readonly [number, string])[], n: number) => list.find(([x]) => x === n)?.[1] ?? '';
  const bad = problems.some((p) => p.severity === 'critical'), live = st === 'online', sig = level(now, 'signal'), batt = level(now, 'batt'), old = live ? '' : ', last known';
  return <section className="status" aria-label="Station status"><div className="sline">
      <Item l="Logger" v={live ? 'Online' : st === 'none' ? 'Waiting for data' : 'Offline'} n={now.ts ? `Last data ${ago(now.ts)}` : 'No data yet'} tone={live ? 'ok' : st === 'none' ? 'off' : 'bad'} />
      <Item l="Condition" v={bad ? 'Critical' : problems.length ? 'Needs attention' : live ? 'Normal' : 'Unknown'} n={problems.length ? `${problems.length} open ${problems.length === 1 ? 'problem' : 'problems'}` : live ? 'No open problems' : 'Waiting for new data'} tone={bad ? 'bad' : problems.length ? 'warn' : live ? 'ok' : 'off'} />
      <Item l="Battery" v={now.batt == null ? '–' : `${num(now.batt, 'batt')}%`} n={batt.word + old} tone={live ? batt.tone : 'off'} /><Item l="Signal" v={now.signal == null ? '–' : `${num(now.signal, 'signal')}%`} n={sig.word + old} tone={live ? sig.tone : 'off'} />
      <Item l="Status check" v={s.last_check_at ? ago(s.last_check_at) : 'Not yet'} n={s.last_check_error ? 'Failed, tries again' : every(CHECK_EVERY, s.check_every)} tone={s.last_check_error ? 'warn' : s.last_check_at ? 'ok' : 'off'} />
      <Item l="Data sync" v={!s.auto_sync ? 'Off' : s.last_sync_at ? ago(s.last_sync_at) : 'Not yet'} n={!s.auto_sync ? 'New readings are not saved' : s.last_sync_error ? 'Failed, tries again' : s.behind ? `${s.behind === 2 ? 'Stopped, saved' : 'Saved'} up to ${longDay(new Date((s.ts + 28800) * 1000).toISOString().slice(0, 10))}` : every(SYNC_EVERY, s.sync_every)} tone={!s.auto_sync || !s.last_sync_at ? 'off' : s.last_sync_error ? 'warn' : 'ok'} /></div>
    {inst.length > 0 && <Kit s={s} problems={problems} inst={inst} />}</section>;
}

export function Overview({ s, problems, gauge, reload, all, choose }: { s: Row; problems: Problem[]; gauge: Gauge; reload: () => void; all: Row[]; choose: (pa: string, id: string) => void }) {
  const day = s.ts ? dayOf(s.ts) : '', st = state(s), others = all.filter((x) => x.id !== s.id || x.pa !== s.pa);
  const { data, error } = useApi<Row[]>(s.ts ? `stations/${s.id}/readings?from=${addDays(day, -1)}&to=${day}&at=${s.ts}` : null);
  const v = useMemo(() => {
    if (!data?.length) return null;
    const sum = (a: Row[]) => { const n = a.map((r) => r[gauge]).filter((x) => x != null); return n.length ? n.reduce((p, x) => p + x, 0) : null; };
    const vals = (a: Row[], k: string) => a.map((r) => r[k]).filter((x): x is number => x != null);
    const mean = (a: number[]) => (a.length ? a.reduce((p, x) => p + x, 0) / a.length : null), here = data.filter((r) => dayOf(r.ts) === day);
    const slots: Slot[] = Array.from({ length: 24 }, (_, i) => {
      const end = s.ts - (23 - i) * 3600, rows = data.filter((r) => r.ts > end - 3600 && r.ts <= end), h = new Date((end + 28800) * 1000).getUTCHours();
      return { label: `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`, full: manila(end), t: mean(vals(rows, 'temp')), rain: sum(rows) };
    });
    const before = data.filter((r) => r.ts <= s.ts - 10800 && r.press != null).at(-1)?.press, d = s.press != null && before != null ? s.press - before : null;
    const hi = [...vals(here, 'tmax'), ...vals(here, 'temp')], lo = [...vals(here, 'tmin'), ...vals(here, 'temp')];
    return { slots, today: sum(here), hour: slots[23].rain, total: slots.reduce((a, x) => a + (x.rain ?? 0), 0), hi: hi.length ? Math.max(...hi) : null, lo: lo.length ? Math.min(...lo) : null, gust: vals(here, 'gust').reduce((a, x) => Math.max(a, x), 0), press: d === null ? '' : d > 1 ? 'Rising' : d < -1 ? 'Falling' : 'Steady' };
  }, [data, gauge, s.ts, s.press, day]);
  // Instruments differ per area: show a reading when it arrives, or when a listed instrument should give it.
  const inst = useApi<Row[]>(`instruments?station=${s.id}`), has = (...k: string[]) => !inst.data?.length || !!data?.some((r) => k.some((x) => r[x] != null)) || inst.data.some((x) => modelOf(x.name)?.gives.some((g) => k.includes(g)));
  const make = useCallback((t: any) => weatherOption(v?.slots ?? [], t, (i) => /^(12|6) /.test(v!.slots[i].label)), [v]);
  const hr = s.ts ? new Date((s.ts + 28800) * 1000).getUTCHours() : 12, night = hr < 6 || hr >= 18, wet = !!v?.hour, on = day === today() ? 'today' : `on ${day ? longDay(day).replace(/, \d+$/, '') : ''}`;
  const hi = s.temp != null && s.rh != null ? heatIndex(s.temp, s.rh) : null, sunBad = problems.some((p) => p.rule === 'solar');
  return <><div className="head"><div><h1>{s.protected_area || s.name}</h1><p className="soft">{STATE[st]}{s.ts ? `. Last saved reading ${manila(s.ts, { dateStyle: 'long', timeStyle: 'short' })}${st === 'manual' ? '' : ` (${ago(s.ts)})`}` : ''}</p></div></div>
    <Err e={error} />{s.last_sync_error && <p className="err">Sync: {s.last_sync_error}</p>}
    <Status s={s} problems={problems} inst={inst.data ?? NO_ROWS} /><Err e={inst.error} />
    {!!s.ts && problems.length > 0 && <section className="attn"><h2>Needs attention</h2><Problems s={s} problems={problems} reload={reload} /></section>}
    {!s.ts ? <section className="empty"><Icon n="rain" s={48} w={1.2} /><h2>No readings yet</h2><p className="soft">Add the CSV file downloaded from ZENTRA Cloud to see the weather of this station.</p>{mayEdit('stations', 'readings') && <a className="btn primary" href="#/database/zentra">Import data</a>}</section> : <>
      <section className="now"><div><span className={wet || night ? 'blue' : 'sunny'}><Icon n={wet ? 'rain' : night ? 'moon' : 'sun'} s={52} w={1.2} /></span><div className="big-t"><Count>{`${num(s.temp, 'temp')}°`}</Count></div><div className="cond">{v ? (v.hour == null ? 'No rain data' : rainName(v.hour)) : '\u00a0'}</div>
          <div className="soft">{v?.hi != null && v.lo != null ? `High ${v.hi.toFixed(1)}°, low ${v.lo.toFixed(1)}° ${on}` : '\u00a0'}</div>{hi !== null && hi >= 27 && <div className="soft">Heat index {hi.toFixed(1)}°, {heatBand(hi).toLowerCase()}</div>}</div>
        <div><div className="legend"><h2>Last 24 hours</h2><span className="soft"><span><i className="k-line" />Temperature</span><span><i className="k-bar" />Rain{v ? `, ${v.total.toFixed(1)} mm` : ''}</span></span></div>{v ? <Chart make={make} height={280} label="Hourly temperature and rain of the last 24 hours" /> : <div style={{ height: 280 }} />}</div></section>
      <section className="cells" aria-label="Latest readings">
        {has('rh') && <Cell i="drop" n="Humidity" v={num(s.rh, 'rh')} u="%" s={s.rh != null ? rhBand(s.rh) : ''} />}{has('wspd') && <Cell i="wind" n="Wind" v={num(s.wspd, 'wspd')} u="km/h" s={s.wspd != null ? `${windBand(s.wspd)}${s.wdir != null ? `, ${compass(s.wdir)}` : ''}` : 'No data'} />}
        {has('gust') && <Cell i="gust" n="Gust" v={num(s.gust, 'gust')} u="km/h" s={v?.gust ? `Highest ${v.gust.toFixed(1)} ${on}` : ''} />}{has('press') && <Cell i="gauge" n="Pressure" v={num(s.press, 'press')} u="hPa" s={v?.press} />}
        {has('rain_atmos', 'rain_ecrn') && <Cell i="rain" n={`Rain ${on}`} v={v?.today == null ? '–' : v.today.toFixed(1)} u="mm" s={gauge === 'rain_atmos' ? 'ATMOS 41 G2' : 'ECRN-100'} />}{has('solar') && <Cell i="sun" n="Solar radiation" v={num(s.solar, 'solar')} u="W/m²" s={sunBad ? 'Sensor needs checking' : ''} />}
        {has('vwc') && <Cell i="soil" n="Soil moisture" v={num(s.vwc, 'vwc')} u="%" s={s.vwc != null ? vwcBand(s.vwc) : ''} />}{s.auto_check && s.stemp != null ? <Cell i="temp" n="Soil temperature" v={num(s.stemp, 'stemp')} u="°C" s="" /> : <Cell i="signal" n="Signal" v={num(s.signal, 'signal')} u="%" s={`Battery ${num(s.batt, 'batt')}%`} />}</section></>}
    <Site s={s} inst={inst.data ?? NO_ROWS} />
    {others.length > 0 && <section className="others"><h2>Other stations</h2>{others.map((x) => <button className="inst go" key={x.pa + x.id} onClick={() => choose(x.pa, x.id)}><Icon n="rain" /><span>{x.name}<br /><small className="soft">{x.protected_area}</small></span><span>{STATE[state(x)]}</span><Icon n="arrow" s={18} /></button>)}</section>}</>;
}
