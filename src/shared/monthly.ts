import { type Daily, type Gauge } from './analysis.ts';
import { dueIn, type Task, type Visit } from './care.ts';
import { complete, dryRun, grid, lastDay, monthName, moveMonth, WET } from './month.ts';
import { classOf, judge, MEASURES } from './ranges.ts';

export interface Happening { kind: string; name: string; date_from: string; date_to: string | null }
export interface Trouble { title: string; opened: string; resolved: string | null }
export interface MonthIn { month: string; days: Daily[]; /** the month before */ prev: Daily[]; gauge: Gauge; events: Happening[]; requests: number; visits: Visit[]; tasks: Task[]; troubles: Trouble[]; today: string }
/** Names and title that stay the same in every monthly report of a protected area */
export interface Form { title: string; by: string; byRole: string; noted: string; notedRole: string }
export const FORM: Form = { title: 'Monthly Weather and Maintenance Report', by: '', byRole: '', noted: '', notedRole: '' };

const mon = (d: string) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }), only = (m: string) => monthName(m).split(' ')[0];
/** "Dec 10 to 13", or "Dec 30 to Jan 2" */
export const span = (a: string, b: string | null) => (!b || b === a ? mon(a) : `${mon(a)} to ${a.slice(0, 7) === b.slice(0, 7) ? +b.slice(8) : mon(b)}`);
const and = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const nums = (d: Daily[], k: keyof Daily) => d.flatMap((r) => (r[k] == null ? [] : [r[k] as number]));
const top = (d: Daily[], k: keyof Daily, low = false) => d.reduce<Daily | null>((a, r) => (r[k] != null && (!a || (low ? (r[k] as number) < (a[k] as number) : (r[k] as number) > (a[k] as number))) ? r : a), null);

/** Everything on the page that is a number */
export function facts(i: MonthIn) {
  const { days: d, prev: p, gauge: g, month: m } = i, all = grid(m).filter((x): x is string => !!x), by = new Map(d.map((r) => [r.day, r])), before = moveMonth(m, -1);
  const rain = (x: Daily[]) => (nums(x, g).length ? nums(x, g).reduce((a, v) => a + v, 0) : null), mean = (x: Daily[]) => { const t = x.filter((r) => r.temp != null), n = t.reduce((a, r) => a + r.n, 0); return n ? t.reduce((a, r) => a + r.temp! * r.n, 0) / n : null; };
  const hot = MEASURES.find((x) => x.id === 'hi')!, share = complete(d, `${m}-01`, lastDay(m), i.today), sig = nums(d, 'signal'), open = i.troubles.filter((t) => !t.resolved).length;
  return { all, by, total: rain(d), mean: mean(d), heat: top(d, 'hi'), gust: top(d, 'gust'), wettest: top(d, g), high: top(d, 'tmax'), low: top(d, 'tmin', true), wet: nums(d, g).filter((v) => v >= WET).length, measured: nums(d, g).length, dry: dryRun(all, (x) => by.get(x)?.[g]),
    share, before: only(before), prevRain: rain(p), prevMean: mean(p), fair: (share ?? 0) >= 80 && (complete(p, `${before}-01`, lastDay(before), i.today) ?? 0) >= 80,
    heatDays: hot.classes.map((c, k) => ({ name: c[1], range: c[2].replace(/ °C/g, '°'), n: d.filter((r) => r.hi != null && classOf(hot, r.hi) === k).length })),
    batt: nums(d, 'batt').length ? Math.min(...nums(d, 'batt')) : null, signal: sig.length ? sig.reduce((a, v) => a + v, 0) / sig.length : null,
    trouble: !i.troubles.length ? 'None' : `${i.troubles.length}, ${open === 0 ? 'solved' : open === i.troubles.length ? 'still open' : `${open} still open`}` };
}
/** The month in a few sentences. The first one is the headline. */
export function summary(i: MonthIn): string {
  const f = facts(i), m = only(i.month), out: string[] = [], t = f.total;
  if (t != null) {
    const pct = f.fair && f.prevRain != null && f.prevRain >= 5 ? Math.round((t / f.prevRain - 1) * 100) : null;
    out.push(t < WET ? `No rain was recorded in ${m}.` : pct == null ? `${t.toFixed(1)} mm of rain was recorded in ${m}.` : Math.abs(pct) < 5 ? `${m} had about the same rain as ${f.before}.` : pct >= 100 ? `${m} had ${(t / f.prevRain!).toFixed(1)} times the rain of ${f.before}.` : `${m} had ${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} rain than ${f.before}.`);
    if (t >= 5 && f.wettest) out.push(`The wettest day was ${mon(f.wettest.day)}, with ${f.wettest[i.gauge]!.toFixed(1)} mm.`);
    const storm = i.events.filter((e) => e.kind === 'disaster').map((e) => ({ e, mm: f.all.filter((d) => d >= e.date_from && d <= (e.date_to || e.date_from)).reduce((a, d) => a + (f.by.get(d)?.[i.gauge] ?? 0), 0) })).sort((a, b) => b.mm - a.mm)[0];
    if (storm && storm.mm >= 5) out.push(`${storm.mm.toFixed(0)} mm fell during this event: ${storm.e.name}, ${span(storm.e.date_from, storm.e.date_to)}.`);
    if (f.dry >= 5 && t >= WET) out.push(`The longest time without rain was ${f.dry} days.`);
  } else out.push(`Weather readings for ${m}.`);
  const v = [...new Set(i.visits.map((x) => x.date))].sort();
  out.push(v.length ? `The station was visited for maintenance on ${and(v.map(mon))}.` : 'No maintenance visit was recorded.');
  if (f.share != null && f.share < 80) out.push(`Only ${f.share}% of the readings were received, so the totals may be too low.`);
  return out.join(' ');
}
/** What to do next, from the classes that were reached. The words are those of Analysis. */
export function advice(i: MonthIn): string[] {
  const f = facts(i), out: string[] = [];
  for (const [id, from] of [['rain', 2], ['wind', 2], ['hi', 2]] as const) {
    const m = MEASURES.find((x) => x.id === id)!, c = i.days.map((r) => classOf(m, judge(m, r, i.gauge, null))), high = Math.max(-1, ...c), n = c.filter((x) => x === high).length;
    if (high >= from) out.push(`${m.classes[high][1]} on ${n} ${n === 1 ? 'day' : 'days'}${id === 'hi' ? ' (heat index)' : id === 'wind' ? ' (gust)' : ''}: ${m.classes[high][6]}`);
  }
  if (f.share != null && f.share < 80) out.push(`Check the signal and battery of the station, or import the CSV file of the logger. ${100 - f.share}% of the readings are missing.`);
  const late = i.tasks.filter((t) => dueIn(t, i.today) < 0);
  if (late.length) out.push(`Do the station care that is overdue: ${late.map((t) => t.name.toLowerCase()).join(', ')}.`);
  return out.length ? out : ['No special action is needed. Continue the regular patrols and station care.'];
}
/** The next care dates belong to the newest report only: an old report should not show the dates of today. */
export const nextCare = (i: MonthIn) => (i.month >= moveMonth(i.today.slice(0, 7), -1) ? i.tasks.slice(0, 3) : []);
