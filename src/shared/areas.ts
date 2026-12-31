import { pickGauge, type Daily } from './analysis.ts';
import { complete } from './month.ts';

/** "Bessang Pass Natural Monument/Landmark" is Bessang Pass where space is short. */
export const shortArea = (name: string) => name.replace(/\s+(Protected Landscape|Protected Area|Natural (Monument|Park|Biotic)|National Park|Wildlife|Marine|Watershed|Game).*$/i, '') || name;
export interface One { key: string; name: string; code: string; elev: number | null; mean: number | null; rain: number | null; hi: number | null; data: number | null; /** any reading at all */ has: boolean }
export type Tab = 'rain' | 'mean' | 'hi' | 'data';
export const say = (t: Tab, v: number) => (t === 'rain' ? `${v.toFixed(v < 10 ? 1 : 0)} mm` : t === 'data' ? `${v}%` : `${v.toFixed(1)}°`);
/** One line for each station, with its month in numbers */
export function monthOf(st: Record<string, any>, area: string, d: Daily[], from: string, to: string, now: string, many: boolean): One {
  const n = d.reduce((a, r) => a + r.n, 0), g = pickGauge(d), wet = d.map((r) => r[g]).filter((x): x is number => x != null), hot = d.map((r) => r.hi).filter((x): x is number => x != null), t = d.filter((r) => r.temp != null), w = t.reduce((a, r) => a + r.n, 0), dev = st.device ? JSON.parse(st.device) : {};
  return { key: `${st.pa} ${st.id}`, name: many ? `${shortArea(area)}, ${st.name}` : shortArea(area), code: st.pa, elev: st.elevation_m ?? dev.elev ?? null, mean: w ? t.reduce((a, r) => a + r.temp! * r.n, 0) / w : null, rain: wet.length ? wet.reduce((a, x) => a + x, 0) : null, hi: hot.length ? Math.max(...hot) : null, data: n ? complete(d, from, to, now) : null, has: n > 0 };
}
/** What the difference means, in words. Height above the sea is mentioned only when it is known and fits. */
export function meaning(t: Tab, rows: One[]): [string, string] | null {
  const a = rows.filter((r) => r[t] != null && r.has).sort((x, y) => y[t]! - x[t]!);
  if (a.length < 2) return null;
  const [x, z] = [a[0], a.at(-1)!], d = x[t]! - z[t]!, up = x.elev != null && z.elev != null ? Math.round(x.elev - z.elev) : 0;
  if (t === 'data') return d ? [`${x.name} has the most complete data.`, `${z.name} has ${z.data}% of its readings. Check its signal and battery, or import the CSV file of the logger.`] : ['All are equally complete.', `Each has ${x.data}% of its readings.`];
  if (d < 0.05) return ['No difference.', 'All had the same value this month.'];
  if (t === 'rain') return [`${x.name} had the most rain,`, `${say(t, z.rain! < 10 ? d : Math.round(x.rain!) - Math.round(z.rain!))} more than ${z.name}.${up >= 100 ? ` It also stands about ${up} m higher, and higher ground usually gets more rain.` : ''}`];
  const why = up <= -100 ? ` It also stands about ${-up} m lower, and lower places are usually warmer.` : '';
  return t === 'mean' ? [`${x.name} was the warmest,`, `${d.toFixed(1)}° warmer than ${z.name}.${why}`] : [`${x.name} had the highest heat index,`, `${say(t, x.hi!)}. ${z.name} had the lowest, ${say(t, z.hi!)}.${why}`];
}
