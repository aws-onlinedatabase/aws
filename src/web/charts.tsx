import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent, AriaComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { pearson, type Daily, type Gauge } from '../shared/analysis.ts';
echarts.use([BarChart, LineChart, ScatterChart, GridComponent, LegendComponent, TooltipComponent, AriaComponent, CanvasRenderer]);

const LIGHT = { surface: '#ffffff', ink: '#191919', soft: '#666666', grid: '#e7e7e7', s: ['#257de0', '#f47230', '#00b894'] };
const DARK = { surface: '#191919', ink: '#efefef', soft: '#9c9c9c', grid: '#333333', s: ['#338ced', '#e76624', '#00a888'] };
type Theme = typeof LIGHT;
export interface Series { name: string; key: keyof Daily; type: 'line' | 'bar'; dash?: boolean }
export interface Spec { title: string; unit: string; series: Series[]; zero?: boolean }

export const trendSpecs: Spec[] = [
  { title: 'Air Temperature', unit: '°C', series: [{ name: 'Daily mean', key: 'temp', type: 'line' }, { name: 'Daily maximum', key: 'tmax', type: 'line' }, { name: 'Daily minimum', key: 'tmin', type: 'line' }] },
  { title: 'Precipitation, daily total of both gauges', unit: 'mm', zero: true, series: [{ name: 'ATMOS 41 G2', key: 'rain_atmos', type: 'bar' }, { name: 'ECRN-100', key: 'rain_ecrn', type: 'bar' }] },
  { title: 'Wind Speed', unit: 'km/h', zero: true, series: [{ name: 'Daily mean', key: 'wspd', type: 'line' }, { name: 'Strongest gust', key: 'gust', type: 'line' }] },
  { title: 'Atmospheric Pressure', unit: 'hPa', series: [{ name: 'Daily mean', key: 'press', type: 'line' }, { name: 'Daily minimum', key: 'pmin', type: 'line' }] },
  { title: 'Relative Humidity', unit: '%', series: [{ name: 'Daily mean', key: 'rh', type: 'line' }, { name: 'Daily minimum', key: 'rhmin', type: 'line' }] },
  { title: 'Solar Radiation, daily mean', unit: 'W/m²', zero: true, series: [{ name: 'Daily mean', key: 'solar', type: 'line' }] },
  { title: 'Soil Moisture', unit: '%', series: [{ name: 'Daily mean', key: 'vwc', type: 'line' }] },
  { title: 'Soil Electrical Conductivity (saturation extract)', unit: 'mS/cm', series: [{ name: 'Daily mean', key: 'sat_ec', type: 'line' }] },
  { title: 'Heat Index, daily maximum', unit: '°C', series: [{ name: 'Daily maximum', key: 'hi', type: 'line' }] },
];
export const pairs = (g: Gauge): { title: string; x: keyof Daily; y: keyof Daily; xl: string; yl: string }[] => [
  { title: 'Air temperature and precipitation', x: 'temp', y: g, xl: 'Mean air temperature (°C)', yl: 'Daily rain (mm)' },
  { title: 'Temperature and solar radiation', x: 'solar', y: 'temp', xl: 'Mean solar radiation (W/m²)', yl: 'Mean air temperature (°C)' },
  { title: 'Precipitation and atmospheric pressure', x: 'press', y: g, xl: 'Mean pressure (hPa)', yl: 'Daily rain (mm)' },
  { title: 'Relative humidity and precipitation', x: 'rh', y: g, xl: 'Mean relative humidity (%)', yl: 'Daily rain (mm)' },
];
const r2 = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : null);
const text = (t: Theme, size: number) => ({ color: t.soft, fontSize: size, fontFamily: 'system-ui, sans-serif' });

export function trendOption(spec: Spec, d: Daily[], t: Theme, size = 12, still = false): echarts.EChartsCoreOption {
  // Show a missing day as a gap, not as a line drawn across it.
  const by = new Map(d.map((r) => [r.day, r])), days: string[] = [];
  if (d.length) for (let x = Date.parse(d[0].day); x <= Date.parse(d.at(-1)!.day); x += 864e5) days.push(new Date(x).toISOString().slice(0, 10));
  const many = spec.series.length > 1;
  return {
    animation: false, backgroundColor: t.surface, color: t.s, aria: { enabled: true },
    grid: { left: 8, right: 14, top: many ? 52 : 30, bottom: 4, containLabel: true },
    legend: many ? { top: 0, left: 0, icon: 'roundRect', itemWidth: 12, itemHeight: 4, textStyle: text(t, size) } : undefined,
    tooltip: still ? undefined : { trigger: 'axis', backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 }, valueFormatter: (v: unknown) => (v == null ? 'no data' : `${v} ${spec.unit}`) },
    xAxis: { type: 'category', data: days, axisLine: { lineStyle: { color: t.grid } }, axisTick: { show: false }, axisLabel: { ...text(t, size), hideOverlap: true, formatter: (v: string) => new Date(v).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' }) } },
    yAxis: { type: 'value', scale: !spec.zero, name: spec.unit, nameLocation: 'end', nameTextStyle: { ...text(t, size), align: 'left' }, axisLabel: text(t, size), splitLine: { lineStyle: { color: t.grid } } },
    series: spec.series.map((s) => ({ name: s.name, type: s.type, data: days.map((x) => r2(by.get(x)?.[s.key])), showSymbol: false, lineStyle: { width: 2 }, barMaxWidth: 14, barGap: '15%', itemStyle: s.type === 'bar' ? { borderRadius: [4, 4, 0, 0] } : undefined })),
  };
}
export function scatterOption(p: ReturnType<typeof pairs>[number], d: Daily[], t: Theme, size = 12, still = false): echarts.EChartsCoreOption {
  const pts = d.filter((r) => r[p.x] !== null && r[p.y] !== null).map((r) => [r2(r[p.x]), r2(r[p.y]), r.day]);
  const ax = (name: string) => ({ type: 'value', scale: true, name, nameLocation: 'middle', nameTextStyle: text(t, size), axisLabel: text(t, size), splitLine: { lineStyle: { color: t.grid } } });
  return {
    animation: false, backgroundColor: t.surface, color: t.s, aria: { enabled: true }, grid: { left: 28, right: 14, top: 12, bottom: 28, containLabel: true },
    tooltip: still ? undefined : { backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.ink, fontSize: 12 }, formatter: (q: any) => `${q.value[2]}<br>${p.xl}: ${q.value[0]}<br>${p.yl}: ${q.value[1]}` },
    xAxis: { ...ax(p.xl), nameGap: 26 }, yAxis: { ...ax(p.yl), nameGap: 40 },
    series: [{ type: 'scatter', data: pts, symbolSize: 8, itemStyle: { opacity: 0.75, borderColor: t.surface, borderWidth: 1 } }],
  };
}
export const corr = (p: ReturnType<typeof pairs>[number], d: Daily[]) => pearson(d.map((r) => r[p.x] as number | null), d.map((r) => r[p.y] as number | null));

const darkQ = matchMedia('(prefers-color-scheme: dark)');
export function Chart({ make, height = 230, label }: { make: (t: Theme) => echarts.EChartsCoreOption; height?: number; label: string }) {
  const el = useRef<HTMLDivElement>(null), [dark, setDark] = useState(darkQ.matches);
  useEffect(() => { const f = () => setDark(darkQ.matches); darkQ.addEventListener('change', f); return () => darkQ.removeEventListener('change', f); }, []);
  useEffect(() => {
    const c = echarts.init(el.current!); c.setOption(make(dark ? DARK : LIGHT));
    const o = new ResizeObserver(() => c.resize()); o.observe(el.current!);
    return () => { o.disconnect(); c.dispose(); };
  }, [make, dark]);
  return <div ref={el} role="img" aria-label={label} style={{ height }} />;
}
/** Render a chart off screen, always in light colours, for the Word file. */
export type Make = (t: Theme) => echarts.EChartsCoreOption;
export function toDataUrl(make: Make, w = 900, h = 360): string {
  const el = document.createElement('div');
  const c = echarts.init(el, undefined, { renderer: 'canvas', width: w, height: h });
  c.setOption(make(LIGHT));
  const url = c.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
  c.dispose();
  return url;
}
