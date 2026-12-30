import { describe, expect, it } from 'vitest';
import { appLink, opens } from '../src/shared/landing.ts';
import { PART, partsOf, slice } from '../src/shared/video.ts';
describe('video in parts', () => {
  const size = PART * 2 + 100;
  it('counts the parts', () => expect([partsOf(1), partsOf(PART), partsOf(size)]).toEqual([1, 1, 3]));
  it('sends one part for each request', () => {
    expect(slice('bytes=0-', size)).toEqual({ from: 0, to: PART - 1 });
    expect(slice('bytes=0-1', size)).toEqual({ from: 0, to: 1 });
    expect(slice(`bytes=${PART - 5}-${PART + 5}`, size)).toEqual({ from: PART - 5, to: PART - 1 });
    expect(slice(`bytes=${PART * 2}-`, size)).toEqual({ from: PART * 2, to: size - 1 });
    expect(slice('bytes=-50', size)).toEqual({ from: size - 50, to: size - 1 });
  });
  it('knows a missing and a wrong range', () => { expect(slice(null, size)).toBeNull(); expect(slice('bytes=-', size)).toBeNull(); expect(slice(`bytes=${size}-`, size)).toBe('bad'); expect(slice('bytes=9-3', size)).toBe('bad'); });
});

describe('landing page settings', () => {
  it('opens by itself on the first visit only', () => {
    expect(opens('', true, true, false)).toBe('landing'); expect(opens('#/', false, true, false)).toBe('login');
    expect(opens('', true, false, false)).toBe('login'); expect(opens('', true, true, true)).toBe('login'); expect(opens('#/report', true, true, false)).toBe('login');
    expect(opens('#/welcome', false, false, true)).toBe('landing');
  });
  it('makes download links', () => {
    const d = 'https://drive.google.com/uc?export=download&id=abcDEF_123-45';
    for (const x of ['https://drive.google.com/file/d/abcDEF_123-45/view?usp=sharing', 'https://drive.google.com/open?id=abcDEF_123-45', d]) expect(appLink(x)).toBe(d);
    expect(appLink(' ')).toBe(''); expect(appLink('https://example.org/app.apk')).toBe('https://example.org/app.apk');
    for (const x of ['javascript:alert(1)', 'http://example.org/a.apk', 'app.apk', 'https://user@example.org/a']) expect(appLink(x)).toBeNull();
  });
});
