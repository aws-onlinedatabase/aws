import { describe, expect, it } from 'vitest';
import type { Daily } from '../src/shared/analysis.ts';
import { implication } from '../src/shared/ranges.ts';
import { LEAD, signers } from '../src/shared/quarter.ts';
const days = (n: number, f: (i: number) => object) => Array.from({ length: n }, (_, i) => ({ day: `2026-10-${String(i + 1).padStart(2, '0')}`, ...f(i) })) as unknown as Daily[];
describe('the text under each graph of the report', () => {
  it('gives the usual range and the one that needs action', () => {
    const t = implication('temp', days(10, (i) => ({ tmax: i < 7 ? 30 : i < 9 ? 27 : 35 })), 'rain_atmos', null);
    expect(t).toContain('most often in the range "Warm" (28 to 34 °C), on 7 of 10 days'); expect(t).toContain('"Hot" (34 to 38 °C) occurred on 1 day.'); expect(t).toContain('Suggested action: water new plantings'); expect(t).not.toContain('Mild');
  });
  it('counts the days without rain apart', () => {
    const t = implication('rain', days(10, (i) => ({ r1_atmos: i < 6 ? 0 : 1 })), 'rain_atmos', null);
    expect(t).toMatch(/^No rain was recorded on 6 of 10 days\. The wettest hour of a rainy day was always in the range "Light rain"/); expect(t).not.toContain('on 4 of');
    expect(implication('rain', days(3, () => ({ r1_atmos: 0 })), 'rain_atmos', null)).toBe('No rain was recorded on 3 of 3 days.'); expect(implication('soil', days(3, () => ({ vwc: null })), 'rain_atmos', null)).toBe('');
  });
  it('starts with the names of the monthly report until its own are set', () => {
    const monthly_form = JSON.stringify({ by: 'A', noted: 'C', address: 'x' });
    expect(signers({ monthly_form })).toMatchObject({ by: 'A', by2: '', reviewed: '', noted: 'C' }); expect(signers({ monthly_form, signs: JSON.stringify({ by: 'B' }) })).toMatchObject({ by: 'B', noted: '' });
    expect('Implication: x'.replace(LEAD, '')).toBe('x');
  });
});
