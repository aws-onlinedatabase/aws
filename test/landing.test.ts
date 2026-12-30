import { describe, expect, it } from 'vitest';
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
