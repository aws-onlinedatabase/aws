import { useMemo, useState } from 'react';
import { pickGauge, type Daily } from '../shared/analysis.ts';
import { dryRun, grid, lastDay, monthName, moveMonth, WET } from '../shared/month.ts';
import { longDay, today, useApi, type Row } from './api.ts';
import { Icon } from './icons.tsx';
import { Count } from './motion.tsx';
import { Err } from './ui.tsx';

export type Look = 'rain' | 'temp' | 'hi' | 'wind';
/** The classes are those of Analysis. A day of rain has no official classes, so its steps are plain amounts. */
const LOOKS: { id: Look; name: string; unit: string; upTo: number[]; key: string[] }[] = [
  { id: 'rain', name: 'Rain', unit: 'mm', upTo: [5, 15, 30, Infinity], key: ['Below 5', '5 to 14', '15 to 29', '30 mm or more'] },
  { id: 'temp', name: 'Temperature', unit: '°C', upTo: [20, 28, 34, Infinity], key: ['Below 20', '20 to 27', '28 to 33', '34° or more'] },
  { id: 'hi', name: 'Heat index', unit: '°C', upTo: [27, 33, 42, Infinity], key: ['Below 27', '27 to 32', '33 to 41', '42° or more'] },
  { id: 'wind', name: 'Wind', unit: 'km/h', upTo: [20, 39, 62, Infinity], key: ['Below 20', '20 to 38', '39 to 61', '62 km/h or more'] },
];
// Whole numbers in the grid are cut, not rounded, so 33.6 stays in the class 28 to 33. The day itself shows the decimals.
let look: Look = 'rain';
/** Month arrows, used by the calendar and by the comparison of the areas */
export const MonthBar = ({ m, set, name = monthName(m), end = m >= today().slice(0, 7) }: { m: string; set: (n: -1 | 1) => void; name?: string; end?: boolean }) => <div className="mstep"><button className="iconb" aria-label="Before" onClick={() => set(-1)}><Icon n="chev" s={18} /></button><b aria-live="polite">{name}</b><button className="iconb" aria-label="After" disabled={end} onClick={() => set(1)}><Icon n="chev" s={18} /></button></div>;
const one = (v: number | null | undefined, dp = 1) => (v == null ? '–' : v.toFixed(dp));

export function WeatherCalendar({ s, start, see }: { s: Row; start: string; see: (day: string, measure: string) => void }) {
  const [m, setM] = useState(start.slice(0, 7)), [id, setId] = useState<Look>(look), [sel, setSel] = useState('');
  const { data, error } = useApi<Daily[]>(`stations/${s.id}/daily?from=${m}-01&to=${lastDay(m)}`), ev = useApi<Row[]>(`events?station=${s.id}`), L = LOOKS.find((x) => x.id === id)!;
  const by = useMemo(() => new Map((data ?? []).map((r) => [r.day, r])), [data]), g = useMemo(() => pickGauge(data ?? []), [data]), days = grid(m), real = days.filter((x): x is string => !!x);
  const val = (r?: Daily): number | null => (!r ? null : id === 'rain' ? r[g] : id === 'temp' ? r.tmax : id === 'hi' ? r.hi : r.gust), step = (v: number | null) => (v == null || (id === 'rain' && v < WET) ? -1 : L.upTo.findIndex((x) => v < x));
  const events = (d: string) => (ev.data ?? []).filter((e) => e.date_from <= d && (e.date_to || e.date_from) >= d);
  const top = real.reduce<string>((a, d) => ((val(by.get(d)) ?? -99) > (a ? (val(by.get(a)) ?? -99) : id === 'rain' ? WET : -99) ? d : a), ''), day = sel || top || real.filter((d) => by.has(d)).at(-1) || '', r = by.get(day), has = !!data?.length;
  const wet = real.filter((d) => (by.get(d)?.[g] ?? 0) >= WET).length, dry = dryRun(real, (d) => by.get(d)?.[g]), nums = (k: 'tmax' | 'tmin' | 'hi' | 'gust' | 'wspd' | 'temp') => (data ?? []).map((x) => x[k]).filter((x): x is number => x != null), mean = (a: number[]) => (a.length ? a.reduce((p, x) => p + x, 0) / a.length : null), max = (a: number[]) => (a.length ? Math.max(...a) : null), over = (a: number[], x: number) => String(a.filter((v) => v >= x).length);
  const best = { rain: 'Wettest day of the month', temp: 'Hottest day of the month', hi: 'Highest heat index of the month', wind: 'Strongest gust of the month' }[id];
  const sum: [string, string][] = id === 'rain' ? [[one((data ?? []).reduce((a, x) => a + (x[g] ?? 0), 0)), 'mm this month'], [String(wet), wet === 1 ? 'rainy day' : 'rainy days'], [String(dry), dry === 1 ? 'dry day' : 'dry days in a row']] : id === 'temp' ? [[`${one(mean(nums('temp')))}°`, 'average'], [`${one(max(nums('tmax')))}°`, 'highest'], [`${one(nums('tmin').length ? Math.min(...nums('tmin')) : null)}°`, 'lowest']]
    : id === 'hi' ? [[`${one(max(nums('hi')))}°`, 'highest'], [over(nums('hi'), 33), 'days at 33° or more'], [over(nums('hi'), 42), 'days at 42° or more']] : [[one(mean(nums('wspd'))), 'km/h average'], [one(max(nums('gust'))), 'km/h strongest gust'], [over(nums('gust'), 39), 'days at 39 km/h or more']];
  return <><Err e={error ?? ev.error} /><div className="bcal"><div>
      <div className="seg full2" role="group" aria-label="Show">{LOOKS.map((x) => <button key={x.id} aria-pressed={id === x.id} onClick={() => { look = x.id; setId(x.id); }}>{x.name}</button>)}</div>
      <MonthBar m={m} set={(n) => { setM(moveMonth(m, n)); setSel(''); }} />
      <div className="days" key={m}>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => <em key={d} title={d}>{d[0]}</em>)}{days.map((d, i) => { if (!d) return <i key={i} />; const x = by.get(d), v = val(x), c = step(v), e = events(d);
        return <button key={d} className={`cday ${c >= 0 ? `c${c + 1}` : ''}${x ? '' : ' no'}`} aria-pressed={d === day && has} aria-label={`${longDay(d)}: ${v == null ? 'no data' : `${v.toFixed(1)} ${L.unit}`}${e.length ? `, ${e.map((q) => q.name).join(', ')}` : ''}`} disabled={!x && !e.length} onClick={() => setSel(d)}><small>{+d.slice(8)}{e.length > 0 && <i className="ev" />}</small><b>{v == null || (id === 'rain' && v < WET) ? '' : v < 1 ? v.toFixed(1) : Math.floor(v)}</b></button>; })}</div>
      <div className="fkey">{L.key.map((k, i) => <span key={k}><i className={`c${i + 1}`} />{k}</span>)}{ev.data?.some((e) => real.some((d) => e.date_from <= d && (e.date_to || e.date_from) >= d)) && <span><i className="ev" />Recorded event</span>}</div></div>
    <div>{!data && !error ? <p className="soft">Loading…</p> : !has ? <section className="cinfo"><b>No readings in {monthName(m)}</b><p className="soft">Use the arrows to choose another month{s.ts ? '' : ', or import data first'}.</p></section> : null}
      {day && (r || events(day).length > 0) && <section className="cinfo" key={day}><b>{longDay(day).replace(/, \d+$/, '')}, {new Date(day).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })}</b>{day === top && <span className="soft">{best}</span>}
        {r && <div className="tri"><span><b>{one(r[g])}</b>mm of rain</span><span><b>{one(r.temp)}°</b>average</span><span><b>{one(r.gust, 0)}</b>km/h gust</span><span><b>{one(r.tmax)}°</b>highest</span><span><b>{one(r.tmin)}°</b>lowest</span><span><b>{one(r.hi)}°</b>heat index</span></div>}
        {r && r.n < 77 && <p className="soft">Only {Math.round((r.n / 96) * 100)}% of this day was recorded.</p>}
        {events(day).map((e) => <p className="tagl" key={e.id}><Icon n={e.kind === 'disaster' ? 'bell' : 'calendar'} s={15} /><span>{e.name}, recorded in Database</span></p>)}
        {r && <button className="tlink go" onClick={() => see(day, { rain: 'rain', temp: 'temp', hi: 'hi', wind: 'wind' }[id])}>See this week in Analysis<Icon n="chev" s={14} /></button>}</section>}
      {has && <div className="tri csum" key={id + m}>{sum.map(([v, l]) => <span key={l}><b><Count>{v}</Count></b>{l}</span>)}</div>}</div></div></>;
}
