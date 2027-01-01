import type { Daily, Gauge } from './analysis.ts';
import type { Visit } from './care.ts';
import { ON_PAGE, type Photo } from './photos.ts';
import { dryRun, grid, lastDay, monthName, moveMonth, WET, complete } from './month.ts';

export const FILL = '[TO FILL IN]';
export interface Trouble { title: string; opened: string; resolved: string | null }
export interface Tool { name: string; what: string; status: string; ok: boolean }
export interface MonthIn {
  month: string; area: string; place: string; /** of the weather month, the month before it and every visit day */ days: Daily[]; gauge: Gauge;
  /** every visit, newest first */ visits: Visit[]; tools: Tool[]; troubles: Trouble[]; today: string; form: Form; say?: string; memo?: string;
}
/** What stays the same from month to month. Kept for each station. */
export interface Form { to: string; toPlace: string; from: string; fromPlace: string; signer: string; by: string; byRole: string; reviewed: string; reviewedRole: string; noted: string; notedRole: string; address: string; email: string }
export const FORM: Form = { to: 'The PENR Officer', toPlace: 'Ilocos Sur', from: '', fromPlace: '', signer: '', by: '', byRole: '', reviewed: '', reviewedRole: '', noted: '', notedRole: '', address: '', email: '' };
export interface Check { day: string; batt: number | null; tilt: number | null; signal: number | null }
export interface Report {
  month: string; weather: string; area: string; place: string; date: string; subject: string; form: Form; memo: string[]; say: string; auto: { say: string; memo: string };
  days: string; done: string[]; people: string; notes: string; checks: Check[]; tools: Tool[]; photos: Photo[];
}

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', ...o }), only = (m: string) => monthName(m).split(' ')[0];
export const shortDay = (d: string) => fmt(d, { month: 'short', day: 'numeric' });
const and = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`), /** The small first letter inside a sentence, but not for ECRN-100 or ZL6 */ low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
/** Problems that were open at the end of the month, or are open now when the month is not over */
export const openIn = <T extends { opened: string; resolved: string | null }>(list: T[], m: string, today: string) => { const end = lastDay(m) < today ? lastDay(m) : today; return list.filter((t) => t.opened <= end && (!t.resolved || t.resolved > end)); };
const inMonth = (m: string) => (v: { date: string }) => v.date.slice(0, 7) === m;
/** The month that is open first: the one of the newest visit, or this month. */
export const firstMonth = (visits: Visit[], today: string) => visits[0]?.date.slice(0, 7) ?? today.slice(0, 7);
/** The report follows the visit by a few days, when its own month is not complete yet. So it shows the weather of the month before. */
export const weatherMonth = (m: string) => moveMonth(m, -1);
/** The last three days of visits until the end of the month, not older than half a year, oldest first */
export const checkDays = (visits: Visit[], m: string) => [...new Set(visits.filter((v) => v.date <= lastDay(m) && v.date >= `${moveMonth(m, -5)}-01`).map((v) => v.date))].sort().slice(-3);
/** The first day of readings that the page needs */
export const startOf = (visits: Visit[], m: string) => { const a = `${moveMonth(m, -2)}-01`, b = checkDays(visits, m)[0]; return b && b < a ? `${b.slice(0, 7)}-01` : a; };

export const battText = (v: number | null) => (v == null ? '–' : `${Math.round(v)}%`), tiltText = (v: number | null) => (v == null ? '–' : `${v.toFixed(1)}°`);
export const LOW_SIGNAL = 50;
/** The pages of the chosen parts: the maintenance, the instruments and the weather share one. Each page has six photos. */
export const pagesOf = (on: Set<string>, photos = 0) => [on.has('memo') && 'memo', ['care', 'tools', 'weather'].some((x) => on.has(x)) && 'report', ...(on.has('photos') ? Array.from({ length: Math.max(1, Math.ceil(photos / ON_PAGE)) }, (_, i) => `photos${i || ''}`) : [])].filter((x): x is string => !!x);

export function report(i: MonthIn): Report {
  const m = i.month, name = only(m), mine = i.visits.filter(inMonth(m)).sort((a, b) => a.date.localeCompare(b.date)), dates = [...new Set(mine.map((v) => v.date))], by = new Map(i.days.map((d) => [d.day, d]));
  const checks = checkDays(i.visits, m).map((day): Check => { const d = by.get(day); return { day, batt: d?.batt ?? null, tilt: d?.tilt ?? null, signal: d?.signal ?? null }; });
  const days = dates.length ? `${name} ${and(dates.map((d) => String(+d.slice(8))))}` : '', done = [...new Set(mine.flatMap((v) => v.done))], off = i.tools.filter((t) => !t.ok);
  const seen = i.troubles.filter((t) => t.opened <= lastDay(m) && (!t.resolved || t.resolved >= `${m}-01`)), now = dates.length ? checks.at(-1)! : null, before = now && checks.at(-2);
  const say = [dates.length ? `The station was visited for maintenance on ${days}.` : `No maintenance visit is recorded in ${name}.`];
  if (seen.length) say.push(`${seen.length === 1 ? 'One problem was' : `${seen.length} problems were`} detected by the system: ${seen.map((t) => `${low(t.title)} (${t.resolved ? 'solved' : 'still open'})`).join(', ')}.`); else say.push(`The system detected no problem in ${name}.`);
  if (now?.signal != null && before?.signal != null && Math.abs(now.signal - before.signal) >= 10) say.push(`The signal went ${now.signal < before.signal ? 'down' : 'up'} from ${battText(before.signal)} on ${shortDay(before.day)} to ${battText(now.signal)} on ${shortDay(now.day)}.`);
  const facts = now ? [now.batt != null && `the battery was at ${battText(now.batt)}`, now.tilt != null && `the tilt reading was ${tiltText(now.tilt)}`, now.signal != null && `the signal was at ${battText(now.signal)}`].filter((x): x is string => !!x) : [];
  const memo = [`Respectfully submitting the maintenance report of the installed Automated Weather Station (AWS) for the month of ${monthName(m)}.`,
    [dates.length ? `The station was inspected and maintained on ${days}, ${m.slice(0, 4)}. The following were done: ${and(done.map(low))}.` : `The station was inspected and maintained on ${FILL}.`, facts.length ? `On ${shortDay(now!.day)}, ${and(facts)}.` : '',
      !i.tools.length ? '' : off.length ? `For attention: ${off.map((t) => `${t.name} (${low(t.status)})`).join(', ')}. The other instruments are operational.` : 'All installed instruments are operational.'].filter(Boolean).join(' '),
    `The weather recorded by the station in ${monthName(weatherMonth(m))} and the photo documentation are attached.`, 'For information and reference.'];
  if (off.length && off.length === i.tools.length) memo[1] = memo[1].replace(' The other instruments are operational.', '');
  const auto = { say: say.join(' '), memo: memo.join('\n') };
  return { month: m, weather: weatherMonth(m), area: i.area, place: i.place, date: fmt(i.today, { day: 'numeric' }) + ' ' + monthName(i.today.slice(0, 7)), subject: `Submission of Monthly Maintenance Report of the Installed Automated Weather Station (AWS) in ${i.area}`.toUpperCase(), form: i.form, auto,
    memo: (i.memo ?? auto.memo).split('\n').map((x) => x.trim()).filter(Boolean), say: i.say ?? auto.say, days, done, people: [...new Set(mine.map((v) => v.people || v.by_name || '').filter(Boolean))].join('; '), notes: mine.map((v) => v.note).filter(Boolean).join(' '), checks, tools: i.tools, photos: mine.flatMap((v) => v.photos ?? []) };
}

const nums = (d: Daily[], k: keyof Daily) => d.flatMap((r) => (r[k] == null ? [] : [r[k] as number]));
const top = (d: Daily[], k: keyof Daily, least = false) => d.reduce<Daily | null>((a, r) => (r[k] != null && (!a || (least ? (r[k] as number) < (a[k] as number) : (r[k] as number) > (a[k] as number))) ? r : a), null);
/** The numbers of a month of weather and of the month before it */
export function weather(days: Daily[], m: string, g: Gauge, today: string) {
  const d = days.filter((r) => r.day.startsWith(m)), before = moveMonth(m, -1), p = days.filter((r) => r.day.startsWith(before)), all = grid(m).filter((x): x is string => !!x), by = new Map(d.map((r) => [r.day, r]));
  const rain = (x: Daily[]) => (nums(x, g).length ? nums(x, g).reduce((a, v) => a + v, 0) : null), mean = (x: Daily[]) => { const t = x.filter((r) => r.temp != null), n = t.reduce((a, r) => a + r.n, 0); return n ? t.reduce((a, r) => a + r.temp! * r.n, 0) / n : null; };
  return { all, by, any: d.length > 0, total: rain(d), mean: mean(d), heat: top(d, 'hi'), gust: top(d, 'gust'), wettest: top(d, g), high: top(d, 'tmax'), low: top(d, 'tmin', true), wet: nums(d, g).filter((v) => v >= WET).length, measured: nums(d, g).length, dry: dryRun(all, (x) => by.get(x)?.[g]),
    share: complete(d, `${m}-01`, lastDay(m), today), before: only(before), prevRain: rain(p), prevMean: mean(p) };
}
