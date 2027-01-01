import type { Daily, Gauge } from '../shared/analysis.ts';
import { shortDay, weather } from '../shared/monthly.ts';
import { WET } from '../shared/month.ts';
import { iconPath, type IconName } from './icons.tsx';

/** The weather of a month as one picture: five numbers and two graphs. The preview and the Word file show the same picture. */
const INK = '#0f2233', SOFT = '#56687a', LINE = '#e1e8ef', W = 690, H = 72, family = "'Inter Variable', sans-serif";
/** Round steps for an axis: at most four lines above zero */
export function steps(max: number): number[] { const u = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((x) => max / x <= 4) ?? Math.ceil(max / 4); return Array.from({ length: Math.max(1, Math.ceil(max / u)) + 1 }, (_, i) => i * u); }
export interface Shot { url: string; w: number; h: number }
type Pt = [number, number];

export async function weatherPicture(days: Daily[], month: string, g: Gauge, today: string): Promise<Shot | null> {
  const f = weather(days, month, g, today); if (!f.any) return null;
  await Promise.all([400, 600].map((w) => document.fonts.load(`${w} 12px 'Inter Variable'`))).catch(() => {});
  const rain = f.total != null, temp = !!f.high && !!f.low, h = 84 + (rain ? H + 54 : 0) + (temp ? H + 54 : 0), k = 3, cv = document.createElement('canvas'); cv.width = W * k; cv.height = h * k;
  const c = cv.getContext('2d')!; c.scale(k, k); c.fillStyle = '#fff'; c.fillRect(0, 0, W, h);
  const wide = (s: string, z: number, b = false) => { c.font = `${b ? 600 : 400} ${z}px ${family}`; return c.measureText(s).width; };
  const text = (s: string, x: number, y: number, z: number, o: { b?: boolean; c?: string; a?: CanvasTextAlign } = {}) => { c.font = `${o.b ? 600 : 400} ${z}px ${family}`; c.fillStyle = o.c ?? INK; c.textAlign = o.a ?? 'left'; c.fillText(s, x, y); };
  const line = (p: Pt[], color: string, w = 1) => { c.strokeStyle = color; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  const dot = (x: number, y: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  const n = (v: number | null | undefined, d = 1) => (v == null ? '–' : v.toFixed(d)), day = (r: Daily | null) => (r ? shortDay(r.day) : 'No data'), was = (v: number | null, u: string) => (v == null ? '' : `${f.before}: ${v.toFixed(1)} ${u}`), cw = W / 5;
  c.strokeStyle = LINE; c.lineWidth = 1; c.beginPath(); c.roundRect(0.5, 0.5, W - 1, 66, 9); c.stroke();
  ([['rain', 'Total rain', n(f.total), 'mm', was(f.prevRain, 'mm')], ['temp', 'Average temp.', n(f.mean), '°C', was(f.prevMean, '°C')], ['heat', 'Top heat index', n(f.heat?.hi), '°C', day(f.heat)], ['wind', 'Strongest gust', n(f.gust?.gust, 0), 'km/h', day(f.gust)], ['calendar', 'Rainy days', String(f.wet), `of ${f.measured}`, '0.2 mm or more']] as [IconName, string, string, string, string][]).forEach(([ic, l, v, u, s], i) => {
    const x = i * cw + 11; if (i) line([[i * cw, 1], [i * cw, 66]], LINE);
    c.save(); c.translate(x, 8); c.scale(14 / 24, 14 / 24); c.strokeStyle = SOFT; c.lineWidth = 1.7; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(iconPath(ic))); c.restore();
    text(l, x + 19, 19, 10.5, { c: SOFT }); text(v, x, 41, 18, { b: true }); text(u, x + wide(v, 18, true) + 4, 41, 10.5, { c: SOFT }); text(s, x, 57, 10, { c: SOFT }); });
  const L = 30, N = f.all.length, bw = (W - L) / N, cx = (i: number) => L + bw * i + bw / 2; let y = 88;
  const frame = (name: string, unit: string, lines: number[], yy: (v: number) => number) => { text(name, 0, y, 12.5, { b: true }); text(unit, W, y, 10.5, { c: SOFT, a: 'right' }); lines.forEach((v) => { line([[L, yy(v)], [W, yy(v)]], v ? LINE : '#c9cdd2'); text(String(v), L - 7, yy(v) + 3.5, 9.5, { c: SOFT, a: 'right' }); }); [0, 4, 9, 14, 19, 24, N - 1].forEach((i) => text(String(i + 1), cx(i), y + 22 + H + 14, 9.5, { c: SOFT, a: 'center' })); };
  if (rain) { const ax = steps(Math.max(4, f.wettest?.[g] ?? 0)), base = y + 22 + H, yy = (v: number) => base - (v / ax.at(-1)!) * H; frame('Rain per day', 'mm', ax, yy);
    f.all.forEach((d, i) => { const v = f.by.get(d)?.[g]; if (v == null || v < WET) return; const best = d === f.wettest!.day, t = Math.max(2, base - yy(v)); c.fillStyle = best ? '#002a5c' : '#1079bd'; c.beginPath(); c.roundRect(cx(i) - 7, base - t, 14, t, [Math.min(3, t), Math.min(3, t), 0, 0]); c.fill(); if (best) text(`${v.toFixed(1)} mm`, Math.min(Math.max(cx(i), L + 26), W - 26), yy(v) - 5, 10, { b: true, a: 'center' }); }); y += H + 54; }
  if (temp) { const lo = Math.floor((f.low!.tmin! - 1.5) / 5) * 5, hi = Math.ceil((f.high!.tmax! + 1.5) / 5) * 5, base = y + 22 + H, yy = (v: number) => base - ((v - lo) / (hi - lo)) * H; frame('Temperature per day', '°C', Array.from({ length: (hi - lo) / 5 + 1 }, (_, i) => lo + i * 5), yy);
    let lx = W - 28; for (const [s, color] of [['Lowest', '#1e91d5'], ['Highest', '#002a5c']]) { text(s, lx, y, 10.5, { c: SOFT, a: 'right' }); lx -= wide(s, 10.5) + 6; line([[lx - 13, y - 4], [lx, y - 4]], color, 3); lx -= 27; }
    // A day without data is a gap.
    let run: number[] = []; const flush = () => { const at = (key: 'tmax' | 'tmin') => run.map((q): Pt => [cx(q), yy(f.by.get(f.all[q])![key]!)]), u = at('tmax'), d = at('tmin'); if (run.length > 1) { c.fillStyle = '#d3ecf8'; c.beginPath(); [...u, ...[...d].reverse()].forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.fill(); line(u, '#002a5c', 2); line(d, '#1e91d5', 2); } else if (run.length) { dot(...u[0], 2.5, '#002a5c'); dot(...d[0], 2.5, '#1e91d5'); } run = []; };
    f.all.forEach((d, i) => { const r = f.by.get(d); if (r?.tmax != null && r.tmin != null) run.push(i); else flush(); }); flush();
    const spot = (r: Daily, v: number, color: string, up: boolean) => { const x = cx(f.all.indexOf(r.day)); dot(x, yy(v), 3.4, color); text(`${v.toFixed(1)}°`, Math.min(Math.max(x, L + 14), W - 14), yy(v) + (up ? -7 : 15), 10, { b: true, a: 'center' }); }; spot(f.high!, f.high!.tmax!, '#002a5c', true); spot(f.low!, f.low!.tmin!, '#1e91d5', false); }
  return { url: cv.toDataURL('image/png'), w: W, h };
}
