import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, PolarComponent, ToolboxComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent, TitleComponent, TooltipComponent, AriaComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { accent, graph, isDark } from './look.ts';
import { moving } from './motion.tsx';
import type { IconName } from './icons.tsx';
import { pearson, type Daily, type Gauge } from '../shared/analysis.ts';
import type { RangeId } from '../shared/ranges.ts';
echarts.use([BarChart, LineChart, ScatterChart, GridComponent, LegendComponent, TitleComponent, TooltipComponent, AriaComponent, CanvasRenderer, PolarComponent, ToolboxComponent, DataZoomComponent, MarkAreaComponent, MarkLineComponent, MarkPointComponent]);

/** Ink for the main line, blue for rain and the second series, orange for the third. */
export const LIGHT = { surface: '#ffffff', ink: '#0f2233', soft: '#56687a', grid: '#e1e8ef', s: ['#002a5c', '#1e91d5', '#e06c00'], ramp: ['#d3ecf8', '#8bd2ee', '#39a9e6', '#1079bd', '#015892', '#002a5c'], rain: '#7dc8ec', band: '#e9ebee', idle: '#dfe3e8', edge: '#c9cdd2', mid: '#8b929b', rim: '#015892' };
/** The same roles on a dark page: more is lighter there. The report always uses the light ones. */
const DARK: typeof LIGHT = { surface: '#121b27', ink: '#e6edf4', soft: '#9bacc0', grid: '#263447', s: ['#a9dcf8', '#2f8fd0', '#e0802a'], ramp: ['#17395a', '#1b5a8a', '#2483bf', '#4fb4f0', '#93d3f5', '#dcf1fc'], rain: '#2b6f9c', band: '#1f2e40', idle: '#2f4056', edge: '#3a4a5f', mid: '#7b8a9c', rim: '#dcf1fc' };
export type Theme = typeof LIGHT;
/** What this person chose in Appearance. */
const chosenTheme = (): Theme => { const t = isDark() ? DARK : LIGHT, a = accent(); return a ? { ...t, ...graph(a, isDark()) } : t; };
export interface Series { name: string; key: keyof Daily; type: 'line' | 'bar'; color?: 0 | 1 | 2 }
export interface Spec { id: RangeId; title: string; unit: string; icon: IconName; series: Series[]; zero?: boolean }

export const trendSpecs: Spec[] = [
  { id: 'temp', title: 'Air Temperature', unit: '°C', icon: 'temp', series: [{ name: 'Daily mean', key: 'temp', type: 'line' }, { name: 'Daily maximum', key: 'tmax', type: 'line', color: 2 }, { name: 'Daily minimum', key: 'tmin', type: 'line', color: 1 }] },
  { id: 'rain', title: 'Precipitation, daily total of both gauges', unit: 'mm', icon: 'rain', zero: true, series: [{ name: 'ATMOS 41 G2', key: 'rain_atmos', type: 'bar', color: 1 }, { name: 'ECRN-100', key: 'rain_ecrn', type: 'bar', color: 2 }] },
  { id: 'wind', title: 'Wind Speed', unit: 'km/h', icon: 'wind', zero: true, series: [{ name: 'Daily mean', key: 'wspd', type: 'line' }, { name: 'Strongest gust', key: 'gust', type: 'line' }] },
  { id: 'press', title: 'Atmospheric Pressure', unit: 'hPa', icon: 'gauge', series: [{ name: 'Daily mean', key: 'press', type: 'line' }, { name: 'Daily minimum', key: 'pmin', type: 'line' }] },
  { id: 'rh', title: 'Relative Humidity', unit: '%', icon: 'drop', series: [{ name: 'Daily mean', key: 'rh', type: 'line' }, { name: 'Daily minimum', key: 'rhmin', type: 'line' }] },
  { id: 'sun', title: 'Solar Radiation, daily mean', unit: 'W/m²', icon: 'sun', zero: true, series: [{ name: 'Daily mean', key: 'solar', type: 'line' }] },
  { id: 'soil', title: 'Soil Moisture', unit: '%', icon: 'soil', series: [{ name: 'Daily mean', key: 'vwc', type: 'line' }] },
  { id: 'ec', title: 'Soil Electrical Conductivity (saturation extract)', unit: 'mS/cm', icon: 'soil', series: [{ name: 'Daily mean', key: 'sat_ec', type: 'line' }] },
  { id: 'hi', title: 'Heat Index, daily maximum', unit: '°C', icon: 'temp', series: [{ name: 'Daily maximum', key: 'hi', type: 'line' }] },
];
export const pairs = (g: Gauge): { title: string; x: keyof Daily; y: keyof Daily; xl: string; yl: string }[] => [
  { title: 'Air temperature and precipitation', x: 'temp', y: g, xl: 'Mean air temperature (°C)', yl: 'Daily rain (mm)' },
  { title: 'Temperature and solar radiation', x: 'solar', y: 'temp', xl: 'Mean solar radiation (W/m²)', yl: 'Mean air temperature (°C)' },
  { title: 'Precipitation and atmospheric pressure', x: 'press', y: g, xl: 'Mean pressure (hPa)', yl: 'Daily rain (mm)' },
  { title: 'Relative humidity and precipitation', x: 'rh', y: g, xl: 'Mean relative humidity (%)', yl: 'Daily rain (mm)' },
];
const r2 = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : null);
const text = (t: Theme, size: number) => ({ color: t.soft, fontSize: size, fontFamily: "'Inter Variable', system-ui, sans-serif" });

const everyDay = (d: Daily[]) => { const days: string[] = []; if (d.length) for (let x = Date.parse(d[0].day); x <= Date.parse(d.at(-1)!.day); x += 864e5) days.push(new Date(x).toISOString().slice(0, 10)); return days; };
const dayAxis = (days: string[], t: Theme, size: number) => ({ type: 'category', data: days, axisLine: { lineStyle: { color: t.grid } }, axisTick: { show: false }, axisLabel: { ...text(t, size), hideOverlap: true, formatter: (v: string) => new Date(v).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' }) } });
export function trendOption(spec: Spec, d: Daily[], t: Theme, size = 12, still = false): echarts.EChartsCoreOption {
  // Show a missing day as a gap, not as a line drawn across it.
  const by = new Map(d.map((r) => [r.day, r])), days = everyDay(d);
  const many = spec.series.length > 1;
  return {
    animation: false, backgroundColor: t.surface, color: spec.series.map((s, i) => t.s[s.color ?? i]), aria: { enabled: true },
    grid: { left: 8, right: 22, top: many ? 52 : 30, bottom: 4, containLabel: true },
    legend: many ? { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: text(t, size) } : undefined,
    tooltip: still ? undefined : { trigger: 'axis', backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 }, valueFormatter: (v: unknown) => (v == null ? 'no data' : `${v} ${spec.unit}`) },
    xAxis: dayAxis(days, t, size),
    yAxis: { type: 'value', scale: !spec.zero, name: spec.unit, nameLocation: 'end', nameTextStyle: { ...text(t, size), align: 'left' }, axisLabel: text(t, size), splitLine: { lineStyle: { color: t.grid } } },
    series: spec.series.map((s) => ({ name: s.name, type: s.type, data: days.map((x) => r2(by.get(x)?.[s.key])), showSymbol: false, lineStyle: { width: 2 }, barMaxWidth: 14, barGap: '15%', itemStyle: s.type === 'bar' ? { borderRadius: [2, 2, 0, 0] } : undefined })),
  };
}
export function scatterOption(p: ReturnType<typeof pairs>[number], d: Daily[], t: Theme, size = 12, still = false): echarts.EChartsCoreOption {
  const pts = d.filter((r) => r[p.x] !== null && r[p.y] !== null).map((r) => [r2(r[p.x]), r2(r[p.y]), r.day]);
  const ax = (name: string) => ({ type: 'value', scale: true, name, nameLocation: 'middle', nameTextStyle: text(t, size), axisLabel: text(t, size), splitLine: { lineStyle: { color: t.grid } } });
  return {
    animation: false, backgroundColor: t.surface, color: [t.s[1]], aria: { enabled: true }, grid: { left: 28, right: 14, top: 12, bottom: 28, containLabel: true },
    tooltip: still ? undefined : { backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 }, formatter: (q: any) => `${q.value[2]}<br>${p.xl}: ${q.value[0]}<br>${p.yl}: ${q.value[1]}` },
    xAxis: { ...ax(p.xl), nameGap: 26 }, yAxis: { ...ax(p.yl), nameGap: 40 },
    series: [{ type: 'scatter', data: pts, symbolSize: 8, itemStyle: { opacity: 0.75, borderColor: t.surface, borderWidth: 1 } }],
  };
}
/** Two measurements on one graph, as the prescribed format asks in its annex. Each has its own scale, named in the colour of its line. */
export function overlayOption(p: ReturnType<typeof pairs>[number], d: Daily[], t: Theme, size = 14): echarts.EChartsCoreOption {
  const by = new Map(d.map((r) => [r.day, r])), days = everyDay(d), rain = (k: keyof Daily) => String(k).startsWith('rain_');
  // Rain stands at the back as bars, with its scale on the right.
  const two = ([[p.x, p.xl], [p.y, p.yl]] as [keyof Daily, string][]).sort(([a], [b]) => Number(rain(a)) - Number(rain(b)) || Number(a === 'temp') - Number(b === 'temp')), ink = two.map(([k], i) => (i === 0 ? t.s[0] : rain(k) ? t.s[1] : t.s[2]));
  return {
    animation: false, backgroundColor: t.surface, aria: { enabled: true }, grid: { left: 8, right: 8, top: 64, bottom: 4, containLabel: true },
    legend: { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: text(t, size) }, xAxis: dayAxis(days, t, size),
    yAxis: two.map(([k, name], i) => ({ type: 'value', scale: !rain(k) && k !== 'solar', alignTicks: true, position: i ? 'right' : 'left', name: name.replace(/^.*\((.*)\)$/, '$1'), nameTextStyle: { ...text(t, size), color: ink[i], align: i ? 'right' : 'left' }, axisLabel: { ...text(t, size), color: ink[i] }, splitLine: { show: !i, lineStyle: { color: t.grid } } })),
    series: two.map(([k, name], i) => ({ name, type: rain(k) ? 'bar' : 'line', yAxisIndex: i, z: rain(k) ? 1 : 3, color: ink[i], data: days.map((x) => r2(by.get(x)?.[k])), showSymbol: false, lineStyle: { width: 2.2 }, barMaxWidth: 14, itemStyle: rain(k) ? { opacity: 0.6, borderRadius: [2, 2, 0, 0] } : undefined })),
  };
}
/** One slot on the time axis: an hour or a day. `lo` and `hi` draw the grey band. */
export interface Slot { label: string; full: string; t: number | null; lo?: number | null; hi?: number | null; rain: number | null }
/** Temperature above, rain below, on one time axis. Each has its own scale and its own space. */
export function weatherOption(d: Slot[], t: Theme, every: (i: number) => boolean): echarts.EChartsCoreOption {
  const band = d.some((x) => x.hi != null), top = Math.max(...d.map((x) => x.rain ?? 0)), n1 = (v: number) => v.toFixed(1), one = (k: 'hi' | 't') => { let b = -1; d.forEach((x, i) => { if (x[k] != null && (b < 0 || x[k]! > d[b][k]!)) b = i; }); return b; };
  const peak = one(band ? 'hi' : 't'), wet = top > 0 ? d.findIndex((x) => x.rain === top) : -1, label = (i: number, f: string) => ({ show: true, position: 'top', formatter: f, ...text(t, 12) });
  const x = (gridIndex: number, show: boolean) => ({ type: 'category', gridIndex, data: d.map((s) => s.label), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { show, interval: (i: number) => every(i), ...text(t, 12) } });
  const y = (gridIndex: number, scale: boolean) => ({ type: 'value', gridIndex, scale, show: false, boundaryGap: scale ? ['4%', '4%'] : [0, 0], min: scale ? undefined : 0, max: scale ? undefined : Math.max(top, 2) });
  const quiet = { type: 'line', stack: 'band', symbol: 'none', silent: true, lineStyle: { opacity: 0 } };
  return {
    animation: false, aria: { enabled: true }, axisPointer: { link: [{ xAxisIndex: 'all' }], lineStyle: { color: t.edge } },
    grid: [{ left: 4, right: 10, top: 28, height: '52%' }, { left: 4, right: 10, bottom: 28, height: '21%' }],
    tooltip: { trigger: 'axis', backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 13 }, formatter: (q: any) => { const s = d[(Array.isArray(q) ? q[0] : q).dataIndex]; return [`<b>${s.full}</b>`, s.t == null ? 'No temperature' : `Mean ${n1(s.t)} °C`, ...(s.hi != null && s.lo != null ? [`High ${n1(s.hi)}, low ${n1(s.lo)} °C`] : []), s.rain == null ? 'No rain data' : `Rain ${n1(s.rain)} mm`].join('<br>'); } },
    xAxis: [x(0, false), x(1, true)], yAxis: [y(0, true), y(1, false)],
    series: [
      ...(band ? [{ ...quiet, data: d.map((s) => s.lo ?? null) }, { ...quiet, data: d.map((s, i) => { const v = s.hi != null && s.lo != null ? s.hi - s.lo : null; return i === peak ? { value: v, symbol: 'circle', symbolSize: 1, label: label(i, `${n1(s.hi!)}°`) } : v; }), showSymbol: true, areaStyle: { color: t.band, opacity: 1 } }] : []),
      { type: 'line', smooth: 0.35, smoothMonotone: 'x', symbol: 'circle', symbolSize: 1, showSymbol: true, z: 4, lineStyle: { width: 2, color: t.s[0] }, itemStyle: { color: t.s[0] }, data: d.map((s, i) => (!band && i === d.length - 1 ? { value: s.t, symbolSize: 9 } : !band && i === peak ? { value: s.t, label: label(i, `${n1(s.t!)}°`) } : s.t)) },
      { type: 'bar', xAxisIndex: 1, yAxisIndex: 1, barMaxWidth: 26, barCategoryGap: band ? '25%' : '42%', barMinHeight: 2, itemStyle: { color: t.rain, borderRadius: [2, 2, 0, 0] }, data: d.map((s, i) => (s.rain == null ? null : i === wet ? { value: s.rain, label: label(i, `${n1(s.rain)} mm`) } : s.rain > 0.04 ? s.rain : { value: 0, itemStyle: { color: t.grid } })) },
    ],
  };
}
export const corr = (p: ReturnType<typeof pairs>[number], d: Daily[]) => pearson(d.map((r) => r[p.x] as number | null), d.map((r) => r[p.y] as number | null));

export function Chart({ make, height = 230, label, pick, point }: { /** follows the finger or mouse along the time axis; `marks` is drawn on top, without drawing the lines again */ point?: { move: (index: number) => void; marks: (t: Theme) => echarts.EChartsCoreOption }; make: (t: Theme) => echarts.EChartsCoreOption; height?: number; label: string; /** a click anywhere above a point of the time axis */ pick?: (index: number) => void }) {
  const el = useRef<HTMLDivElement>(null), chosen = useRef(pick), pointed = useRef(point);
  chosen.current = pick; pointed.current = point;
  const chart = useRef<echarts.ECharts | null>(null), draw = useRef<(() => void) | null>(null), shown = useRef(false);
  useEffect(() => {
    const c = (chart.current = echarts.init(el.current!)); let live = true, font = false, near = false, t = 0;
    c.getZr().on('click', (e: any) => { if (chosen.current && shown.current) chosen.current(c.convertFromPixel({ seriesIndex: 0 }, [e.offsetX, e.offsetY])[0]); });
    const follow = (e: any) => { if (pointed.current && shown.current) { const i = Math.round(c.convertFromPixel({ xAxisIndex: 0 }, e.offsetX) as unknown as number); if (Number.isFinite(i)) pointed.current.move(i); } }; c.getZr().on('mousemove', follow); c.getZr().on('click', follow);
    // Wait while the sidebar slides, then fit once. Fitting ends an animation, so skip it when the size is the same.
    const o = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(() => { const b = el.current; if (b && (b.clientWidth !== c.getWidth() || b.clientHeight !== c.getHeight())) c.resize(); }, 120); }); o.observe(el.current!);
    // Draw when the graph scrolls into view, so its animation is seen. Canvas text needs the font first.
    const go = () => { if (live && font && near && !shown.current) { shown.current = true; draw.current?.(); } };
    const v = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { near = true; v.disconnect(); go(); } }); v.observe(el.current!);
    const print = () => { near = font = true; go(); c.setOption({ animation: false }); }; addEventListener('beforeprint', print);
    const ready = () => { font = true; go(); }; document.fonts.load("13px 'Inter Variable'").then(ready, ready);
    return () => { live = false; shown.current = false; clearTimeout(t); o.disconnect(); v.disconnect(); removeEventListener('beforeprint', print); c.dispose(); chart.current = null; };
  }, []);
  useEffect(() => {
    draw.current = () => { const c = chart.current!, again = !!chosen.current; if (!again) c.clear(); c.setOption({ ...make(chosenTheme()), animation: moving(), animationDuration: 900, animationEasing: 'cubicOut', animationDelay: (i: number) => Math.min(i * 5, 450), animationDurationUpdate: 350, animationDelayUpdate: 0 }); if (pointed.current) c.setOption(pointed.current.marks(chosenTheme())); };
    // A graph with days to select only recolors them; the others start again with their new data.
    if (shown.current) draw.current();
    const look = () => { if (shown.current) { chart.current!.clear(); draw.current?.(); } }; addEventListener('look', look); return () => removeEventListener('look', look);
  }, [make]);
  useEffect(() => { if (shown.current && point) chart.current!.setOption(point.marks(chosenTheme())); }, [point?.marks]);
  return <div ref={el} role="img" aria-label={label} style={{ height, cursor: pick && 'pointer' }} />;
}
/** Render a chart off screen for the report, always in the standard light colours, so every copy looks the same. */
export type Make = (t: Theme) => echarts.EChartsCoreOption;
export function toDataUrl(make: Make, w = 900, h = 360): string {
  const c = still(make, w, h), url = c.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
  c.dispose();
  return url;
}
function still(make: Make, width: number, height: number) { const c = echarts.init(document.createElement('div'), undefined, { renderer: 'canvas', width, height }); c.setOption(make(LIGHT)); return c; }
export function toCanvas(make: Make, w: number, h: number, pixelRatio: number): HTMLCanvasElement {
  const c = still(make, w, h), out = c.renderToCanvas({ pixelRatio, backgroundColor: '#ffffff' });
  c.dispose();
  return out;
}
