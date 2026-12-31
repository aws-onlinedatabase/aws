import { facts, nextCare, span, type Form, type MonthIn } from '../shared/monthly.ts';
import { longDay } from './api.ts';
import type { IconName } from './icons.tsx';
import { monthName, WET } from '../shared/month.ts';

/** A page is a list of simple shapes, so the preview and the PDF are the same drawing. Units are those of an A4 page of 794 by 1123. */
export type Op = { k: 't'; x: number; y: number; s: string; z: number; b?: boolean; c?: string; a?: 'middle' | 'end' } | { k: 'l'; p: [number, number][]; c: string; w: number } | { k: 'f'; p: [number, number][]; c: string } | { k: 'r'; x: number; y: number; w: number; h: number; r: number; fill?: string; line?: string } | { k: 'i'; n: IconName; x: number; y: number; z: number } | { k: 'logo'; x: number; y: number; z: number } | { k: 'o'; x: number; y: number; r: number; c: string };
export const PAGE = { w: 794, h: 1123 };
const INK = '#0f2233', SOFT = '#56687a', LINE = '#e1e8ef', X = 46, W = PAGE.w - 2 * X, BOTTOM = PAGE.h - 62;
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export type Measure = (s: string, z: number, b?: boolean) => number;
/** Breaks a text into lines. A word longer than the line is cut. */
export function wrap(s: string, w: number, z: number, m: Measure, b = false): string[] {
  const out: string[] = [];
  for (const part of s.split('\n')) { let l = '';
    for (let q of part.split(/\s+/).filter(Boolean)) { while (m(q, z, b) > w) { let n = q.length; while (n > 1 && m(q.slice(0, n), z, b) > w) n--; if (l) { out.push(l); l = ''; } out.push(q.slice(0, n)); q = q.slice(n); } const t = l ? `${l} ${q}` : q; if (m(t, z, b) > w) { out.push(l); l = q; } else l = t; }
    if (l) out.push(l); }
  return out;
}
/** Round steps for an axis: at most four lines above zero */
export function steps(max: number): number[] { const u = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((x) => max / x <= 4) ?? Math.ceil(max / 4); return Array.from({ length: Math.max(1, Math.ceil(max / u)) + 1 }, (_, i) => i * u); }

interface Words { area: string; say: string; todo: string[]; form: Form; app: string; kit: string }
/** One page when it fits: the graphs become lower before a second page is used. */
export function sheets(i: MonthIn, o: Words, m: Measure): Op[][] {
  for (const h of [112, 92, 72]) { const p = layout(i, o, m, h); if (p.length === 1) return p; }
  return layout(i, o, m, 112);
}
function layout(i: MonthIn, o: Words, m: Measure, H: number): Op[][] {
  const f = facts(i), pages: Op[][] = [[]]; let p = pages[0], y = 40;
  const t = (s: string, x: number, yy: number, z = 12, q: Partial<Extract<Op, { k: 't' }>> = {}) => p.push({ k: 't', x, y: yy, s, z, ...q }), line = (x1: number, y1: number, x2: number, y2: number, c = LINE, w = 1) => p.push({ k: 'l', p: [[x1, y1], [x2, y2]], c, w });
  const need = (h: number) => { if (y + h > BOTTOM) { p = []; pages.push(p); y = 50; } }, clip = (s: string, w: number, z: number, b = false) => { if (m(s, z, b) <= w) return s; let n = s.length; while (n && m(`${s.slice(0, n)}…`, z, b) > w) n--; return `${s.slice(0, n).trimEnd()}…`; };
  const n1 = (v: number | null | undefined, d = 1) => (v == null ? '–' : v.toFixed(d)), day = (d?: string) => (d ? span(d, null) : 'No data');
  // heading
  p.push({ k: 'logo', x: X, y, z: 48 }); const month = monthName(i.month), mw = m(month, 17, true), head = wrap(o.form.title, W - 62 - mw - 24, 18, m, true).slice(0, 2);
  head.forEach((l, k) => t(l, X + 62, y + 19 + k * 22, 18, { b: true })); wrap(o.area, W - 62 - mw - 24, 12, m).slice(0, 2).forEach((l, k) => t(l, X + 62, y + 16 + head.length * 22 + k * 16, 12, { c: SOFT })); t(month, X + W, y + 19, 17, { b: true, c: '#015892', a: 'end' });
  const last = i.days.at(-1)?.day; if (last && last < f.all.at(-1)!) t(`Data up to ${span(last, null)}`, X + W, y + 37, 11, { c: SOFT, a: 'end' });
  y += Math.max(62, 26 + head.length * 22); line(X, y, X + W, y, '#002a5c', 2); y += 16;
  // summary, with its first sentence in bold
  const cut = /^(.*?[.!?])(\s|$)/s.exec(o.say), h1 = cut ? cut[1] : o.say, rest = cut ? o.say.slice(cut[0].length).trim() : '', a = wrap(h1, W - 32, 13, m, true), b = wrap(rest, W - 32, 12.5, m), bh = 22 + a.length * 20 + b.length * 19;
  p.push({ k: 'r', x: X, y, w: W, h: bh, r: 11, fill: '#eef6fc' }); a.forEach((l, k) => t(l, X + 16, y + 25 + k * 20, 13, { b: true })); b.forEach((l, k) => t(l, X + 16, y + 25 + a.length * 20 + k * 19, 12.5)); y += bh + 16;
  // five numbers
  const cw = W / 5, fair = (v: number | null, u: string) => (v == null ? '' : `${f.before}: ${v.toFixed(1)} ${u}`);
  p.push({ k: 'r', x: X, y, w: W, h: 80, r: 11, line: LINE });
  ([['rain', 'Total rain', n1(f.total), 'mm', fair(f.prevRain, 'mm')], ['temp', 'Average temp.', n1(f.mean), '°C', fair(f.prevMean, '°C')], ['heat', 'Top heat index', n1(f.heat?.hi), '°C', day(f.heat?.day)], ['wind', 'Strongest gust', n1(f.gust?.gust, 0), 'km/h', day(f.gust?.day)], ['calendar', 'Rainy days', String(f.wet), `of ${f.measured}`, '0.2 mm or more']] as [IconName, string, string, string, string][]).forEach(([ic, l, v, u, s], k) => { const x = X + k * cw + 13; if (k) line(X + k * cw, y, X + k * cw, y + 80); p.push({ k: 'i', n: ic, x, y: y + 11, z: 15 }); t(l, x + 21, y + 23, 11, { c: SOFT }); t(v, x, y + 48, 20, { b: true }); t(u, x + m(v, 20, true) + 5, y + 48, 11, { c: SOFT }); t(clip(s, cw - 18, 10.5), x, y + 66, 10.5, { c: SOFT }); });
  y += 102;
  // graphs
  const L = X + 30, N = f.all.length, bw = (W - 30) / N, cx = (k: number) => L + bw * k + bw / 2, marks = [0, 4, 9, 14, 19, 24, N - 1];
  const frame = (name: string, unit: string, lines: number[], yy: (v: number) => number) => { t(name, X, y, 13, { b: true }); t(unit, X + W, y, 11, { c: SOFT, a: 'end' }); lines.forEach((v) => { line(L, yy(v), X + W, yy(v)); t(String(v), L - 7, yy(v) + 3.5, 10, { c: SOFT, a: 'end' }); }); marks.forEach((k) => t(String(k + 1), cx(k), y + 30 + H + 15, 10, { c: SOFT, a: 'middle' })); };
  if (f.total != null) { const ax = steps(Math.max(4, f.wettest?.[i.gauge] ?? 0)), base = y + 30 + H, yy = (v: number) => base - (v / ax.at(-1)!) * H; frame('Rain per day', 'mm', ax, yy);
    f.all.forEach((d, k) => { const v = f.by.get(d)?.[i.gauge]; if (v == null || v < WET) return; const best = d === f.wettest!.day, h = Math.max(2, base - yy(v)); p.push({ k: 'r', x: cx(k) - 7, y: base - h, w: 14, h, r: Math.min(3, h / 2), fill: best ? '#002a5c' : '#1079bd' }); if (best) t(`${v.toFixed(1)} mm`, Math.min(Math.max(cx(k), L + 26), X + W - 26), yy(v) - 6, 10.5, { b: true, a: 'middle' }); }); y += H + 74; }
  if (f.high && f.low) { const lo = Math.floor((f.low.tmin! - 1.5) / 5) * 5, hi = Math.ceil((f.high.tmax! + 1.5) / 5) * 5, base = y + 30 + H, yy = (v: number) => base - ((v - lo) / (hi - lo)) * H; frame('Temperature per day', '°C', Array.from({ length: (hi - lo) / 5 + 1 }, (_, k) => lo + k * 5), yy);
    let lx = X + W - 30; for (const [n, c] of [['Lowest', '#1e91d5'], ['Highest', '#002a5c']]) { t(n, lx, y, 11, { c: SOFT, a: 'end' }); lx -= m(n, 11) + 6; line(lx - 13, y - 4, lx, y - 4, c, 3); lx -= 29; }
    // a day without data is a gap
    let run: number[] = []; const flush = () => { if (run.length) { const at = (k: keyof MonthIn['days'][0]) => run.map((q) => [cx(q), yy(f.by.get(f.all[q])![k] as number)] as [number, number]), u = at('tmax'), d = at('tmin'); if (run.length > 1) { p.push({ k: 'f', p: [...u, ...[...d].reverse()], c: '#d3ecf8' }, { k: 'l', p: u, c: '#002a5c', w: 2 }, { k: 'l', p: d, c: '#1e91d5', w: 2 }); } else p.push({ k: 'o', x: u[0][0], y: u[0][1], r: 2.5, c: '#002a5c' }, { k: 'o', x: d[0][0], y: d[0][1], r: 2.5, c: '#1e91d5' }); } run = []; };
    f.all.forEach((d, k) => { const r = f.by.get(d); if (r?.tmax != null && r.tmin != null) run.push(k); else flush(); }); flush();
    const spot = (r: MonthIn['days'][0], v: number, c: string, up: boolean) => { const x = cx(f.all.indexOf(r.day)); p.push({ k: 'o', x, y: yy(v), r: 3.6, c }); t(`${v.toFixed(1)}°`, Math.min(Math.max(x, L + 14), X + W - 14), yy(v) + (up ? -8 : 16), 10.5, { b: true, a: 'middle' }); }; spot(f.high, f.high.tmax!, '#002a5c', true); spot(f.low, f.low.tmin!, '#1e91d5', false); y += H + 74; }
  // three lists
  const events = i.events.slice(0, 3).map((e): [string, string] => [e.name, span(e.date_from, e.date_to)]); if (i.events.length > 3) events.push(['More events', String(i.events.length - 3)]); events.push(['Data requests', String(i.requests)]);
  const heat = f.heatDays.filter((q, k) => q.n || k < 4).map((q): [string, string] => [`${q.name}, ${q.range}`, String(q.n)]), cond: [string, string][] = [['Readings received', f.share == null ? '–' : `${f.share}%`], ['Lowest battery', f.batt == null ? '–' : `${Math.round(f.batt)}%`], ['Average signal', f.signal == null ? '–' : `${Math.round(f.signal)}%`], ['Problems', f.trouble]];
  const c3 = (W - 48) / 3, tall = 28 + Math.max(heat.length, events.length, cond.length) * 23; need(tall);
  ([['Heat index, days', heat], ['Recorded events', events], ['Station condition', cond]] as [string, [string, string][]][]).forEach(([n, rows], k) => { const x = X + k * (c3 + 24); t(n, x, y, 13, { b: true }); line(x, y + 9, x + c3, y + 9); rows.forEach(([l, v], q) => { const w = m(v, 11.5, true); t(clip(l, c3 - w - 10, 11.5), x, y + 28 + q * 23, 11.5, { c: SOFT }); t(v, x + c3, y + 28 + q * 23, 11.5, { b: true, a: 'end' }); }); }); y += tall + 14;
  // maintenance
  const col = [0, 60, 372, 592], wide = [54, 296, 204, W - 592], rows = [...i.visits].sort((q, r) => q.date.localeCompare(r.date)).map((v) => [[span(v.date, null)], wrap(v.done.map((q, k) => (k ? low(q) : q)).join(', '), wide[1], 11.5, m), wrap(v.note || '–', wide[2], 11.5, m), wrap(v.by_name || '–', wide[3], 11.5, m)]);
  need(64); t('Station maintenance', X, y, 13, { b: true }); line(X, y + 9, X + W, y + 9); y += 27;
  if (rows.length) { ['Date', 'What was done', 'Remarks', 'By'].forEach((q, k) => t(q, X + col[k], y, 10.5, { c: SOFT })); y += 20; for (const r of rows) { const h = Math.max(...r.map((q) => q.length)) * 16 + 7; need(h); r.forEach((q, k) => q.forEach((l, z) => t(l, X + col[k], y + z * 16, 11.5, { b: k === 0 }))); y += h; line(X, y - 12, X + W, y - 12); y += 4; } } else { t('No maintenance visit was recorded in this month.', X, y, 11.5, { c: SOFT }); y += 20; }
  const nx = nextCare(i); if (nx.length) for (const l of wrap(`Next: ${[...new Set(nx.map((q) => q.next_on))].map((d) => `${nx.filter((q) => q.next_on === d).map((q) => low(q.name)).join(', ')} on ${longDay(d)}`).join('; ')}.`, W, 11.5, m)) { need(18); t(l, X, y, 11.5, { c: SOFT }); y += 17; }
  y += 12;
  // advice
  const lines = o.todo.map((q) => wrap(q, W - 30, 12, m)), th = 24 + lines.reduce((q, l) => q + l.length * 18, 0); need(Math.min(th, 300)); const top = y - 11; t('What to do', X + 14, y, 13, { b: true }); y += 21;
  lines.forEach((l) => l.forEach((s, k) => { if (!k) p.push({ k: 'o', x: X + 17, y: y - 4, r: 2, c: INK }); t(s, X + 28, y, 12); y += 18; })); p.push({ k: 'r', x: X, y: top, w: 3, h: y - top - 10, r: 1.5, fill: '#1079bd' });
  // signatures at the foot of the last page
  need(76); const sy = Math.max(y + 58, BOTTOM - 14), half = (W - 70) / 2;
  ([['Prepared by', o.form.by, o.form.byRole], ['Noted by', o.form.noted, o.form.notedRole]] as const).forEach(([l, n, r], k) => { const x = X + k * (half + 70); t(l, x, sy - 40, 11, { c: SOFT }); if (n) t(clip(n, half, 12.5, true), x, sy - 6, 12.5, { b: true }); line(x, sy, x + half, sy, INK); t(clip(r || (n ? '' : 'Name and position'), half, 11), x, sy + 15, 11, { c: SOFT }); });
  pages.forEach((q, k) => q.push({ k: 'l', p: [[X, PAGE.h - 36], [X + W, PAGE.h - 36]], c: LINE, w: 1 }, { k: 't', x: X, y: PAGE.h - 21, s: `Source: ${o.kit}, ${o.app}`, z: 10, c: SOFT }, { k: 't', x: X + W, y: PAGE.h - 21, s: `Heat index levels: PAGASA${pages.length > 1 ? `. Page ${k + 1} of ${pages.length}` : ''}`, z: 10, c: SOFT, a: 'end' }));
  return pages;
}
export { INK };
