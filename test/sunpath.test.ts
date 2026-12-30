import { expect, test } from 'vitest';
import { path } from '../src/web/sunpath.ts';
const ys = (k: Keyframe[]) => k.map((f) => Number(/-?[\d.]+/.exec(String(f.transform))![0]));
test.each([{ dx: 190, dy: 13, above: 280 }, { dx: -240, dy: -90, above: 215 }, { dx: 140, dy: -40, above: 90 }])('the sun jumps above both ends and never dips under the logo %o', (a) => {
  const p = path({ ...a, k: 1, size: 0.8, logoAbove: a.above + a.dy }, false), y = ys(p.y);
  expect(y[6]).toBeLessThan(Math.min(0, a.dy)); expect(y[7]).toBe(a.dy); expect(y[8]).toBe(a.dy); expect(y[9]).toBeLessThan(a.dy);
  for (const k of Object.values(p)) { const o = k.map((f) => f.offset as number); expect(o).toEqual([...o].sort((m, n) => m - n)); expect([o[0], o.at(-1)]).toEqual([0, 1]); }
});
