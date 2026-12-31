import { pearson, type Daily, type Gauge } from './analysis.ts';
import type { Key } from './params.ts';
import { classOf, MEASURES, type RangeId } from './ranges.ts';

/** Compare two measurements, day by day, in words that need no statistics. */
export type VarId = 'rain' | 'temp' | 'hi' | 'solar' | 'rh' | 'vpd' | 'wspd' | 'press' | 'vwc' | 'stemp' | 'sat_ec';
export interface Var {
  id: VarId; name: string; axis: string; unit: string; dp: number; /** the step used in "each 50 W/m² more" */ step: number;
  /** the days with a high value, then what a day is when it is higher and lower */ high: string; up: string; down: string;
  /** a rainy day against a dry day; # is the difference with its unit */ wetUp: string; wetDown: string; col: Key | 'hi';
}
export const VARS: readonly Var[] = [
  { id: 'rain', name: 'Rain', axis: 'Rain', unit: 'mm', dp: 1, step: 5, high: 'Rainy days', up: '', down: '', wetUp: '', wetDown: '', col: 'rain_atmos' },
  { id: 'temp', name: 'Air temperature', axis: 'Mean air temperature', unit: '°C', dp: 1, step: 1, high: 'Warmer days', up: 'are ~ warmer', down: 'are ~ cooler', wetUp: 'were # warmer', wetDown: 'were # cooler', col: 'temp' },
  { id: 'hi', name: 'Heat index', axis: 'Highest heat index', unit: '°C', dp: 1, step: 1, high: 'Days with a higher heat index', up: '~ have a higher heat index', down: '~ have a lower heat index', wetUp: 'had a heat index # higher', wetDown: 'had a heat index # lower', col: 'hi' },
  { id: 'solar', name: 'Solar radiation', axis: 'Mean solar radiation', unit: 'W/m²', dp: 0, step: 50, high: 'Sunnier days', up: 'are ~ sunnier', down: 'are ~ less sunny', wetUp: 'had # more sunlight', wetDown: 'had # less sunlight', col: 'solar' },
  { id: 'rh', name: 'Humidity', axis: 'Mean humidity', unit: '%', dp: 1, step: 5, high: 'More humid days', up: 'are ~ more humid', down: 'are ~ less humid', wetUp: 'had humidity # higher', wetDown: 'had humidity # lower', col: 'rh' },
  { id: 'vpd', name: 'Air dryness', axis: 'Mean air dryness', unit: 'kPa', dp: 2, step: 0.1, high: 'Days with drier air', up: '~ have drier air', down: '~ have less dry air', wetUp: 'had air # drier', wetDown: 'had air # less dry', col: 'vpd' },
  { id: 'wspd', name: 'Wind speed', axis: 'Mean wind speed', unit: 'km/h', dp: 1, step: 2, high: 'Windier days', up: 'are ~ windier', down: 'are ~ calmer', wetUp: 'had wind # stronger', wetDown: 'had wind # weaker', col: 'wspd' },
  { id: 'press', name: 'Pressure', axis: 'Mean pressure', unit: 'hPa', dp: 1, step: 1, high: 'Days with higher pressure', up: '~ have higher pressure', down: '~ have lower pressure', wetUp: 'had pressure # higher', wetDown: 'had pressure # lower', col: 'press' },
  { id: 'vwc', name: 'Soil moisture', axis: 'Mean soil moisture', unit: '%', dp: 1, step: 5, high: 'Days with wetter soil', up: '~ have wetter soil', down: '~ have drier soil', wetUp: 'had soil moisture # higher', wetDown: 'had soil moisture # lower', col: 'vwc' },
  { id: 'stemp', name: 'Soil temperature', axis: 'Mean soil temperature', unit: '°C', dp: 1, step: 1, high: 'Days with warmer soil', up: '~ have warmer soil', down: '~ have cooler soil', wetUp: 'had soil # warmer', wetDown: 'had soil # cooler', col: 'stemp' },
  { id: 'sat_ec', name: 'Soil salinity', axis: 'Mean soil salinity', unit: 'mS/cm', dp: 2, step: 0.1, high: 'Days with saltier soil', up: '~ have saltier soil', down: '~ have less salty soil', wetUp: 'had soil salinity # higher', wetDown: 'had soil salinity # lower', col: 'sat_ec' },
];
export const varOf = (id: VarId) => VARS.find((v) => v.id === id)!;
/** A day with at least this much rain is a rainy day. */
export const RAINY = 1;
export const LEVELS = ['None', 'Weak', 'Moderate', 'Strong', 'Very strong'] as const;
/** The same limits as describeR. */
export const levelOf = (r: number) => { const a = Math.abs(r); return a < 0.2 ? 0 : a < 0.4 ? 1 : a < 0.6 ? 2 : a < 0.8 ? 3 : 4; };

/** What is known about a pair. `sign` is the usual direction; 0 when either is normal. */
export interface Reason { sign: 1 | -1 | 0; why: string; other: string; here: string }
const REASONS: Record<string, Reason> = {
  'rain temp': { sign: -1, why: 'Clouds block the sun, and falling rain cools the air as it evaporates.', other: 'The season and the wind. Rain may also fall at night, after a hot day.', here: 'Rainy days lower the heat and the fire risk. Check trails for mud and landslides.' },
  'rain hi': { sign: -1, why: 'Rainy days have less sun, so the hottest part of the day is cooler.', other: 'Rain also makes the air humid, which can make it feel hotter once the rain stops.', here: 'Field work is easier in the heat on rainy days, but trails and creeks are riskier.' },
  'rain solar': { sign: -1, why: 'Rain clouds are thick, so less sunlight reaches the ground.', other: 'Rain that falls at night or in a short shower leaves most of the day sunny.', here: 'Solar panels of the equipment charge less in a long rainy period. Watch the battery.' },
  'rain rh': { sign: 1, why: 'Rain wets the air and the ground, and cooler air reaches its moisture limit sooner.', other: 'Fog, sea wind and cool nights also raise humidity without rain.', here: 'Humid, wet days lower the fire risk but help fungus grow on seedlings.' },
  'rain vpd': { sign: -1, why: 'Rain adds moisture and cools the air, so the air pulls less water from plants.', other: 'Wind and strong sun after the rain can dry the air again quickly.', here: 'Plants lose less water on rainy days, so new plantings need less watering.' },
  'rain wspd': { sign: 0, why: 'Storms and typhoons bring rain and strong wind together, but steady rain can also come with calm air.', other: 'The monsoon season and the shape of the land around the station.', here: 'Rain with strong wind can bring down trees and branches. Check trails afterwards.' },
  'press rain': { sign: -1, why: 'Low pressure lets moist air rise and form rain clouds.', other: 'Afternoon thunderstorms and the monsoon can bring rain without a big change in pressure.', here: 'A clear drop in pressure is a sign to follow the PAGASA bulletin.' },
  'rain vwc': { sign: 1, why: 'Rain soaks into the soil and stays there for some days.', other: 'Light rain may not reach the sensor. The soil can also stay wet for days after the rain ends.', here: 'Wet soil helps plants, but on steep slopes it raises the risk of landslides.' },
  'rain stemp': { sign: -1, why: 'Rainy days have less sun to heat the ground, and the rain water cools it.', other: 'Soil changes slowly, so it may still be warm from the days before.', here: 'Cooler, wet soil is good for planting trees.' },
  'rain sat_ec': { sign: -1, why: 'Rain can wash salts deeper into the soil, away from the sensor.', other: 'The reading also changes with soil moisture, and fertilizer or runoff can add salts.', here: 'If salinity stays high after good rain, check for runoff or salt water.' },
  'solar temp': { sign: 1, why: 'The sun warms the ground, then the ground warms the air.', other: 'Clouds, rain and wind can keep a sunny day cool. The season also changes both.', here: 'Hot, sunny days dry grass and soil faster. Watch for fire and water new plantings.' },
  'hi temp': { sign: 1, why: 'The heat index is calculated from temperature and humidity, so they rise together.', other: 'High humidity makes the same temperature feel hotter.', here: 'Use the heat index, not only the temperature, when you plan field work.' },
  'rh temp': { sign: -1, why: 'Warm air can hold more moisture, so relative humidity falls as the day warms up.', other: 'Rain, sea wind and the monsoon change humidity without changing the temperature much.', here: 'Warm days with low humidity dry the grass quickly. Raise the fire watch.' },
  'temp vpd': { sign: 1, why: 'Air dryness is calculated from temperature and humidity. Warmer air pulls more water.', other: 'Very humid air stays less dry even on a warm day.', here: 'Plants lose more water on these days. Water new plantings early in the morning.' },
  'stemp temp': { sign: 1, why: 'The sun warms the ground and the air, and heat moves between them.', other: 'Soil changes more slowly than air, so it can lag by hours or days. Shade and wet soil also slow it.', here: 'Warm soil dries faster and stresses young roots. Mulch helps to keep it cool.' },
  'press temp': { sign: -1, why: 'Warm air is lighter, so pressure is often lower on warm days.', other: 'Storms and the monsoon change the pressure much more than daily warming does.', here: 'Pressure alone does not tell how hot a day will be. Use it to watch for storms.' },
  'temp vwc': { sign: -1, why: 'Warm days dry the soil, and dry soil heats up faster.', other: 'Rain changes soil moisture much more than temperature does.', here: 'Several warm days without rain mean plants may need water.' },
  'hi solar': { sign: 1, why: 'More sun makes the hottest part of the day warmer, which raises the heat index.', other: 'Humidity can raise the heat index even on a cloudy day.', here: 'Plan heavy work before 10 AM or after 3 PM on sunny days.' },
  'hi rh': { sign: 0, why: 'The heat index is calculated from both. Humid air makes heat feel stronger, but the hottest hours are often the least humid.', other: 'Rainy days are humid but cooler.', here: 'A humid day can be harder on people than the temperature shows.' },
  'hi vpd': { sign: 1, why: 'Both are calculated from temperature and humidity, and both rise when it is hot.', other: 'High humidity raises the heat index but lowers the air dryness.', here: 'On these days both people and plants need more water.' },
  'hi stemp': { sign: 1, why: 'Sunny, warm weather heats both the air and the soil.', other: 'Soil keeps its heat longer than the air, and shade changes it.', here: 'On hot days, protect both field staff and young plants.' },
  'rh solar': { sign: -1, why: 'Sunshine warms the air, and warm air has a lower relative humidity. Humid days also have more clouds.', other: 'Sea wind and rain at night can keep a sunny day humid.', here: 'Sunny days with low humidity dry leaves and grass. Watch for fire.' },
  'solar vpd': { sign: 1, why: 'Sunshine warms the air, and warm air pulls more water from leaves and soil.', other: 'Rain the night before can keep the air less dry.', here: 'Water new plantings early on sunny days.' },
  'solar stemp': { sign: 1, why: 'The ground takes in sunlight and warms up.', other: 'Plant cover, shade and wet soil keep the ground cooler.', here: 'Bare soil heats the most. Plant cover and mulch protect the roots.' },
  'solar vwc': { sign: -1, why: 'Sunshine dries the soil and helps plants pull water from it. Wet days also have less sun.', other: 'Recent rain matters more than the sun of one day.', here: 'After many sunny days, check if the soil is still wet enough for seedlings.' },
  'press solar': { sign: 1, why: 'High pressure usually brings clear skies, and low pressure brings clouds.', other: 'Local clouds near mountains can form at any pressure.', here: 'A falling pressure often means less sun and more rain soon.' },
  'solar wspd': { sign: 1, why: 'The sun heats land faster than the sea and the mountains, and this moves the air.', other: 'The monsoon and storms bring strong wind without sun.', here: 'Sunny and windy days spread fire faster. Be ready in grassland.' },
  'rh vpd': { sign: -1, why: 'Air dryness is calculated from humidity and temperature. Humid air pulls less water.', other: 'Temperature also changes it: warm air is drier at the same humidity.', here: 'Dry air stresses plants and dries grass. Humid air lets fungus grow.' },
  'rh vwc': { sign: 1, why: 'Rain raises both, and wet soil adds moisture to the air.', other: 'Soil stays wet for days after the air has become dry again.', here: 'When both are low, plants are stressed and the fire risk is higher.' },
  'rh stemp': { sign: -1, why: 'Humid days are often cloudy or rainy, so the ground gets less heat.', other: 'Soil changes slowly and may still hold the heat of the days before.', here: 'Cool, humid days are good for planting.' },
  'vpd vwc': { sign: -1, why: 'Dry air pulls water out of the soil and the plants.', other: 'Rain fills the soil again, whatever the air was like before.', here: 'Dry air and dry soil together mean plants need water.' },
  'stemp vpd': { sign: 1, why: 'Sunny, warm weather heats the soil and dries the air.', other: 'Shade and wet soil keep the ground cooler.', here: 'Water new plantings early and keep the soil covered.' },
  'press wspd': { sign: -1, why: 'Storms have low pressure and strong wind.', other: 'The northeast monsoon can bring strong wind with high pressure.', here: 'Low pressure with rising wind is a sign to follow the PAGASA bulletin.' },
  'stemp vwc': { sign: -1, why: 'Wet soil needs more heat to warm up, and water that evaporates cools it.', other: 'The season changes both. Shade also keeps soil cool.', here: 'Dry, hot soil is hard on young roots. Mulch helps.' },
};
const keyOf = (a: VarId, b: VarId) => [`${a} ${b}`, `${b} ${a}`].find((k) => k in REASONS);
export const reasonOf = (a: VarId, b: VarId): Reason | null => { const k = keyOf(a, b); return k ? REASONS[k] : null; };

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const spread = (a: number[], m: number) => a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1);
/** A difference or a slope in words: two digits that mean something, never "0.0". */
export function amount(v: number, u: Var): string {
  const a = Math.abs(v), dp = Math.max(u.dp, a > 0 && a < 10 ** -u.dp ? Math.min(4, Math.ceil(-Math.log10(a))) : u.dp);
  return `${a.toLocaleString('en-US', { maximumFractionDigits: dp })}${u.unit === '%' ? ' points' : ` ${u.unit}`}`;
}
export interface Pair { day: string; x: number; y: number }
interface Base { title: string; text: string; few: boolean; /** 1 or -1 when the direction is clear, 0 when it is not */ sign: 1 | -1 | 0 }
export type Result =
  | (Base & { kind: 'line'; pts: Pair[]; r: number; n: number; level: number; slope: number; base: number })
  | (Base & { kind: 'rain'; other: Var; wet: Pair[]; dry: Pair[]; wetMean: number; dryMean: number })
  | { kind: 'none'; text: string };
export const valueOf = (r: Daily, v: VarId, g: Gauge) => r[v === 'rain' ? g : v] as number | null;

/** Rain is judged as rainy days against dry days, because most days have none. Others get the usual straight line. */
export function compare(d: readonly Daily[], x: VarId, y: VarId, g: Gauge): Result {
  const rain = x === 'rain' || y === 'rain', a = rain ? 'rain' : x, b = rain ? (x === 'rain' ? y : x) : y, X = varOf(a), Y = varOf(b);
  const pts = d.flatMap((r) => { const p = valueOf(r, a, g), q = valueOf(r, b, g); return p == null || q == null ? [] : [{ day: r.day, x: p, y: q }]; });
  if (pts.length < 10) return { kind: 'none', text: `Only ${pts.length} ${pts.length === 1 ? 'day has' : 'days have'} both measurements. At least 10 days are needed. Choose a longer period.` };
  if (rain) {
    const wet = pts.filter((p) => p.x >= RAINY), dry = pts.filter((p) => p.x < RAINY);
    if (wet.length < 3 || dry.length < 3) return { kind: 'none', text: `This period has ${wet.length} rainy and ${dry.length} dry days. At least 3 of each are needed. Choose a longer period.` };
    const wetMean = mean(wet.map((p) => p.y)), dryMean = mean(dry.map((p) => p.y)), diff = wetMean - dryMean, few = wet.length < 10 || dry.length < 10;
    // Clear when it is larger than twice its standard error.
    const clear = diff !== 0 && Math.abs(diff) > 2 * Math.sqrt(spread(wet.map((p) => p.y), wetMean) / wet.length + spread(dry.map((p) => p.y), dryMean) / dry.length);
    return { kind: 'rain', other: Y, wet, dry, wetMean, dryMean, few, sign: !clear ? 0 : diff > 0 ? 1 : -1, title: clear ? `Rainy days ${(diff > 0 ? Y.wetUp : Y.wetDown).replace('#', amount(diff, Y))}` : 'No clear difference on rainy days',
      text: `${wet.length} rainy ${wet.length === 1 ? 'day' : 'days'} compared with ${dry.length} dry days.${clear ? '' : ` The averages differ by ${amount(diff, Y)}, which is within the normal change from day to day.`}` };
  }
  const c = pearson(pts.map((p) => p.x), pts.map((p) => p.y));
  if (!c) return { kind: 'none', text: 'One of the two did not change in this period, so they cannot be compared.' };
  const mx = mean(pts.map((p) => p.x)), my = mean(pts.map((p) => p.y)), slope = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / pts.reduce((s, p) => s + (p.x - mx) ** 2, 0), level = levelOf(c.r), sign = !level ? 0 as const : c.r > 0 ? 1 as const : -1 as const;
  const r = `r = ${c.r.toFixed(2)}, ${c.n} days.`;
  return { kind: 'line', pts, ...c, level, slope, base: my - slope * mx, sign, few: c.n < 30,
    title: level ? `${X.high} ${(sign > 0 ? Y.up : Y.down).replace('~', level === 1 ? 'sometimes' : 'usually')}` : 'No clear relationship',
    text: level ? `${LEVELS[level]} relationship, ${r} Each ${amount(X.step, X)} more ${X.name.toLowerCase()} came with about ${amount(slope * X.step, Y)} ${sign > 0 ? 'more' : 'less'} ${Y.name.toLowerCase()}.` : `${r} One can change without the other.` };
}
/** Why it happens, adjusted to what this period really shows. */
export function explain(x: VarId, y: VarId, r: Result): [string, string][] {
  const k = reasonOf(x, y);
  if (!k) return [['The reason', 'There is no well-known direct link between these two.'], ['What else can cause it', 'The season, the monsoon, storms or cloud cover can change both at the same time.'], ['What it means here', 'Do not write in a report that one causes the other.']];
  const odd = r.kind === 'none' || !k.sign || r.sign === k.sign ? '' : r.sign ? ' This period shows the opposite, so other causes were probably stronger.' : ' This is what usually happens, but it is not clear in this period.';
  return [['The reason', k.why + odd], ['What else can cause it', k.other], ['What it means here', k.here]];
}

/** Everything the AI may use, as text. Null when there is not enough data. */
export function compareFacts(d: readonly Daily[], x: VarId, y: VarId, g: Gauge): string | null {
  const r = compare(d, x, y, g);
  if (r.kind === 'none') return null;
  const by = new Map(d.map((q) => [q.day, q])), when = (day: string) => new Date(day).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }), n = (v: number, u: Var) => `${v.toLocaleString('en-US', { minimumFractionDigits: u.dp, maximumFractionDigits: u.dp })}${u.unit === '%' ? '%' : ` ${u.unit}`}`;
  const avg = (days: string[], v: Var) => { const a = days.flatMap((q) => { const z = valueOf(by.get(q)!, v.id, g); return z == null ? [] : [z]; }); return a.length ? n(mean(a), v) : null; };
  const out = [`Period: ${when(d[0].day)} to ${when(d.at(-1)!.day)}`, `Finding: ${r.title}. ${r.text}${r.few ? ' Few days, so this is uncertain.' : ''}`];
  const groups: [string, string[]][] = [], used = r.kind === 'rain' ? ['rain', r.other.id] : [x, y];
  if (r.kind === 'rain') {
    const Y = r.other, far = [...r.wet].sort((a, b) => (r.wetMean < r.dryMean ? b.y - a.y : a.y - b.y))[0], top = [...r.wet].sort((a, b) => b.x - a.x)[0];
    groups.push(['Rainy days', r.wet.map((p) => p.day)], ['Dry days', r.dry.map((p) => p.day)]);
    out.push(`Average ${Y.name.toLowerCase()}: rainy days ${n(r.wetMean, Y)}, dry days ${n(r.dryMean, Y)}`, `Wettest day: ${when(top.day)}, ${n(top.x, varOf('rain'))} of rain, ${Y.name.toLowerCase()} ${n(top.y, Y)}`, `Rainy day least like the others: ${when(far.day)}, ${n(far.x, varOf('rain'))} of rain, ${Y.name.toLowerCase()} ${n(far.y, Y)}`);
  } else {
    const X = varOf(x), Y = varOf(y), up = [...r.pts].sort((a, b) => a.x - b.x), k = Math.floor(up.length / 3), low = up.slice(0, k), high = up.slice(-k), off = (p: Pair) => p.y - r.base - r.slope * p.x;
    groups.push([`The ${k} days with the highest ${X.name.toLowerCase()}`, high.map((p) => p.day)], [`The ${k} days with the lowest ${X.name.toLowerCase()}`, low.map((p) => p.day)]);
    out.push(`Average ${Y.name.toLowerCase()}: ${n(mean(high.map((p) => p.y)), Y)} on the ${k} days with the highest ${X.name.toLowerCase()}, ${n(mean(low.map((p) => p.y)), Y)} on the ${k} days with the lowest`);
    for (const p of [...r.pts].sort((a, b) => Math.abs(off(b)) - Math.abs(off(a))).slice(0, 2)) { const w = valueOf(by.get(p.day)!, 'rain', g); out.push(`Unusual day: ${when(p.day)}, ${X.name.toLowerCase()} ${n(p.x, X)}, ${Y.name.toLowerCase()} ${n(p.y, Y)}, ${off(p) > 0 ? 'higher' : 'lower'} than the usual pattern${w == null || used.includes('rain') ? '' : `, rain ${n(w, varOf('rain'))}`}`); }
  }
  // Other measurements of the same days, which may explain the difference.
  for (const [name, days] of groups) { const o = (['solar', 'rh', 'wspd', 'temp'] as VarId[]).filter((v) => !used.includes(v)).slice(0, 3).flatMap((v) => { const a = avg(days, varOf(v)); return a ? [`${varOf(v).name.toLowerCase()} ${a}`] : []; }); if (o.length) out.push(`${name} also had on average: ${o.join(', ')}`); }
  return `DATA\n${out.join('\n')}\n\nKNOWN REASONS\n${explain(x, y, r).map(([h, t]) => `${h}: ${t}`).join('\n')}`;
}

const RANGE: Record<VarId, RangeId> = { rain: 'rain', temp: 'temp', hi: 'hi', solar: 'sun', rh: 'rh', vpd: 'vpd', wspd: 'wind', press: 'press', vwc: 'soil', stemp: 'stemp', sat_ec: 'ec' };
/** What one 15-minute value of a week means: its range, what people notice, and how it differs from the same hour of the other days. `usual` is the normal pressure of the station. */
export function momentOf(id: VarId, a: readonly (number | null)[], i: number, usual: number | null): { name: string; say: string } {
  const u = varOf(id), m = MEASURES.find((x) => x.id === RANGE[id])!, v = a[i] ?? null, slot = i % 96, unit = u.unit === '%' ? ' points' : ` ${u.unit}`;
  if (v == null) return { name: 'No data', say: 'The station has no reading at this time.' };
  if (id === 'rain') {
    // The ranges of rain are for one hour, so look at the hour that ends here.
    const h = a.slice(Math.max(0, i - 3), i + 1).reduce<number>((n, x) => n + (x ?? 0), 0), c = classOf(m, Math.round(h * 10) / 10);
    return c < 0 ? { name: 'No rain', say: 'No rain in the hour up to this time.' } : { name: m.classes[c][1], say: `${h.toFixed(1)} mm in the hour up to this time. ${m.classes[c][3]}` };
  }
  const same = a.filter((x, k): x is number => k % 96 === slot && k !== i && x != null), mean = same.reduce((n, x) => n + x, 0) / same.length, by = +(v - mean).toFixed(u.dp);
  const vs = same.length < 3 || (id === 'solar' && mean < 5 && v < 5) ? '' : by ? `${Math.abs(by).toLocaleString('en-US')}${unit} ${by > 0 ? 'higher' : 'lower'} than the average of the other days at this time.` : 'The same as the average of the other days at this time.', out = (name: string, t: string) => ({ name, say: [t, vs].filter(Boolean).join(' ') });
  if (id === 'solar' && v < 5) return slot < 26 || slot >= 70 ? { name: 'Night', say: 'No sunlight at this time of the day.' } : out('No sunlight', 'This is not usual in the daytime. Check the sensor.');
  const c = id === 'press' ? (usual == null ? -1 : classOf(m, Math.round((usual - v) * 10) / 10)) : classOf(m, +v.toFixed(u.dp));
  if (c < 0) return out('', '');
  // Early and late the sun is low, so weak sunlight only means clouds when the other days had much more.
  return out(m.classes[c][1], id === 'solar' && c < 2 && (slot < 36 || slot >= 60) && !(same.length >= 3 && v < mean * 0.7) ? 'The sun is low at this time of the day.' : m.classes[c][3]);
}
