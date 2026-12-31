import { KEYS, convert, resolveKey, type Key } from '../shared/params.ts';

/** ZENTRA Cloud API v5, as described by https://api.zentracloud.io/openapi.json. Everything specific to it is in this file. */
interface Value { timestamp: number; sensor_name: string; measurement: string; unit: string; value: number | null; error_code: number }
export interface SensorError { port_num?: number | null; sensor_name?: string | null; error_code: number }
export interface Page { values?: Value[]; sensor_errors?: SensorError[]; error_codes?: Record<string, string> }

/** Read a time window. The answer holds one calendar month (UTC) at most. `daily` asks for one summary per day. */
export async function fetchPage(base: string, apiKey: string, device: string, w: { start: number; end: number; daily?: boolean }): Promise<Page> {
  const q = new URLSearchParams({ units: 'metric', direction: 'ascending', start_timestamp: String(w.start), end_timestamp: String(w.end), ...(w.daily ? { aggregate: 'daily' } : {}) });
  const res = await fetch(`${base}/devices/${encodeURIComponent(device)}/data?${q}`, { headers: { 'X-API-Key': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
  if (res.status === 401) throw new Error('ZENTRA rejected the API key');
  if (res.status === 404) throw new Error('ZENTRA does not know this logger, or the key has no access to it');
  if (res.status === 429) throw new Error('ZENTRA rate limit reached; will retry');
  if (!res.ok) throw new Error(`ZENTRA answered HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}
/** What ZENTRA knows about one logger. The SIM number is left out on purpose. */
export interface Device { at: number; firmware?: number | null; module?: string | null; every?: number | null; upload?: number | null; hours?: number | null; plan?: string | null; high?: boolean; ends?: number | null; lat?: number | null; lon?: number | null; elev?: number | null; since?: number | null; ports?: { n: number; name: string; serial: string | null; fw: number | null; pos: number | null; cal: string | null }[] }
export async function fetchDevice(base: string, apiKey: string, device: string, now: number): Promise<Device | null> {
  const res = await fetch(`${base}/devices?units=metric&limit=1000&expand=max_min_timestamp,settings,ports,location,hardware,connectivity,subscription`, { headers: { 'X-API-Key': apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`ZENTRA answered HTTP ${res.status} for the list of loggers`);
  const d = ((await res.json()) as { devices?: any[] }).devices?.find((x) => x.device_id === device);
  if (!d) return null;
  return { at: now, firmware: d.hardware?.firmware_version, module: d.connectivity?.module, every: d.settings?.logging_interval, upload: d.settings?.upload_frequency, hours: d.settings?.upload_hours?.enabled_count,
    plan: d.subscription?.status, high: !!d.subscription?.high_data, ends: d.subscription?.expiration_date, lat: d.location?.latitude, lon: d.location?.longitude, elev: d.location?.elevation, since: d.data_range?.first_measurement,
    ports: (d.ports ?? []).filter((p: any) => p.sensor_short_name).map((p: any) => ({ n: p.port_num, name: p.sensor_short_name, serial: p.sensor_serial_number ?? null, fw: p.sensor_firmware_version ?? null, pos: p.position?.value ?? null, cal: p.calibration ?? null })) };
}
/** The last `seconds`, also in the first hours of a month, when ZENTRA would answer with the end of the old month only. */
export async function fetchRecent(base: string, apiKey: string, device: string, now: number, seconds: number): Promise<Page> {
  const d = new Date(now * 1000), month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000, start = now - seconds;
  if (month - 1 <= start || now - month < 60) return fetchPage(base, apiKey, device, { start, end: now });
  const old = await fetchPage(base, apiKey, device, { start, end: month - 1 }), page = await fetchPage(base, apiKey, device, { start: month, end: now });
  return { ...page, values: [...(old.values ?? []), ...(page.values ?? [])] };
}

export function toRows(page: Page): { rows: (number | null)[][]; unknown: string[] } {
  const by = new Map<number, (number | null)[]>(), unknown = new Set<string>();
  for (const v of page.values ?? []) {
    const key: Key | null = resolveKey(v.sensor_name ?? '', v.measurement ?? '');
    const raw = v.timestamp;
    if (!key) { unknown.add(`${v.sensor_name}/${v.measurement}`); continue; }
    if (!Number.isFinite(raw)) continue;
    const ts = Math.round(raw / 60) * 60;
    let row = by.get(ts);
    if (!row) by.set(ts, (row = [ts, ...KEYS.map(() => null)]));
    // Codes 100-127 are status notes about the sensor; from 128 the reading itself is invalid.
    if (typeof v.value === 'number' && (v.error_code ?? 0) < 128) row[KEYS.indexOf(key) + 1] = convert(key, v.unit ?? '', v.value);
  }
  return { rows: [...by.values()].sort((a, b) => a[0]! - b[0]!), unknown: [...unknown] };
}
