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
