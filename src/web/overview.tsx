import { lazy, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ago, api, longDay, manila, mayEdit, openSettings, shortDay, today, useApi, addDays, type Row } from './api.ts';
import { Chart, weatherOption, type Slot } from './charts.tsx';
import { Icon, type IconName } from './icons.tsx';
import { check, dayOf, latest, level, state, STATE, type Tone, type Problem } from './station.ts';
import { Err } from './ui.tsx';
import { Count } from './motion.tsx';
import { modelOf } from '../shared/instruments.ts';
import { compass, heatBand, heatIndex, rhBand, vwcBand, windBand } from '../shared/classify.ts';
import type { Daily, Gauge } from '../shared/analysis.ts';
import { clock, fieldTime, type Hour, type Safe } from '../shared/field.ts';
import { rainText } from '../shared/month.ts';
import { CareLink } from './care.tsx';
import { CHECK_EVERY, PARAMS, SYNC_AT, SYNC_EVERY, type Key } from '../shared/params.ts';

const NO_ROWS: Row[] = [];
const StationMap = lazy(() => import('./map.tsx'));
const num = (v: any, k: Key) => (v == null ? '–' : Number(v).toFixed(PARAMS[k][2]));
/** PAGASA intensity classes for the rain of one hour. */
const rainName = (mm: number) => (mm > 30 ? 'Torrential rain' : mm >= 15 ? 'Intense rain' : mm >= 7.5 ? 'Heavy rain' : mm >= 2.5 ? 'Moderate rain' : mm > 0 ? 'Light rain' : 'No rain');
const Cell = ({ i, n, v, u, s, line }: { i: IconName; n: string; v: string; u: string; s?: string; line?: (number | null)[] }) => <div className="cell"><span className="soft lab"><Icon n={i} s={18} />{n}</span><span className="cv"><strong><Count>{v}</Count><small> {u}</small></strong>{line && <Spark v={line} />}</span><span className="soft">{s || '\u00a0'}</span></div>;
/** The last 24 hours as a small line. An hour without data is a gap. */
function Spark({ v }: { v: (number | null)[] }) {
  const has = v.filter((x): x is number => x != null); if (has.length < 3) return null;
  const lo = Math.min(...has), hi = Math.max(...has), at = (x: number, i: number) => [3 + (i * 72) / (v.length - 1), hi === lo ? 20 : 23 - ((x - lo) / (hi - lo)) * 18], end = v.reduce<number>((a, x, i) => (x != null ? i : a), 0), [cx, cy] = at(v[end]!, end);
  const d = v.map((x, i) => (x == null ? '' : `${i && v[i - 1] != null ? 'L' : 'M'}${at(x, i).map((q) => q.toFixed(1)).join(' ')}`)).join('');
  return <svg className="spark" viewBox="0 0 80 28" aria-hidden="true"><path d={d} pathLength={1} /><circle cx={cx} cy={cy} r={3} /></svg>;
}
/** When to work outside, from the readings of the last seven days. */
function FieldWork({ s }: { s: Row }) {
  const { data } = useApi<Hour[]>(`stations/${s.id}/hours?at=${s.ts}`), f = data && fieldTime(data);
  if (!f) return null;
  const end = dayOf(s.ts), old = Date.parse(today()) - Date.parse(end) > 2 * 864e5, words = ['Good', 'Caution', 'Avoid heavy work'];
  return <section className="tcard fw"><h2><Icon n="users" s={17} />Best time for field work</h2><p><b>{f.best}</b> {f.why}</p>
    <div className="fbar" role="img" aria-label={f.hours.map((x, i) => `${clock(i + 6)}: ${words[x]}`).join(', ')}>{f.hours.map((x, i) => { const r = data.find((y) => y.h === i + 6)!; return <i key={i} className={`l${x}`} title={`${clock(i + 6)} to ${clock(i + 7)}: ${words[x]}, heat index ${r.hi!.toFixed(0)}°`} />; })}</div>
    <div className="fhrs" aria-hidden="true"><span>6 AM</span><span>9 AM</span><span>12 PM</span><span>3 PM</span><span>6 PM</span></div>
    <div className="fkey">{words.map((w, i) => (f.hours.includes(i as Safe) || i < 2 ? <span key={w}><i className={`l${i}`} />{w}</span> : null))}</div>
    <small className="soft">{old ? `Based on the readings of ${longDay(addDays(end, -6)).replace(/, \d+$/, '')} to ${longDay(end)}` : 'Based on the readings of the last 7 days'}</small></section>;
}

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

const KIT: Record<string, IconName> = { ecrn: 'drop', teros: 'soil', zl6: 'logger', atmos: 'rain' };
interface Port { n: number; name: string; serial: string | null; fw: number | null; pos: number | null; cal: string | null }
interface Device { firmware?: number | null; module?: string | null; every?: number | null; upload?: number | null; hours?: number | null; plan?: string | null; high?: boolean; ends?: number | null; lat?: number | null; lon?: number | null; elev?: number | null; since?: number | null; ports?: Port[] }
const deviceOf = (s: Row): Device => (s.device ? JSON.parse(s.device) : {});
/** The ZENTRA plan and its last day. ZENTRA tells only that a plan is active, which is Standard, and whether High Data comes with it. */
function planOf(s: Row) {
  const d = deviceOf(s), ends = s.subscription_ends as string | null, left = ends ? Math.round((Date.parse(ends) - Date.parse(today())) / 864e5) : null, over = left != null && left < 0;
  const name = over || d.plan === 'inactive' ? '' : d.plan === 'exempt' ? 'Free of charge' : d.plan === 'active' ? `Standard${d.high ? ' + High Data' : ''}` : '';
  return ends ? { name, ends, over, tone: over ? 'bad' : left! <= 60 ? 'warn' : '' } : null;
}
/** The port, serial number and height of each instrument, as ZENTRA knows them. */
function fittings(s: Row, inst: Row[]): [string, string][] {
  const d = deviceOf(s), left = [...(d.ports ?? [])];
  return inst.map((x) => {
    const m = modelOf(x.name), at = left.findIndex((q) => m?.match.test(q.name)), port = at < 0 ? null : left.splice(at, 1)[0];
    const more = /zl6/i.test(x.name) ? [s.id, d.firmware && `Firmware ${d.firmware}`] : port ? [`Port ${port.n}`, port.serial, port.pos != null && port.pos !== 0 && (/teros/i.test(x.name) ? `${Math.abs(port.pos)} cm deep` : `${port.pos} cm high`)] : [];
    return [x.name, more.filter(Boolean).join(' · ')] as [string, string];
  }).filter(([, v]) => v);
}
/** Where the station is and how it is set up, as in ZENTRA Cloud. */
function Site({ s, inst }: { s: Row; inst: Row[] }) {
  const d = deviceOf(s), lat = s.lat ?? d.lat, lon = s.lon ?? d.lon, day = (t: number) => longDay(dayOf(t)), plan = planOf(s);
  const every = (m: number) => (m % 60 ? `Every ${m} minutes` : m === 60 ? 'Every hour' : `Every ${m / 60} hours`), elev = s.elevation_m ?? d.elev;
  const rows = ([['Place', s.location], ['Coordinates', lat != null && lon != null && `${(+lat).toFixed(5)}, ${(+lon).toFixed(5)}`], ['Elevation', elev != null && `${elev} m`], ['Records', d.every && every(d.every)], ['Uploads', d.upload && `${every(d.upload)}${d.hours ? `, ${Math.round((d.hours * 60) / d.upload)} a day` : ''}`],
    ['Network', d.module?.replace(/\s*\([^)]*\)$/, '')], ['Data since', d.since && day(d.since)], ['ZENTRA plan', plan && `${plan.name ? `${plan.name}, until` : plan.over ? 'Ended' : 'Until'} ${longDay(plan.ends)}`], ...fittings(s, inst)] as [string, string | false | null | undefined][]).filter(([, v]) => v);
  const map = lat != null && lon != null;
  return !map && !rows.length ? null : <section className="others"><h2>Station details</h2><div className={map && rows.length ? 'site' : 'site solo'}>{map && <Suspense fallback={<div className="map" />}><StationMap lat={+lat} lon={+lon} /></Suspense>}{rows.length > 0 && <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}</div></section>;
}

/** Keeps the light and every icon on one clock: each icon moves when the light is under it, also when the instruments arrive later than the rest. */
function useLight() {
  const line = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = line.current; if (!el) return;
    const bits = [...el.querySelectorAll<HTMLElement>('.bit')];
    const time = () => {
      const left = el.getBoundingClientRect().left, wide = el.offsetWidth + 116;
      // The light starts after 1.6 s and needs 2.8 s for the line (see "pass" in style.css); an icon is highest 0.315 s after it starts.
      for (const b of bits) { const icon = b.firstElementChild!.getBoundingClientRect(); b.style.setProperty('--d', `${(1.285 + 2.8 * Math.max(0, icon.left + icon.width / 2 - left + 16) / wide).toFixed(3)}s`); }
      const all = el.getAnimations({ subtree: true }).filter((a) => /^(pass|nod)$/.test((a as CSSAnimation).animationName)), start = all.find((a) => (a as CSSAnimation).animationName === 'pass')?.startTime ?? document.timeline.currentTime;
      for (const a of all) if (a.startTime !== start) a.startTime = start;
    };
    time();
    const seen = new ResizeObserver(time); [el, ...bits].forEach((x) => seen.observe(x));
    return () => seen.disconnect();
  });
  return line;
}
/** One item of the status line. Its details open under the line on hover, tap or keyboard focus. `at` is its turn to appear. */
function Bit({ at, cls = '', tip, children }: { at: number; cls?: string; tip: [string, string][]; children: ReactNode }) {
  return <span className={`bit ${cls}`} tabIndex={0} style={{ '--i': at } as CSSProperties}>{children}<span className="tip" role="note">{tip.filter(([, v]) => v).map(([k, v]) => <span key={k}><span className="soft">{k}</span><b>{v}</b></span>)}</span></span>;
}
/** A value and its shorter form for a narrow line */
const Brief = ({ v, s }: { v: string; s: string }) => <b>{v === s ? v : <><span className="full">{v}</span><span className="brief" aria-hidden="true">{s}</span></>}</b>;
const RANK: Record<string, number> = { critical: 0, warning: 1 };
/** The state of the station in one line: a plain answer first, then what it rests on. It follows ZENTRA Cloud, so its website is not needed. */
function Status({ s, problems, inst }: { s: Row; problems: Problem[]; inst: Row[] }) {
  const line = useLight(), st = state(s), live = st === 'online', off = !s.auto_check, now = latest(s), sig = level(now, 'signal'), batt = level(now, 'batt'), every = (list: readonly (readonly [number, string])[], n: number) => list.find(([x]) => x === n)?.[1] ?? '';
  const top = [...problems].sort((a, b) => (RANK[a.severity] ?? 2) - (RANK[b.severity] ?? 2))[0], plan = planOf(s), old = live || off ? '' : ', last known', set = mayEdit('zentra');
  const [tone, icon, word]: [Tone, IconName, string] = top ? [top.severity === 'critical' ? 'bad' : 'warn', 'bell', top.title] : off ? ['off', 'info', 'Status check is off'] : live ? ['ok', 'shield', 'All good'] : st === 'none' ? ['off', 'clock', 'Waiting for data'] : ['bad', 'signal', 'Offline'];
  const checked = s.last_check_error ? 'Failed, tries again' : s.last_check_at ? ago(s.last_check_at) : 'Not yet', saved = s.ts ? longDay(dayOf(s.ts)) : '';
  const synced = !s.auto_sync ? 'Off' : s.last_sync_error ? 'Failed, tries again' : s.behind ? `Up to ${saved.replace(/, \d+$/, '')}` : s.last_sync_at ? ago(s.last_sync_at) : 'Not yet';
  const fit = new Map(fittings(s, inst)), kit = inst.map((x) => { const { kind, problem: p } = check(x.name, problems), idle = x.status && x.status !== 'Operational' ? String(x.status) : ''; return { x, name: /^(atmos \d+( g\d)?|ecrn-?\d+|teros \d+|zl6)/i.exec(x.name)?.[0] ?? String(x.name), icon: KIT[kind] ?? ('gauge' as IconName), bad: p ? (p.severity === 'critical' ? 'bad' : 'warn') : idle ? 'warn' : '', word: p?.title ?? (idle || (live ? 'No problem found' : off ? x.status || 'No status' : 'No new data')) }; });
  const brief = (v: string) => v.replace(', tries again', '').replace(/ ago$/, '').replace(/^Up to (\w{3})\w*/, '$1'), when: [string, string][] = off ? [] : [['Status check', checked], ['Data sync', synced]];
  return <section className={`status ${tone}`} aria-label="Station status"><div className="sline" ref={line}>
    <Bit at={0} cls="pill" tip={[...problems.map((p) => [p.severity === 'critical' ? 'Critical' : 'Attention', p.title] as [string, string]), ['Logger', STATE[st]], ['Last data', now.ts ? ago(now.ts) : 'No data yet'], ...when, ['ZENTRA plan', plan?.name ?? ''], [plan?.over ? 'Plan ended' : 'Plan ends', plan ? shortDay(plan.ends) : '']]}><Icon n={icon} s={18} /><b className="long">{word}</b>{problems.length > 1 && <em className="long">+{problems.length - 1}</em>}<b className="short">{top ? `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}` : off ? 'Check is off' : word}</b></Bit>
    {!off && <><Bit at={1} cls={batt.tone} tip={[['Battery', now.batt == null ? 'No data' : `${num(now.batt, 'batt')}%, ${batt.word.toLowerCase()}${old}`]]}><i className="cellb" aria-hidden="true"><i style={{ width: `${now.batt ?? 0}%` }} /></i><span className="sr">Battery</span><b>{now.batt == null ? '–' : <Count>{`${num(now.batt, 'batt')}%`}</Count>}</b></Bit>
      <Bit at={2} cls={sig.tone} tip={[['Signal', now.signal == null ? 'No data' : `${num(now.signal, 'signal')}%, ${sig.word.toLowerCase()}${old}`]]}><i className="bars" aria-hidden="true">{[1, 25, 50, 75].map((x) => <i key={x} className={(now.signal ?? 0) >= x ? 'on' : ''} />)}</i><span className="sr">Signal</span><b>{now.signal == null ? '–' : <Count>{`${num(now.signal, 'signal')}%`}</Count>}</b></Bit>
      <i className="brk" />
      <Bit at={3} cls={`when beat ${s.last_check_error ? 'warn' : ''}`} tip={[['Status check', checked], ['How often', every(CHECK_EVERY, s.check_every)]]}><Icon n="pulse" s={17} /><span className="full">Checked</span><Brief v={checked.replace(', tries again', '')} s={brief(checked)} /></Bit>
      <Bit at={4} cls={`when ${s.auto_sync && s.last_sync_error ? 'warn' : ''}`} tip={[['Data sync', synced], ['How often', s.auto_sync ? `${every(SYNC_EVERY, s.sync_every)}${s.sync_every === 1440 ? ` at ${every(SYNC_AT, s.sync_at)}` : ''}` : 'New readings are not saved'], ['Saved up to', saved]]}><Icon n="cloud" s={17} /><span className="full">Synced</span><Brief v={synced.replace(', tries again', '')} s={brief(synced)} /></Bit>
      {plan && <Bit at={5} cls={`when plan ${plan.tone}`} tip={[['ZENTRA plan', plan.name || (plan.over ? 'Ended' : 'Active')], [plan.over ? 'Ended' : 'Ends', longDay(plan.ends)]]}><Icon n="calendar" s={17} /><span className="full">{plan.name && <span className="name">{plan.name}</span>}<span className={plan.name ? 'any' : ''}>Plan</span> {plan.over ? 'ended' : 'until'}</span><Brief v={shortDay(plan.ends)} s={shortDay(plan.ends).replace(/ \d+,/, '')} /></Bit>}</>}
    <span className="grow" />
    {off && kit.length > 0 && <i className="brk" />}
    {kit.length > 0 && <ul className="kit" aria-label="Instruments">{kit.map((k, n) => <li key={k.x.id}><Bit at={n + 6} cls={k.bad} tip={[[k.x.name, k.word], ['Details', fit.get(k.x.name) ?? '']]}><Icon n={k.icon} s={17} /><span className="nm">{k.name}</span></Bit></li>)}</ul>}
    {off && set && <button onClick={() => openSettings('zentra')}>Set up ZENTRA</button>}</div></section>;
}

const dayShort = (d: string) => (d ? shortDay(d).replace(/, \d+$/, '') : '');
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
    const line = (k: string) => Array.from({ length: 24 }, (_, i) => { const end = s.ts - (23 - i) * 3600; return mean(vals(data.filter((r) => r.ts > end - 3600 && r.ts <= end), k)); });
    const was = data.find((r) => r.temp != null && Math.abs(r.ts - (s.ts - 86400)) <= 900)?.temp, peak = here.reduce<Row | null>((a, r) => ((r.solar ?? 0) > (a?.solar ?? 0) ? r : a), null);
    const hi = [...vals(here, 'tmax'), ...vals(here, 'temp')], lo = [...vals(here, 'tmin'), ...vals(here, 'temp')];
    return { slots, today: sum(here), hour: slots[23].rain, total: slots.reduce((a, x) => a + (x.rain ?? 0), 0), hi: hi.length ? Math.max(...hi) : null, lo: lo.length ? Math.min(...lo) : null, diff: s.temp != null && was != null ? s.temp - was : null, sun: peak && { v: peak.solar as number, at: manila(peak.ts, { hour: 'numeric' }).toUpperCase() }, lines: { rh: line('rh'), wspd: line('wspd'), press: line('press'), vwc: line('vwc'), solar: line('solar') }, press: d === null ? '' : d > 1 ? 'Rising' : d < -1 ? 'Falling' : 'Steady' };
  }, [data, gauge, s.ts, s.press, s.temp, day]);
  // Instruments differ per area: show a reading when it arrives, or when a listed instrument should give it.
  const inst = useApi<Row[]>(`instruments?station=${s.id}`), has = (...k: string[]) => !inst.data?.length || !!data?.some((r) => k.some((x) => r[x] != null)) || inst.data.some((x) => modelOf(x.name)?.gives.some((g) => k.includes(g)));
  const make = useCallback((t: any) => weatherOption(v?.slots ?? [], t, (i) => /^(12|6) /.test(v!.slots[i].label)), [v]);
  const hr = s.ts ? new Date((s.ts + 28800) * 1000).getUTCHours() : 12, night = hr < 6 || hr >= 18, wet = !!v?.hour;
  // The same request as in useProblems, so it is read once.
  const past = useApi<Daily[]>(day ? `stations/${s.id}/daily?from=${addDays(day, -13)}&to=${day}` : null).data, rainWord = useMemo(() => rainText(past, gauge, day), [past, gauge, day]);
  const hi = s.temp != null && s.rh != null ? heatIndex(s.temp, s.rh) : null, sunBad = problems.some((p) => p.rule === 'solar');
  return <><div className="head"><div><h1>{s.protected_area || s.name}</h1><p className="soft">{STATE[st]}{s.ts ? `. Last saved reading ${manila(s.ts, { dateStyle: 'long', timeStyle: 'short' })}${st === 'manual' ? '' : ` (${ago(s.ts)})`}` : ''}</p></div></div>
    <Err e={error} />{s.last_sync_error && <p className="err">Sync: {s.last_sync_error}</p>}
    <Status s={s} problems={problems} inst={inst.data ?? NO_ROWS} /><Err e={inst.error} />
    {!!s.ts && problems.length > 0 && <section className="attn"><h2>Needs attention</h2><Problems s={s} problems={problems} reload={reload} /></section>}
    {!s.ts ? <section className="empty"><Icon n="rain" s={48} w={1.2} /><h2>No readings yet</h2><p className="soft">Add the CSV file downloaded from ZENTRA Cloud to see the weather of this station.</p>{mayEdit('stations', 'readings') && <a className="btn primary" href="#/database/zentra">Import data</a>}</section> : <>
      <div className="topcols"><section className="hero"><span className={wet || night ? 'blue' : 'sunny'}><Icon n={wet ? 'rain' : night ? 'moon' : 'sun'} s={44} w={1.3} /></span><div className="big-t"><Count>{`${num(s.temp, 'temp')}°`}</Count></div>
        <div className="hs"><b>{v ? (v.hour == null ? 'No rain data' : rainName(v.hour)) : '\u00a0'}</b>{v?.hi != null && v.lo != null && <span>High {v.hi.toFixed(1)}°, low {v.lo.toFixed(1)}°</span>}{hi !== null && hi >= 27 ? <span>Heat index {hi.toFixed(1)}°, {heatBand(hi).toLowerCase()}</span> : v?.diff != null && <span>{Math.abs(v.diff) < 0.1 ? 'Same as yesterday' : `${Math.abs(v.diff).toFixed(1)}° ${v.diff > 0 ? 'warmer' : 'cooler'} than yesterday`}</span>}</div></section>
      <FieldWork s={s} /></div>
      <div className="lhead"><h2>Latest reading</h2><span className="soft">{manila(s.ts, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></div>
      <section className="cells" aria-label="Latest reading">
        {has('rh') && <Cell i="drop" n="Humidity" v={num(s.rh, 'rh')} u="%" s={s.rh != null ? rhBand(s.rh) : ''} line={v?.lines.rh} />}{has('wspd') && <Cell i="wind" n="Wind" v={num(s.wspd, 'wspd')} u="km/h" s={s.wspd != null ? [windBand(s.wspd).split(' ')[0], s.wdir != null && compass(s.wdir), s.gust != null && `gust ${num(s.gust, 'gust')}`].filter(Boolean).join(', ') : 'No data'} line={v?.lines.wspd} />}
        {has('rain_atmos', 'rain_ecrn') && <Cell i="rain" n={day === today() ? 'Rain today' : `Rain, ${dayShort(day)}`} v={v?.today == null ? '–' : v.today.toFixed(1)} u="mm" s={rainWord} line={v?.slots.map((x) => x.rain)} />}{has('press') && <Cell i="gauge" n="Pressure" v={num(s.press, 'press')} u="hPa" s={v?.press} line={v?.lines.press} />}
        {has('vwc') && <Cell i="soil" n="Soil moisture" v={num(s.vwc, 'vwc')} u="%" s={[s.vwc != null && vwcBand(s.vwc), s.stemp != null && `soil ${num(s.stemp, 'stemp')}°`].filter(Boolean).join(', ')} line={v?.lines.vwc} />}{has('solar') && <Cell i="sun" n="Solar radiation" v={num(s.solar, 'solar')} u="W/m²" s={sunBad ? 'Sensor needs checking' : v?.sun ? `Peak ${Math.round(v.sun.v)} at ${v.sun.at}` : ''} line={v?.lines.solar} />}
        {!s.auto_check && s.batt != null && <Cell i="batt" n="Battery" v={num(s.batt, 'batt')} u="%" s={s.signal != null ? `Signal ${num(s.signal, 'signal')}%` : ''} />}</section>
      <section className="last24"><div className="legend"><h2>Last 24 hours</h2><span className="soft"><span><i className="k-line" />Temperature</span><span><i className="k-bar" />Rain{v ? `, ${v.total.toFixed(1)} mm` : ''}</span></span></div>{v ? <Chart make={make} height={240} label="Hourly temperature and rain of the last 24 hours" /> : <div style={{ height: 240 }} />}</section></>}
    <CareLink s={s} />
    <Site s={s} inst={inst.data ?? NO_ROWS} />
    {others.length > 0 && <section className="others"><h2>Other stations</h2>{others.map((x) => <button className="inst go" key={x.pa + x.id} onClick={() => choose(x.pa, x.id)}><Icon n="rain" /><span>{x.name}<br /><small className="soft">{x.protected_area}</small></span><span>{STATE[state(x)]}</span><Icon n="arrow" s={18} /></button>)}</section>}</>;
}
