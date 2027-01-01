import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { gaugeFaults, gaugeName, type Daily, type Gauge } from '../shared/analysis.ts';
import { compass, heatIndex } from '../shared/classify.ts';
import { KEYS, type Key } from '../shared/params.ts';
import { classOf, judge as judgeDay, normalPressure, type Measure } from '../shared/ranges.ts';
import { addDays, longDay, useApi, type Row } from './api.ts';
import { Chart, type Theme } from './charts.tsx';
import { Count } from './motion.tsx';
import { Icon } from './icons.tsx';
import { axis, bands, boxes, graphOf, INK, SOFT, RAMP as PRINT, savePicture, step } from './picture.ts';
import { Err } from './ui.tsx';

/** One hue, light to dark: the darker, the higher the class. */
const tone = (m: Measure, i: number) => `var(--r${step(m, i)})`;
export const short = (d: string) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' }), monthDay = (d: string) => new Date(d).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', day: 'numeric' });
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`, n1 = (v: number, dp = 1) => v.toLocaleString('en-PH', { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const words = (t: Theme) => ({ color: t.soft, fontSize: 12, fontFamily: "'Inter Variable', system-ui, sans-serif" });
export const tip = (t: Theme) => ({ trigger: 'axis', confine: true, backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 } });
const xAxis = (t: Theme, data: unknown[], label: object = {}) => ({ type: 'category', data, axisLine: { lineStyle: { color: t.edge } }, axisTick: { show: false }, axisLabel: { ...words(t), hideOverlap: true, ...label } });
const yAxis = (t: Theme, o: object) => ({ type: 'value', axisLabel: words(t), splitLine: { lineStyle: { color: t.grid } }, ...o });

/** Every calendar day from the first to the last with data; a day without data stays empty. */
function calendar(d: Daily[]) {
  const by = new Map(d.map((r) => [r.day, r])), out: { day: string; r?: Daily }[] = [];
  if (d.length) for (let x = d[0].day; x <= d.at(-1)!.day; x = addDays(x, 1)) out.push({ day: x, r: by.get(x) });
  return out;
}
/** Mounted again for each measurement and period, so it starts at the highest range and the week of the peak. `d` is the chosen period, `past` also holds the days before it, for the normal pressure. */
export function MeasurePage({ s, m, d, past, g, period, check }: { /** the unusual readings of this measurement */ check?: ReactNode; s: Row; m: Measure | null; d: Daily[]; past: Daily[]; g: Gauge; period: string }) {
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
  /** The daily graph as a picture, with the count of days in each range. */
  const save = () => {
    const x = m!, v = cal.map((q) => drawn(q.r)), y = axis(v, !!x.bars, x.unit, x.id === 'press'), N = cal.length, at = best >= 0 ? best : top, rain = x.id === 'rain', num = (q: number, dp = x.dp) => (x.id === 'ltg' ? `${q}` : n1(q, x.id === 'sun' ? 0 : dp)), and = (q: string) => (q.startsWith('%') ? q : ` ${q}`), all = cal.reduce((a, q) => a + (judge(q.r) ?? 0), 0);
    const peak = at >= 0 && v[at] != null ? `${num(judge(cal[at].r)!)}${and(x.peak)}, ${short(cal[at].day)}` : '', c = x.classes[sel];
    return savePicture({ file: `${x.graph}, ${s.protected_area || s.name}, ${cal[0].day} to ${cal.at(-1)!.day}`, title: x.graph, sub: `${s.protected_area || s.name} · ${period}`,
      say: !c ? [`${all.toLocaleString()} strikes`, peak ? `Most: ${peak}` : 'None in this period'] : hit.length ? [`${c[1]} on ${days(hit.length)}`, `${sel === high ? 'Peak' : 'Highest'}: ${peak}`] : [`${c[1]}: not reached`, peak ? `Peak: ${peak}` : ''],
      graph: (t) => graphOf({ x: cal.map((q) => short(q.day)), show: (i) => (N <= 45 ? i % Math.ceil(N / 8) === 0 : N <= 130 ? /-(01|15)$/.test(cal[i].day) : cal[i].day.endsWith('-01')), unit: x.unit, y, bars: !!x.bars, band: rain || !c ? [] : bands(x, y, usual),
        mark: at >= 0 && v[at] != null && (!c || at === top) ? { i: at, v: v[at]!, text: rain ? peak : `${num(v[at]!)}${and(x.unit)}, ${short(cal[at].day)}`, below: x.id === 'press' } : undefined,
        series: [{ type: x.bars ? 'bar' : 'line', barCategoryGap: '22%', barMaxWidth: 30, symbol: 'circle', showAllSymbol: true, symbolSize: N > 200 ? 4 : N > 120 ? 6 : 8, lineStyle: { color: t.soft, width: 1.6 }, data: v.map((q, i) => ({ value: q, itemStyle: { color: !c ? t.ramp[3] : cls[i] < 0 ? t.edge : t.ramp[step(x, cls[i])], borderColor: t.rim, borderWidth: !x.bars ? 0.8 : cls[i] >= 0 && step(x, cls[i]) < 2 && N < 200 ? 0.6 : 0 } })) }] }),
      boxes: c && boxes(x, sel, count) });
  };
  const odd = m?.id === 'rain' ? gaugeFaults(d) : [], o = odd.at(-1);
  return <>
    {o && <p className="note"><Icon n="rain" /><span>The {gaugeName(o.low)} rain gauge caught less than half of the other gauge on {days(odd.length)} of heavy rain. Last: {longDay(o.day)}, {n1(o.low === 'rain_atmos' ? o.atmos : o.ecrn)} mm against {n1(o.low === 'rain_atmos' ? o.ecrn : o.atmos)} mm. Check it for clogging.</span></p>}
    {m && !measured && <p className="soft">{m.id === 'press' && d.some((r) => r.pmin != null) ? 'The normal pressure of this station needs at least 10 days of readings.' : `No ${m.name.toLowerCase()} readings in this period.`}</p>}
    {m && c && measured > 0 && <p className="basis"><b>Basis for ranges: {m.by}.</b> <span className="soft">{m.source}</span></p>}{check}
    {m && c && measured > 0 && <><div className="mtop"><div className="steps" role="group" aria-label={`${m.name}: ranges`}>{m.classes.map((x, i) => <button key={x[1]} aria-pressed={i === sel} onClick={() => setSel(i)}><i style={{ background: tone(m, i) }} /><b>{x[1]}</b><small>{x[2]}</small><span className={count(i) ? '' : 'soft'}><Count>{days(count(i))}</Count></span></button>)}</div>
      <div className="mcard" aria-live="polite"><div key={sel} className="swap"><p className="mline"><b>{c[1]}</b>{hit.length ? `${sel === high ? 'Highest range reached' : 'Selected range'}, ${days(hit.length)}.` : 'Not reached in this period.'} {best >= 0 ? `Peak: ${n1(judge(cal[best].r)!, m!.dp)} ${m.peak} on ${monthDay(cal[best].day)}.${hit.length > 1 && hit.length < 7 ? ` Days: ${hit.map((x) => short(x.day)).join(', ')}.` : ''}` : ''}{dry > 0 ? ` No rain on ${days(dry)}.` : ''}</p>
        <div className="mean">{([['Community', c[3]], ...(c[4] === c[5] ? [['Protected area and farms', c[4]]] : [['Protected area', c[4]], ['Farms', c[5]]]), ['Suggested action', c[6]]] as [string, string][]).map(([h, t]) => <div key={h}><h3>{h}</h3><p>{t}</p></div>)}</div></div></div></div>
      <section className="msec"><Head t={m.graph} save={save} /><p className="soft">{m.id === 'press' ? m.basis.replace('station.', `station, ${n1(usual!)} hPa.`) : m.basis} Days of the selected range are in color. Select a day to open its week.</p><Chart make={make} height={270} label={m.graph} pick={(i) => i >= 0 && i < cal.length && setWk(weekOf(i))} /></section></>}
    {m && !m.classes.length && measured > 0 && <section className="msec"><Head t={m.graph} save={save} /><p className="soft">{m.basis} {top < 0 ? 'None in this period.' : `${cal.reduce((a, x) => a + (judge(x.r) ?? 0), 0).toLocaleString()} in this period, most on ${monthDay(cal[top].day)}. Select a day to open its week.`}</p><Chart make={make} height={270} label={m.graph} pick={(i) => i >= 0 && i < cal.length && setWk(weekOf(i))} /></section>}
    {weeks[0].length > 0 && <Week key={s.id} s={s} id={m?.id ?? 'health'} list={weeks} at={Math.min(wk, weeks.length - 1)} go={setWk} g={g} m={m} usual={usual} />}</>;
}
export function Head({ t, save }: { t: string; save: () => Promise<void> }) {
  const [busy, set] = useState(false), [err, setErr] = useState<string | null>(null);
  return <><div className="gh"><h2>{t}</h2><button disabled={busy} aria-label="Download" title="Download this graph with its ranges" onClick={() => { set(true); setErr(null); save().catch((e) => setErr(`Not saved: ${e.message}`)).finally(() => set(false)); }}><Icon n="down" s={17} /></button></div><Err e={err} /></>;
}

/** `mj`: the sunlight energy of each 15 minutes, in MJ/m² */
type Col = Key | 'hi' | 'mj';
interface Graph { title: string; unit: string; kind: 'line' | 'bar' | 'sum'; lines: [name: string, col: Col, color: 0 | 1 | 2][]; /** what the ranges of the page are for, when they fit this graph */ fit?: string; /** arrows above the graph: where the wind blows to */ dir?: boolean; /** the next graph is the running total of this one, and can be drawn into it with its own scale on the right */ pair?: boolean; acc?: Graph }
const line = (title: string, unit: string, col: Col, fit?: string): Graph => ({ title, unit, kind: 'line', lines: [[title, col, 0]], fit });
const GAUGES: Graph['lines'] = [['ATMOS 41 G2', 'rain_atmos', 1], ['ECRN-100', 'rain_ecrn', 2]];
const GRAPHS: Record<Measure['id'] | 'health', Graph[]> = {
  rain: [{ title: 'Rain', unit: 'mm', kind: 'bar', lines: GAUGES, pair: true }, { title: 'Rain, running total', unit: 'mm', kind: 'sum', lines: GAUGES },
    { title: 'Strongest rain rate', unit: 'mm/h', kind: 'bar', lines: [['ATMOS 41 G2', 'rate_atmos', 1], ['ECRN-100', 'rate_ecrn', 2]] }, line('Drop counts, small drops', 'drops', 'drops'), line('Spoon tips, heavy rain', 'tips', 'spoon')],
  ltg: [{ title: 'Lightning strikes', unit: 'strikes', kind: 'bar', lines: [['Strikes', 'ltg', 1]] }, { title: 'Distance of the lightning', unit: 'km', kind: 'bar', lines: [['Distance', 'ltg_km', 0]] }],
  rainq: [line('Conductivity of the rain', 'mS/cm', 'rain_ec', 'the rain'), { title: 'Rain', unit: 'mm', kind: 'bar', lines: GAUGES }],
  vpd: [line('Vapor pressure deficit', 'kPa', 'vpd', 'the vapor pressure deficit'), line('Vapor pressure', 'kPa', 'vp')],
  stemp: [{ title: 'Soil and air temperature', unit: '°C', kind: 'line', lines: [['Soil', 'stemp', 0], ['Air', 'temp', 1]], fit: 'the soil temperature' }],
  ec: [line('Saturation extract EC', 'mS/cm', 'sat_ec', 'the saturation extract EC'), line('Pore water EC', 'mS/cm', 'pore_ec'), line('Bulk EC', 'mS/cm', 'bulk_ec')],
  temp: [{ title: 'Air temperature and dew point', unit: '°C', kind: 'line', lines: [['Air temperature', 'temp', 0], ['Dew point', 'dew', 1]], fit: 'the air temperature' }, { title: 'Highest and lowest in each 15 minutes', unit: '°C', kind: 'line', lines: [['Highest', 'tmax', 1], ['Lowest', 'tmin', 0]] }],
  hi: [line('Heat index', '°C', 'hi', 'the heat index')], rh: [line('Relative humidity', '%', 'rh', 'the humidity')],
  wind: [{ title: 'Wind speed and gust', unit: 'km/h', kind: 'line', lines: [['Wind speed', 'wspd', 0], ['Gust', 'gust', 1]], fit: 'the gust', dir: true }], press: [{ title: 'Atmospheric pressure', unit: 'hPa', kind: 'line', lines: [['ATMOS 41 G2', 'press', 0], ['Logger barometer', 'ref_press', 1]], fit: 'the pressure' }],
  sun: [{ title: 'Solar radiation', unit: 'W/m²', kind: 'line', lines: [['Solar radiation', 'solar', 1]], fit: 'the sunlight at noon', pair: true }, { title: 'Solar energy, running total', unit: 'MJ/m²', kind: 'sum', lines: [['Solar energy', 'mj', 0]] },
    { title: 'Reference evapotranspiration', unit: 'mm', kind: 'bar', lines: [['Reference ET', 'et0', 1]], pair: true }, { title: 'Evapotranspiration, running total', unit: 'mm', kind: 'sum', lines: [['Reference ET', 'et0', 0]] }],
  soil: [line('Soil moisture', '%', 'vwc', 'the soil moisture')],
  health: [line('Battery voltage', 'mV', 'batt_mv'), line('Signal strength', '%', 'signal'), line('Tilt of the station', '°', 'tilt'), line('Battery charge', '%', 'batt'), { title: 'Temperature inside the equipment', unit: '°C', kind: 'line', lines: [['Logger', 'log_temp', 0], ['Humidity sensor', 'rhtemp', 1]] }],
};
/** Each graph with its running total in one, as in ZENTRA Cloud. */
const joined = (l: Graph[]) => l.flatMap((x, i) => (x.pair ? [{ ...x, acc: l[i + 1] }] : l[i - 1]?.pair ? [] : [x]));
/** Two gauges: the line of each total has the color and the name of its bars, so the legend names each gauge once. */
const totalName = (x: Graph, n: string) => (x.lines.length > 1 ? n : `${n}, total`), nameOf = (x: Graph) => (!x.acc ? x.title : x.lines.length > 1 ? `${x.title} (bars) and running total (lines)` : `${x.title} and running total`), lasts = (a: (number | null)[]) => a.reduce((p, x) => x ?? p, null);
const STEP = 900, start = (day: string) => Date.parse(day) / 1000 - 28800;
export const clock = (i: number) => { const x = i % 96, h = x >> 2; return `${h % 12 || 12}:${String((x % 4) * 15).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
export type Values = Record<Col, (number | null)[]>;

/** Magnifier, turn back, arrow down: as large as the icons of the status line. The two empty points make the area to tap larger than the icon. */
const AREA = 'path://M-8 -8h0M32 32h0', TOOL = { zoom: AREA + 'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20.5 20.5l-5-5M10.5 7.5v6M7.500 10.500h6', undo: AREA + 'M4 4v5.500h5.500M4.500 9.500A8.500 8.500 0 1 1 3.500 14', save: AREA + 'M12 4v11M7 11l5 5 5-5M5 20h14' };
/** For these the lowest value is the one to know. */
const LOW: Partial<Record<Col, string>> = { press: 'Lowest', ltg_km: 'Nearest', batt_mv: 'Lowest', batt: 'Lowest', signal: 'Lowest' };
const adder = (x: Graph) => (a: (number | null)[]) => { if (x.kind !== 'sum' || a.every((y) => y == null)) return a; let z = 0; return a.map((y) => Math.round((z += y ?? 0) * 100) / 100); };
/** One arrow for every few hours, above the graph: the mean direction that the wind blows to. Stronger wind counts more, and calm air has no arrow. */
function arrows(v: Values, a: number, b: number, every: number, color: string) {
  const data = Array<unknown>(b - a + 1).fill(null);
  for (let i = a; i <= b; i += every) {
    let x = 0, y = 0, w = 0, n = 0;
    for (let j = i; j < i + every && j <= b; j++) { const k = v.wspd[j], d = v.wdir[j]; if (k == null || d == null) continue; n++; w += k; x += k * Math.sin((d * Math.PI) / 180); y += k * Math.cos((d * Math.PI) / 180); }
    if (n && w / n >= 2) data[Math.min(i + (every >> 1), b) - a] = { value: 1, symbolRotate: 180 - (Math.atan2(x, y) * 180) / Math.PI };
  }
  return { type: 'scatter', name: 'Direction', yAxisIndex: 1, silent: true, clip: false, tooltip: { show: false }, symbol: 'path://M0 -10L6.500 8L0 4L-6.500 8Z', symbolSize: [9, 12], symbolOffset: [0, -12], itemStyle: { color, opacity: 1 }, data };
}
const HIDDEN = { type: 'value', min: 0, max: 1, show: false };
interface About { s: Row; m: Measure | null; usual: number | null }
/** A weekly graph as a picture; `a` to `b` is the part on the screen, when it was enlarged. */
function saveWeek(x: Graph, v: Values, list: string[], { s, m, usual }: About, a: number, b: number) {
  const data = x.lines.map(([, col]) => adder(x)(v[col]).slice(a, b + 1)), N = b - a + 1, when = (i: number) => `${short(list[Math.floor((a + i) / 96)])}, ${clock(a + i)}`, low = LOW[x.lines[0][1]];
  let L = 0, I = -1; data.forEach((q, l) => q.forEach((y, i) => { if (y != null && (I < 0 || (low ? y < data[L][I]! : y > data[L][I]!))) { L = l; I = i; } }));
  const fits = !!x.fit && !!m?.classes.length && (m.id !== 'press' || usual != null), bars = x.kind === 'bar', y = axis(data.flat(), bars || x.kind === 'sum', x.unit, !!low), top = I < 0 ? null : data[L][I]!, of = (q: number) => `${q.toLocaleString('en-US', { maximumFractionDigits: x.unit === 'mS/cm' ? 3 : /^(kPa|mm)$/.test(x.unit) ? 2 : 1 })}${x.unit === '%' || x.unit === '°' ? '' : ' '}${x.unit}`, gap = Math.ceil(N / 8 / 4) * 4;
  const sums = x.acc?.lines.map(([, col]) => adder(x.acc!)(v[col]).slice(a, b + 1)) ?? [], end = lasts(sums[0] ?? []);
  return savePicture({ file: `${nameOf(x)}, ${s.protected_area || s.name}, ${list[0]}`, title: nameOf(x), sub: `${s.protected_area || s.name} · ${N < list.length * 96 ? `${when(0)} to ${when(N - 1)}, ${list[0].slice(0, 4)}` : `${longDay(list[0])} to ${longDay(list.at(-1)!)}`}, every 15 minutes`,
    say: top == null ? ['No readings', ''] : [`${x.kind === 'sum' ? 'Total' : (low ?? 'Highest')}: ${of(top)}`, `${x.lines.length > 1 ? `${x.lines[L][0]}, ` : ''}${when(I)}${x.acc && sums.length === 1 && end != null && N === list.length * 96 ? ` · Total: ${end.toFixed(1)} ${x.acc.unit}` : ''}`],
    graph: (t) => { const o = graphOf({ x: Array.from({ length: N }, (_, i) => (N > 192 || (a + i) % 96 === 0 ? short(list[Math.floor((a + i) / 96)]) : clock(a + i))), show: (i) => (N > 192 ? (a + i) % 96 === 0 : (a + i) % gap === 0), unit: x.unit, y, bars, band: fits ? bands(m!, y, usual).map((q) => (x.acc ? { ...q, named: false } : q)) : [], legend: x.lines.length > 1 || !!x.acc,
      mark: top == null || x.kind === 'sum' ? undefined : { i: I, v: top, text: of(top), below: !!low },
      series: x.lines.map(([name, , c], i) => ({ name, type: bars ? 'bar' : 'line', data: data[i], showSymbol: false, color: t.s[c], lineStyle: { width: 2 }, barGap: '0%', barMinWidth: 1.5 })) });
      if (x.acc) { const z = axis(sums.flat(), true, x.acc.unit), one = x.acc.lines.length === 1, ink = one ? t.s[x.acc.lines[0][2]] : SOFT; return { ...o, yAxis: [o.yAxis, { ...o.yAxis, position: 'right', min: z.min, max: z.max, interval: z.gap, name: one ? x.acc.unit : `total ${x.acc.unit}`, nameTextStyle: { ...o.yAxis.nameTextStyle, align: 'right', color: ink }, axisLabel: { ...o.yAxis.axisLabel, color: ink, formatter: (q: number) => q.toLocaleString('en-US') }, splitLine: { show: false } }], series: [...o.series, ...x.acc.lines.map(([name, , c], i) => ({ name: totalName(x, name), type: 'line', yAxisIndex: 1, data: sums[i], showSymbol: false, color: t.s[c], lineStyle: { width: 2.5 } }))] }; }
      return x.dir ? { ...o, grid: { ...o.grid, top: 84 }, legend: { ...o.legend, data: x.lines.map(([n]) => n) }, yAxis: [{ ...o.yAxis, nameGap: 30 }, HIDDEN], series: [...o.series, arrows(v, a, b, [1, 2, 4, 8, 12].find((k) => N / k <= 60) ?? 12, INK)] } : o; },
    boxes: fits ? boxes(m!, null) : undefined });
}
function WeekChart({ x, v, list, s, m, usual }: { x: Graph; v: Values; list: string[] } & About) {
  const [err, setErr] = useState<string | null>(null);
  const make = useCallback((t: Theme) => {
    const run = adder(x), ax = yAxis(t, { scale: x.kind === 'line' && x.unit !== '%', max: x.unit === '%' ? (y: { max: number }) => Math.max(100, Math.ceil(y.max)) : undefined });
    return { animation: false, aria: { enabled: true }, grid: { left: 4, right: 14, top: x.acc ? 62 : x.dir ? 62 : 40, bottom: 4, containLabel: true },
      legend: x.lines.length > 1 || x.acc ? { data: [...x.lines.map(([n]) => n), ...(x.acc && x.lines.length < 2 ? x.acc.lines.map(([n]) => totalName(x, n)) : [])], left: 0, top: 2, itemWidth: 12, itemHeight: 4, icon: 'roundRect', textStyle: words(t) } : undefined,
      toolbox: { right: 0, top: 4, padding: 0, itemSize: 28, itemGap: 2, iconStyle: { borderColor: t.soft, borderWidth: 1.2 }, emphasis: { iconStyle: { borderColor: t.s[1] } }, feature: { dataZoom: { yAxisIndex: 'none', icon: { zoom: TOOL.zoom, back: TOOL.undo }, title: { zoom: 'Zoom', back: 'Undo zoom' } }, mySave: { show: true, icon: TOOL.save, title: 'Download', onclick: (model: any) => {
        // The part on the screen, when it was enlarged
        const end = list.length * 96 - 1, on: number[] = model.getComponent('xAxis').axis.scale.getExtent(), a = Math.max(0, Math.round(on[0])), b = Math.min(end, Math.round(on[1]));
        setErr(null); saveWeek(x, v, list, { s, m, usual }, a, b > a ? b : end).catch((e) => setErr(`Not saved: ${e.message}`));
      } } } },
      tooltip: { ...tip(t), formatter: (q: any) => `<b>${monthDay(list[Math.floor(q[0].dataIndex / 96)])}, ${clock(q[0].dataIndex)}</b>` + q.filter((y: any) => y.seriesType !== 'scatter').map((y: any) => `<br>${y.marker}${y.seriesName}${x.acc && x.lines.length > 1 && y.seriesIndex >= x.lines.length ? ', total' : ''}: ${y.value == null ? 'no data' : `${y.value} ${y.seriesIndex < x.lines.length ? x.unit : x.acc!.unit}`}`).join('') + (x.dir && v.wdir[q[0].dataIndex] != null && (v.wspd[q[0].dataIndex] ?? 0) >= 2 ? `<br>From the ${spell(compass(v.wdir[q[0].dataIndex]!))}` : '') },
      xAxis: xAxis(t, Array.from({ length: list.length * 96 }, (_, i) => i), { interval: (i: number) => i % 96 === 0, formatter: (i: string) => short(list[Math.floor(+i / 96)]) }),
      yAxis: x.dir ? [ax, HIDDEN] : x.acc ? [{ ...ax, name: x.unit, nameTextStyle: { ...words(t), align: 'left' } }, { ...yAxis(t, {}), position: 'right', alignTicks: true, splitLine: { show: false }, name: x.acc.lines.length > 1 ? `total ${x.acc.unit}` : x.acc.unit, nameTextStyle: { ...words(t), align: 'right' } }] : ax,
      series: [...x.lines.map(([name, col, c]) => ({ name, type: x.kind === 'bar' ? 'bar' : 'line', data: run(v[col]), showSymbol: false, color: t.s[c], lineStyle: { width: 1.8 }, barGap: '0%', barMinWidth: 1.5 })), ...(x.acc?.lines.map(([name, col, c]) => ({ name: totalName(x, name), type: 'line', yAxisIndex: 1, data: adder(x.acc!)(v[col]), showSymbol: false, color: t.s[c], lineStyle: { width: 2.2 } })) ?? []), ...(x.dir ? [arrows(v, 0, list.length * 96 - 1, innerWidth < 700 ? 32 : 12, t.ink)] : [])] };
  }, [x, v, list, s, m, usual]);
  return <div><h3>{nameOf(x)}{x.acc ? '' : ` (${x.unit})`}</h3>{x.dir && <p className="soft">The arrows point where the wind blows to.</p>}<Chart make={make} height={230} label={`${x.title}, every 15 minutes`} /><Err e={err} /></div>;
}
function Totals({ v, list, unit, title }: { v: (number | null)[]; list: string[]; unit: string; title: string }) {
  const t = list.map((_, i) => { const p = v.slice(i * 96, i * 96 + 96); return p.every((x) => x == null) ? null : p.reduce<number>((a, x) => a + (x ?? 0), 0); });
  return <><h3>{title}, total per day</h3><div className="totals">{t.map((x, i) => <div key={list[i]}><span>{short(list[i])}</span><b><Count>{x == null ? '–' : n1(x)}</Count></b></div>)}<div className="all"><span>{list.length} days</span><b><Count>{`${n1(t.reduce<number>((a, x) => a + (x ?? 0), 0))} ${unit}`}</Count></b></div></div></>;
}
/** The same groups every week, so that weeks can be compared. */
const SPEEDS = [4, 6, 8, 12, Infinity], SPEED_NAMES = ['2 to 4', '4 to 6', '6 to 8', '8 to 12', 'more than 12'], SPEED_TONES = [1, 2, 3, 4, 5];
const POINTS = Array.from({ length: 16 }, (_, i) => compass(i * 22.5)), NAMES: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };
const spell = (p: string) => (p.length === 3 ? `${NAMES[p[0]]}-${NAMES[p[1]]}${NAMES[p[2]]}` : [...p].map((x) => NAMES[x]).join(''));
function Rose({ v, s, list }: { v: Values; s: Row; list: string[] }) {
  const r = useMemo(() => {
    const n = SPEEDS.map(() => POINTS.map(() => 0)); let all = 0, calm = 0;
    v.wspd.forEach((w, i) => { const a = v.wdir[i]; if (w == null || a == null) return; all++; if (w < 2) calm++; else n[SPEEDS.findIndex((x) => w < x)][POINTS.indexOf(compass(a))]++; });
    const sum = POINTS.map((_, i) => n.reduce((a, x) => a + x[i], 0)), main = sum.indexOf(Math.max(...sum));
    return { all, calm, main, sum, count: n.map((x) => x.reduce((a, y) => a + y, 0)), share: n.map((x) => x.map((y) => (all ? Math.round((y / all) * 1000) / 10 : 0))) };
  }, [v]);
  const make = useCallback((t: Theme) => ({ animation: false, aria: { enabled: true }, polar: { radius: ['17%', '78%'] }, title: { text: `${r.all ? Math.round((r.calm / r.all) * 1000) / 10 : 0}%`, subtext: 'calm', left: 'center', top: 'middle', itemGap: 0, textStyle: { ...words(t), color: t.ink, fontSize: 13, fontWeight: 600 }, subtextStyle: { ...words(t), fontSize: 11 } },
    angleAxis: { type: 'category', data: POINTS, startAngle: 101.25, axisLine: { lineStyle: { color: t.edge } }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { ...words(t), interval: 0, formatter: (x: string) => (x.length < 3 ? x : '') } },
    radiusAxis: { z: 10, axisLabel: { ...words(t), formatter: '{value}%', showMinLabel: false, textBorderColor: t.surface, textBorderWidth: 3 }, axisLine: { show: false }, axisTick: { show: false }, splitNumber: 3, splitLine: { lineStyle: { color: t.grid } } },
    tooltip: { ...tip(t), trigger: 'item', formatter: (x: any) => `From the ${spell(x.name)}, ${x.seriesName} km/h: ${x.value}% of the time` },
    series: SPEED_NAMES.map((name, i) => ({ type: 'bar', coordinateSystem: 'polar', stack: 'a', name, color: t.ramp[SPEED_TONES[i]], data: r.share[i], itemStyle: { borderColor: t.surface, borderWidth: 1 } })) }), [r]);
  if (!r.all) return null;
  const pct = (n: number) => `${n && n / r.all < 0.005 ? 'less than 1' : Math.round((n / r.all) * 100)}%`, wind = r.sum[r.main] > 0, from = spell(POINTS[r.main]), to = spell(POINTS[(r.main + 8) % 16]);
  const save = () => savePicture({ file: `Wind direction, ${s.protected_area || s.name}, ${list[0]}`, title: 'Where the wind comes from', sub: `${s.protected_area || s.name} · ${longDay(list[0])} to ${longDay(list.at(-1)!)}, every 15 minutes`,
    say: wind ? [`Most often from the ${from}`, `${pct(r.sum[r.main])} of the time`] : ['Calm', 'the whole week'], graph: (t) => { const o = make(t); return { ...o, polar: { radius: ['17%', '84%'] } }; },
    aside: [['How to read it', 'Each bar points to where the wind comes from. A longer bar means more often. A darker color means stronger wind.'], ...(wind ? [['Main direction', `From the ${from}, blowing toward the ${to}.`], ['What it means', `With this wind, smoke, fire and light seeds move toward the ${to}.`], ['Suggested action', `In a fire, check the wind on the spot first, because it can turn. With this wind, keep people away from the ${to} side.`]] as [string, string][] : [])],
    boxes: [{ name: 'Calm, below 2 km/h', days: pct(r.calm), none: !r.calm, color: '#c9d2db' }, ...SPEED_NAMES.map((n, i) => { const k = r.count[i]; return { name: `${n[0].toUpperCase()}${n.slice(1)} km/h`, days: pct(k), none: !k, color: PRINT[SPEED_TONES[i]] }; })] });
  return <div className="rose"><div><Head t="Where the wind comes from" save={save} /><p className="soft">{r.sum[r.main] ? `Mostly from the ${spell(POINTS[r.main])}, ${Math.round((r.sum[r.main] / r.all) * 100)}% of the time. ` : ''}A longer bar means more often, and a darker color means stronger wind. Calm is below 2 km/h.</p><ul className="rlist">{SPEED_NAMES.map((x, i) => <li key={x}><i style={{ background: `var(--r${SPEED_TONES[i]})` }} /><span>{x} km/h</span><b>{pct(r.count[i])}</b></li>)}</ul></div><Chart make={make} height={360} label="Wind rose: how often the wind comes from each direction" /></div>;
}
/** The 15-minute readings of some days, one place for every quarter of an hour. */
export function useWeek(s: Row, w: string[]) {
  const { data, error } = useApi<(number | null)[][]>(`stations/${s.id}/week?from=${w[0]}`);
  const v = useMemo(() => {
    if (!data) return null;
    const N = w.length * 96, out = Object.fromEntries([...KEYS, 'hi', 'mj'].map((k) => [k, Array(N).fill(null)])) as Values, t = KEYS.indexOf('temp') + 1, h = KEYS.indexOf('rh') + 1, a = start(w[0]);
    for (const r of data) { const i = Math.round((r[0]! - a) / STEP); if (i < 0 || i >= N) continue; KEYS.forEach((k, j) => { out[k][i] = r[j + 1]; }); if (r[t] != null && r[h] != null) out.hi[i] = Math.round(heatIndex(r[t]!, r[h]!) * 10) / 10; }
    // W/m² for 900 seconds is energy. A day when the sensor recorded no midday sunlight has no total.
    for (let d = 0; d < w.length; d++) { const p = out.solar.slice(d * 96, d * 96 + 96); if (p.slice(36, 60).filter((x) => x != null && x <= 1).length < 4) p.forEach((x, i) => { if (x != null) out.mj[d * 96 + i] = x * 0.0009; }); }
    return out;
  }, [data, w]);
  return { v, error };
}
function Week({ s, id, list, at, go, g, m, usual }: { m: Measure | null; usual: number | null; s: Row; id: Measure['id'] | 'health'; list: string[][]; at: number; go: (i: number) => void; g: Gauge }) {
  const w = list[at], { v, error } = useWeek(s, w);
  const has = (x: Graph) => x.lines.some(([, c]) => v![c].some((y) => y != null)), [one, setOne] = useState(() => localStorage.getItem('week-one') !== '0'), pairs = GRAPHS[id].some((x) => x.pair), show = v ? (one ? joined(GRAPHS[id]) : GRAPHS[id]).filter(has) : [];
  const pick = (x: boolean) => { setOne(x); localStorage.setItem('week-one', x ? '1' : '0'); };
  return <section className="msec"><div className="head"><div><h2>One week, every 15 minutes</h2><p className="soft">{id === 'health' ? 'Problems here explain gaps and wrong readings.' : 'To enlarge a part, select the zoom button of a graph, then drag across that part.'}</p></div>
      <div className="tools"><button disabled={!at} aria-label="Previous week" onClick={() => go(at - 1)}>Previous</button><select aria-label="Week" value={at} onChange={(e) => go(+e.target.value)}>{list.map((x, i) => <option key={i} value={i}>{short(x[0])} to {short(x.at(-1)!)}</option>)}</select><button disabled={at === list.length - 1} aria-label="Next week" onClick={() => go(at + 1)}>Next</button></div></div>
    <Err e={error} />{!v && !error && <p className="soft">Loading…</p>}{v && !show.length && <p className="soft">No readings in this week.</p>}
    {v && show.length > 0 && <>{pairs && <div className="seg cseg" role="group" aria-label="How to show the running total"><button aria-pressed={one} onClick={() => pick(true)}>One graph</button><button aria-pressed={!one} onClick={() => pick(false)}>Two graphs</button></div>}<div className={show.length > 1 ? 'mgrid' : ''}>{show.map((x) => <WeekChart key={x.title} x={x} v={v} list={w} s={s} m={m} usual={usual} />)}</div>
      {id === 'rain' && ([g, g === 'rain_atmos' ? 'rain_ecrn' : 'rain_atmos'] as Gauge[]).map((k) => v[k].some((x) => x != null) && <Totals key={k} v={v[k]} list={w} unit="mm" title={`${gaugeName(k)} rain`} />)}{id === 'sun' && v.mj.some((x) => x != null) && <Totals v={v.mj} list={w} unit="MJ/m²" title="Solar energy" />}{id === 'sun' && v.et0.some((x) => x != null) && <Totals v={v.et0} list={w} unit="mm" title="Evapotranspiration, the water lost to the air" />}{id === 'wind' && <Rose v={v} s={s} list={w} />}</>}</section>;
}
