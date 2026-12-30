import { daysBetween, dropBadSolar, solarFaults, describeR, gaugeFaults, gaugeName, monthly, periodRange, pickGauge, stat, total, windMean, type Daily, type Gauge, type Stat } from '../shared/analysis.ts';
import { ecBand, heatBand, rhBand, solarBand, tempBand, vwcBand, windBand } from '../shared/classify.ts';
import { corr, pairs } from './charts.tsx';
import { longDay, type Row } from './api.ts';

export interface Input { station: Row; period: string; daily: Daily[]; all: Daily[]; instruments: Row[]; events: Row[]; requests: Row[]; others: { name: string; daily: Daily[] }[] }
const f = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const md = (d: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(Date.parse(d));

export interface Content {
  label: string; covered: string; gauge: Gauge; summary: string[][]; monthlyTable: { head: string[]; rows: string[][] }; dailyTable: { head: string[]; rows: string[][] };
  comparison: { head: string[]; rows: string[][] } | null; texts: Record<string, string>;
}
export function build(i: Input): Content {
  const { station: s } = i, d = dropBadSolar(i.daily), sunBad = solarFaults(i.daily), { from, to, label } = periodRange(i.period);
  const covered = d.length ? `${longDay(d[0].day)} – ${longDay(d.at(-1)!.day)}` : 'No data';
  const g = pickGauge(d), faults = gaugeFaults(d), wind = windMean(d);
  const T = stat(d, 'temp', 'tmax', 'tmin'), P = stat(d, 'press', 'press', 'pmin'), RH = stat(d, 'rh', 'rh', 'rhmin'), S = stat(d, 'solar', 'smax'), W = stat(d, 'wspd', 'gust', 'wspd', 'wn'), V = stat(d, 'vwc'), E = stat(d, 'sat_ec'), H = stat(d, 'hi');
  const A = stat(d, 'rain_atmos', 'rain_atmos', 'rain_atmos', 'day'), C = stat(d, 'rain_ecrn', 'rain_ecrn', 'rain_ecrn', 'day'), R = g === 'rain_atmos' ? A : C;
  const line = (name: string, x: Stat | null, dec = 1, note = '') => [name, '1', covered, x ? f(x.avg, dec) : '–', x ? `${f(x.max, dec)} (${md(x.maxDay)})${note}` : '–', x ? `${f(x.min, dec)} (${md(x.minDay)})` : '–'];
  const rainLine = (name: string, k: Gauge, x: Stat | null) => { const l = line(name, x); if (x) { l[3] = `${f(x.avg)} per day; total ${f(total(d, k))}`; if (x.min === 0) l[5] = '0.0 (dry days)'; } return l; };
  const summary = [
    line('Air Temperature (°C)', T), rainLine('Precipitation, ATMOS 41 G2 (mm)', 'rain_atmos', A), rainLine('Precipitation, ECRN-100 (mm)', 'rain_ecrn', C),
    (() => { const l = line('Wind Speed (km/h) / Direction', W, 1, ' gust'); if (wind) l[3] += ` / from ${wind.point} (${f(wind.deg, 0)}°)`; if (W) l[5] = `${f(W.min)} lowest daily mean (${md(W.minDay)})`; return l; })(),
    line('Atmospheric Pressure (hPa)', P), line('Relative Humidity (%)', RH), (() => { const l = line('Solar Radiation (W/m²)', S, 0); if (S) l[5] = '0 (night)'; if (sunBad.length) l[3] += ` (${d.length - sunBad.length} valid days)`; return l; })(), line('Soil Moisture (%)', V), line('Electrical Conductivity, soil saturation extract (mS/cm)', E, 3),
  ];
  // Sensors without a stored daily extreme use daily means; say so once under the table.
  const months = monthly(d);
  const monthName = (m: string) => new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(Date.parse(m + '-01'));
  const mRow = (m: { month: string; rows: Daily[] }) => { const q = m.rows, t = stat(q, 'temp', 'tmax', 'tmin'); return [monthName(m.month), f(t?.avg), f(t?.max), f(t?.min), f(total(q, 'rain_atmos')), f(total(q, 'rain_ecrn')), f(stat(q, 'rh')?.avg), f(stat(q, 'press')?.avg), f(stat(q, 'solar')?.avg, 0), f(stat(q, 'wspd', 'gust', 'wspd', 'wn')?.max), f(stat(q, 'vwc')?.avg)]; };
  const head = ['', 'Mean temp °C', 'Max °C', 'Min °C', 'Rain ATMOS mm', 'Rain ECRN mm', 'RH %', 'Pressure hPa', 'Solar W/m²', 'Max gust km/h', 'Soil moist. %'];
  const monthlyTable = { head: ['Month', ...head.slice(1)], rows: months.map(mRow) };
  const dailyTable = { head: ['Date', ...head.slice(1)], rows: d.map((r) => [r.day, f(r.temp), f(r.tmax), f(r.tmin), f(r.rain_atmos), f(r.rain_ecrn), f(r.rh), f(r.press), f(r.solar, 0), f(r.gust), f(r.vwc)]) };

  const others = i.others.filter((o) => o.daily.length);
  const comparison = others.length ? { head: ['Station', 'Days with data', 'Mean temp °C', 'Rain mm (gauge used)', 'RH %', 'Pressure hPa', 'Max gust km/h'], rows: [{ name: s.name, daily: d }, ...others].map((o) => { const k = pickGauge(o.daily); return [o.name, String(o.daily.length), f(stat(o.daily, 'temp')?.avg), `${f(total(o.daily, k))} (${gaugeName(k)})`, f(stat(o.daily, 'rh')?.avg), f(stat(o.daily, 'press')?.avg), f(stat(o.daily, 'wspd', 'gust', 'wspd', 'wn')?.max)]; }) } : null;

  const got = d.reduce((a, r) => a + r.n, 0), want = daysBetween(from, to) * 96, windLost = d.reduce((a, r) => a + Math.max(0, r.n - r.wn), 0);
  const inPeriod = i.events.filter((e) => e.kind === 'disaster');
  const eventNote = (day: string) => { const e = inPeriod.find((x) => x.date_from <= day && (x.date_to || x.date_from) >= day); return e ? ` This falls within ${e.name}, listed under key events.` : ''; };
  const wet = d.filter((r) => (r[g] ?? 0) >= 1).length;
  const missing = '[TO FILL IN]';

  const texts: Record<string, string> = {};
  texts.introduction = s.background || `The ${s.name} Automated Weather Station is located at ${s.location || missing}${s.protected_area ? ` within ${s.protected_area}` : `, ${missing} (name of Protected Area)`}. It was installed on ${s.installed_on ? longDay(s.installed_on) : missing}. It records air temperature, rainfall, wind, atmospheric pressure, relative humidity, solar radiation, soil moisture and electrical conductivity every 15 minutes. Area of the Protected Area: ${missing} hectares.`;
  if (d.length && T && P && RH && S && W && V && R) {
    const mt = months.map((m) => `${monthName(m.month).split(' ')[0]} ${f(stat(m.rows, 'temp')?.avg)} °C`).join(', ');
    const mr = months.map((m) => `${monthName(m.month).split(' ')[0]} ${f(total(m.rows, g))} mm`).join(', ');
    texts.trends = [
      `Air temperature averaged ${f(T.avg)} °C (${tempBand(T.avg).toLowerCase()}), with a maximum of ${f(T.max)} °C on ${longDay(T.maxDay)} and a minimum of ${f(T.min)} °C on ${longDay(T.minDay)}. Monthly means: ${mt}.`,
      `Rainfall totalled ${f(total(d, g))} mm on the ${gaugeName(g)}, with ${wet} days of 1 mm or more. The wettest day was ${longDay(R.maxDay)} with ${f(R.max)} mm.${eventNote(R.maxDay)} Monthly totals: ${mr}.`,
      `Mean wind speed was ${f(W.avg)} km/h (${windBand(W.avg).toLowerCase()})${wind ? `, mainly from the ${wind.point}` : ''}. The strongest gust was ${f(W.max)} km/h on ${longDay(W.maxDay)}.${eventNote(W.maxDay)}`,
      `Station pressure averaged ${f(P.avg)} hPa. The lowest reading was ${f(P.min)} hPa on ${longDay(P.minDay)}.${eventNote(P.minDay)} This is pressure at station elevation and is not reduced to sea level.`,
      `Relative humidity averaged ${f(RH.avg)}% (${rhBand(RH.avg).toLowerCase()}), with a minimum of ${f(RH.min)}%. Solar radiation averaged ${f(S.avg, 0)} W/m² over day and night (${solarBand(S.max).toLowerCase()} at the peak of ${f(S.max, 0)} W/m²).`,
      `Soil moisture averaged ${f(V.avg)}% (${vwcBand(V.avg).toLowerCase()}), from ${f(V.min)}% to ${f(V.max)}% on a daily basis.${E ? ` Soil electrical conductivity averaged ${f(E.avg, 3)} mS/cm (${ecBand(E.avg).toLowerCase()}).` : ''}`,
      H ? `The highest heat index was ${f(H.max)} °C on ${longDay(H.maxDay)} (${heatBand(H.max).toLowerCase()} under the PAGASA classification). ${d.filter((r) => (r.hi ?? 0) >= 42).length} days reached the danger level of 42 °C.` : '',
    ].filter(Boolean).join('\n');
    texts.correlation = pairs(g).map((p) => { const c = corr(p, d); return c ? `${p.title}: ${describeR(c.r)} (r = ${c.r.toFixed(2)}, ${c.n} days).` : `${p.title}: not enough data.`; }).join('\n') + '\nThe values are based on daily figures. A correlation shows that two measurements move together; it does not prove that one causes the other.';
    texts.explanation = `${missing} Relate the trends above to natural and human activities observed during the period, for example typhoons, the monsoon, fires, land clearing or planting. Days to explain: wettest day ${longDay(R.maxDay)}, lowest pressure ${longDay(P.minDay)}, strongest gust ${longDay(W.maxDay)}, hottest day ${longDay(T.maxDay)}.`;
    texts.equipment = [
      `The logger recorded ${got.toLocaleString('en-US')} of ${want.toLocaleString('en-US')} expected 15-minute intervals (${f((got / want) * 100)}%).`,
      faults.length ? `The two rain gauges disagreed by more than half on ${faults.length} day(s) with at least 10 mm of rain: ${faults.map((x) => `${longDay(x.day)} (ATMOS 41 G2 ${f(x.atmos)} mm, ECRN-100 ${f(x.ecrn)} mm)`).join('; ')}. This pattern usually means a clogged funnel. The report uses the ${gaugeName(g)} because it under-read on fewer days.` : 'The two rain gauges agreed on all days with at least 10 mm of rain.',
      sunBad.length ? `The solar radiation sensor failed on ${sunBad.length} day(s) between ${longDay(sunBad[0])} and ${longDay(sunBad.at(-1)!)}: it recorded no sunlight for an hour or more between 9 AM and 3 PM. These days are left out of the solar averages, graphs and correlations. Reference evapotranspiration from the station is also unreliable on these days.` : '',
      windLost ? `Wind data are missing for ${windLost} intervals (${f(windLost / 4)} hours).` : '',
      `Lowest battery level was ${f(Math.min(...d.map((r) => r.batt ?? Infinity)), 0)}%.${d.some((r) => r.signal !== null) ? ` Mean signal strength was ${f(stat(d, 'signal')?.avg, 0)}%.` : ''}`,
    ].filter(Boolean).join('\n');
    texts.conclusion = [
      `During the ${label}, the ${s.name} station recorded a mean air temperature of ${f(T.avg)} °C, ${f(total(d, g))} mm of rain and a maximum gust of ${f(W.max)} km/h.`,
      `Major findings: the wettest day (${longDay(R.maxDay)}) brought ${f((R.max / Math.max(total(d, g), 0.01)) * 100, 0)}% of the rain of the period; the lowest pressure was ${f(P.min)} hPa on ${longDay(P.minDay)}${H && H.max >= 42 ? `; the heat index reached the danger level, with a peak of ${f(H.max)} °C` : ''}${faults.length ? `; the ${gaugeName(faults.at(-1)!.low)} rain gauge needs inspection` : ''}${sunBad.length ? `; the solar radiation sensor failed on ${sunBad.length} days` : ''}.`,
    ].join('\n');
    texts.recommendations = [
      `Rainfall thresholds: use the PAGASA color-coded warning levels (7.5, 15 and 30 mm in one hour) with the live station data to warn patrols, visitors and nearby communities.`,
      `Farming: share the monthly rainfall and soil moisture figures with farmers and the Municipal Agriculture Office to guide planting and irrigation. Mean soil moisture was ${f(V.avg)}%.`,
      `Ecotourism: ${H && H.max >= 33 ? 'schedule outdoor activities away from midday on high heat index days, and ' : ''}suspend trail visits during orange and red rainfall warnings.`,
      faults.length ? `Maintenance: clean and test the ${gaugeName(faults.at(-1)!.low)}, then compare both gauges after the next rain.` : 'Maintenance: continue the regular cleaning of rain funnels, wind sensor and solar panel.',
      sunBad.length ? 'Solar sensor: clean the sensor on the ATMOS 41 G2 and compare its midday readings with a nearby station. If zeros continue, request service from the supplier.' : '',
    ].filter(Boolean).join('\n');
  }
  texts.profile = s.protected_area ? `${s.protected_area}\nLocation: ${s.location || missing}\n${missing} Legal basis, area in hectares, management zones, and key biodiversity.` : `${missing} Profile of the Protected Area: name, legal basis, area in hectares, location, management zones, and key biodiversity.`;
  texts.comparison = `${missing} Compare with similar instruments of other agencies, such as PAGASA, if available.`;
  texts.applications = [
    'ATMOS 41 G2: solar radiation, rainfall, lightning, wind, air temperature, humidity and pressure. Uses: storm and heat monitoring, visitor safety, fire-risk awareness and climate records.',
    'ECRN-100: rainfall. Uses: rainfall thresholds for floods and landslides, and a check on the ATMOS 41 G2 rain sensor.',
    'TEROS 12: soil moisture, soil temperature and electrical conductivity. Uses: timing of planting and reforestation, drought monitoring and watershed condition.',
    'ZL6 data logger: battery, signal and logger condition. Uses: equipment maintenance.',
  ].join('\n');
  return { label, covered, gauge: g, summary, monthlyTable, dailyTable, comparison, texts };
}
