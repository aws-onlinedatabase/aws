import { useCallback, useMemo, useState } from 'react';
import { gaugeFaults, gaugeName, type Daily, type Gauge } from '../shared/analysis.ts';
import { compass, heatIndex } from '../shared/classify.ts';
import { KEYS, type Key } from '../shared/params.ts';
import { classOf, judge as judgeDay, normalPressure, type Measure } from '../shared/ranges.ts';
import { addDays, longDay, useApi, type Row } from './api.ts';
import { Chart, type Theme } from './charts.tsx';
import { Count } from './motion.tsx';
import { Icon } from './icons.tsx';
import { Err } from './ui.tsx';

/** One hue, light to dark: the darker, the higher the class. */
/** The step of a range on the light to dark scale. */
const step = (m: Measure, i: number) => (m.classes.length < 5 ? i + 1 : i), tone = (m: Measure, i: number) => `var(--r${step(m, i)})`;
const short = (d: string) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' }), monthDay = (d: string) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`, n1 = (v: number, dp = 1) => v.toLocaleString('en-PH', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const words = (t: Theme) => ({ color: t.soft, fontSize: 12, fontFamily: "'Inter Variable', system-ui, sans-serif" });
const tip = (t: Theme) => ({ trigger: 'axis', confine: true, backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 } });
const xAxis = (t: Theme, data: unknown[], label: object = {}) => ({ type: 'category', data, axisLine: { lineStyle: { color: t.edge } }, axisTick: { show: false }, axisLabel: { ...words(t), hideOverlap: true, ...label } });
const yAxis = (t: Theme, o: object) => ({ type: 'value', axisLabel: words(t), splitLine: { lineStyle: { color: t.grid } }, ...o });

/** Every calendar day from the first to the last with data; a day without data stays empty. */
function calendar(d: Daily[]) {
  const by = new Map(d.map((r) => [r.day, r])), out: { day: string; r?: Daily }[] = [];
  if (d.length) for (let x = d[0].day; x <= d.at(-1)!.day; x = addDays(x, 1)) out.push({ day: x, r: by.get(x) });
  return out;
}
/** Mounted again for each measurement and period, so it starts at the highest range and the week of the peak. `d` is the chosen period, `past` also holds the days before it, for the normal pressure. */
export function MeasurePage({ s, m, d, past, g }: { s: Row; m: Measure | null; d: Daily[]; past: Daily[]; g: Gauge }) {
  const cal = useMemo(() => calendar(d), [d]), usual = useMemo(() => normalPressure(past), [past]);
  /** The value that decides the class, and the value drawn */
  const judge = useCallback((r?: Daily) => (r && m ? judgeDay(m, r, g, usual) : null), [m, g, usual]);
  const drawn = useCallback((r?: Daily): number | null => (!r ? null : m!.id === 'rain' ? r[g] : m!.id === 'press' ? r.pmin : judge(r)), [judge, m, g]);
  const cls = useMemo(() => cal.map((x) => (m ? classOf(m, judge(x.r)) : -1)), [cal, m, judge]), high = Math.max(...cls, 0);
  const peakOf = (c: number) => cal.reduce((b, x, i) => (cls[i] === c && (b < 0 || judge(x.r)! > judge(cal[b].r)!) ? i : b), -1);
  const weeks = useMemo(() => { const w = Math.max(1, Math.ceil(cal.length / 7)); return Array.from({ length: w }, (_, i) => cal.slice(Math.max(0, Math.min(i * 7, cal.length - 7))).slice(0, 7).map((x) => x.day)); }, [cal]);
  const weekOf = (i: number) => Math.min(Math.floor(i / 7), weeks.length - 1), top = !m ? -1 : m.classes.length ? peakOf(high) : cal.reduce((b, x, i) => ((judge(x.r) ?? 0) > (b < 0 ? 0 : judge(cal[b].r)!) ? i : b), -1);
  const [sel, setSel] = useState(high), [wk, setWk] = useState(top < 0 ? weeks.length - 1 : weekOf(top));
  const make = useCallback((t: Theme) => {
    const data = cal.map((x, i) => { const v = drawn(x.r), on = cls[i] === sel; return { value: v == null ? null : Math.round(v * 1000) / 1000, symbolSize: on ? 8 : 0, itemStyle: on ? { color: t.ramp[step(m!, sel)], borderColor: t.rim, borderWidth: 1 } : { color: !m!.classes.length ? t.ramp[3] : m!.bars ? t.idle : t.edge } }; });
    return { animation: false, aria: { enabled: true }, grid: { left: 4, right: 14, top: 28, bottom: 4, containLabel: true },
      tooltip: { ...tip(t), formatter: (q: any) => { const i = q[0].dataIndex, r = cal[i].r, v = drawn(r), h = judge(r), c = cls[i]; return [`<b>${longDay(cal[i].day)}</b>`, v == null ? 'No data' : `${m!.id === 'ltg' ? v : n1(v, m!.dp)} ${m!.unit}`, ...(m!.id === 'ltg' && r?.ltg_km != null ? [`Nearest: ${r.ltg_km} km`] : []), ...(m!.id === 'rain' && h != null ? [`Wettest hour: ${n1(h)} mm`] : []), ...(c >= 0 ? [m!.classes[c][1]] : m!.id === 'rain' && h != null ? ['No rain'] : [])].join('<br>'); } },
      xAxis: xAxis(t, cal.map((x) => short(x.day))), yAxis: yAxis(t, { scale: !m!.bars, name: m!.unit, nameTextStyle: { ...words(t), align: 'left' } }),
      series: [m!.bars ? { type: 'bar', data, barCategoryGap: '22%', barMaxWidth: 26 } : { type: 'line', data, symbol: 'circle', showSymbol: true, showAllSymbol: true, lineStyle: { color: t.mid, width: 1.5 } }] };
  }, [cal, cls, sel, m, drawn, judge]);

  const c = m?.classes[sel], hit = cal.filter((_, i) => cls[i] === sel), best = m ? peakOf(sel) : -1, count = (i: number) => cls.filter((x) => x === i).length, measured = cal.filter((x) => judge(x.r) != null).length, dry = m?.id === 'rain' ? cls.filter((x, i) => x < 0 && judge(cal[i].r) != null).length : 0;
  const odd = m?.id === 'rain' ? gaugeFaults(d) : [], o = odd.at(-1);
  return <>
    {o && <p className="note"><Icon n="rain" /><span>The {gaugeName(o.low)} rain gauge caught less than half of the other gauge on {days(odd.length)} of heavy rain. Last: {longDay(o.day)}, {n1(o.low === 'rain_atmos' ? o.atmos : o.ecrn)} mm against {n1(o.low === 'rain_atmos' ? o.ecrn : o.atmos)} mm. Check it for clogging.</span></p>}
    {m && !measured && <p className="soft">{m.id === 'press' && d.some((r) => r.pmin != null) ? 'The normal pressure of this station needs at least 10 days of readings.' : `No ${m.name.toLowerCase()} readings in this period.`}</p>}
    {m && c && measured > 0 && <><p className="basis"><b>Basis for ranges: {m.by}</b><span className="soft">{m.source}</span></p><div className="mtop"><div className="steps" role="group" aria-label={`${m.name}: ranges`}>{m.classes.map((x, i) => <button key={x[1]} aria-pressed={i === sel} onClick={() => setSel(i)}><i style={{ background: tone(m, i) }} /><b>{x[1]}</b><small>{x[2]}</small><span className={count(i) ? '' : 'soft'}><Count>{days(count(i))}</Count></span></button>).reverse()}{dry > 0 && <p className="soft">No rain on {days(dry)}</p>}</div>
      <div className="mcard" aria-live="polite"><div key={sel} className="swap"><p className="soft">{hit.length ? `${sel === high ? 'Highest range reached' : 'Selected range'}, ${days(hit.length)}` : 'Not reached in this period'}</p><h2>{c[1]}</h2><p>{best >= 0 ? `Peak: ${n1(judge(cal[best].r)!, m!.dp)} ${m.peak} on ${monthDay(cal[best].day)}.${hit.length > 1 && hit.length < 7 ? ` Days: ${hit.map((x) => short(x.day)).join(', ')}.` : ''}` : `No day had ${c[2]}.`}</p>
        <div className="mean"><div><h3>Community</h3><p>{c[3]}</p></div><div><h3>Protected area</h3><p>{c[4]}</p></div><div><h3>Farms</h3><p>{c[5]}</p></div></div><div className="mact"><h3>Suggested action</h3><p>{c[6]}</p></div></div></div></div>
      <section className="msec"><h2>{m.graph}</h2><p className="soft">{m.id === 'press' ? m.basis.replace('station.', `station, ${n1(usual!)} hPa.`) : m.basis} Days of the selected range are in color. Select a day to open its week.</p><Chart make={make} height={270} label={m.graph} pick={(i) => i >= 0 && i < cal.length && setWk(weekOf(i))} /></section></>}
    {m && !m.classes.length && measured > 0 && <section className="msec"><h2>{m.graph}</h2><p className="soft">{m.basis} {top < 0 ? 'None in this period.' : `${cal.reduce((a, x) => a + (judge(x.r) ?? 0), 0).toLocaleString()} in this period, most on ${monthDay(cal[top].day)}. Select a day to open its week.`}</p><Chart make={make} height={270} label={m.graph} pick={(i) => i >= 0 && i < cal.length && setWk(weekOf(i))} /></section>}
    {weeks[0].length > 0 && <Week key={s.id} s={s} id={m?.id ?? 'health'} list={weeks} at={Math.min(wk, weeks.length - 1)} go={setWk} g={g} />}</>;
}

type Col = Key | 'hi';
interface Graph { title: string; unit: string; kind: 'line' | 'bar' | 'sum'; lines: [name: string, col: Col, color: 0 | 1 | 2][] }
const line = (title: string, unit: string, col: Col): Graph => ({ title, unit, kind: 'line', lines: [[title, col, 0]] });
const GAUGES: Graph['lines'] = [['ATMOS 41 G2', 'rain_atmos', 1], ['ECRN-100', 'rain_ecrn', 2]];
const GRAPHS: Record<Measure['id'] | 'health', Graph[]> = {
  rain: [{ title: 'Rain', unit: 'mm', kind: 'bar', lines: GAUGES }, { title: 'Running total of the week', unit: 'mm', kind: 'sum', lines: GAUGES },
    { title: 'Strongest rain rate', unit: 'mm/h', kind: 'bar', lines: [['ATMOS 41 G2', 'rate_atmos', 1], ['ECRN-100', 'rate_ecrn', 2]] }, line('Drop counts, small drops', 'drops', 'drops'), line('Spoon tips, heavy rain', 'tips', 'spoon')],
  ltg: [{ title: 'Lightning strikes', unit: 'strikes', kind: 'bar', lines: [['Strikes', 'ltg', 1]] }, { title: 'Distance of the lightning', unit: 'km', kind: 'bar', lines: [['Distance', 'ltg_km', 0]] }],
  rainq: [line('Conductivity of the rain', 'mS/cm', 'rain_ec'), { title: 'Rain', unit: 'mm', kind: 'bar', lines: GAUGES }],
  vpd: [line('Vapor pressure deficit', 'kPa', 'vpd'), line('Vapor pressure', 'kPa', 'vp')],
  stemp: [{ title: 'Soil and air temperature', unit: '°C', kind: 'line', lines: [['Soil', 'stemp', 0], ['Air', 'temp', 1]] }],
  ec: [line('Saturation extract EC', 'mS/cm', 'sat_ec'), line('Pore water EC', 'mS/cm', 'pore_ec'), line('Bulk EC', 'mS/cm', 'bulk_ec')],
  temp: [{ title: 'Air temperature and dew point', unit: '°C', kind: 'line', lines: [['Air temperature', 'temp', 0], ['Dew point', 'dew', 1]] }, { title: 'Highest and lowest in each 15 minutes', unit: '°C', kind: 'line', lines: [['Highest', 'tmax', 1], ['Lowest', 'tmin', 0]] }],
  hi: [line('Heat index', '°C', 'hi')], rh: [line('Relative humidity', '%', 'rh')],
  wind: [{ title: 'Wind speed and gust', unit: 'km/h', kind: 'line', lines: [['Wind speed', 'wspd', 0], ['Gust', 'gust', 1]] }], press: [{ title: 'Atmospheric pressure', unit: 'hPa', kind: 'line', lines: [['ATMOS 41 G2', 'press', 0], ['Logger barometer', 'ref_press', 1]] }],
  sun: [line('Solar radiation', 'W/m²', 'solar'), { title: 'Water lost to the air, reference evapotranspiration', unit: 'mm', kind: 'bar', lines: [['Reference ET', 'et0', 1]] }],
  soil: [line('Soil moisture', '%', 'vwc')],
  health: [line('Battery voltage', 'mV', 'batt_mv'), line('Signal strength', '%', 'signal'), line('Tilt of the station', '°', 'tilt'), line('Battery charge', '%', 'batt'), { title: 'Temperature inside the equipment', unit: '°C', kind: 'line', lines: [['Logger', 'log_temp', 0], ['Humidity sensor', 'rhtemp', 1]] }],
};
const STEP = 900, start = (day: string) => Date.parse(day) / 1000 - 28800;
const clock = (i: number) => { const x = i % 96, h = x >> 2; return `${h % 12 || 12}:${String((x % 4) * 15).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
type Values = Record<Col, (number | null)[]>;

/** Magnifier, turn back, picture with an arrow: drawn in the style of the other icons. */
const TOOL = { zoom: 'path://M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20.5 20.5l-5-5M10.5 7.5v6M7.500 10.500h6', undo: 'path://M4 4v5.500h5.500M4.500 9.500A8.500 8.500 0 1 1 3.500 14', save: 'path://M12 3v11M7.500 10l4.500 4.500 4.500-4.500M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3' };
function WeekChart({ x, v, list }: { x: Graph; v: Values; list: string[] }) {
  const make = useCallback((t: Theme) => {
    const run = (a: (number | null)[]) => { if (x.kind !== 'sum' || a.every((y) => y == null)) return a; let z = 0; return a.map((y) => Math.round((z += y ?? 0) * 100) / 100); };
    return { animation: false, aria: { enabled: true }, grid: { left: 4, right: 14, top: 40, bottom: 4, containLabel: true },
      legend: x.lines.length > 1 ? { left: 0, top: 2, itemWidth: 12, itemHeight: 4, icon: 'roundRect', textStyle: words(t) } : undefined,
      toolbox: { right: 2, top: 0, itemSize: 16, itemGap: 14, iconStyle: { borderColor: t.soft, borderWidth: 1.6 }, emphasis: { iconStyle: { borderColor: t.s[1] } }, feature: { dataZoom: { yAxisIndex: 'none', icon: { zoom: TOOL.zoom, back: TOOL.undo }, title: { zoom: 'Zoom', back: 'Undo zoom' } }, saveAsImage: { icon: TOOL.save, title: 'Save image', name: `${x.title}, ${list[0]}`, backgroundColor: t.surface, pixelRatio: 2, excludeComponents: ['toolbox'] } } },
      tooltip: { ...tip(t), formatter: (q: any) => `<b>${monthDay(list[Math.floor(q[0].dataIndex / 96)])}, ${clock(q[0].dataIndex)}</b>` + q.map((y: any) => `<br>${y.marker}${y.seriesName}: ${y.value == null ? 'no data' : `${y.value} ${x.unit}`}`).join('') },
      xAxis: xAxis(t, Array.from({ length: list.length * 96 }, (_, i) => i), { interval: (i: number) => i % 96 === 0, formatter: (i: string) => short(list[Math.floor(+i / 96)]) }),
      yAxis: yAxis(t, { scale: x.kind === 'line' && x.unit !== '%', max: x.unit === '%' ? (y: { max: number }) => Math.max(100, Math.ceil(y.max)) : undefined }),
      series: x.lines.map(([name, col, c]) => ({ name, type: x.kind === 'bar' ? 'bar' : 'line', data: run(v[col]), showSymbol: false, color: t.s[c], lineStyle: { width: 1.8 }, barGap: '0%', barMinWidth: 1.5 })) };
  }, [x, v, list]);
  return <div><h3>{x.title} ({x.unit})</h3><Chart make={make} height={230} label={`${x.title}, every 15 minutes`} /></div>;
}
function Totals({ v, list, unit, title }: { v: (number | null)[]; list: string[]; unit: string; title: string }) {
  const t = list.map((_, i) => { const p = v.slice(i * 96, i * 96 + 96); return p.every((x) => x == null) ? null : p.reduce<number>((a, x) => a + (x ?? 0), 0); });
  return <><h3>{title}, total per day</h3><div className="totals">{t.map((x, i) => <div key={list[i]}><span>{short(list[i])}</span><b><Count>{x == null ? '–' : n1(x)}</Count></b></div>)}<div className="all"><span>{list.length} days</span><b><Count>{`${n1(t.reduce<number>((a, x) => a + (x ?? 0), 0))} ${unit}`}</Count></b></div></div></>;
}
const SPEEDS = [5, 10, 20, Infinity], SPEED_NAMES = ['2 to 5', '5 to 10', '10 to 20', 'more than 20'], SPEED_TONES = [1, 2, 3, 5];
const POINTS = Array.from({ length: 16 }, (_, i) => compass(i * 22.5)), NAMES: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };
const spell = (p: string) => (p.length === 3 ? `${NAMES[p[0]]}-${NAMES[p[1]]}${NAMES[p[2]]}` : [...p].map((x) => NAMES[x]).join(''));
function Rose({ v }: { v: Values }) {
  const r = useMemo(() => {
    const n = SPEEDS.map(() => POINTS.map(() => 0)); let all = 0, calm = 0;
    v.wspd.forEach((w, i) => { const a = v.wdir[i]; if (w == null || a == null) return; all++; if (w < 2) calm++; else n[SPEEDS.findIndex((x) => w < x)][POINTS.indexOf(compass(a))]++; });
    const sum = POINTS.map((_, i) => n.reduce((a, x) => a + x[i], 0)), main = sum.indexOf(Math.max(...sum));
    return { all, calm, main, sum, share: n.map((x) => x.map((y) => (all ? Math.round((y / all) * 1000) / 10 : 0))) };
  }, [v]);
  const make = useCallback((t: Theme) => ({ animation: false, aria: { enabled: true }, polar: { radius: ['8%', '78%'] },
    angleAxis: { type: 'category', data: POINTS, startAngle: 101.25, axisLine: { lineStyle: { color: t.edge } }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { ...words(t), interval: 0, formatter: (x: string) => (x.length < 3 ? x : '') } },
    radiusAxis: { axisLabel: { ...words(t), formatter: '{value}%' }, axisLine: { show: false }, axisTick: { show: false }, splitNumber: 3, splitLine: { lineStyle: { color: t.grid } } },
    tooltip: { ...tip(t), trigger: 'item', formatter: (x: any) => `From the ${spell(x.name)}, ${x.seriesName} km/h: ${x.value}% of the time` },
    series: SPEED_NAMES.map((name, i) => ({ type: 'bar', coordinateSystem: 'polar', stack: 'a', name, color: t.ramp[SPEED_TONES[i]], data: r.share[i], itemStyle: { borderColor: t.surface, borderWidth: 1 } })) }), [r]);
  if (!r.all) return null;
  return <div className="mtop rose"><div><h2>Where the wind comes from</h2><p className="soft">{r.sum[r.main] ? `Mostly from the ${spell(POINTS[r.main])}, ${Math.round((r.sum[r.main] / r.all) * 100)}% of the time. ` : ''}Calm, below 2 km/h: {Math.round((r.calm / r.all) * 100)}%. Useful for fire spread, smoke and seed dispersal.</p><p className="rkey">{SPEED_NAMES.map((x, i) => <span key={x}><i style={{ background: SPEED_TONES[i] }} />{x} km/h</span>)}</p></div><Chart make={make} height={360} label="Wind rose: how often the wind comes from each direction" /></div>;
}
function Week({ s, id, list, at, go, g }: { s: Row; id: Measure['id'] | 'health'; list: string[][]; at: number; go: (i: number) => void; g: Gauge }) {
  const w = list[at], { data, error } = useApi<(number | null)[][]>(`stations/${s.id}/week?from=${w[0]}`);
  const v = useMemo(() => {
    if (!data) return null;
    const N = w.length * 96, out = Object.fromEntries([...KEYS, 'hi'].map((k) => [k, Array(N).fill(null)])) as Values, t = KEYS.indexOf('temp') + 1, h = KEYS.indexOf('rh') + 1, a = start(w[0]);
    for (const r of data) { const i = Math.round((r[0]! - a) / STEP); if (i < 0 || i >= N) continue; KEYS.forEach((k, j) => { out[k][i] = r[j + 1]; }); if (r[t] != null && r[h] != null) out.hi[i] = Math.round(heatIndex(r[t]!, r[h]!) * 10) / 10; }
    return out;
  }, [data, w]);
  const has = (x: Graph) => x.lines.some(([, c]) => v![c].some((y) => y != null)), show = v ? GRAPHS[id].filter(has) : [];
  return <section className="msec"><div className="head"><div><h2>One week, every 15 minutes</h2><p className="soft">{id === 'health' ? 'Problems here explain gaps and wrong readings.' : 'To enlarge a part, select the zoom button of a graph, then drag across that part.'}</p></div>
      <div className="tools"><button disabled={!at} aria-label="Previous week" onClick={() => go(at - 1)}>Previous</button><select aria-label="Week" value={at} onChange={(e) => go(+e.target.value)}>{list.map((x, i) => <option key={i} value={i}>{short(x[0])} to {short(x.at(-1)!)}</option>)}</select><button disabled={at === list.length - 1} aria-label="Next week" onClick={() => go(at + 1)}>Next</button></div></div>
    <Err e={error} />{!v && !error && <p className="soft">Loading…</p>}{v && !show.length && <p className="soft">No readings in this week.</p>}
    {v && show.length > 0 && <><div className={show.length > 1 ? 'mgrid' : ''}>{show.map((x) => <WeekChart key={x.title} x={x} v={v} list={w} />)}</div>
      {id === 'rain' && <Totals v={v[g]} list={w} unit="mm" title={`${gaugeName(g)} rain`} />}{id === 'sun' && v.et0.some((x) => x != null) && <Totals v={v.et0} list={w} unit="mm" title="Water lost to the air" />}{id === 'wind' && <Rose v={v} />}</>}</section>;
}
