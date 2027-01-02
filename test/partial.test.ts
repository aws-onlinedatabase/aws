import { describe, expect, it } from 'vitest';
import { KEYS } from '../src/shared/params.ts';
import { whole } from '../src/worker/monitor.ts';
const NOW = 1_800_000_000, row = (ago: number, v: Record<string, number>) => [NOW - ago, ...KEYS.map((k) => v[k] ?? null)];
const full = { temp: 24, rain_ecrn: 0, vwc: 41 }, part = { rain_ecrn: 0, vwc: 41 };
describe('readings that ZENTRA has only in part', () => {
  it('leaves the newest one for the next sync', () => {
    const rows = [row(1800, full), row(930, full), row(30, part)];
    expect(whole(rows, null, NOW)).toEqual(rows.slice(0, 2));
    expect(whole([row(30, part)], full, NOW)).toEqual([]);
    expect(whole([row(930, part), row(30, part)], full, NOW)).toEqual([]);
  });
  it('saves complete readings, and a part that is still missing after an hour', () => {
    const ok = [row(930, full), row(30, full)], broken = [row(8100, full), ...[7200, 6300, 5400, 4500, 3700, 2700, 1800, 30].map((a) => row(a, part))];
    expect(whole(ok, full, NOW)).toEqual(ok);
    expect(whole(broken, full, NOW)).toEqual(broken);
    expect(whole([row(30, part)], part, NOW)).toHaveLength(1);
    expect(whole([row(30, { temp: 24 })], null, NOW)).toHaveLength(1);
  });
});
