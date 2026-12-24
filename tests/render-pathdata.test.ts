import { describe, expect, it } from 'vitest';
import type { SubPath } from '../src/model/types';
import { lengthNear, outlineLength, parsePathData, pathBounds, slicePath, subPathLength, toPathData } from '../src/render/pathdata';

const reparse = (d: string) => toPathData(parsePathData(d));

describe('parsePathData', () => {
  it('reads absolute and relative commands alike', () => {
    expect(reparse('M10 10H30V30H10Z')).toBe('M10 10L30 10L30 30L10 30Z');
    expect(reparse('m10 10h20v20h-20z')).toBe('M10 10L30 10L30 30L10 30Z');
  });
  it('treats extra moveto pairs as lines and starts again at the first point after Z', () => {
    expect(reparse('M0 0 10 0 10 10z l5 5')).toBe('M0 0L10 0L10 10ZM0 0L5 5');
  });
  it('reads compact numbers, exponents and arc flags without separators', () => {
    expect(reparse('M.5.5L1e1-2')).toBe('M0.5 0.5L10 -2');
    const b = pathBounds(parsePathData('M0 5a5 5 0 1110 0a5 5 0 11-10 0z'));
    expect(b.x).toBeCloseTo(0, 3); expect(b.w).toBeCloseTo(10, 3); expect(b.y).toBeCloseTo(0, 2); expect(b.h).toBeCloseTo(10, 2);
  });
  it('reflects control points for S and T only after a curve of the same kind', () => {
    const s = parsePathData('M0 0C0 10 10 10 10 0S20 -10 20 0')[0].nodes;
    expect(s[1].hout).toEqual({ x: 10, y: -10 });
    const plain = parsePathData('M0 0L10 0S20 -10 20 0')[0].nodes;
    expect(plain[1].hout).toBeUndefined();
    const t = parsePathData('M0 0Q5 10 10 0T20 0')[0].nodes;
    expect(t[1].hout!.y).toBeCloseTo(-20 / 3);
  });
  it('turns a quadratic into the same curve as a cubic', () => {
    const n = parsePathData('M0 0Q30 60 60 0')[0].nodes;
    expect(n[0].hout).toEqual({ x: 20, y: 40 }); expect(n[1].hin).toEqual({ x: 40, y: 40 });
  });
  it('stops at an error and keeps what came before', () => {
    expect(reparse('M0 0L10 10L20 oops')).toBe('M0 0L10 10');
    expect(parsePathData('L10 10')).toEqual([]);
    expect(parsePathData('')).toEqual([]);
    expect(reparse('M0 0L5 5L1e999 3')).toBe('M0 0L5 5');
  });
  it('merges a closing point that repeats the start and keeps its handle', () => {
    const [circle] = parsePathData('M10 0A10 10 0 0 1 10 20A10 10 0 0 1 10 0Z');
    expect(circle.closed).toBe(true);
    expect(circle.nodes).toHaveLength(4);
    expect(circle.nodes.every(n => n.hin && n.hout && n.smooth)).toBe(true);
  });
  it('draws a straight line for an arc without a radius', () => expect(reparse('M0 0A0 5 0 0 1 10 0')).toBe('M0 0L10 0'));
});

describe('round trip', () => {
  it('survives write, read, write', () => {
    const subs: SubPath[] = [
      { closed: true, nodes: [{ x: 0, y: 0, hout: { x: 5, y: -5 } }, { x: 20, y: 0 }, { x: 20, y: 20, hin: { x: 25, y: 15 } }] },
      { closed: false, nodes: [{ x: 1.234, y: 2 }, { x: 3, y: 4, hin: { x: 2, y: 9 } }] },
    ];
    const once = toPathData(subs);
    expect(reparse(once)).toBe(once);
  });
  it('closes with a curve when the closing side has handles', () => {
    expect(toPathData([{ closed: true, nodes: [{ x: 0, y: 0 }, { x: 10, y: 0, hout: { x: 10, y: 10 } }] }])).toBe('M0 0L10 0C10 10 0 0 0 0Z');
  });
  it('scales each axis', () => expect(toPathData(parsePathData('M0 0L10 10'), 2, 3)).toBe('M0 0L20 30'));
});

describe('measuring', () => {
  const circle = parsePathData('M100 50A50 50 0 0 1 0 50A50 50 0 0 1 100 50Z')[0];
  it('gets the length of a circle', () => expect(subPathLength(circle)).toBeCloseTo(2 * Math.PI * 50, 1));
  it('includes the bulge of curves in the bounds', () => expect(pathBounds(parsePathData('M0 0C0 40 100 40 100 0')).h).toBeCloseTo(30));
  it('slices to the asked length, also across the start of a closed outline', () => {
    const total = subPathLength(circle);
    expect(subPathLength(slicePath(circle, 10, 60))).toBeCloseTo(50, 2);
    const wrapped = slicePath(circle, total - 20, total + 20);
    expect(subPathLength(wrapped)).toBeCloseTo(40, 2);
    expect(wrapped.nodes[0].y).toBeCloseTo(100 - wrapped.nodes.at(-1)!.y, 2);
  });
  it('finds where a point lies along the outline', () => {
    const square = parsePathData('M0 0H100V100H0Z')[0];
    expect(lengthNear(square, { x: 100, y: 50 })).toBeCloseTo(150, 0);
    expect(outlineLength([square, square])).toBe(800);
  });
});
