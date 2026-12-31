import { useCallback, useMemo, useState } from 'react';
import { gaugeName, type Daily, type Gauge } from '../shared/analysis.ts';
import { compare, explain, LEVELS, momentOf, RAINY, valueOf, VARS, varOf, type Pair, type Result, type Var, type VarId } from '../shared/compare.ts';
import { normalPressure } from '../shared/ranges.ts';
import { ExplainMore } from './ai.tsx';
import { addDays, longDay, session, type Row } from './api.ts';
import { Chart, LIGHT, type Theme } from './charts.tsx';
import { Icon } from './icons.tsx';
import { clock, Head, short, tip, useWeek, words, type Values } from './measure.tsx';
import { HIGH, RAMP, savePicture } from './picture.ts';
import { Err } from './ui.tsx';

const num = (v: number, u: Var) => `${v.toLocaleString('en-US', { minimumFractionDigits: u.dp, maximumFractionDigits: u.dp })}${u.unit === '%' ? '' : ' '}${u.unit}`;
const axisOf = (t: Theme, name: string, size: number, o: object = {}) => ({ type: 'value', scale: true, name, nameTextStyle: { ...words(t), fontSize: size, align: 'left' }, axisLabel: { ...words(t), fontSize: size, hideOverlap: true }, splitLine: { lineStyle: { color: t.grid } }, axisLine: { show: false }, axisTick: { show: false }, ...o });
type Line = Extract<Result, { kind: 'line' }>;
type Rain = Extract<Result, { kind: 'rain' }>;

/** Each dot is one day, with the usual pattern as a line. */
const dots = (r: Line, X: Var, Y: Var, size = 12) => (t: Theme) => {
  const xs = r.pts.map((p) => p.x), a = Math.min(...xs), b = Math.max(...xs), at = (x: number) => [x, r.base + r.slope * x];
  return { animation: false, aria: { enabled: true }, grid: { left: 4, right: 14, top: 30, bottom: 26, containLabel: true },
    tooltip: { ...tip(t), trigger: 'item', formatter: (q: any) => (q.seriesIndex ? 'The usual pattern' : `<b>${longDay(q.value[2])}</b><br>${X.name}: ${num(q.value[0], X)}<br>${Y.name}: ${num(q.value[1], Y)}`) },
    xAxis: axisOf(t, `${X.axis}, ${X.unit}`, size, { nameLocation: 'middle', nameGap: 28, nameTextStyle: { ...words(t), fontSize: size } }), yAxis: axisOf(t, `${Y.axis}, ${Y.unit}`, size),
    series: [{ type: 'scatter', data: r.pts.map((p) => [p.x, p.y, p.day]), symbolSize: 9, itemStyle: { color: t.s[1], opacity: 0.7, borderColor: t.surface, borderWidth: 1 } },
      { type: 'line', data: [at(a), at(b)], showSymbol: false, symbol: 'none', silent: true, lineStyle: { color: t.s[0], width: r.level ? 2.5 : 1.5, type: r.level ? 'solid' : 'dashed' } }] };
};
/** Rainy days above, dry days below, each with its average. */
const groups = (r: Rain, size = 12) => (t: Theme) => {
  const Y = r.other, rows: [string, Pair[], number, number, string][] = [['Rainy', r.wet, 1, r.wetMean, t.s[0]], ['Dry', r.dry, 0, r.dryMean, t.s[1]]];
  return { animation: false, aria: { enabled: true }, grid: { left: 62, right: 14, top: 14, bottom: 48 },
    tooltip: { ...tip(t), trigger: 'item', formatter: (q: any) => (q.seriesType === 'line' ? `Average: ${num(q.value[0], Y)}` : `<b>${longDay(q.value[2])}</b><br>${Y.name}: ${num(q.value[0], Y)}<br>Rain: ${q.value[3].toFixed(1)} mm`) },
    xAxis: axisOf(t, `${Y.axis}, ${Y.unit}`, size, { nameLocation: 'middle', nameGap: 28, nameTextStyle: { ...words(t), fontSize: size } }),
    yAxis: { type: 'value', min: -0.5, max: 1.5, interval: 0.5, axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { margin: 62, align: 'left', formatter: (v: number) => (v === 1 ? `{a|Rainy}\n${r.wet.length} days` : v === 0 ? `{a|Dry}\n${r.dry.length} days` : ''), ...words(t), fontSize: size, lineHeight: size + 5, rich: { a: { ...words(t), color: t.ink, fontWeight: 600, fontSize: size + 1, lineHeight: size + 6 } } } },
    series: [...rows.map(([name, p, y, , color]) => ({ type: 'scatter', name, data: p.map((q, i) => [q.y, y + (((i * 37) % 25) - 12) / 60, q.day, q.x]), symbolSize: 9, itemStyle: { color, opacity: 0.5, borderColor: t.surface, borderWidth: 1 } })),
      ...rows.map(([name, , y, m], i) => { const right = m >= rows[1 - i][3]; return { type: 'line', name, data: [[m, y - 0.36], { value: [m, y + 0.36], label: { show: true, position: right ? 'right' : 'left', distance: 6, formatter: num(m, Y), ...words(t), color: t.ink, fontWeight: 600, fontSize: size + 1, textBorderColor: t.surface, textBorderWidth: 4 } }], symbol: 'circle', symbolSize: 1, showSymbol: true, z: 5, lineStyle: { color: t.ink, width: 2.5 }, itemStyle: { color: t.ink } }; })] };
};
const H = 310, LINE_END = H - 26;
/** The same week for both: one above the other, or on one graph with a scale on each side. */
const together = (v: Values, list: string[], pair: [Var, Var], g: Gauge, one: boolean, size = 12) => (t: Theme) => {
  const n = list.length * 96, cat = Array.from({ length: n }, (_, i) => i), col = (u: Var) => v[u.id === 'rain' ? g : u.col], label = { ...words(t), fontSize: size, hideOverlap: true, interval: (i: number) => i % 96 === 48 && (size > 12 || innerWidth > 480 || Math.floor(i / 96) % 2 === 0), formatter: (i: string) => short(list[Math.floor(+i / 96)]) };
  const x = (gridIndex: number, show: boolean) => ({ type: 'category', gridIndex, data: cat, axisLine: { onZero: false, lineStyle: { color: t.edge } }, axisTick: { show: false }, axisLabel: { ...label, show } });
  const side = (i: number) => axisOf(t, `${pair[i].name}, ${pair[i].unit}`, size, { gridIndex: one ? 0 : i, scale: pair[i].id !== 'rain' && pair[i].id !== 'solar', splitNumber: one ? 4 : 3, alignTicks: one, position: one && i ? 'right' : 'left', nameTextStyle: { ...words(t), fontSize: size, align: one && i ? 'right' : 'left' } });
  return { animation: false, aria: { enabled: true }, 
    legend: one ? { left: 0, top: 0, itemWidth: 12, itemHeight: 4, icon: 'roundRect', textStyle: { ...words(t), fontSize: size } } : undefined,
    grid: one ? { left: 4, right: 4, top: 58, bottom: 4, containLabel: true } : [{ top: size + 18 }, { bottom: 26 }].map((o) => ({ left: size * 3.7, right: 12, height: '32%', outerBoundsMode: 'none', ...o })),
    tooltip: !one ? undefined : { ...tip(t), axisPointer: { type: 'none' }, formatter: (q: any) => { const i = (Array.isArray(q) ? q[0] : q).dataIndex; return `<b>${short(list[Math.floor(i / 96)])}, ${clock(i)}</b>` + pair.map((u) => { const y = col(u)[i]; return `<br>${u.name}: ${y == null ? 'no data' : num(y, u)}`; }).join(''); } },
    xAxis: one ? x(0, true) : [x(0, false), x(1, true)], yAxis: [side(0), side(1)],
    series: pair.map((u, i) => ({ name: u.name, type: u.id === 'rain' ? 'bar' : 'line', xAxisIndex: one ? 0 : i, yAxisIndex: i, data: col(u), showSymbol: false, color: t.s[i], lineStyle: { width: 1.9 }, barMinWidth: 2 })) };
};

/** The same moment on both graphs: a line through both, with the value written on each. */
const flags = (v: Values, pair: [Var, Var], g: Gauge, at: number, one: boolean, size = 12, end = LINE_END) => (t: Theme) => ({ series: pair.map((u, k) => {
  const y = v[u.id === 'rain' ? g : u.col][at], label = { show: !one, position: at > v.temp.length * 0.62 ? 'left' : 'right', distance: 9, formatter: y == null ? 'No data' : num(y, u), ...words(t), color: t.ink, fontWeight: 600, fontSize: size + 1, backgroundColor: t.surface, borderColor: t.edge, borderWidth: 1, borderRadius: 8, padding: [6, 9] };
  return { markPoint: { animation: false, silent: true, symbol: 'circle', symbolSize: y == null ? 0 : 11, itemStyle: { color: t.s[k], borderColor: t.surface, borderWidth: 2 }, label, data: [y == null ? { xAxis: at, y: k ? '75%' : '25%', ...(one && { label: { show: false } }) } : { coord: [at, y] }] },
    ...(k ? {} : { markLine: { animation: false, silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: t.mid, type: 'dashed', width: 1.2 }, data: one ? [{ xAxis: at }] : [[{ xAxis: at, y: size + 14 }, { xAxis: at, y: end }]] } }) };
}) });

/** The two stay chosen while moving between pages. */
let kept: [VarId, VarId] = ['solar', 'temp'], keptOne = false;
export function Compare({ s, d, g, period }: { s: Row; d: Daily[]; g: Gauge; period: string }) {
  const have = useMemo(() => VARS.filter((v) => d.some((r) => valueOf(r, v.id, g) != null)), [d, g]);
  const [want, setWant] = useState(kept), ok = (id: VarId) => have.some((v) => v.id === id);
  if (have.length < 2) return <p className="soft">Two measurements with data are needed to compare.</p>;
  const x = ok(want[0]) ? want[0] : have.find((v) => v.id !== want[1])!.id, y = ok(want[1]) && want[1] !== x ? want[1] : have.find((v) => v.id !== x)!.id;
  const set = (a: VarId, b: VarId) => { kept = [a, b]; setWant(kept); };
  const pick = (v: VarId, on: (id: VarId) => void, label: string) => <select aria-label={label} value={v} onChange={(e) => on(e.target.value as VarId)}>{have.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>;
  return <><div className="cpick">{pick(x, (v) => set(v, v === y ? x : y), 'First measurement')}<button className="iconb" aria-label="Swap the two" title="Swap the two" onClick={() => set(y, x)}><Icon n="swap" s={19} /></button>{pick(y, (v) => set(v === x ? y : x, v), 'Second measurement')}</div>
    <Answer key={`${x} ${y}`} s={s} d={d} g={g} x={x} y={y} period={period} /></>;
}
function Answer({ s, d, g, x, y, period }: { s: Row; d: Daily[]; g: Gauge; x: VarId; y: VarId; period: string }) {
  const r = useMemo(() => compare(d, x, y, g), [d, x, y, g]), X = varOf(x), Y = varOf(y), why = explain(x, y, r), site = s.protected_area || s.name;
  const make = useMemo(() => (r.kind === 'line' ? dots(r, X, Y) : r.kind === 'rain' ? groups(r) : null), [r, X, Y]);
  const names = `${X.name} and ${Y.name.toLowerCase()}`, care = r.kind !== 'none' && r.few ? ` Few ${r.kind === 'rain' ? (r.wet.length < 10 ? 'rainy ' : 'dry ') : ''}days, so read this with care.` : '';
  const source = [...new Set([X, Y].map((v) => (v.id === 'rain' ? gaugeName(g) : /^(vwc|stemp|sat_ec)$/.test(v.id) ? 'TEROS 12' : 'ATMOS 41 G2')))].join(', ') + ` · ${session.site.name}`;
  const save = () => { const q = r as Line | Rain; return savePicture({ file: `${names}, ${site}, ${d[0].day} to ${d.at(-1)!.day}`, title: names, sub: `${site} · ${period}`, say: [q.title, q.kind === 'line' ? `r = ${q.r.toFixed(2)}, ${q.n} days` : `${q.wet.length} rainy and ${q.dry.length} dry days`],
    graph: q.kind === 'line' ? dots(q, X, Y, 14) : groups(q, 14), aside: why, boxes: q.kind === 'line' ? LEVELS.map((name, i) => ({ name, range: `r ${i ? `from ${i / 5}` : 'below 0.2'}`, color: RAMP[i], on: i === q.level })) : undefined,
    note: `${q.kind === 'line' ? 'Each dot is one day. The line shows the usual pattern. r goes from 0, no relationship, to 1 or -1, always together.' : `Each dot is one day. The line is the average. A rainy day has ${RAINY} mm or more.`}${care} Moving together does not prove that one causes the other.`, source }); };
  return <><section className="canswer" aria-live="polite">{r.kind === 'none' ? <><h2>Not enough data yet</h2><p className="soft">{r.text}</p></> : <><h2>{r.title}</h2><p className="soft">{r.text}{care}</p>
      {r.kind === 'line' && <div className="cmeter" role="img" aria-label={`Strength: ${LEVELS[r.level]}`}>{LEVELS.map((n, i) => <span key={n} className={i === r.level ? 'on' : ''}><i style={{ background: `var(${i <= r.level ? `--r${i + 1}` : '--rail'})` }} />{n}</span>)}</div>}</>}</section>
    <section className="msec"><h2>Why this happens</h2><div className="cwhy">{why.map(([h, t]) => <div key={h}><h3>{h}</h3><p className="soft">{t}</p></div>)}</div>{r.kind !== 'none' && <ExplainMore station={s.id} from={d[0].day} to={d.at(-1)!.day} x={x} y={y} />}</section>
    <div className="cgrid">{make && <section className="msec"><Head t={r.kind === 'rain' ? 'Rainy and dry days' : 'How strongly'} save={save} /><p className="soft">{r.kind === 'rain' ? `Each dot is one day. The line is the average. Rainy means ${RAINY} mm or more.` : 'Each dot is one day. The line shows the usual pattern.'}</p><Chart make={make} height={r.kind === 'rain' ? 270 : 310} label={`${names}, one dot per day`} /></section>}
      <Together s={s} d={d} g={g} X={X} Y={Y} names={names} source={source} /></div>
    <p className="soft cnote">Moving together does not prove that one causes the other.</p></>;
}
function Together({ s, d, g, X, Y, names, source }: { s: Row; d: Daily[]; g: Gauge; X: Var; Y: Var; names: string; source: string }) {
  const weeks = useMemo(() => { const n = Math.round((Date.parse(d.at(-1)!.day) - Date.parse(d[0].day)) / 864e5) + 1, w = Math.max(1, Math.ceil(n / 7)); return Array.from({ length: w }, (_, i) => { const a = Math.max(0, Math.min(i * 7, n - 7)); return Array.from({ length: Math.min(7, n) }, (_, k) => addDays(d[0].day, a + k)); }); }, [d]);
  // Start at the week of the highest value of the first, or of rain, where there is something to see.
  const [at, go] = useState(() => { const k = Y.id === 'rain' ? 'rain' : X.id, top = d.reduce((b, r) => ((valueOf(r, k, g) ?? -Infinity) > (valueOf(b, k, g) ?? -Infinity) ? r : b), d[0]); return Math.max(0, weeks.findIndex((w) => w.includes(top.day))); }), [one, setOne] = useState(keptOne);
  const i = Math.min(at, weeks.length - 1), w = weeks[i], { v, error } = useWeek(s, w), has = v && [X, Y].every((u) => v[u.id === 'rain' ? g : u.col].some((q) => q != null));
  // The moment that is pointed at. It starts at the highest value of the week, so there is always something to read.
  const [on, setOn] = useState({ w: '', i: 0 }), top = useMemo(() => { const a = v?.[Y.id === 'rain' ? g : X.id === 'rain' ? g : X.col] ?? []; let k = 0; a.forEach((q, j) => { if (q != null && q > (a[k] ?? -Infinity)) k = j; }); return k; }, [v, X, Y, g]);
  const now = Math.min(on.w === w[0] ? on.i : top, w.length * 96 - 1), marks = useMemo(() => (v ? flags(v, [X, Y], g, now, one) : null), [v, X, Y, g, now, one]);
  const usual = useMemo(() => normalPressure(d), [d]), mean = useMemo(() => (v ? [X, Y].map((u) => { const a = v[u.id === 'rain' ? g : u.col], y = a[now]; return { ...momentOf(u.id, a, now, usual), of: `${u.name}${y == null ? '' : ` ${num(y, u)}`}` }; }) : []), [v, X, Y, g, now, usual]);
  const move = (k: number) => { const q = Math.max(0, Math.min(k, w.length * 96 - 1)); if (q !== now) setOn({ w: w[0], i: q }); };
  const make = useMemo(() => (v ? together(v, w, [X, Y], g, one) : null), [v, w, X, Y, g, one]), site = s.protected_area || s.name;
  const save = useCallback(() => savePicture({ file: `${names}, one week, ${site}, ${w[0]}`, title: `${names}, one week`, sub: `${site} · ${longDay(w[0])} to ${longDay(w.at(-1)!)}, every 15 minutes`, say: [`${short(w[Math.floor(now / 96)])}, ${clock(now)}`, 'The marked time'], boxes: mean.map((q, k) => ({ name: q.name ? `${q.of}: ${q.name}` : q.of, range: q.say, color: LIGHT.s[k] })), graph: (t) => { const a: any = together(v!, w, [X, Y], g, one, 14)(t), f = flags(v!, [X, Y], g, now, one, 14, HIGH - 26)(t); return { ...a, series: a.series.map((q: object, k: number) => ({ ...q, ...f.series[k] })) }; }, note: one ? 'Each has its own scale, one on each side. Where the lines cross has no meaning. This graph is good for timing, not for how strong the relationship is.' : 'Each has its own scale, on the same time. This graph is good for timing, not for how strong the relationship is.', source }), [v, w, X, Y, g, one, now, mean, names, site, source]);
  const pick = (o: boolean) => { keptOne = o; setOne(o); };
  return <section className="msec">{has ? <Head t="When it happened" save={save} /> : <h2>When it happened</h2>}<p className="soft">{<>{has && <b className="cnow">{longDay(w[Math.floor(now / 96)]).replace(/, \d{4}$/, '')}, {clock(now)}.</b>} {one ? 'Touch the graph to change the time. Each has its own scale.' : 'Touch a graph to see the same time on both.'}</>}</p>
    <div className="seg cseg" role="group" aria-label="How to show it"><button aria-pressed={!one} onClick={() => pick(false)}>Two graphs</button><button aria-pressed={one} onClick={() => pick(true)}>One graph</button></div>
    <Err e={error} />{!v && !error && <p className="soft load">Loading…</p>}{v && !has && <p className="soft">One of the two has no readings in this week.</p>}{has && <Chart make={make!} point={{ move, marks: marks! }} height={H} label={`${names} in one week, every 15 minutes`} />}
    {has && <div className="cmean"><h3>What it means</h3>{mean.map((q, k) => <p key={k}><b>{q.of}{q.name && `: ${q.name}`}</b><span>{q.say}</span></p>)}</div>}
    <div className="tools cweek"><button disabled={!i} aria-label="Previous week" onClick={() => go(i - 1)}>Previous</button><select aria-label="Week" value={i} onChange={(e) => go(+e.target.value)}>{weeks.map((q, k) => <option key={k} value={k}>{short(q[0])} to {short(q.at(-1)!)}</option>)}</select><button disabled={i === weeks.length - 1} aria-label="Next week" onClick={() => go(i + 1)}>Next</button></div></section>;
}
