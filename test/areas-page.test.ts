import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/web/icons.tsx', () => ({ Icon: () => null }));
import { outline, shortTitle } from '../src/web/areas.tsx';
describe('choosing a protected area', () => {
  it('shortens a long title to its first letters', () => {
    expect(['Automated Weather Station', 'Weather Station of the DENR', 'AWS Region 1', 'Weather', 'Climate & Soil Watch'].map(shortTitle)).toEqual(['AWS', 'WSDENR', 'AWSR1', 'Weather', 'CSW']);
  });
  it('draws a boundary inside its box, north up, and survives a bad file', () => {
    const f = (coordinates: number[][][]) => JSON.stringify({ type: 'FeatureCollection', features: [{ geometry: { type: 'Polygon', coordinates } }] }), d = outline(f([[[120, 17], [120.1, 17], [120.1, 17.1], [120, 17]]]));
    const n = d.match(/[\d.]+/g)!.map(Number); expect(Math.min(...n)).toBeGreaterThanOrEqual(9.9); expect(Math.max(...n)).toBeLessThanOrEqual(110.1); expect(n[1]).toBeGreaterThan(n[5]);
    expect([outline('x'), outline(''), outline(f([]))]).toEqual(['', '', '']);
  });
});
