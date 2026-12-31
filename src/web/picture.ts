import type { Measure } from '../shared/ranges.ts';
import { longDay, session, today } from './api.ts';
import { toCanvas, type Make } from './charts.tsx';

/** One range box under the graph. `days` is left out when they are not counted. */
interface Box { name: string; range?: string; days?: string; none?: boolean; color: string; on?: boolean }
/** A graph that explains itself when it leaves the system: in a report, a chat or a slide. */
export interface Picture { file: string; title: string; sub: string; /** the answer, at the top right */ say: [string, string]; graph: Make; /** words beside a graph that is not wide */ aside?: [string, string][]; boxes?: Box[]; mean?: { title: string; parts: [string, string][] }; basis?: string; note: string; source: string }

/** The step of a range on the light to dark scale. */
export const step = (m: Measure, i: number) => (m.classes.length < 5 ? i + 1 : i);
export const RAMP = ['#d3ecf8', '#8bd2ee', '#39a9e6', '#1079bd', '#015892', '#002a5c'], TINT = ['#f1f9fd', '#e2f2fb', '#cfe8f7', '#b9dbf0', '#a4cde7', '#93bedb'];
export const INK = '#0f2233', SOFT = '#56687a', LINE = '#dfe6ee', QUIET = '#f2f7fb', FONT = "'Inter Variable', system-ui, sans-serif", W = 1200, PAD = 40, IN = W - 2 * PAD, HIGH = 400;
const word = (size = 14, bold = false, color = SOFT) => ({ color, fontSize: size, fontWeight: bold ? 600 : 400, fontFamily: FONT });
const clean = (v: number) => +v.toFixed(6);

/** Round numbers for the axis, with room for the label of the peak. */
export function axis(values: (number | null)[], zero: boolean, unit: string, below = false) {
  const v = values.filter((x): x is number => x != null), up = v.reduce((a, x) => Math.max(a, x), zero ? 0 : -Infinity), lo = zero ? 0 : v.reduce((a, x) => Math.min(a, x), Infinity), span = up - lo || Math.abs(up) * 0.1 || 1;
  const raw = span / 6, ten = 10 ** Math.floor(Math.log10(raw)), gap = ten * [1, 2, 5, 10].find((x) => x * ten >= raw * 0.999)!;
  let min = zero ? 0 : Math.floor((lo - span * (below ? 0.12 : 0.04)) / gap) * gap, max = Math.ceil((up + span * (below ? 0.04 : 0.12)) / gap) * gap;
  if (lo >= 0) min = Math.max(0, min);
  if (unit === '%' && up <= 100) max = Math.min(100, max);
  return { min: clean(min), max: clean(max), gap: clean(gap) };
}
/** The ranges as colored bands. Pressure is judged by how far it is below the normal, so its bands go down. */
export function bands(m: Measure, y: { min: number; max: number }, usual: number | null) {
  const lim = m.classes.map((c) => c[0]), at = (v: number) => (m.id === 'press' ? usual! - v : v);
  return m.classes.flatMap((c, i) => {
    const e = [at(i ? lim[i - 1] : -Infinity), at(lim[i])], a = Math.max(y.min, Math.min(...e)), b = Math.min(y.max, Math.max(...e));
    return b > a ? [{ name: c[1], from: a, to: b, color: TINT[step(m, i)], named: (b - a) / (y.max - y.min) > 0.055 }] : [];
  });
}
const pen = document.createElement('canvas').getContext('2d')!;
const wide = (s: string, size: number, weight = 400) => { pen.font = `${weight} ${size}px ${FONT}`; return pen.measureText(s).width; };
/** Everything that both kinds of graph share. `mark` names the peak, at a point of the time axis. */
export function graphOf(o: { x: string[]; show: (i: number) => boolean; unit: string; y: ReturnType<typeof axis>; bars: boolean; band: ReturnType<typeof bands>; mark?: { i: number; v: number; text: string; below?: boolean }; series: object[]; legend?: boolean }) {
  const right = o.band.length ? 14 + Math.ceil(Math.max(...o.band.map((b) => (b.named ? wide(b.name, 14, 600) : 0)))) : 10, dp = (String(o.y.gap).split('.')[1] ?? '').length, side = o.mark ? o.mark.i / Math.max(1, o.x.length - 1) : 0.5;
  const extra = { markArea: { silent: true, data: o.band.map((b) => [{ yAxis: b.from, itemStyle: { color: b.color }, label: { show: b.named, formatter: b.name, position: 'right', distance: 10, ...word(14, true, INK) } }, { yAxis: b.to }]) },
    markPoint: o.mark && { symbol: 'circle', symbolSize: 1, itemStyle: { color: INK }, data: [{ coord: [o.mark.i, o.mark.v], label: { show: true, position: o.mark.below ? 'bottom' : 'top', distance: 9, align: side < 0.08 ? 'left' : side > 0.92 ? 'right' : 'center', formatter: o.mark.text, ...word(14, true, INK), textBorderColor: '#ffffff', textBorderWidth: 4 } }] } };
  return { animation: false, grid: { left: 4, right, top: o.legend ? 62 : 34, bottom: 4, containLabel: true }, legend: o.legend ? { left: 0, top: 0, itemWidth: 14, itemHeight: 5, icon: 'roundRect', textStyle: word() } : undefined,
    xAxis: { type: 'category', data: o.x, boundaryGap: o.bars, axisLine: { onZero: false, lineStyle: { color: '#9fb0c0' } }, axisTick: { show: false }, axisLabel: { ...word(), interval: (i: number) => o.show(i), hideOverlap: true } },
    yAxis: { type: 'value', min: o.y.min, max: o.y.max, interval: o.y.gap, name: o.unit, nameTextStyle: { ...word(), align: 'left' }, axisLabel: { ...word(), formatter: (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }) }, splitLine: { lineStyle: { color: o.band.length ? '#ffffff' : '#e6ecf2' } } },
    series: o.series.map((x, i) => (i ? x : { ...x, ...extra })) };
}
export const boxes = (m: Measure, sel: number | null, count?: (i: number) => number): Box[] => m.classes.map((c, i) => { const n = count?.(i); return { name: c[1], range: c[2], days: n == null ? undefined : `${n} ${n === 1 ? 'day' : 'days'}`, none: n === 0, color: RAMP[step(m, i)], on: i === sel }; });

const load = (src: string) => new Promise<HTMLImageElement | null>((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });
/** Draw the picture, always in the light colors, so it prints well. Heights are measured first, then everything is drawn. */
export async function draw(p: Picture): Promise<HTMLCanvasElement> {
  await Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 15px 'Inter Variable'`))).catch(() => {});
  const c = document.createElement('canvas'), g = c.getContext('2d')!, todo: (() => void)[] = [], logo = await load(session.site.logo || '/logo.png');
  /** Text that wraps; gives the place under it. */
  const put = (s: string, x: number, y: number, size: number, weight: number, color: string, max: number, align: 'left' | 'right' = 'left', first = 0) => {
    const lines: string[] = []; let now = '';
    for (const w of s.split(' ')) { const next = now ? `${now} ${w}` : w; if (now && wide(next, size, weight) > max - (lines.length ? 0 : first)) { lines.push(now); now = w; } else now = next; }
    lines.push(now);
    const h = Math.round(size * 1.42);
    todo.push(() => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, x + (i ? 0 : first), y + i * h + h / 2)); });
    return y + lines.length * h;
  };
  const box = (x: number, y: number, w: number, h: number, fill: string, r: number | number[] = 0) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
  const sayW = Math.ceil(Math.max(wide(p.say[0], 21, 700), wide(p.say[1], 15))), left = PAD + (logo ? 68 : 0), room = W - PAD - left - sayW - 28;
  if (logo) { const k = Math.min(52 / (logo.naturalWidth || 52), 52 / (logo.naturalHeight || 52)), w = (logo.naturalWidth || 52) * k, h = (logo.naturalHeight || 52) * k; todo.push(() => g.drawImage(logo, PAD + (52 - w) / 2, 34 + (52 - h) / 2, w, h)); }
  put(p.say[1], W - PAD, put(p.say[0], W - PAD, 32, 21, 700, INK, 600, 'right') + 1, 15, 400, SOFT, 600, 'right');
  let y = Math.max(86, put(p.sub, left, put(p.title, left, 30, 25, 700, INK, room) + 1, 15, 400, SOFT, room)) + 20;
  const gw = p.aside ? HIGH + 100 : IN, graph = toCanvas(p.graph, gw, HIGH, 2), top = y; todo.push(() => g.drawImage(graph, PAD, top, gw, HIGH));
  if (p.aside) { const x = PAD + gw + 50, max = IN - gw - 50; let z = top + 40; for (const [a, b] of p.aside) z = put(b, x, put(a, x, z, 17, 700, INK, max) + 2, 16, 400, INK, max) + 24; }
  y += HIGH + 16;
  if (p.boxes) {
    const w = IN / p.boxes.length, from = y, ends = p.boxes.map((b, i) => { const x = PAD + i * w + 14, h = put(b.name, x, from + 15, 15, 600, INK, w - 24), z = b.range ? put(b.range, x, h + 1, 13, 400, SOFT, w - 24) : h; return b.days ? put(b.days, x, z + 4, 15, b.none ? 400 : 600, b.none ? '#7b8a99' : INK, w - 24) : z; });
    const mid = Math.max(...ends) + 10; let end = mid;
    if (p.mean) { const h = put(p.mean.title, PAD + 18, mid + 13, 16, 700, INK, IN - 36) + 7, k = (IN - 36 + 26) / p.mean.parts.length; end = Math.max(...p.mean.parts.map(([a, b], i) => put(b, PAD + 18 + i * k, put(a, PAD + 18 + i * k, h, 15, 600, INK, k - 26) + 1, 15, 400, INK, k - 26))) + 15; }
    // Behind the words
    todo.unshift(() => {
      box(PAD, from, IN, end - from, p.mean ? QUIET : '#fff', 12);
      g.save(); g.beginPath(); g.roundRect(PAD, from, IN, end - from, 12); g.clip();
      p.boxes!.forEach((b, i) => { box(PAD + i * w, from, w, mid - from, b.on ? QUIET : '#fff'); box(PAD + i * w, from, w, 6, b.color); if (i) box(PAD + i * w, from + 6, 1, mid - from - 6, LINE); });
      if (p.mean) box(PAD, mid, IN, 1, LINE);
      g.restore(); g.beginPath(); g.roundRect(PAD + 0.5, from + 0.5, IN - 1, end - from - 1, 12); g.strokeStyle = LINE; g.lineWidth = 1; g.stroke();
    });
    y = end + 13;
  }
  const by = `Made on ${longDay(today())}`, srcW = Math.ceil(Math.max(wide(p.source, 12.5), wide(by, 12.5))), max = IN - srcW - 40;
  const lead = p.basis ? wide(`${p.basis} `, 12.5, 600) : 0; if (p.basis) put(p.basis, PAD, y, 12.5, 600, SOFT, max);
  y = Math.max(put(p.note, PAD, y, 12.5, 400, SOFT, max, 'left', lead), put(by, W - PAD, put(p.source, W - PAD, y, 12.5, 400, SOFT, 700, 'right'), 12.5, 400, SOFT, 700, 'right')) + 24;
  c.width = W * 2; c.height = Math.ceil(y) * 2; g.scale(2, 2); box(0, 0, W, y, '#fff'); todo.forEach((f) => f());
  return c;
}
export async function savePicture(p: Picture) {
  const c = await draw(p), blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('This browser could not make the picture.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${p.file.replace(/[\\/:*?"<>|]/g, ' ')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
}
