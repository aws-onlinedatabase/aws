import { gaugeFaults, gaugeName, solarFaults, type Daily } from './analysis.ts';
import { heatBand, heatIndex, rainName, rainWarning } from './classify.ts';
import type { Key } from './params.ts';

export type Severity = 'warning' | 'critical';
export interface Finding { rule: string; severity: Severity; title: string; detail: string }
export type Reading = { ts: number } & Partial<Record<Key, number | null>>;
export interface Limits { signalWarn: number; signalCrit: number; battWarn: number; battCrit: number; offlineMin: number; tiltDeg: number }
/** The timer looks every 5 minutes: three missed turns mean that checks are not being saved. */
export const late = (s: { auto_check?: unknown; last_check_at?: number | null; check_every?: number }, now: number) => !!s.auto_check && (s.last_check_at ?? 0) < now - (s.check_every ?? 15) * 60 - 900;
export const DEFAULT_LIMITS: Limits = { signalWarn: 50, signalCrit: 30, battWarn: 50, battCrit: 20, offlineMin: 90, tiltDeg: 2 };

const RANGE: Partial<Record<Key, [number, number]>> = { temp: [-5, 50], rh: [5, 100], press: [700, 1080], solar: [0, 1750], vwc: [0, 100], stemp: [-5, 60], wspd: [0, 216] };
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

/** Instrument faults visible in the daily values alone, so they are also found in imported files. */
export function dataFaults(daily: Daily[], cleanedOn?: string | null): Finding[] {
  const out: Finding[] = [];
  const g = gaugeFaults(daily).filter((x) => !cleanedOn || x.day > cleanedOn).at(-1);
  if (g) out.push({ rule: 'rain_gauge', severity: 'warning', title: `${gaugeName(g.low)} may be clogged`, detail: `On ${g.day} the ATMOS 41 G2 recorded ${g.atmos.toFixed(1)} mm and the ECRN-100 ${g.ecrn.toFixed(1)} mm. Clean the ${gaugeName(g.low)} funnel and test it with water.` });
  const sun = solarFaults(daily.slice(-3));
  if (sun.length) out.push({ rule: 'solar', severity: 'warning', title: 'Solar radiation sensor failure', detail: `No sunlight recorded at midday on ${sun.at(-1)}. Clean the sensor on top of the ATMOS 41 G2. If zeros continue, request service from the supplier.` });
  return out;
}

/** Pure rules. `recent` = readings of the last 24 h, oldest first. `daily` = last 14 days. `listed` = names of the working instruments. */
export function evaluate(recent: Reading[], daily: Daily[], now: number, lim: Limits, lastTs: number | null, subscriptionEnds?: string | null, cleanedOn?: string | null, listed = ''): Finding[] {
  const out: Finding[] = [];
  const add = (rule: string, severity: Severity, title: string, detail: string) => out.push({ rule, severity, title, detail });
  const last = (k: Key, n: number) => recent.slice(-n).map((r) => r[k]);
  const nums = (k: Key, n: number) => last(k, n).filter((v): v is number => typeof v === 'number');

  const age = lastTs === null ? Infinity : (now - lastTs) / 60;
  if (age > lim.offlineMin) {
    add('offline', age > 360 ? 'critical' : 'warning', 'Station offline',
      lastTs === null ? 'No data has ever been received.' : `No new data for ${age > 2880 ? `${Math.floor(age / 1440)} days` : age > 120 ? `${Math.floor(age / 60)} hours` : `${Math.round(age)} minutes`}. Check cellular signal, battery and the logger.`);
  } else {
    // Judge current conditions only on current data.
    const sig = nums('signal', 4);
    if (sig.length && mean(sig) < lim.signalWarn) add('signal', mean(sig) < lim.signalCrit ? 'critical' : 'warning', 'Weak cellular signal', `Average of the last ${sig.length} uploads is ${Math.round(mean(sig))}%. Check the antenna and any new obstruction.`);
    const batt = nums('batt', 1)[0];
    if (batt !== undefined && batt < lim.battWarn) add('battery', batt < lim.battCrit ? 'critical' : 'warning', 'Low battery', `Battery is at ${batt}%. Clean the solar panel, clear shade and check the batteries.`);
    const tilt = nums('tilt', 12).sort((a, b) => a - b);
    if (tilt.length >= 8 && tilt[tilt.length >> 1] > lim.tiltDeg) add('tilt', 'warning', 'Station is not level', `Median tilt over the last 3 hours is ${tilt[tilt.length >> 1].toFixed(1)}°. Rain and solar readings need a level instrument.`);

    const sensors: [string, string, Key][] = [['atmos', 'ATMOS 41 G2', 'temp'], ['wind', 'ATMOS 41 G2 wind sensor', 'wspd'], ['teros', 'TEROS 12', 'vwc'], ['ecrn', 'ECRN-100', 'rain_ecrn']];
    for (const [id, name, k] of sensors) {
      const seen = recent.some((r) => r[k] != null) || (k !== 'wspd' && listed.includes(name)), v = last(k, 8);
      if (v.length === 8 && v.every((x) => x == null) && (seen || daily.some((d) => (k === 'wspd' ? d.wspd : k === 'temp' ? d.temp : k === 'vwc' ? d.vwc : d.rain_ecrn) != null)))
        add(`missing_${id}`, 'warning', `${name}: no readings`, `No value for the last 2 hours while the logger is online. ${id === 'wind' ? 'Water, insects or debris in the ultrasonic path is the usual cause.' : 'Check the cable and port.'}`);
    }
    for (const [k, name] of [['temp', 'air temperature'], ['rh', 'relative humidity']] as [Key, string][]) {
      const v = nums(k, 48);
      if (v.length === 48 && v.every((x) => x === v[0]) && !(k === 'rh' && v[0] >= 99)) add(`stuck_${k}`, 'warning', `Stuck ${name} sensor`, `The same value (${v[0]}) for 12 hours.`);
    }
    const r = recent.at(-1);
    if (r) for (const [k, [lo, hi]] of Object.entries(RANGE) as [Key, [number, number]][]) {
      const v = r[k];
      if (typeof v === 'number' && (v < lo || v > hi)) add(`range_${k}`, 'warning', 'Impossible sensor value', `${k} reads ${v}, outside ${lo} to ${hi}.`);
    }
    const h = recent.filter((x) => x.ts > (lastTs ?? 0) - 3600);
    const mm = Math.max(h.reduce((s, x) => s + (x.rain_atmos ?? 0), 0), h.reduce((s, x) => s + (x.rain_ecrn ?? 0), 0));
    const w = rainWarning(mm);
    if (w) add('heavy_rain', w === 'Red' ? 'critical' : 'warning', `Heavy rain – ${w} level`, `${mm.toFixed(1)} mm in the last hour at this station. Watch for flooding and landslides; follow PAGASA advisories.`);
    if (r?.temp != null && r.rh != null && heatIndex(r.temp, r.rh) >= 42) add('heat', 'warning', `Heat index – ${heatBand(heatIndex(r.temp, r.rh))}`, `Heat index is ${heatIndex(r.temp, r.rh).toFixed(0)} °C. Limit outdoor work.`);
  }
  out.push(...dataFaults(daily, cleanedOn));
  if (subscriptionEnds) {
    const d = Math.floor((Date.parse(subscriptionEnds) / 1000 - now) / 86400);
    if (d <= 60) add('subscription', d < 7 ? 'critical' : 'warning', 'ZENTRA subscription ending', d < 0 ? `Expired on ${subscriptionEnds}.` : `Ends on ${subscriptionEnds}, in ${d} days.`);
  }
  return out;
}

/** Dry for this long ends a rain. */
const DRY = 3 * 3600, clock = (ts: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(ts * 1000).replace(/\u202f/g, ' ');
/**
 * The rain that is falling or has just stopped, told once. It is weather and not a problem, so it opens no alert.
 * `told`: the last wet reading of the rain already told. `mark` takes its place. Less than 0.2 mm is dew or a shake of the gauge, and rain older than 2 hours is no news.
 */
export function rainStart(recent: Reading[], now: number, told: number | null): { mark: number | null; say: { title: string; body: string } | null } {
  const wet = recent.filter((r) => r.ts <= now + 900 && ((r.rain_atmos ?? 0) > 0 || (r.rain_ecrn ?? 0) > 0)), last = wet.at(-1);
  if (!last) return { mark: told, say: null };
  let i = wet.length - 1;
  while (i > 0 && wet[i].ts - wet[i - 1].ts < DRY) i--;
  const sum = (a: Reading[]) => Math.max(a.reduce((s, r) => s + (r.rain_atmos ?? 0), 0), a.reduce((s, r) => s + (r.rain_ecrn ?? 0), 0));
  const rain = wet.slice(i), mm = sum(rain), same = told !== null && rain[0].ts - told < DRY;
  if (same) return { mark: Math.max(told, last.ts), say: null };
  if (mm < 0.2 || now - last.ts > 7200) return { mark: told, say: null };
  const hour = sum(rain.filter((r) => r.ts > last.ts - 3600));
  return { mark: last.ts, say: { title: rainName(hour), body: `Rain started at about ${clock(rain[0].ts)}. ${mm.toFixed(1)} mm measured up to ${clock(last.ts)}.` } };
}
