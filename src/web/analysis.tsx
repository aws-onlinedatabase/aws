import { useCallback, useMemo, useRef, useState } from 'react';
import { addDays, longDay, useApi, type Row, today } from './api.ts';
import { Count } from './motion.tsx';
import { Chart, trendOption, trendSpecs, weatherOption, type Slot, type Spec } from './charts.tsx';
import { dayOf } from './station.ts';
import { Calendar } from './calendar.tsx';
import { Compare } from './compare.tsx';
import { Loading } from './loading.tsx';
import { Icon } from './icons.tsx';
import { MeasurePage } from './measure.tsx';
import { LIGHTNING, MEASURES } from '../shared/ranges.ts';
import { usePeriod } from './period.tsx';
import { Err, Tbl } from './ui.tsx';
import { DataCheck, useChecks, waiting, within } from './check.tsx';
import { dropBadSolar, gaugeName, pickGauge, solarFaults, stat, total, type Daily, type Stat } from '../shared/analysis.ts';

const shortDay = (d: string) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', day: 'numeric' });
/** The one number worth reading before the graph. */
const headline: Record<string, (d: Daily[]) => [string, number | undefined, string | undefined]> = {
  rain_atmos: (d) => ['Wettest day', stat(d, pickGauge(d), pickGauge(d), pickGauge(d), 'day')?.max, stat(d, pickGauge(d), pickGauge(d), pickGauge(d), 'day')?.maxDay],
  wspd: (d) => { const s = stat(d, 'gust'); return ['Strongest gust', s?.max, s?.maxDay]; }, press: (d) => { const s = stat(d, 'press', 'press', 'pmin'); return ['Lowest', s?.min, s?.minDay]; },
  rh: (d) => { const s = stat(d, 'rh', 'rh', 'rhmin'); return ['Lowest', s?.min, s?.minDay]; }, solar: (d) => { const s = stat(d, 'solar', 'smax'); return ['Highest reading', s?.max, s?.maxDay]; },
  vwc: (d) => ['Average', stat(d, 'vwc')?.avg, undefined], sat_ec: (d) => ['Average', stat(d, 'sat_ec')?.avg, undefined], hi: (d) => { const s = stat(d, 'hi'); return ['Highest', s?.max, s?.maxDay]; },
};
function Trend({ spec, d }: { spec: Spec; d: Daily[] }) {
  const make = useCallback((t: any) => trendOption(spec, d, t), [spec, d]), [what, v, day] = headline[spec.series[0].key](d);
  return <figure><figcaption className="soft lab"><Icon n={spec.icon} s={19} />{spec.title}</figcaption><strong className="fig-n">{v == null ? 'No data' : <><Count>{v.toFixed(spec.unit === 'mS/cm' ? 2 : 1)}</Count><small> {spec.unit}</small></>}</strong><p className="soft">{v == null ? '\u00a0' : what + (day ? `, ${shortDay(day)}` : '')}</p><Chart make={make} height={220} label={`${spec.title} by day in ${spec.unit}`} /></figure>;
}
const Big = ({ l, s, v, u }: { l: string; s?: Stat | null; v?: number | null; u: string }) => { const x = v !== undefined ? v : s?.avg; return <div><span className="soft">{l}</span><strong><Count>{x == null ? '–' : x.toFixed(1)}</Count><small> {u}</small></strong></div>; };

const TABS = [MEASURES[0], LIGHTNING, ...MEASURES.slice(1)];
/** The measurement stays chosen while moving between pages. */
let kept = 'rain', jump: { from: string; to: string } | null = null;
/** The next time Analysis opens, it shows these days. */
export const showDays = (from: string, to: string) => { jump = { from, to }; };
export function CalendarPage({ s }: { s: Row }) {
  const last = s.ts ? dayOf(s.ts) : today();
  // The week around a day, so its 15-minute readings are shown next to the days before and after.
  const see = (day: string, id: string) => { const z = addDays(day, 3); jump = z > last ? { from: addDays(last, -6), to: last } : { from: addDays(day, -3), to: z }; kept = id; location.hash = '#/analysis'; };
  return <><div className="head"><div><h1>Calendar</h1><p className="soft">{s.protected_area || s.name}</p></div></div><Calendar s={s} start={last} see={see} /></>;
}
export function Analysis({ s }: { s: Row }) {
  const [first] = useState(() => { const j = jump; jump = null; return j; }), { from, to, ok, own, last, label, bar, dates } = usePeriod(s, '', '', first);
  // Ninety days more than the period, to know the normal pressure of the station.
  const { data: past, error, reload } = useApi<Daily[]>(ok ? `stations/${s.id}/daily?from=${addDays(from, -90)}&to=${to}` : null), data = useMemo(() => past?.filter((r) => r.day >= from) ?? null, [past, from]);
  const [tab, setTab] = useState<string>(kept), marks = useChecks(s), list = useMemo(() => within(marks.data, from, to), [marks.data, from, to]), dots = waiting(list), [seen, setSeen] = useState(false);
  // New numbers after a decision: the page starts again at the highest range.
  const was = useRef(data), turn = useRef(0);
  if (was.current !== data) { was.current = data; turn.current++; }
  const d = useMemo(() => dropBadSolar(data ?? []), [data]), sunBad = solarFaults(data ?? []), g = pickGauge(d), n = d.reduce((a, r) => a + r.n, 0);
  const slots = useMemo(() => {
    const by = new Map(d.map((r) => [r.day, r])), out: (Slot & { day: string })[] = [];
    if (d.length) for (let x = Date.parse(d[0].day); x <= Date.parse(d.at(-1)!.day); x += 864e5) { const day = new Date(x).toISOString().slice(0, 10), r = by.get(day); out.push({ day, label: '', full: longDay(day), t: r?.temp ?? null, lo: r?.tmin ?? null, hi: r?.tmax ?? null, rain: r?.[g] ?? null }); }
    // Name the months; short periods get single days.
    out.forEach((x, i) => { x.label = out.length > 45 ? new Date(x.day).toLocaleDateString('en-PH', { timeZone: 'UTC', month: out.length > 200 ? 'short' : 'long' }) : shortDay(x.day).replace(/^(\w{3})\w*/, '$1'); });
    return out;
  }, [d, g]);
  const make = useCallback((t: any) => weatherOption(slots, t, (i) => (slots.length > 45 ? slots[i].day.endsWith('-15') : i % Math.ceil(slots.length / 8) === 0)), [slots]);
  const span = `${own ? '' : `${label}, `}${longDay(from)} to ${longDay(to)}`;
  const sunNote = sunBad.length > 0 && <p className="note"><Icon n="sun" />The solar radiation sensor recorded no midday sunlight on {sunBad.length} {sunBad.length === 1 ? 'day' : 'days'} (last: {longDay(sunBad.at(-1)!)}). Those days are left out of the solar graphs.</p>;
  const nav = <div className="mnav" role="group" aria-label="Measurement">{[...TABS, { id: 'health', name: 'Station health', icon: 'batt' as const }, { id: 'compare', name: 'Compare', icon: 'compare' as const }, { id: 'all', name: 'All graphs', icon: 'chart' as const }].map((x) => <button key={x.id} aria-pressed={tab === x.id} onClick={() => { kept = x.id; setTab(x.id); }}><Icon n={x.icon} s={20} />{x.name}{dots.has(x.id) && <i className="dotc" role="img" aria-label="Has readings to check" />}</button>)}</div>;
  return <><div className="head"><div><h1>{own ? 'Chosen dates' : label}</h1><p className="soft">{s.protected_area || s.name}. {ok ? `${longDay(from)} to ${longDay(to)}` : 'Choose both dates'}{n ? `, ${n.toLocaleString()} readings` : ''}</p></div>
      <div className="tools">{bar}</div></div>
    {dates}
    <Err e={error} />{!data && !error && ok && <Loading as="charts" />}
    {data && !d.length && <section className="empty"><Icon n="chart" s={44} w={1.2} /><h2>No data for this period</h2><p className="soft">Choose another period{s.ts ? `. The last reading is from ${longDay(last)}.` : ' or import data first.'}</p></section>}
    {d.length > 0 && nav}
    {tab === 'sun' || tab === 'all' || tab === 'compare' ? sunNote : null}
    {d.length > 0 && tab !== 'all' && tab !== 'compare' && <MeasurePage key={`${tab} ${from} ${to} ${turn.current}`} check={<DataCheck s={s} tab={tab} list={list} open={seen} setOpen={setSeen} done={() => { marks.reload(); reload(); }} />} s={s} m={TABS.find((x) => x.id === tab) ?? null} d={d} past={past!} g={g} period={span} />}
    {d.length > 0 && tab === 'compare' && <Compare key={`${from} ${to}`} s={s} d={d} g={g} period={span} />}
    {d.length > 0 && tab === 'all' && <><section className="bigs"><Big l={`Total rain, ${gaugeName(g)}`} v={total(d, g)} u="mm" /><Big l="Mean temperature" s={stat(d, 'temp')} u="°C" /><Big l="Highest heat index" v={stat(d, 'hi')?.max ?? null} u="°C" /><Big l="Mean humidity" s={stat(d, 'rh')} u="%" /><Big l="Strongest gust" v={stat(d, 'gust')?.max ?? null} u="km/h" /></section>
      <section><div className="legend"><h2>Temperature and rain</h2><span className="soft"><span><i className="k-line" />Daily mean</span><span><i className="k-band" />High to low</span><span><i className="k-bar" />Rain</span></span></div><Chart make={make} height={330} label="Daily temperature range, mean temperature and rain" /></section>
      <section className="figs">{trendSpecs.slice(1).map((x) => <Trend key={x.title} spec={x} d={d} />)}</section>
      <details className="fold"><summary>Show the daily values as a table</summary><Tbl head={['Date', 'Mean °C', 'Max °C', 'Min °C', 'ATMOS mm', 'ECRN mm', 'RH %', 'hPa', 'Gust km/h', 'Readings']} rows={d.map((r) => [r.day, ...[r.temp, r.tmax, r.tmin, r.rain_atmos, r.rain_ecrn, r.rh, r.press, r.gust].map((v) => (v == null ? '–' : v.toFixed(1))), String(r.n)])} /></details></>}</>;
}
