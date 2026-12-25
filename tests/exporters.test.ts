import { describe, expect, it, vi } from 'vitest';
import { blurPixels, EXACT, saturatePixels } from '../src/exporters/blur';
import { inTime } from '../src/exporters/images';

const image = (w: number, h: number, at: (x: number, y: number) => number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([at(x, y), at(x, y), at(x, y), 255], (y * w + x) * 4);
  return data;
};

describe('blur for canvases without filters', () => {
  it('leaves an even picture as it is, up to the edges', () => {
    const data = image(24, 16, () => 120);
    blurPixels(data, 24, 16, 4);
    expect([...data].every((v, i) => (i % 4 === 3 ? v === 255 : v === 120))).toBe(true);
  });
  it('spreads an edge like a Gaussian of the same size', () => {
    const w = 80, h = 9, data = image(w, h, x => (x < 40 ? 0 : 255));
    blurPixels(data, w, h, EXACT);
    const value = (x: number) => data[(4 * w + x) * 4] / 255;
    const between = (x: number) => value(Math.floor(x)) + (value(Math.floor(x) + 1) - value(Math.floor(x))) * (x % 1);
    // The Gaussian integral at 0, 1 and 2 standard deviations from the edge.
    expect(between(39.5)).toBeCloseTo(0.5, 1);
    expect(Math.abs(between(39.5 + EXACT) - 0.841)).toBeLessThan(0.015);
    expect(Math.abs(between(39.5 + 2 * EXACT) - 0.977)).toBeLessThan(0.015);
  });
  it('changes colours like saturate()', () => {
    const data = new Uint8ClampedArray([200, 100, 50, 255, 90, 90, 90, 255]);
    saturatePixels(data, 0);
    expect(data[0]).toBe(data[1]); expect(data[1]).toBe(data[2]);
    expect([...data.slice(4)]).toEqual([90, 90, 90, 255]);
  });
});

describe('pictures for files and links', () => {
  it('are left out when they fail, take too long, or the person cancels', async () => {
    const picture = new Blob(['x']), never = new Promise<Blob>(() => undefined);
    expect(await inTime(Promise.resolve(picture))).toBe(picture);
    expect(await inTime(Promise.reject(new Error('no canvas')))).toBeUndefined();
    vi.useFakeTimers();
    try {
      const late = inTime(never);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await late).toBeUndefined();
      const control = new AbortController(), cancelled = inTime(never, control.signal);
      control.abort();
      expect(await cancelled).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });
});
