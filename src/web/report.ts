import { dropBadSolar, gaugeName } from '../shared/analysis.ts';
import type { Draft } from '../shared/ai.ts';
import { longDay, type Row } from './api.ts';
import { pairs, scatterOption, trendOption, trendSpecs, type Make } from './charts.tsx';
import type { Content, Input } from './content.ts';
import type { RecordKind } from './ui.tsx';

/** One description of the report. The preview and the Word file are both drawn from these blocks. */
export type Block =
  | { k: 'h1' | 'h2' | 'cap' | 'p'; t: string } | { k: 'center'; t: string; bold?: boolean; pt: number }
  | { k: 'table'; head: string[]; rows: string[][]; w: number[]; pt?: number }
  | { k: 'chart'; make: Make; title: string; w: number; h: number } | { k: 'image'; url: string; w: number; h: number; title: string };
export interface Item { id: string; label: string; edit?: 'text' | 'map' | RecordKind; ok: boolean; status: string; blocks: Block[] }
export interface Part { id: string; title: string; items: Item[] }
export const FILL = '[TO FILL IN]';
/** Kept from one report to the next, as the prescribed format asks for permanent sections. */
export const PERMANENT = ['introduction', 'profile', 'map'];

export function cover(i: Input, c: Content): Block[] {
  return [
    { k: 'center', t: 'Department of Environment and Natural Resources', bold: true, pt: 13 }, { k: 'center', t: i.station.office || FILL, pt: 11 }, { k: 'center', t: ' ', pt: 11 },
    { k: 'center', t: `${/_/.test(i.period) ? '' : /Q/.test(i.period) ? 'QUARTERLY ' : 'ANNUAL '}REPORT ON DATA GENERATED FROM THE SCIENCE-BASED REAL-TIME MONITORING INSTRUMENTS`, bold: true, pt: 13 },
    { k: 'center', t: i.station.protected_area || i.station.name, bold: true, pt: 12 }, { k: 'center', t: c.label, pt: 12 },
  ];
}
export function parts(i: Input, c: Content, saved: Record<string, string>, include: Set<string>, drafts: Draft[] = []): Part[] {
  const s = i.station, text = (k: string) => saved[k] ?? c.texts[k] ?? '';
  const dates = (e: Row) => longDay(e.date_from) + (e.date_to && e.date_to !== e.date_from ? ` – ${longDay(e.date_to)}` : '');
  const blank = (n: number) => [0, 1, 2].map(() => Array(n).fill(''));
  const T = (id: string, label: string, title: string | null, after: Block[] = []): Item => {
    const t = text(id), todo = t.includes(FILL), a = drafts.find((x) => x.section === id);
    return { id, label, edit: 'text', ok: !todo, status: a && !a.approved_at ? 'AI draft, not approved yet' : todo ? 'To fill in' : a && saved[id] ? `AI text, approved by ${a.approved_by}` : saved[id] ? 'Edited' : 'Drafted from data', blocks: [...(title ? [{ k: 'h2', t: title } as Block] : []), { k: 'p', t }, ...after] };
  };
  let fig = 0;
  const trend = (on: string, d: typeof i.daily, note: string): Block[] => trendSpecs.flatMap((sp) => { if (include.has(on)) fig++; return [{ k: 'chart', make: (t) => trendOption(sp, d, t, 14, true), title: sp.title, w: 900, h: 360 }, { k: 'cap', t: `Figure ${fig}. ${sp.title} (${sp.unit}), ${note}` }] as Block[]; });
  const rows = (n: number, one = 'row') => (n ? `${n} ${one}${n > 1 ? 's' : ''}` : 'None recorded');
  const dis = i.events.filter((e) => e.kind === 'disaster'), pro = i.events.filter((e) => e.kind === 'program');
  const map = saved.map ? (JSON.parse(saved.map) as { url: string; w: number; h: number }) : null;
  const place = [s.location || FILL, s.lat != null && s.lon != null ? `${s.lat}, ${s.lon}` : FILL].join('\n');
  const valid = dropBadSolar(i.daily);

  return [
    { id: 'I', title: '1. Introduction', items: [
      T('introduction', 'Background, location and area', null),
      { id: 'instruments', label: 'Monitoring instruments', edit: 'instruments', ok: i.instruments.length > 0 && !(place.includes(FILL) && i.instruments.some((x) => !x.location)), status: place.includes(FILL) ? 'Location missing' : rows(i.instruments.length), blocks: [{ k: 'h2', t: 'Monitoring instruments installed within the Protected Area' }, { k: 'table', w: [21, 29, 22, 13, 15], head: ['Instrument', 'Purpose', 'Location (Coordinates, Brgy. Town/City)', 'Date Installed', 'Status'], rows: i.instruments.length ? i.instruments.map((x) => [x.name, x.purpose ?? '', x.location || place, x.installed_on ? longDay(x.installed_on) : FILL, x.status ?? '']) : blank(5) }] },
      { id: 'map', label: 'Location map', edit: 'map', ok: !!map, status: map ? 'Image added' : 'No image', blocks: [{ k: 'h2', t: 'Map of the installed instruments' }, map ? { k: 'image', ...map, title: 'Location map' } : { k: 'p', t: `${FILL} Insert the map that shows where the instruments are installed.` }] },
    ] },
    { id: 'II', title: '2. Data Analysis', items: [
      { id: 'summary', label: 'Summary of data collected', ok: true, status: `${c.summary.length} parameters`, blocks: [{ k: 'h2', t: 'Summary of the data collected for the period' }, { k: 'table', w: [20, 15, 19, 17, 15, 14], head: ['Parameter', 'Number of Instruments Installed', 'Period Covered', 'Average', 'Maximum', 'Minimum'], rows: c.summary }, { k: 'cap', t: 'Precipitation is given as daily totals. Solar maximum, temperature extremes, gust, and minimum humidity and pressure are single readings; the other extremes are daily means.' }] },
      ...(c.ranges.length ? [{ id: 'ranges', label: 'Days in each range', ok: true, status: 'From data', blocks: [{ k: 'h2', t: 'Days in each range and what they mean' }, { k: 'table', pt: 9, w: [15, 19, 7, 19, 21, 19], head: ['Measurement', 'Range', 'Days', 'Community', 'Protected Area', 'Farms'], rows: c.ranges },
        { k: 'cap', t: `Only ranges that occurred are listed.${c.ranges.some((r) => r[0].startsWith('Rain')) ? ` Rain is from the ${gaugeName(c.gauge)}.` : ''}${c.usual != null ? ` Pressure is compared with the normal of this station, ${c.usual.toFixed(1)} hPa.` : ''}` },
        { k: 'table', pt: 9, w: [16, 20, 64], head: ['Measurement', 'Basis for Ranges', 'Details'], rows: c.basis }, { k: 'cap', t: 'Basis for the ranges' }] } as Item] : []),
      T('trends', 'Trend analysis', 'Trend analysis', trend('II', dropBadSolar(i.all), 'from the start of recording to the end of the period')),
      { id: 'comparison', label: 'Comparison with other stations', ok: !!c.comparison || !!saved.comparison, edit: 'text', status: c.comparison ? rows(c.comparison.rows.length, 'station') : saved.comparison ? 'Edited' : 'To fill in', blocks: [{ k: 'h2', t: 'Comparison with similar instruments' }, ...(c.comparison ? [{ k: 'table', w: [20, 11, 12, 21, 10, 13, 13], ...c.comparison } as Block] : []), ...(saved.comparison || !c.comparison ? [{ k: 'p', t: saved.comparison ?? c.texts.comparison } as Block] : [])] },
      T('correlation', 'Correlation of parameters', 'Correlation of parameters', pairs(c.gauge).flatMap((p): Block[] => { if (include.has('II')) fig++; return [{ k: 'chart', make: (t) => scatterOption(p, valid, t, 14, true), title: p.title, w: 900, h: 420 }, { k: 'cap', t: `Figure ${fig}. ${p.title}, daily values, ${c.label}` }]; })),
      T('explanation', 'Explanation of trends', 'Explanation of the observed trends'),
      T('equipment', 'Data quality and equipment', 'Data quality and equipment condition'),
      { id: 'disasters', label: 'Key events: disasters', edit: 'disasters', ok: true, status: rows(dis.length), blocks: [{ k: 'h2', t: 'Key events in the Protected Area' }, { k: 'table', w: [16, 23, 14, 21, 13, 13], head: ['Event: Natural and Human-induced Disaster', 'Description', 'Date', 'Location (long/lat., barangay, town/city/province)', 'Number of individuals affected', 'Estimated Cost of Damages'], rows: dis.length ? dis.map((e) => [e.name, e.description ?? '', dates(e), e.location ?? '', e.affected ?? '', e.cost ?? '']) : blank(6) }] },
      { id: 'programs', label: 'Key events: programs', edit: 'programs', ok: true, status: rows(pro.length), blocks: [{ k: 'table', w: [16, 22, 13, 21, 17, 11], head: ['Event: Program, Activity, Project', 'Description', 'Date', 'Location (long/lat., barangay, town/city/province)', 'Organizer (Individuals), Group, Organization, NGA, NGO', 'Status'], rows: pro.length ? pro.map((e) => [e.name, e.description ?? '', dates(e), e.location ?? '', e.organizer ?? '', e.status ?? '']) : blank(6) }] },
    ] },
    { id: 'III', title: '3. Summary and Conclusion', items: [T('conclusion', 'Summary and major findings', null)] },
    { id: 'IV', title: '4. Recommendations', items: [T('recommendations', 'Recommendations', null)] },
    { id: 'V', title: '5. Annexes', items: [
      T('profile', 'A. Protected Area profile', 'Annex A. Profile of the Protected Area'),
      { id: 'tabulated', label: 'B. Tabulated data', ok: true, status: `${i.daily.length} days`, blocks: [{ k: 'h2', t: 'Annex B. Tabulated summary of the data' }, { k: 'table', pt: 8, w: [16, 8, 8, 8, 9, 9, 7, 10, 8, 9, 8], ...c.monthlyTable }, { k: 'cap', t: 'Monthly summary' }, { k: 'table', pt: 7, w: [13, 8, 8, 8, 9, 9, 7, 11, 8, 10, 9], ...c.dailyTable }, { k: 'cap', t: 'Daily summary' }] },
      { id: 'graphs', label: 'C. Graphs', ok: true, status: `${trendSpecs.length} graphs`, blocks: [{ k: 'h2', t: 'Annex C. Graphs of the recorded data' }, ...trend('V', valid, c.label)] },
      T('applications', 'D. Instruments and uses', 'Annex D. Instruments, purposes and potential applications'),
      { id: 'requests', label: 'E. Log of data requests', edit: 'requests', ok: true, status: rows(i.requests.length), blocks: [{ k: 'h2', t: 'Annex E. Log of data requests' }, { k: 'table', w: [15, 30, 30, 25], head: ['Date of request', 'Requesting agency/office/person', 'Data requested', 'Use of data'], rows: i.requests.length ? i.requests.map((r) => [longDay(r.date), r.requester, r.data ?? '', r.purpose ?? '']) : [['', 'No data request recorded for the period.', '', '']] }] },
    ] },
  ];
}
