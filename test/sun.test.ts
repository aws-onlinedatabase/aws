import { expect, test } from 'vitest';
import { sunOf } from '../src/web/sun.ts';
const paint = (n: number, on: (x: number, y: number) => boolean, c = [253, 131, 18]) => { const a = new Uint8ClampedArray(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (on(x + 0.5, y + 0.5)) a.set([...c, 255], (y * n + x) * 4); return a; };
test('finds the orange circle of a logo', () => {
  const s = sunOf(paint(100, (x, y) => Math.hypot(x - 60, y - 40) < 15), 100)!;
  expect(s.x).toBeCloseTo(0.6, 1); expect(s.y).toBeCloseTo(0.4, 1); expect(s.r).toBeCloseTo(0.15, 1);
});
test('a logo without an orange circle has no sun', () => {
  expect(sunOf(paint(100, () => false), 100)).toBeNull();
  expect(sunOf(paint(100, (x, y) => y > 40 && y < 60 && x > 5), 100)).toBeNull();
  expect(sunOf(paint(100, (x, y) => Math.hypot(x - 50, y - 50) < 20, [30, 145, 213]), 100)).toBeNull();
});
