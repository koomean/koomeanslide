import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME, makeGroup, makeImage, makeLine, makeShape, makeText, makeTextElement, presetShape, solid,
} from '../src/model/factory';
import type { Geometry, ImageElement, Pt, ShapeElement, SlideElement, SubPath } from '../src/model/types';
import { apply, elementMatrix, invert } from '../src/model/transform';
import { insideOutline, pathBounds, signedArea } from '../src/geometry/cubic';
import { combineElements, elementOutline, islands, type BooleanOp } from '../src/geometry/boolean';
import { ellipsePath } from '../src/geometry/outline';

const run = (op: BooleanOp, ...els: SlideElement[]) => combineElements(op, els, DEFAULT_THEME);
const area = (el: SlideElement): number => Math.abs(elementOutline(el).reduce((n, s) => n + signedArea(s), 0));
const bounds = (el: SlideElement) => pathBounds(elementOutline(el))!;
/** Even-odd test in the parent's space. */
const covers = (el: SlideElement, p: Pt) => elementOutline(el).filter((s: SubPath) => insideOutline(s, p)).length % 2 === 1;
const geomOf = (el: SlideElement): Geometry => (el.type === 'image' ? el.mask : (el as ShapeElement).geom);
const near = (a: number, b: number, tolerance = 0.5) => expect(Math.abs(a - b)).toBeLessThan(tolerance);

const a = presetShape('rect', 0, 0, 100, 100, { fill: solid('#ff0000'), name: 'back' });
const b = presetShape('rect', 60, 40, 100, 100, { fill: solid('#0000ff'), name: 'front' });

describe('combining two rectangles', () => {
  it('unites into one path with the back element as its style', async () => {
    const [u, ...rest] = await run('union', a, b);
    expect(rest).toEqual([]);
    expect(u).toMatchObject({ id: a.id, type: 'shape', name: 'back', fill: solid('#ff0000'), morphKey: a.morphKey });
    expect(geomOf(u).kind).toBe('path');
    near(area(u), 20_000 - 40 * 60);
    expect(bounds(u)).toEqual({ x: 0, y: 0, w: 160, h: 140 });
    expect(u).toMatchObject({ x: 0, y: 0, w: 160, h: 140 });
  });

  it('subtracts everything in front from the back-most element', async () => {
    const c = presetShape('rect', 0, 0, 20, 20);
    const [s] = await run('subtract', a, b, c);
    near(area(s), 10_000 - 2_400 - 400);
    expect(covers(s, { x: 80, y: 80 })).toBe(false);
    expect(covers(s, { x: 30, y: 80 })).toBe(true);
  });

  it('intersects and excludes', async () => {
    const [i] = await run('intersect', a, b);
    expect(bounds(i)).toEqual({ x: 60, y: 40, w: 40, h: 60 });
    const [x] = await run('exclude', a, b);
    near(area(x), 20_000 - 2 * 2_400);
    expect(covers(x, { x: 80, y: 60 })).toBe(false);
  });

  it('gives nothing when nothing is left', async () => {
    expect(await run('intersect', a, presetShape('rect', 500, 500, 10, 10))).toEqual([]);
    expect(await run('subtract', a, presetShape('rect', -10, -10, 200, 200))).toEqual([]);
  });

  it('does not change its input', async () => {
    const before = structuredClone([a, b]);
    await run('union', a, b);
    expect([a, b]).toEqual(before);
  });
});

describe('fragment', () => {
  it('makes one element per region, styled by the top-most cover', async () => {
    const pieces = await run('fragment', a, b);
    expect(pieces).toHaveLength(3);
    const overlap = pieces.find(p => covers(p, { x: 80, y: 60 })) as ShapeElement;
    expect(overlap.fill).toEqual(solid('#0000ff'));
    near(area(overlap), 2_400);
    near(pieces.reduce((n, p) => n + area(p), 0), 20_000 - 2_400);
    expect(pieces.map(p => p.id)).toContain(a.id);
    expect(pieces.map(p => p.id)).toContain(b.id);
    expect(new Set(pieces.map(p => p.id)).size).toBe(3);
  });

  it('splits crossing bars into five and three circles into seven', async () => {
    const cross = await run('fragment', presetShape('rect', 0, 40, 100, 20), presetShape('rect', 40, 0, 20, 100));
    expect(cross).toHaveLength(5);
    const circles = await run('fragment', presetShape('ellipse', 0, 0, 100, 100), presetShape('ellipse', 60, 0, 100, 100), presetShape('ellipse', 30, 50, 100, 100));
    expect(circles).toHaveLength(7);
  });

  it('drops slivers', async () => {
    const pieces = await run('fragment', a, presetShape('rect', 0.002, 0, 99.997, 100));
    expect(pieces).toHaveLength(1);
  });
});

describe('outlines', () => {
  it('keeps curves as curves', async () => {
    const [u] = await run('union', presetShape('ellipse', 0, 0, 100, 100), presetShape('ellipse', 50, 0, 100, 100));
    const g = geomOf(u) as Extract<Geometry, { kind: 'path' }>;
    expect(g.subpaths[0].nodes.length).toBeLessThan(12);
    expect(g.subpaths[0].nodes.every(n => n.hin || n.hout)).toBe(true);
    // Two unit circles half a diameter apart.
    const lens = 2 * 2500 * Math.acos(0.5) - 50 * Math.sqrt(1 - 0.25) * 50;
    near(area(u), 2 * Math.PI * 2500 - lens, 10);
  });

  it('keeps the hole of a donut', async () => {
    const donut = presetShape('donut', 0, 0, 100, 100, {}, { hole: 0.5 });
    const [u] = await run('union', donut, presetShape('rect', 80, 40, 100, 20));
    expect(covers(u, { x: 50, y: 50 })).toBe(false);
    expect(covers(u, { x: 10, y: 50 })).toBe(true);
    const [cut] = await run('intersect', donut, presetShape('rect', 0, 0, 50, 100));
    near(area(cut), (Math.PI * (2500 - 625)) / 2, 5);
    const pieces = await run('fragment', presetShape('rect', 0, 0, 100, 100), donut);
    expect(pieces.some(p => covers(p, { x: 50, y: 50 }))).toBe(true);
    expect(pieces.length).toBe(6); // ring, middle, four corners
  });

  it('respects the even-odd rule of a path', async () => {
    const nested: Geometry = {
      kind: 'path', vw: 100, vh: 100, evenOdd: true, subpaths: [ellipsePath(50, 50, 50, 50), ellipsePath(50, 50, 20, 20)],
    };
    const [r] = await run('intersect', makeShape(nested, 0, 0, 100, 100), presetShape('rect', 0, 0, 100, 100));
    near(area(r), Math.PI * (2500 - 400), 5);
  });

  it('finds islands and the holes that belong to them', () => {
    const set = [ellipsePath(50, 50, 50, 50), ellipsePath(50, 50, 30, 30), ellipsePath(50, 50, 10, 10), ellipsePath(200, 50, 20, 20)];
    expect(islands(set).map(p => p.length).sort()).toEqual([1, 1, 2]);
  });
});

describe('rotated, skewed and flipped elements', () => {
  const tilted = presetShape('rect', 100, 100, 200, 80, { rotation: 30, skewX: 12, flipX: true, fill: solid('#123456') });
  const cutter = presetShape('ellipse', 150, 90, 90, 90, { rotation: 15 });

  it('works in the shared space and keeps the frame of the source', async () => {
    const [r] = await run('subtract', tilted, cutter);
    expect(r).toMatchObject({ rotation: 30, skewX: 12, flipX: true });
    const expected = (p: Pt) => covers(tilted, p) && !covers(cutter, p);
    let checked = 0;
    for (let x = 80; x < 320; x += 13) {
      for (let y = 50; y < 230; y += 11) {
        const p = { x, y };
        const edge = [tilted, cutter].some(el => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => covers(el, { x: x + dx, y: y + dy }) !== covers(el, p)));
        if (edge) continue;
        expect(covers(r, p)).toBe(expected(p));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it('flattens groups, at any depth', async () => {
    const child = presetShape('rect', 10, 10, 40, 40, { opacity: 0.5, fill: solid('#00ff00') });
    const group = makeGroup([makeGroup([child], 20, 0, 60, 60, { rotation: 20, opacity: 0.5 })], 100, 0, 100, 60, { rotation: 45, flipY: true });
    const before = bounds(group);
    const [u] = await run('union', group, presetShape('rect', 0, 0, 10, 10));
    expect(u.type).toBe('shape');
    expect(u.opacity).toBeCloseTo(0.25, 6);
    near(area(u), 1700);
    const [i] = await run('intersect', group, presetShape('rect', -500, -500, 2000, 2000));
    for (const k of ['x', 'y', 'w', 'h'] as const) near(bounds(i)[k], before[k], 0.01);
  });
});

describe('pictures', () => {
  const asset = 'a'.repeat(64);
  /** Where a point of the picture (fractions) lands in the parent's space. */
  const pixel = (el: ImageElement, u: number, v: number) =>
    apply(elementMatrix(el), { x: ((u - el.crop.x) / el.crop.w) * el.w, y: ((v - el.crop.y) / el.crop.h) * el.h });

  it('cuts a rotated, cropped and flipped picture without moving a pixel', async () => {
    const pic = makeImage(asset, 50, 50, 300, 200, { rotation: 25, flipX: true, crop: { x: 0.1, y: 0.2, w: 0.6, h: 0.5 } });
    const [cut] = await run('intersect', pic, presetShape('ellipse', 120, 80, 120, 120)) as ImageElement[];
    expect(cut).toMatchObject({ type: 'image', assetId: asset, rotation: 25, flipX: true });
    expect(cut.w).toBeLessThan(pic.w);
    for (const [u, v] of [[0.2, 0.3], [0.5, 0.5], [0.65, 0.4]]) {
      const p = pixel(pic, u, v), q = pixel(cut, u, v);
      near(p.x, q.x, 1e-6);
      near(p.y, q.y, 1e-6);
    }
  });

  it('keeps picture pieces as pictures in a fragment', async () => {
    const pic = makeImage(asset, 0, 0, 100, 100);
    const pieces = await run('fragment', presetShape('rect', 50, 0, 100, 100), pic);
    // Its own half and the overlap it lies on top of; the rest of the rectangle stays a shape.
    expect(pieces.map(p => [p.type, Math.round(bounds(p).x)]).sort()).toEqual([['image', 0], ['image', 50], ['shape', 100]]);
    const pieces2 = await run('fragment', pic, presetShape('rect', 25, 25, 50, 50, { fill: solid('#ff0000') }));
    expect(pieces2.map(p => p.type)).toEqual(['image', 'shape']);
    expect(covers(pieces2[0], { x: 50, y: 50 })).toBe(false);
  });

  it('covers a union that reaches past the picture', async () => {
    const pic = makeImage(asset, 0, 0, 100, 100);
    const [u] = await run('union', pic, presetShape('rect', 50, 25, 100, 50)) as ImageElement[];
    expect(u.w).toBeCloseTo(150, 6);
    expect(u.crop.x).toBeGreaterThanOrEqual(0);
    expect(u.crop.x + u.crop.w).toBeLessThanOrEqual(1 + 1e-9);
    // Pixels stay square.
    expect((u.w / u.crop.w) / (u.h / u.crop.h)).toBeCloseTo(1, 6);
  });
});

describe('what has no area', () => {
  const plain = makeTextElement(makeText('hello'), 0, 0, 100, 40);

  it('uses a filled text box as a rectangle and keeps its text', async () => {
    const panel = makeTextElement(makeText('สวัสดี'), 0, 0, 100, 40, { fill: solid('@accent1') });
    const [r] = await run('subtract', panel, presetShape('rect', 80, 0, 100, 100)) as ShapeElement[];
    expect(r.type).toBe('shape');
    expect(r.w).toBeCloseTo(80, 6);
    expect(r.text?.paragraphs[0].runs[0].text).toBe('สวัสดี');
  });

  it('returns plain text and open lines untouched, so nothing is lost', async () => {
    const line = makeLine({ x: 0, y: 0 }, { x: 50, y: 50 });
    const out = await run('union', plain, a, line, b);
    expect(out).toHaveLength(3);
    expect(out[0]).toBe(plain);
    expect(out[1].id).toBe(a.id);
    expect(out[2]).toBe(line);
    expect(await run('union', a, plain)).toEqual([a, plain]);
    expect(await run('union', a, makeGroup([plain, b], 0, 0, 200, 200))).toHaveLength(2);
  });

  it('accepts a line that closes on itself', async () => {
    const loop = makeLine({ x: 50, y: 0 }, { x: 50, y: 0 }, { kind: 'curve', c1: { x: 150, y: 100 }, c2: { x: -150, y: 100 } });
    const [r] = await run('union', loop, presetShape('rect', 40, 40, 20, 20));
    expect(r.type).toBe('shape');
    expect(area(r)).toBeGreaterThan(1000);
  });
});

it('maps local outlines through the element matrix', () => {
  const el = presetShape('rect', 10, 20, 100, 50, { rotation: 90 });
  const back = invert(elementMatrix(el));
  const local = elementOutline(el)[0].nodes.map(n => apply(back, n));
  near(local[1].x, 100, 1e-6);
  near(bounds(el).w, 50, 1e-6);
});
