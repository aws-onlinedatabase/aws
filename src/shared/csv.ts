import { KEYS, TZ_SECONDS, convert, resolveKey, type Key } from './params.ts';

export interface Parsed {
  /** [unix seconds, ...values in KEYS order] */
  rows: (number | null)[][];
  found: Key[]; ignored: string[]; duplicates: number; badRows: number; missingIntervals: number;
}

function split(line: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const UNITS = ['mS/cm', 'W/m²', 'mm/hr', 'mm/h', 'km/h', 'm/s', 'mph', 'm³/m³', 'hPa', 'kPa', 'mbar', 'mm', 'mV', 'km', '°C', '°F', 'raw', 'in', '%', '°'];
/** "hPa Atmospheric Pressure" -> ["hPa", "Atmospheric Pressure"] */
function unitFirst(s: string): [string, string] {
  const t = s.trim();
  const u = UNITS.find((x) => t.startsWith(x + ' '));
  return u ? [u, t.slice(u.length).trim()] : ['', t];
}

/** Local (Manila) date + time cells to unix seconds. Accepts ZENTRA text and Excel serial numbers. */
export function toTs(date: string, time: string): number | null {
  let y: number, m: number, d: number, sec: number;
  if (/^\d{5}(\.\d+)?$/.test(date)) {
    const serial = Number(date) + (/^[\d.]+(e-?\d+)?$/i.test(time) ? Number(time) : 0);
    return Math.round((serial - 25569) * 1440) * 60 - TZ_SECONDS;
  }
  let g = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(date);
  if (g) [y, m, d] = [+g[1], +g[2], +g[3]];
  else {
    g = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(date);
    if (!g) return null;
    [m, d, y] = [+g[1], +g[2], +g[3]];
  }
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(time);
  if (!t || m > 12 || d > 31) return null;
  let h = +t[1];
  if (t[4]) h = (h % 12) + (t[4].toUpperCase() === 'PM' ? 12 : 0);
  sec = h * 3600 + +t[2] * 60;
  return Date.UTC(y, m - 1, d) / 1000 + sec - TZ_SECONDS;
}

export function parseCsv(text: string): Parsed {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const h1 = split(lines[0] ?? '');
  if (!/^date/i.test(h1[0] ?? '') || !/^time/i.test(h1[1] ?? '')) throw new Error('Not a ZENTRA export: the first two columns must be Date and Time.');
  const cols: (null | { key: Key; unit: string })[] = [];
  const ignored: string[] = [];
  let start: number;
  if (/^port|^$/i.test(h1[2] ?? '')) { // ZENTRA Cloud export: port / sensor / measurement rows
    const h2 = split(lines[1]), h3 = split(lines[2]);
    start = 3;
    h1.forEach((_, i) => {
      if (i < 2) return void cols.push(null);
      const [unit, name] = unitFirst(h3[i] ?? '');
      const key = resolveKey(h2[i] ?? '', name);
      if (!key && name) ignored.push(name);
      cols.push(key && { key, unit });
    });
  } else { // workbook "Database" layout: "ATMOS 41 G2 - Wind Speed (km/h)"
    start = 1;
    h1.forEach((h, i) => {
      if (i < 2) return void cols.push(null);
      const g = /^(?:(.*?) - )?(.*?)\s*(?:\(([^)]*)\))?\s*$/.exec(h)!;
      const key = resolveKey(g[1] ?? '', g[2]);
      if (!key && h) ignored.push(h);
      cols.push(key && { key, unit: g[3] ?? '' });
    });
  }
  const found = [...new Set(cols.flatMap((c) => (c ? [c.key] : [])))];
  if (!found.includes('temp') && !found.includes('rain_ecrn')) throw new Error('No weather measurements were recognised in this file.');
  const byTs = new Map<number, (number | null)[]>();
  let duplicates = 0, badRows = 0;
  for (const line of lines.slice(start)) {
    const c = split(line);
    const ts = toTs(c[0], c[1]);
    if (ts === null) { badRows++; continue; }
    let row = byTs.get(ts);
    // A logger restart can write the same interval twice, one copy half empty: keep what is present.
    if (row) duplicates++; else byTs.set(ts, (row = [ts, ...KEYS.map(() => null)]));
    cols.forEach((col, i) => {
      if (!col || !c[i]?.trim()) return;
      const v = Number(c[i]);
      const at = KEYS.indexOf(col.key) + 1;
      if (Number.isFinite(v) && row![at] === null) row![at] = convert(col.key, col.unit, v);
    });
  }
  const rows = [...byTs.values()].sort((a, b) => a[0]! - b[0]!);
  const expected = rows.length ? (rows.at(-1)![0]! - rows[0][0]!) / 900 + 1 : 0;
  return { rows, found, ignored, duplicates, badRows, missingIntervals: Math.max(0, Math.round(expected) - rows.length) };
}
