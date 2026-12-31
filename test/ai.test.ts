import { describe, expect, it } from 'vitest';
import { markOdd, oddNumbers, tidy } from '../src/shared/ai.ts';
import { compareFacts } from '../src/shared/compare.ts';
import { can, ROLE_DEFAULTS } from '../src/shared/roles.ts';
describe('checking what an AI wrote', () => {
  it('finds numbers that are not in the data, and accepts rounding', () => {
    const data = 'October 9, 2026: 84.23 mm, 1,012.6 hPa, humidity 78.4%, 12 rainy days';
    expect(oddNumbers('On October 9 it rained 84.2 mm at 1,012.6 hPa. Humidity was 78%.', data)).toEqual([]);
    expect(oddNumbers('It rained 85 mm on 13 days, not 12. Humidity fell by 12.5%.', data)).toEqual(['85', '13', '12.5']);
    expect(markOdd('a 13 b', ['13'])).toEqual([{ t: 'a ', odd: false }, { t: '13', odd: true }, { t: ' b', odd: false }]);
  });
  it('keeps only plain paragraphs', () => { expect(tidy('<think>hm 5</think>Here is the explanation:\n\n## Title\n**Warm** days.\n\n\n- Dry soil.')).toBe('Warm days.\n\nDry soil.'); });
  it('gives the AI calculated numbers and the checked reasons', () => {
    const d = Array.from({ length: 30 }, (_, i) => ({ day: `2026-01-${String(i + 1).padStart(2, '0')}`, solar: 100 + i * 5, temp: 24 + i * 0.05 + (i === 9 ? 3 : 0), rh: 80 - i / 2, rain_atmos: i % 5 ? 0 : 4 })) as any;
    const f = compareFacts(d, 'solar', 'temp', 'rain_atmos')!, w = compareFacts(d, 'rain', 'temp', 'rain_atmos')!;
    expect(f).toContain('Unusual day: January 10, 2026'); expect(f).toContain('KNOWN REASONS\nThe reason: The sun warms the ground'); expect(w).toContain('Rainy days also had on average: solar radiation');
    expect(f + w).not.toMatch(/NaN|undefined|Infinity/); expect(compareFacts(d.slice(0, 5), 'solar', 'temp', 'rain_atmos')).toBeNull();
  });
  it('lets only people who edit the report ask, and only administrators set it up', () => {
    const v = { role: 'viewer' as const, perm: ROLE_DEFAULTS.viewer }, c = { role: 'chief' as const, perm: ROLE_DEFAULTS.chief };
    expect([can(v, 'GET', 'ai'), can(v, 'POST', 'ai'), can(c, 'POST', 'ai'), can(c, 'GET', 'ai-settings')]).toEqual([true, false, true, false]);
  });
});
