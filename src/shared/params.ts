/** Every stored measurement. Units here are the canonical units in the database. */
export const PARAMS = {
  solar: ['Solar Radiation', 'W/m²', 0], rain_atmos: ['Rain – ATMOS 41', 'mm', 1], drops: ['Drop Counts', '', 0],
  spoon: ['Spoon Tips', '', 0], rain_ec: ['Rain EC', 'mS/cm', 3], ltg: ['Lightning Activity', 'strikes', 0],
  ltg_km: ['Lightning Distance', 'km', 0], wdir: ['Wind Direction', '°', 0], wspd: ['Wind Speed', 'km/h', 1],
  gust: ['Gust Speed', 'km/h', 1], temp: ['Air Temperature', '°C', 1], rh: ['Relative Humidity', '%', 1],
  press: ['Atmospheric Pressure', 'hPa', 1], tilt: ['Tilt Angle', '°', 1], tmin: ['Min Air Temperature', '°C', 1],
  tmax: ['Max Air Temperature', '°C', 1], rhtemp: ['RH Sensor Temperature', '°C', 1],
  rate_atmos: ['Max Rain Rate – ATMOS 41', 'mm/h', 1], vpd: ['Vapor Pressure Deficit', 'kPa', 2],
  vp: ['Vapor Pressure', 'kPa', 2], dew: ['Dew Point', '°C', 1], et0: ['Reference ET', 'mm', 3],
  rain_ecrn: ['Rain – ECRN-100', 'mm', 1], rate_ecrn: ['Max Rain Rate – ECRN-100', 'mm/h', 1],
  vwc: ['Soil Moisture', '%', 1], stemp: ['Soil Temperature', '°C', 1], bulk_ec: ['Bulk EC', 'mS/cm', 3],
  pore_ec: ['Pore Water EC', 'mS/cm', 3], sat_ec: ['Soil EC (saturation extract)', 'mS/cm', 3],
  batt: ['Battery', '%', 0], batt_mv: ['Battery Voltage', 'mV', 0], ref_press: ['Reference Pressure', 'hPa', 1],
  log_temp: ['Logger Temperature', '°C', 1], signal: ['Signal Strength', '%', 0],
} as const satisfies Record<string, readonly [string, string, number]>;

export type Key = keyof typeof PARAMS;
export const KEYS = Object.keys(PARAMS) as Key[];
/** The measurements shown in 15-minute detail on the Analysis page. */
export const WEEK = ['rain_atmos', 'rain_ecrn', 'temp', 'dew', 'rh', 'vpd', 'wspd', 'gust', 'wdir', 'press', 'solar', 'et0', 'vwc', 'stemp', 'batt', 'batt_mv', 'signal', 'tilt'] as const satisfies readonly Key[];
/** Minutes between two status checks and between two data syncs. */
export const CHECK_EVERY = [[5, 'Every 5 minutes'], [15, 'Every 15 minutes'], [30, 'Every 30 minutes'], [60, 'Every hour']] as const;
export const SYNC_EVERY = [[15, 'Every 15 minutes'], [60, 'Every hour'], [360, 'Every 6 hours'], [1440, 'Once a day']] as const;
export const TZ_SECONDS = 8 * 3600; // Asia/Manila, no daylight saving

/** Map a sensor + measurement name (CSV header, workbook header or API) to a column. */
export function resolveKey(sensor: string, name: string): Key | null {
  const s = sensor.toLowerCase();
  const n = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const ecrn = /ecrn/.test(s);
  if (/hourly|daily|raw vwc/.test(n)) return null; // derived duplicates
  if (/max precip/.test(n)) return ecrn ? 'rate_ecrn' : 'rate_atmos';
  if (/^precip/.test(n)) return ecrn ? 'rain_ecrn' : 'rain_atmos';
  if (/^reference (et|evapo)/.test(n)) return 'et0';
  if (/^reference pressure/.test(n)) return 'ref_press';
  if (/pressure deficit|^vpd/.test(n)) return 'vpd';
  if (/^vapor pressure/.test(n)) return 'vp';
  if (/atmospheric pressure/.test(n)) return 'press';
  if (/battery percent|^battery$/.test(n)) return 'batt';
  if (/battery voltage/.test(n)) return 'batt_mv';
  if (/logger temp/.test(n)) return 'log_temp';
  if (/signal/.test(n) || (/signal/.test(s) && !n)) return 'signal';
  if (/humidity sensor temp|rh sensor temp/.test(n)) return 'rhtemp';
  if (/relative humidity/.test(n)) return 'rh';
  if (/min air temp/.test(n)) return 'tmin';
  if (/max air temp/.test(n)) return 'tmax';
  if (/air temp/.test(n)) return 'temp';
  if (/dew/.test(n)) return 'dew';
  if (/soil temp/.test(n)) return 'stemp';
  if (/water content/.test(n)) return 'vwc';
  if (/saturation extract/.test(n)) return 'sat_ec';
  if (/pore water/.test(n)) return 'pore_ec';
  if (/bulk ec/.test(n)) return 'bulk_ec';
  if (/^ec$|electrical conductivity/.test(n)) return /teros/.test(s) ? 'bulk_ec' : 'rain_ec';
  if (/solar/.test(n)) return 'solar';
  if (/drop count/.test(n)) return 'drops';
  if (/spoon/.test(n)) return 'spoon';
  if (/lightning dist/.test(n)) return 'ltg_km';
  if (/lightning act/.test(n)) return 'ltg';
  if (/wind dir/.test(n)) return 'wdir';
  if (/gust/.test(n)) return 'gust';
  if (/wind speed/.test(n)) return 'wspd';
  if (/tilt/.test(n)) return 'tilt';
  return null;
}

/** Convert to the canonical unit. ZENTRA accounts can export kPa or hPa, m/s or km/h. */
export function convert(key: Key, unit: string, v: number): number {
  const u = unit.trim().toLowerCase().replace(/\s/g, '');
  let x = v;
  if (key === 'press' || key === 'ref_press') { if (u === 'kpa') x = v * 10; }
  else if (key === 'vpd' || key === 'vp') { if (u === 'hpa' || u === 'mbar') x = v / 10; }
  else if (key === 'wspd' || key === 'gust') { if (u === 'm/s') x = v * 3.6; else if (u === 'mph') x = v * 1.609344; }
  else if (key === 'vwc') { if (u === 'm³/m³' || u === 'm3/m3') x = v * 100; }
  else if (key === 'rh') { if (u === '' && v <= 1.1) x = v * 100; }
  else if (['temp', 'tmin', 'tmax', 'rhtemp', 'dew', 'stemp', 'log_temp'].includes(key) && u === '°f') x = (v - 32) / 1.8;
  else if (/^rain_(atmos|ecrn)$/.test(key) && u === 'in') x = v * 25.4;
  if (key === 'rh') x = Math.min(x, 100); // the sensor may read slightly over 100 when saturated
  return Math.round(x * 1e4) / 1e4;
}
