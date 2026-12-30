import { expect, it, vi } from 'vitest';
it('every accent stays readable, light and dark', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} })); vi.stubGlobal('localStorage', { getItem: () => null }); vi.stubGlobal('dispatchEvent', () => true);
  vi.stubGlobal('document', { documentElement: { dataset: {}, style: { removeProperty() {}, setProperty() {} } }, querySelector: () => null });
  const { ACCENTS, contrast, shades } = await import('../src/web/look.ts'), rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  for (const c of [...ACCENTS.map(([, h]) => h).filter(Boolean), '#ffff00', '#ffffff', '#000000', '#00ff88']) for (const dark of [false, true]) {
    const s = shades(c, dark), on = (a: string, b: string) => contrast(rgb(a), rgb(b)), page = dark ? '#121b27' : '#ffffff';
    expect([c, dark, on(s['--blue'], page) >= 4.5, on('#ffffff', s['--deep']) >= 4.5, on(s['--tint-ink'], s['--tint']) >= 4.5]).toEqual([c, dark, true, true, true]);
  }
});
