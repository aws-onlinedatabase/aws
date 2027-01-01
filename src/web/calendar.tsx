import { useMemo, useState } from 'react';
import { pickGauge, type Daily } from '../shared/analysis.ts';
import { dryRun, grid, lastDay, monthName, moveMonth, WET } from '../shared/month.ts';
import { longDay, shortDay as fullDay, today, useApi, type Row } from './api.ts';
import { Loading } from './loading.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Count } from './motion.tsx';
import { Err } from './ui.tsx';

/** Steps of a rainy day. Rain of one day has no official classes, so these are plain amounts. */
const RAIN = [5, 15, 30, Infinity], KEY = ['Below 5 mm', '5 to 14', '15 to 29', '30 or more'];
/** From here a day gets a mark: the class Danger of the heat index, and a strong wind. */
const HOT = 42, WINDY = 39;
/** Month arrows, used by the calendar and by the monthly report */
export const MonthBar = ({ m, set, name = monthName(m), end = m >= today().slice(0, 7) }: { m: string; set: (n: -1 | 1) => void; name?: string; end?: boolean }) => <div className="mstep"><button className="iconb" aria-label="Before" onClick={() => set(-1)}><Icon n="chev" s={18} /></button><b aria-live="polite">{name}</b><button className="iconb" aria-label="After" disabled={end} onClick={() => set(1)}><Icon n="chev" s={18} /></button></div>;
const shortDay = (d: string) => fullDay(d).replace(/, \d+$/, '');
const one = (v: number | null | undefined, dp = 1) => (v == null ? '–' : v.toFixed(dp));

/** One month with the whole weather of each day: rain as colour and amount, the highest and lowest temperature, and marks for heat and wind. */
export function Calendar({ s, start, see }: { s: Row; start: string; see: (day: string, measure: string) => void }) {
  const [m, setM] = useState(start.slice(0, 7)), [sel, setSel] = useState('');
  const { data, error } = useApi<Daily[]>(`stations/${s.id}/daily?from=${m}-01&to=${lastDay(m)}`), ev = useApi<Row[]>(`events?station=${s.id}`);
  const by = useMemo(() => new Map((data ?? []).map((r) => [r.day, r])), [data]), g = useMemo(() => pickGauge(data ?? []), [data]), days = grid(m), real = days.filter((x): x is string => !!x);
  const events = (d: string) => (ev.data ?? []).filter((e) => e.date_from <= d && (e.date_to || e.date_from) >= d), wetDay = (r?: Daily) => (r?.[g] ?? 0) >= WET;
  const hot = (r: Daily): [IconName, boolean][] => [['heat', (r.hi ?? 0) >= HOT], ['wind', (r.gust ?? 0) >= WINDY]];
  const top = (k: 'tmax' | 'hi' | 'gust' | typeof g) => (data ?? []).reduce<Daily | null>((a, r) => (r[k] != null && (!a || r[k]! > a[k]!) ? r : a), null), rainy = top(g), hottest = top('tmax'), heat = top('hi'), gust = top('gust');
  const day = sel || real.filter((d) => by.has(d)).at(-1) || '', r = by.get(day), has = !!data?.length;
  const best = [wetDay(rainy ?? undefined) && rainy!.day === day && 'wettest', hottest?.day === day && 'hottest', gust?.day === day && 'windiest'].filter(Boolean) as string[];
  const mean = () => { const t = (data ?? []).filter((x) => x.temp != null), n = t.reduce((a, x) => a + x.n, 0); return n ? t.reduce((a, x) => a + x.temp! * x.n, 0) / n : null; }, on = (x: Daily | null) => (x ? `, ${shortDay(x.day)}` : '');
  const wet = real.filter((d) => wetDay(by.get(d))).length, dry = dryRun(real, (d) => by.get(d)?.[g]), sum: [string, string][] = [[one((data ?? []).reduce((a, x) => a + (x[g] ?? 0), 0)), 'mm of rain'], [String(wet), wet === 1 ? 'rainy day' : 'rainy days'], [String(dry), dry === 1 ? 'dry day' : 'dry days in a row'], [`${one(mean())}°`, 'average'], [`${one(heat?.hi)}°`, `top heat index${on(heat)}`], [one(gust?.gust, 0), `km/h gust${on(gust)}`]];
  const said = (d: string, x?: Daily) => [longDay(d), ...(x ? [`highest ${one(x.tmax)}°, lowest ${one(x.tmin)}°`, wetDay(x) ? `${one(x[g])} mm of rain` : 'no rain', `heat index ${one(x.hi)}°`, `gust ${one(x.gust, 0)} km/h`] : ['no data']), ...events(d).map((e) => e.name)].join(', ');
  return <><Err e={error ?? ev.error} /><div className="bcal">
      <section>      <MonthBar m={m} set={(n) => { setM(moveMonth(m, n)); setSel(''); }} />
      <div className="days" key={m}>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d) => <em key={d} title={d}>{d.slice(0, 3)}</em>)}{days.map((d, i) => { if (!d) return <i key={i} />; const x = by.get(d), e = events(d);
        return <button key={d} className={`cday ${wetDay(x) ? `c${RAIN.findIndex((v) => x![g]! < v) + 1}` : ''}${x ? '' : ' no'}`} aria-pressed={d === day && has} aria-label={said(d, x)} disabled={!x && !e.length} onClick={() => setSel(d)}><small>{+d.slice(8)}{e.length > 0 && <i className="ev" />}{x && <span className={hot(x).some(([, y]) => y) ? 'warned' : ''}><Icon n={wetDay(x) ? 'rain' : 'sun'} s={15} c="sky" />{hot(x).map(([n, y]) => y && <Icon key={n} n={n} s={15} c="hot" />)}</span>}</small>{x && <><b>{x.tmax == null ? '–' : `${Math.round(x.tmax)}°`}<em>{x.tmin == null ? '' : `${Math.round(x.tmin)}°`}</em></b><span className="mm">{wetDay(x) && <>{x[g]! < 10 ? one(x[g]) : Math.round(x[g]!)}<em> mm</em></>}</span><span className="wide2">{hot(x).map(([n, y]) => <span key={n} className={y ? 'hotv' : ''}><Icon n={n} s={13} />{n === 'heat' ? `${one(x.hi, 0)}°` : `${one(x.gust, 0)} km/h`}</span>)}</span></>}</button>; })}</div>
      <div className="fkey"><span>Rain</span>{KEY.map((k, i) => <span key={k}><i className={`c${i + 1}`} />{k}</span>)}</div>
      <div className="fkey"><span><Icon n="heat" s={15} c="hot" />Heat index {HOT}° or more</span><span><Icon n="wind" s={15} c="hot" />Gust {WINDY} km/h or more</span>{real.some((d) => events(d).length > 0) && <span><i className="ev" />Recorded event</span>}</div></section>
    <div className="under">{!data && !error ? <Loading as="days" /> : !has ? <section className="cinfo"><b>No readings in {monthName(m)}</b><p className="soft">Use the arrows to choose another month{s.ts ? '' : ', or import data first'}.</p></section> : null}
      {day && (r || events(day).length > 0) && <section className="cinfo" key={day}><b>{longDay(day).replace(/, \d+$/, '')}, {new Date(day).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' })}</b>{best.length > 0 && <span className="soft">The {best.length > 1 ? `${best.slice(0, -1).join(', ')} and ${best.at(-1)}` : best[0]} day of the month</span>}
        {r && <div className="tri"><span><b>{one(r[g])}</b>mm of rain</span><span><b>{one(r.temp)}°</b>average</span><span><b>{one(r.gust, 0)}</b>km/h gust</span><span><b>{one(r.tmax)}°</b>highest</span><span><b>{one(r.tmin)}°</b>lowest</span><span><b>{one(r.hi)}°</b>heat index</span></div>}
        {r && r.n < 77 && <p className="soft">Only {Math.round((r.n / 96) * 100)}% of this day was recorded.</p>}
        {events(day).map((e) => <p className="tagl" key={e.id}><Icon n={e.kind === 'disaster' ? 'bell' : 'calendar'} s={15} /><span>{e.name}, recorded in Database</span></p>)}
        {r && <button className="tlink go" onClick={() => see(day, wetDay(r) ? 'rain' : 'temp')}>See this week in Analysis<Icon n="chev" s={14} /></button>}</section>}
      {has && <section className="csum" key={m}><b>{monthName(m)}</b><div className="tri">{sum.map(([v, l]) => <span key={l}><b><Count>{v}</Count></b>{l}</span>)}</div></section>}</div></div></>;
}
