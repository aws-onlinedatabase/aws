import type { Daily, Gauge } from './analysis.ts';
import { compare, explain, type VarId } from './compare.ts';

/** The parts of the report that an AI may draft, with what to write. */
export const AI_PARTS: Record<string, string> = {
  trends: 'Write the overview at the start of the trend analysis: how the weather of the period developed from month to month, and the few results that matter most. Every graph already has its own text with the averages and dates, so do not go through all measurements. Two short paragraphs.',
  correlation: 'Write the text about how the measurements move together. For each pair, say how strong it is and in which direction, in words and with r. End by saying that moving together does not prove a cause. Two or three short paragraphs.',
  explanation: 'Explain the trends. Use the season, the events and the known reasons. When an event happened on the same days as an extreme value, say that it happened on the same days, not that it was the cause. Two or three short paragraphs.',
  equipment: 'Write about the quality of the data and the condition of the equipment: how complete the data are, what failed, and how this affects the results. One or two short paragraphs.',
  conclusion: 'Write the summary and the major findings of the period. Start with the main results, then give the three or four most important findings. Two short paragraphs.',
  recommendations: 'Write three to six recommendations that follow from the results, for the managers of the protected area, nearby communities, farmers and the equipment. Each on its own line, starting with the topic and a colon, for example "Farming: ...".',
};
export const STYLES = { formal: ['Formal report', 'Formal English for a government technical report, third person, past tense.'], plain: ['Plain and clear', 'Clear, simple English that a barangay official can follow, third person, past tense.'], short: ['Short', 'Formal English, but only the main points: half the usual length.'] } as const;
export type Style = keyof typeof STYLES;

const KIND: [RegExp, string][] = [[/typhoon|bagyo|super ?typhoon/i, 'typhoon'], [/tropical|storm|depression|\bLPA\b|low pressure/i, 'storm'], [/flood|baha/i, 'flood'], [/landslide|slide|erosion/i, 'landslide'], [/fire|burn|kaingin|sunog/i, 'fire'], [/drought|dry spell|el ni/i, 'drought'], [/earthquake|lindol|quake/i, 'earthquake'], [/monsoon|habagat|amihan/i, 'monsoon rain'], [/heat/i, 'heat'], [/logging|cutting|timber/i, 'tree cutting'], [/plant|refor|seedling/i, 'tree planting'], [/patrol|LAWIN/i, 'patrol'], [/clean/i, 'clean-up'], [/training|seminar|workshop|lecture|orientation/i, 'training'], [/survey|monitoring|assessment|inventory/i, 'survey']];
/** The type of an event, without its name. */
export const kindOf = (name: string, kind: string) => KIND.find(([r]) => r.test(name))?.[1] ?? (kind === 'program' ? 'program or activity' : 'disaster');
/** The usual weather of the western side of Luzon, where the four protected areas are. */
const SEASONS: [months: number[], text: string][] = [
  [[11, 12, 1, 2], 'November to February: the cool part of the dry season. The northeast monsoon brings cooler and drier air, and little rain on the western side of Luzon.'],
  [[3, 4, 5], 'March to May: the hot part of the dry season, with strong sun and little rain until the first storms.'],
  [[6, 7, 8, 9, 10], 'June to October: the rainy season. The southwest monsoon and typhoons bring most of the rain of the year to the western side of Luzon.'],
];
export interface FactsInput { label: string; covered: string; from: string; to: string; texts: Record<string, string>; monthly: { head: string[]; rows: string[][] }; ranges: string[][]; events: { name: string; kind: string; date_from: string; date_to?: string | null }[]; daily: readonly Daily[]; gauge: Gauge; /** never sent: replaced by plain words */ hide: { station: (string | null | undefined)[]; area: (string | null | undefined)[]; other: (string | null | undefined)[] } }
const day = (d: string) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', dateStyle: 'long' });
/** Everything the AI may use for one part, as text: results, months, types of events, seasons and checked reasons. */
export function reportFacts(part: string, i: FactsInput): string {
  const swap = [...i.events.map((e) => [e.name, `a ${kindOf(e.name, e.kind)}`]), ...i.hide.area.map((n) => [n, 'the protected area']), ...i.hide.station.map((n) => [n, 'the']), ...i.hide.other.map((n) => [n, ''])].filter((x): x is [string, string] => !!x[0] && x[0].trim().length > 2).sort((a, b) => b[0].length - a[0].length);
  const plain = (t: string) => swap.reduce((s, [a, b]) => s.replaceAll(a, b), t).replace(/\bthe the\b/gi, 'the').replace(/ {2,}/g, ' ');
  const out = [`Period: ${i.label}. Days with data: ${i.covered}`], add = (h: string, t: string | false | undefined) => { if (t) out.push(`\n${h}\n${t}`); };
  add('RESULTS', i.texts.results);
  if (part !== 'trends') add('DATA QUALITY', i.texts.equipment);
  if (['correlation', 'explanation', 'conclusion'].includes(part)) add('HOW MEASUREMENTS MOVE TOGETHER', i.texts.correlation);
  if (part === 'recommendations' || part === 'conclusion') { add('DAYS IN EACH RANGE', i.ranges.reduce<{ m: string; o: string[] }>((a, [m, r, n]) => { a.m = m || a.m; a.o.push(`${a.m}, ${r}: ${n} days`); return a; }, { m: '', o: [] }).o.join('\n')); }
  if (part === 'recommendations') add('STANDARD RECOMMENDATIONS', i.texts.recommendations);
  if (i.monthly.rows.length > 1 && part !== 'equipment') add('BY MONTH', i.monthly.rows.map((r) => r.map((v, k) => (k ? `${i.monthly.head[k]} ${v}` : v)).join(', ')).join('\n'));
  add('EVENTS IN THE PERIOD', i.events.length ? i.events.map((e) => `${kindOf(e.name, e.kind)}, ${day(e.date_from)}${e.date_to && e.date_to !== e.date_from ? ` to ${day(e.date_to)}` : ''}`).join('\n') : 'None recorded');
  if (['explanation', 'conclusion', 'trends'].includes(part)) {
    const months = new Set<number>(); for (let d = i.from.slice(0, 7); d <= i.to.slice(0, 7);) { const [y, m] = d.split('-').map(Number); months.add(m); d = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; }
    add('SEASON', SEASONS.filter(([m]) => m.some((x) => months.has(x))).map(([, t]) => t).join('\n'));
  }
  if (part === 'explanation' || part === 'correlation') add('KNOWN REASONS', ([['solar', 'temp'], ['rain', 'temp'], ['rain', 'rh'], ['press', 'rain'], ['rain', 'vwc'], ['rh', 'temp']] as [VarId, VarId][]).flatMap(([x, y]) => { const r = compare(i.daily, x, y, i.gauge); return r.kind !== 'none' && r.sign ? [`${r.title}. ${explain(x, y, r)[0][1]}`] : []; }).join('\n'));
  return plain(`DATA\n${out.join('\n')}`).replace(/\[TO FILL IN\]/g, '').slice(0, 14000);
}
