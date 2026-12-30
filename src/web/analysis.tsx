import { useCallback, useMemo, useState } from 'react';
import { longDay, useApi, type Row } from './api.ts';
import { Chart, corr, pairs, scatterOption, trendOption, trendSpecs, weatherOption, type Slot, type Spec } from './charts.tsx';
import { Icon } from './icons.tsx';
import { dayOf } from './station.ts';
import { Err, Tbl } from './ui.tsx';
import { describeR, dropBadSolar, gaugeName, periodRange, pickGauge, solarFaults, stat, total, type Daily, type Stat } from '../shared/analysis.ts';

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
  return <figure><figcaption className="soft lab"><Icon n={spec.icon} s={19} />{spec.title}</figcaption><strong className="fig-n">{v == null ? 'No data' : <>{v.toFixed(spec.unit === 'mS/cm' ? 2 : 1)}<small> {spec.unit}</small></>}</strong><p className="soft">{v == null ? '\u00a0' : what + (day ? `, ${shortDay(day)}` : '')}</p><Chart make={make} height={220} label={`${spec.title} by day in ${spec.unit}`} /></figure>;
}
function Scatter({ p, d }: { p: ReturnType<typeof pairs>[number]; d: Daily[] }) {
  const make = useCallback((t: any) => scatterOption(p, d, t), [p.x, p.y, d]), c = corr(p, d);
  return <figure><figcaption><b>{p.title}</b></figcaption><p className="soft">{c ? `${describeR(c.r).replace(/^./, (x) => x.toUpperCase())}, r = ${c.r.toFixed(2)}, ${c.n} days` : 'Not enough data'}</p><Chart make={make} height={240} label={p.title} /></figure>;
}
const Big = ({ l, s, v, u }: { l: string; s?: Stat | null; v?: number | null; u: string }) => { const x = v !== undefined ? v : s?.avg; return <div><span className="soft">{l}</span><strong>{x == null ? '–' : x.toFixed(1)}<small> {u}</small></strong></div>; };

export function Analysis({ s }: { s: Row }) {
  const last = s.ts ? dayOf(s.ts) : new Date().toISOString().slice(0, 10), thisYear = Math.max(new Date().getFullYear(), +last.slice(0, 4));
  const [year, setYear] = useState(+last.slice(0, 4)), [q, setQ] = useState(Math.ceil(+last.slice(5, 7) / 3)), [own, setOwn] = useState<{ from: string; to: string } | null>(null);
  const p = periodRange(q ? `${year}-Q${q}` : `${year}`), from = own ? own.from : p.from, to = own ? own.to : p.to;
  const { data, error } = useApi<Daily[]>(from && to ? `stations/${s.id}/daily?from=${from}&to=${to}` : null);
  const d = useMemo(() => dropBadSolar(data ?? []), [data]), sunBad = solarFaults(data ?? []), g = pickGauge(d), n = d.reduce((a, r) => a + r.n, 0);
  const slots = useMemo(() => {
    const by = new Map(d.map((r) => [r.day, r])), out: (Slot & { day: string })[] = [];
    if (d.length) for (let x = Date.parse(d[0].day); x <= Date.parse(d.at(-1)!.day); x += 864e5) { const day = new Date(x).toISOString().slice(0, 10), r = by.get(day); out.push({ day, label: '', full: longDay(day), t: r?.temp ?? null, lo: r?.tmin ?? null, hi: r?.tmax ?? null, rain: r?.[g] ?? null }); }
    // Name the months; short periods get single days.
    out.forEach((x, i) => { x.label = out.length > 45 ? new Date(x.day).toLocaleDateString('en-PH', { timeZone: 'UTC', month: out.length > 200 ? 'short' : 'long' }) : shortDay(x.day).replace(/^(\w{3})\w*/, '$1'); });
    return out;
  }, [d, g]);
  const make = useCallback((t: any) => weatherOption(slots, t, (i) => (slots.length > 45 ? slots[i].day.endsWith('-15') : i % Math.ceil(slots.length / 8) === 0)), [slots]);
  return <><div className="head"><div><h1>{own ? 'Chosen dates' : p.label}</h1><p className="soft">{s.protected_area || s.name}. {from && to ? `${longDay(from)} to ${longDay(to)}` : 'Choose both dates'}{n ? `, ${n.toLocaleString()} readings` : ''}</p></div>
      <div className="tools"><select aria-label="Year" value={year} onChange={(e) => { setYear(+e.target.value); setOwn(null); }}>{Array.from({ length: Math.max(1, thisYear - 2024) }, (_, i) => <option key={i} value={thisYear - i}>{thisYear - i}</option>)}</select>
        <div className="seg" role="group" aria-label="Period">{(['Year', 'Q1', 'Q2', 'Q3', 'Q4'] as const).map((l, k) => k ? <button key={k} aria-label={`Quarter ${k}`} aria-pressed={!own && q === k} onClick={() => { setQ(k); setOwn(null); }}>{l}</button> : null)}<button aria-pressed={!own && !q} onClick={() => { setQ(0); setOwn(null); }}>Year</button><button aria-pressed={!!own} onClick={() => setOwn({ from, to })}>Dates</button></div></div></div>
    {own && <div className="tools"><label>From <input type="date" value={from} max={to} onChange={(e) => setOwn({ from: e.target.value, to })} /></label><label>To <input type="date" value={to} min={from} onChange={(e) => setOwn({ from, to: e.target.value })} /></label></div>}
    <Err e={error} />{!data && !error && from && to && <p className="soft">Loading…</p>}
    {data && !d.length && <section className="empty"><Icon n="chart" s={44} w={1.2} /><h2>No data for this period</h2><p className="soft">Choose another period{s.ts ? `. The last reading is from ${longDay(last)}.` : ' or import data first.'}</p></section>}
    {d.length > 0 && <><section className="bigs"><Big l={`Total rain, ${gaugeName(g)}`} v={total(d, g)} u="mm" /><Big l="Mean temperature" s={stat(d, 'temp')} u="°C" /><Big l="Highest heat index" v={stat(d, 'hi')?.max ?? null} u="°C" /><Big l="Mean humidity" s={stat(d, 'rh')} u="%" /><Big l="Strongest gust" v={stat(d, 'gust')?.max ?? null} u="km/h" /></section>
      {sunBad.length > 0 && <p className="note"><Icon n="sun" />The solar radiation sensor recorded no midday sunlight on {sunBad.length} {sunBad.length === 1 ? 'day' : 'days'} (last: {longDay(sunBad.at(-1)!)}). Those days are left out of the solar graphs.</p>}
      <section><div className="legend"><h2>Temperature and rain</h2><span className="soft"><span><i className="k-line" />Daily mean</span><span><i className="k-band" />High to low</span><span><i className="k-bar" />Rain</span></span></div><Chart make={make} height={330} label="Daily temperature range, mean temperature and rain" /></section>
      <section className="figs">{trendSpecs.slice(1).map((x) => <Trend key={x.title} spec={x} d={d} />)}</section>
      <h2 className="gap">How the measurements relate</h2><section className="figs">{pairs(g).map((x) => <Scatter key={x.title} p={x} d={d} />)}</section>
      <details className="fold"><summary>Show the daily values as a table</summary><Tbl head={['Date', 'Mean °C', 'Max °C', 'Min °C', 'ATMOS mm', 'ECRN mm', 'RH %', 'hPa', 'Gust km/h', 'Readings']} rows={d.map((r) => [r.day, ...[r.temp, r.tmax, r.tmin, r.rain_atmos, r.rain_ecrn, r.rh, r.press, r.gust].map((v) => (v == null ? '–' : v.toFixed(1))), String(r.n)])} /></details></>}</>;
}
