import type { Daily, Gauge } from './analysis.ts';

/**
 * What each range of a measurement means, from the Range Value tables of the JPI workbook.
 * Changed from the workbook: rain is judged by the wettest hour, wind follows the PAGASA wind signals,
 * and pressure is compared with the normal of the station, because the workbook limits are for sea level.
 */
export type RangeId = 'rain' | 'temp' | 'hi' | 'rh' | 'wind' | 'press' | 'sun' | 'soil' | 'vpd' | 'stemp' | 'ec' | 'rainq' | 'ltg';
/** Below this limit, name, range in words, community, protected area, farms, suggested action */
export type Class = readonly [limit: number, name: string, range: string, community: string, area: string, farms: string, action: string];
export interface Measure { id: RangeId; name: string; icon: 'rain' | 'temp' | 'heat' | 'drop' | 'wind' | 'gauge' | 'sun' | 'soil' | 'leaf' | 'layers' | 'flask' | 'bolt'; unit: string; /** decimals, when not 1 */ dp?: number; graph: string; peak: string; basis: string; /** who set the limits of the ranges, in short and in full */ by: string; source: string; bars?: boolean; classes: readonly Class[] }
export const MEASURES: readonly Measure[] = [
  { id: 'rain', name: 'Rain', icon: 'rain', unit: 'mm', graph: 'Rain per day', peak: 'mm in one hour', basis: 'Based on the wettest hour of each day.', by: 'PAGASA', source: 'PAGASA hourly rainfall intensity scale, also used in its rainfall warnings.', bars: true, classes: [
    [2.5, 'Light rain', 'up to 2.5 mm in an hour', 'Common early morning drizzle. Little disruption.', 'Keeps the forest floor humid and supports undergrowth.', 'Good for germination and light irrigation.', 'No action needed.'],
    [7.5, 'Moderate rain', '2.5 to 7.5 mm in an hour', 'Typical monsoon rain. Slippery roads, minor flooding.', 'Recharges groundwater in the watershed.', 'Good for crop growth. Refills soil moisture.', 'Check trails and drainage during the next patrol.'],
    [15, 'Heavy rain', '7.5 to 15 mm in an hour', 'May flood low-lying barangays.', 'Can start soil erosion and sediment runoff into rivers.', 'Risk of waterlogging for rice and vegetables.', 'Inspect slopes, trails and creeks. Take dated photos for the report.'],
    [30, 'Intense rain', '15 to 30 mm in an hour', 'Flash floods possible.', 'May cause landslides and habitat damage on steep slopes.', 'Damages crops and delays planting.', 'Hold field work near slopes and rivers. Coordinate with the MDRRMO, then assess damage.'],
    [Infinity, 'Torrential rain', 'more than 30 mm in an hour', 'Severe flooding and damage to infrastructure.', 'Threatens biodiversity, rivers and reforestation areas.', 'Crop and livestock loss.', 'Suspend field work. Coordinate with the MDRRMO and record the event as a disaster.'],
  ] },
  { id: 'temp', name: 'Temperature', icon: 'temp', unit: '°C', graph: 'Highest temperature per day', peak: '°C', basis: 'Based on the highest temperature of each day.', by: 'Office workbook', source: 'PAGASA reports the highest and lowest temperature but does not classify them. The limits are from the office workbook, which cites WMO comfort zones and crop science.', classes: [
    [10, 'Very cold', 'below 10 °C', 'Highland chill.', 'Mossy forest conditions.', 'Poor germination for tropical crops.', 'Check on sensitive seedlings.'],
    [20, 'Cool', '10 to 20 °C', 'Comfortable upland weather.', 'Highland biodiversity.', 'Good for temperate crops.', 'No action needed.'],
    [28, 'Mild', '20 to 28 °C', 'Comfortable.', 'Balanced forest ecosystem.', 'Ideal for most crops.', 'No action needed.'],
    [34, 'Warm', '28 to 34 °C', 'Common in the lowlands.', 'Normal for tropical forest.', 'Slight heat stress.', 'No action needed.'],
    [38, 'Hot', '34 to 38 °C', 'Summer peak.', 'Canopy stress. Risk of invasive species.', 'Crop stress and reduced yield.', 'Water new plantings. Patrol grasslands for fire.'],
    [Infinity, 'Extremely hot', '38 °C or more', 'Dangerous.', 'Ecosystem stress and soil degradation.', 'Risk of crop failure.', 'Move field work to early morning. Raise the fire watch.'],
  ] },
  { id: 'hi', name: 'Heat index', icon: 'heat', unit: '°C', graph: 'Highest heat index per day', peak: '°C', basis: 'Based on the highest heat index of each day.', by: 'PAGASA', source: 'The heat index levels that PAGASA uses in its heat index reports.', classes: [
    [27, 'Not hazardous', 'below 27 °C', 'Comfortable.', 'Normal conditions.', 'Safe for farm work.', 'No action needed.'],
    [33, 'Caution', '27 to 32 °C', 'Fatigue is possible with long exposure.', 'Patrols may tire sooner.', 'Take breaks in the shade.', 'Bring enough water on patrol.'],
    [42, 'Extreme caution', '33 to 41 °C', 'Heat cramps and heat exhaustion are possible.', 'Limit long patrols at noon.', 'Avoid heavy work at noon.', 'Schedule field work before 10 AM or after 3 PM.'],
    [52, 'Danger', '42 to 51 °C', 'Heat cramps and exhaustion are likely. Heat stroke is possible.', 'Unsafe for long field work.', 'Unsafe for long field work.', 'Limit field work at noon. Advise visitors and communities.'],
    [Infinity, 'Extreme danger', '52 °C or more', 'Heat stroke is imminent.', 'Stop field work.', 'Stop field work.', 'Stop outdoor work and issue an advisory.'],
  ] },
  { id: 'rh', name: 'Humidity', icon: 'drop', unit: '%', graph: 'Mean humidity per day', peak: '%', basis: 'Based on the mean relative humidity of each day.', by: 'Office workbook', source: 'PAGASA reports humidity but does not classify it. The limits are from the office workbook, which cites WMO comfort ranges.', classes: [
    [31, 'Very dry', 'below 31%', 'Rare in the tropics.', 'Grassland fire risk.', 'Wilting and drought stress.', 'Raise the fire watch.'],
    [51, 'Dry', '31 to 50%', 'Comfortable.', 'Stable forest microclimate.', 'Less crop disease.', 'Watch for grass fires.'],
    [71, 'Moderate', '51 to 70%', 'Typical.', 'Balanced conditions.', 'Adequate for growth.', 'No action needed.'],
    [86, 'Humid', '71 to 85%', 'Sticky feeling.', 'Tropical rainforest conditions.', 'Some risk of fungus.', 'No action needed.'],
    [Infinity, 'Near saturation', '86% or more', 'Uncomfortable, damp air.', 'Good for moss, fungi and amphibians.', 'High risk of plant disease.', 'Check nursery seedlings for fungus.'],
  ] },
  { id: 'vpd', name: 'Air dryness', icon: 'leaf', unit: 'kPa', dp: 2, graph: 'Mean air dryness per day', peak: 'kPa', basis: 'Vapor pressure deficit: how strongly the air pulls water out of plants. Based on the mean of each day.', by: 'Office workbook', source: 'PAGASA does not report this measurement. The limits are from the office workbook, which cites FAO and IRRI crop physiology.', classes: [
    [0.4, 'Very low', 'below 0.4 kPa', 'Air is almost saturated and feels sticky.', 'Cloud forest conditions, good for moss.', 'Risk of fungus. Plants take up little water.', 'Check nursery seedlings for fungus.'],
    [0.8, 'Low', '0.4 to 0.8 kPa', 'Comfortable humidity.', 'Stable climate in shaded forest.', 'Good for seedlings.', 'No action needed.'],
    [1.2, 'Optimal', '0.8 to 1.2 kPa', 'Balanced air moisture.', 'Healthy ecosystem balance.', 'Best for plant growth.', 'No action needed.'],
    [1.6, 'Moderately high', '1.2 to 1.6 kPa', 'Feels dry.', 'Stress for streams and canopy gaps.', 'Plants lose much water.', 'Water new plantings.'],
    [Infinity, 'High', '1.6 kPa or more', 'Very dry air and heat stress.', 'Drought stress. Risk of invasive species.', 'Leaves close and yield drops.', 'Water new plantings. Raise the fire watch.'],
  ] },
  { id: 'wind', name: 'Wind', icon: 'wind', unit: 'km/h', graph: 'Strongest gust per day', peak: 'km/h', basis: 'Based on the strongest gust of each day.', by: 'PAGASA, from 39 km/h', source: 'PAGASA wind signal speeds. PAGASA sets them for sustained wind and this station compares its strongest gust, so a range here is not an issued wind signal. The limits below 39 km/h are from the office workbook.', bars: true, classes: [
    [20, 'Light', 'below 20 km/h', 'Cooling breeze.', 'Helps spread seeds and move air in the canopy.', 'Good for pollination and spraying.', 'No action needed.'],
    [39, 'Moderate', '20 to 38 km/h', 'Normal monsoon wind.', 'May stress young trees.', 'Tall crops like corn may lean.', 'Check stakes of new plantings.'],
    [62, 'Signal 1 strength', '39 to 61 km/h', 'Umbrellas are hard to use.', 'May damage young reforestation plots.', 'Breaks stems. Fruit may drop.', 'Inspect reforestation plots. Check the station for tilt.'],
    [89, 'Signal 2 strength', '62 to 88 km/h', 'Whole trees sway. Walking is difficult.', 'Broken canopy and lost wildlife shelter.', 'Uproots crops and damages greenhouses.', 'Close trails. Assess fallen trees and record the event as a disaster.'],
    [118, 'Signal 3 strength', '89 to 117 km/h', 'Damage to houses.', 'Severe impact on forest edges.', 'Major crop damage.', 'Suspend field work. Do a damage assessment after the storm.'],
    [Infinity, 'Signal 4 or 5 strength', '118 km/h or more', 'Severe destruction.', 'Uprooted trees and landslides.', 'Total crop loss.', 'Suspend field work. Do a full damage assessment with the MDRRMO.'],
  ] },
  { id: 'press', name: 'Pressure', icon: 'gauge', unit: 'hPa', graph: 'Lowest pressure per day', peak: 'hPa below normal', basis: 'Lowest pressure of each day, against the normal of this station.', by: 'Set for this system', source: 'PAGASA reports pressure but does not classify it. The workbook cites WMO standards at sea level (1,013 hPa), which do not fit a station on high ground. The limits here compare each day with the normal of the station.', classes: [
    [4, 'Normal', 'less than 4 hPa below normal', 'Usual weather.', 'Usual conditions.', 'Usual conditions.', 'No action needed.'],
    [8, 'Slightly low', '4 to 8 hPa below normal', 'Rain is more likely.', 'Normal in the monsoon season.', 'Soil moisture may refill.', 'Watch the PAGASA forecast.'],
    [15, 'Low', '8 to 15 hPa below normal', 'Unsettled weather. A storm may be in the region.', 'Prepare for strong rain and wind.', 'Harvest what is ready.', 'Check PAGASA bulletins daily. Secure equipment.'],
    [Infinity, 'Storm nearby', '15 hPa or more below normal', 'Typhoon conditions.', 'High risk of damage.', 'High risk of crop damage.', 'Suspend field work. Record the event as a disaster.'],
  ] },
  { id: 'sun', name: 'Sunlight', icon: 'sun', unit: 'W/m²', graph: 'Strongest sunlight per day', peak: 'W/m²', basis: 'Based on the strongest sunlight of each day. Days when the sensor failed are left out.', by: 'Office workbook', source: 'PAGASA measures sunlight but does not classify it. The limits are from the office workbook, which cites FAO and USDA crop science.', classes: [
    [200, 'Very low', 'below 200 W/m²', 'Overcast and gloomy.', 'Dark forest floor.', 'Slow crop growth.', 'If it repeats on clear days, clean the sensor.'],
    [500, 'Low', '200 to 500 W/m²', 'Cloudy.', 'Balanced light in the forest.', 'Enough for shade crops.', 'No action needed.'],
    [800, 'Moderate', '500 to 800 W/m²', 'Partly sunny.', 'Healthy regeneration.', 'Good for most crops.', 'No action needed.'],
    [1000, 'High', '800 to 1,000 W/m²', 'Bright tropical sun.', 'More evaporation in open areas.', 'Strong growth, with some heat stress.', 'No action needed.'],
    [Infinity, 'Very high', 'more than 1,000 W/m²', 'Intense sun.', 'Hot soil. Fire risk in dry grassland.', 'Heat stress. Crop damage is possible.', 'Water new plantings. Watch dry grassland.'],
  ] },
  { id: 'soil', name: 'Soil moisture', icon: 'soil', unit: '%', graph: 'Mean soil moisture per day', peak: '%', basis: 'Based on the mean soil moisture of each day, at the depth of the TEROS 12.', by: 'Office workbook', source: 'PAGASA has no fixed limits for soil moisture. The limits are from the office workbook, which cites FAO and USDA soil science. The best range also depends on the type of soil.', classes: [
    [10, 'Very dry', 'below 10%', 'Drought. High fire risk.', 'Grassland fires and biodiversity loss.', 'Severe stress and wilting.', 'Raise the fire watch. Water new plantings.'],
    [21, 'Dry', '10 to 20%', 'Limited water.', 'Early sign of soil degradation.', 'Most crops need irrigation.', 'Water new plantings. Watch for fire.'],
    [41, 'Moderate', '21 to 40%', 'Enough for daily conditions.', 'Balanced forest floor.', 'Hardy crops do well. Sensitive crops need water.', 'No action needed.'],
    [61, 'Optimal', '41 to 60%', 'Healthy soil and water balance.', 'Supports the growth of native species.', 'Ideal for most crops.', 'Good time for tree planting.'],
    [81, 'Wet', '61 to 80%', 'Puddles.', 'Flood-prone.', 'Risk of waterlogging.', 'Check slopes if heavy rain is forecast.'],
    [Infinity, 'Saturated', '81% or more', 'Flooded soil.', 'Severe disturbance of habitat.', 'Unsuitable for most crops.', 'Avoid slopes. Watch for landslides.'],
  ] },
  { id: 'stemp', name: 'Soil temperature', icon: 'temp', unit: '°C', graph: 'Mean soil temperature per day', peak: '°C', basis: 'Based on the mean soil temperature of each day, at the depth of the TEROS 12.', by: 'Office workbook', source: 'PAGASA records soil temperature but does not classify it. The limits are from the office workbook, which cites crop science and ecological studies.', classes: [
    [10, 'Very cold', 'below 10 °C', 'Only at high altitude, like Mt. Pulag.', 'Mossy forest soil.', 'Poor germination for tropical crops.', 'Check on sensitive seedlings.'],
    [16, 'Cool', '10 to 15 °C', 'Highland soil.', 'Highland ecosystem, sensitive to warming.', 'Good for lettuce, cabbage and strawberries.', 'No action needed.'],
    [26, 'Mild', '16 to 25 °C', 'Typical shaded forest floor.', 'Stable forest. Supports soil life and regeneration.', 'Optimal for germination and roots.', 'No action needed.'],
    [33, 'Warm', '26 to 32 °C', 'Normal lowland soil.', 'Typical tropical rainforest soil.', 'Ideal for tropical crops.', 'No action needed.'],
    [38, 'Hot', '33 to 37 °C', 'Exposed soil.', 'Sign of canopy loss. Risk of invasive species.', 'Stress for seedlings.', 'Mulch and water new plantings.'],
    [Infinity, 'Extreme heat', '38 °C or more', 'Overheated by direct sun or fire.', 'Soil degradation and biodiversity loss.', 'Roots are harmed. Risk of crop failure.', 'Check the site for fire or cleared cover.'],
  ] },
  { id: 'ec', name: 'Soil salinity', icon: 'layers', unit: 'mS/cm', dp: 2, graph: 'Mean soil salinity per day', peak: 'mS/cm', basis: 'Based on the mean saturation extract EC of each day.', by: 'Office workbook', source: 'PAGASA does not report soil salinity. The limits are from the office workbook, which cites the FAO and USDA salinity classes for the saturation extract method.', classes: [
    [2, 'Non-saline', 'below 2 mS/cm', 'Normal upland soil.', 'Healthy forest soil.', 'No limit for crops.', 'No action needed.'],
    [4, 'Slightly saline', '2 to 4 mS/cm', 'May occur in coastal or irrigated land.', 'Early sign of salt build-up.', 'Beans and lettuce may yield less.', 'If it stays, compare with a laboratory soil test.'],
    [8, 'Moderately saline', '4 to 8 mS/cm', 'Common in poorly drained lowlands.', 'Stress for freshwater ecosystems.', 'Only salt-tolerant crops do well.', 'Have the soil tested. Check drainage.'],
    [16, 'Strongly saline', '8 to 16 mS/cm', 'Reclaimed coast or drought areas.', 'Shift to salt-tolerant species.', 'Most crops fail.', 'Have the soil tested. Choose salt-tolerant species.'],
    [Infinity, 'Very strongly saline', '16 mS/cm or more', 'Rare.', 'Severe degradation.', 'Unusable for common crops.', 'Check the sensor, then have the soil tested.'],
  ] },
  { id: 'rainq', name: 'Rain quality', icon: 'flask', unit: 'mS/cm', dp: 3, graph: 'Highest rain conductivity per day', peak: 'mS/cm', basis: 'Conductivity (EC) of the rain: clean rain is close to 0. Based on the highest value of each day while it rained.', by: 'Office workbook', source: 'PAGASA does not classify the conductivity of rain. The limits are from the office workbook, which cites FAO, USDA and IRRI water quality guides. Dust in the gauge also raises the value.', bars: true, classes: [
    [0.003, 'Very clean', 'below 0.003 mS/cm', 'Typical mountain rain.', 'Very little pollution.', 'Ideal for irrigation.', 'No action needed.'],
    [0.021, 'Clean', '0.003 to 0.020 mS/cm', 'Common in rural areas.', 'Supports natural nutrient cycles.', 'Safe for crops.', 'No action needed.'],
    [0.051, 'Coastal', '0.021 to 0.050 mS/cm', 'Sea salt in the air.', 'Light salt may affect sensitive plants.', 'Tolerable for most crops.', 'No action needed.'],
    [0.201, 'Polluted', '0.051 to 0.200 mS/cm', 'May occur near highways or towns.', 'Air pollution reaches the area.', 'Can change soil pH.', 'Clean the gauge. If it repeats, look for burning or traffic nearby.'],
    [Infinity, 'Highly polluted', '0.201 mS/cm or more', 'Rare. Severe air pollution.', 'Environmental stress.', 'May burn leaves.', 'Clean the gauge. If it repeats, have the rain water tested.'],
  ] },
];
/** The workbook has no ranges for lightning, so it is only counted. */
export const LIGHTNING: Measure = { id: 'ltg', name: 'Lightning', icon: 'bolt', unit: 'strikes', graph: 'Lightning strikes per day', peak: 'strikes', basis: 'Strikes that the ATMOS 41 G2 detected, up to about 40 km away.', by: '', source: '', bars: true, classes: [] };
/** Less rain than this in the wettest hour is a day without rain. */
export const DRY = 0.1;
/** The class of a value: -1 without data, or without rain. */
export const classOf = (m: Measure, v: number | null) => (v == null || (m.id === 'rain' && v < DRY) ? -1 : m.classes.findIndex((c) => v < c[0]));
/** The usual pressure of a station: the middle of its daily means. Ten days are needed. */
export function normalPressure(days: readonly { press: number | null }[]): number | null {
  const v = days.flatMap((d) => (d.press == null ? [] : [d.press])).sort((a, b) => a - b);
  return v.length < 10 ? null : v[v.length >> 1];
}
/** The value of a day that decides its range. `usual` is the normal pressure of the station. */
export function judge(m: Measure, r: Daily, g: Gauge, usual: number | null): number | null {
  switch (m.id) {
    case 'rain': return g === 'rain_atmos' ? r.r1_atmos : r.r1_ecrn;
    case 'temp': return r.tmax;
    case 'hi': return r.hi;
    case 'rh': return r.rh;
    case 'wind': return r.gust;
    case 'press': return usual == null || r.pmin == null ? null : usual - r.pmin;
    case 'sun': return r.smax;
    case 'soil': return r.vwc;
    case 'vpd': return r.vpd ?? null;
    case 'stemp': return r.stemp ?? null;
    case 'ec': return r.sat_ec ?? null;
    case 'rainq': return r.rain_ec ?? null;
    case 'ltg': return r.ltg ?? null;
  }
}
/** Who set the limits, for the measurements that have readings. */
export const basisRows = (d: Daily[], g: Gauge, usual: number | null): string[][] => MEASURES.filter((m) => d.some((r) => judge(m, r, g, usual) != null)).map((m) => [m.name, m.by, m.source]);
/** The ranges that occurred, highest first, with their days and meaning: measurement, range, days, community, protected area, farms. */
export function rangeRows(d: Daily[], g: Gauge, usual: number | null): string[][] {
  return MEASURES.flatMap((m) => {
    const c = d.flatMap((r) => { const v = judge(m, r, g, usual); return v == null ? [] : [classOf(m, v)]; }), days = (i: number) => c.filter((x) => x === i).length;
    const rows = m.classes.flatMap((x, i) => (days(i) ? [['', `${x[1]}: ${x[2]}`, String(days(i)), x[3], x[4], x[5]]] : [])).reverse();
    if (m.id === 'rain' && days(-1)) rows.push(['', 'No rain', String(days(-1)), '', '', '']);
    if (rows.length) rows[0][0] = m.id === 'rain' ? 'Rain, wettest hour of the day' : m.graph.replace(' per day', ' of the day');
    return rows;
  });
}

const low = (t: string) => (t.charAt(0).toLowerCase() + t.slice(1)).replace(/\.$/, ''), days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
/** What the readings of a period mean, in two or three sentences: the usual range, and the one furthest from it that asks for action. */
export function implication(id: RangeId, d: readonly Daily[], g: Gauge, usual: number | null): string {
  const m = MEASURES.find((x) => x.id === id)!, c = d.flatMap((r) => { const v = judge(m, r, g, usual); return v == null ? [] : [classOf(m, v)]; }), count = (i: number) => c.filter((x) => x === i).length;
  const met = m.classes.map((_, i) => i).filter(count), dry = count(-1), out: string[] = [];
  if (dry) out.push(`No rain was recorded on ${dry} of ${days(c.length)}.`);
  if (!met.length) return out.join(' ');
  const most = met.reduce((a, i) => (count(i) > count(a) ? i : a)), [, name, range, , area, farms] = m.classes[most], what = id === 'rain' ? 'wettest hour of a rainy day' : low(m.graph).replace(' per day', ' of the day');
  out.push(`The ${what} was ${met.length > 1 ? 'most often' : 'always'} in the range "${name}" (${range})${met.length > 1 ? `, on ${count(most)} of ${days(c.length - dry)}` : ''}. For the protected area: ${low(area)}. For farms: ${low(farms)}.`);
  const far = met.filter((i) => i !== most && m.classes[i][6] !== 'No action needed.').sort((a, b) => Math.abs(b - most) - Math.abs(a - most) || b - a)[0];
  if (far !== undefined) { const x = m.classes[far]; out.push(`The range "${x[1]}" (${x[2]}) occurred on ${days(count(far))}. For the protected area: ${low(x[4])}. Suggested action: ${low(x[6])}.`); }
  else if (m.classes[most][6] !== 'No action needed.') out.push(`Suggested action: ${low(m.classes[most][6])}.`);
  return out.join(' ');
}
