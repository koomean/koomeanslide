import { describe, expect, it } from 'vitest';
import { makeDeck, makeGroup, makeLine, makeSlide, makeStroke, makeText, makeTextElement, presetShape } from '../src/model/factory';
import { apply, corners, IDENTITY, type Box } from '../src/model/transform';
import { layoutCurve } from '../src/render/text/curve';
import { textHeight } from '../src/render/text/layout';
import type { Pt, SlideElement, TextElement } from '../src/model/types';
import { adjustPoints, dragAdjust } from '../src/editor/canvas/adjust';
import { GRIPS, isCorner, normalAngle, resizeBox, skewBox, snapAngle } from '../src/editor/canvas/boxMath';
import { resizedElement, textMode } from '../src/editor/canvas/gestures/resize';
import { elementsInArea, hitTest } from '../src/editor/canvas/hit';
import { lineEnds, moveLineEnd, setLineEnds, straighten } from '../src/editor/canvas/lineMath';
import { snapBox, snapPoint, snapTargets } from '../src/editor/canvas/snap';
import { locate } from '../src/editor/canvas/tree';
import { toStretched } from '../src/editor/canvas/text/stretch';
import { besideCover, clampPan, fitZoom, originOf, zoomedView } from '../src/editor/canvas/view';
import { cropOf, draftOf, panPicture, resizeFrame, zoomOf, zoomPicture } from '../src/editor/canvas/tools/crop';
import { outlineOf, writeOutline } from '../src/editor/canvas/tools/nodes';

const theme = makeDeck().theme, none = { shift: false, alt: false, mod: false };
const box = (o: Partial<Box> = {}): Box => ({ x: 100, y: 80, w: 200, h: 120, rotation: 0, skewX: 0, skewY: 0, flipX: false, flipY: false, ...o });
const apart = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
/** corner of the box at fractions fx, fy, in slide space */
const cornerAt = (b: Box, fx: number, fy: number): Pt => {
  const [a, c, d, e] = corners(b as unknown as SlideElement), mix = (p: Pt, q: Pt, k: number) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
  return mix(mix(a, c, fx), mix(e, d, fx), fy);
};

describe('resizing', () => {
  it('keeps the opposite side in place for every handle, turn, skew and mirror', () => {
    for (const rotation of [0, 33, 90, -47, 180]) for (const skewX of [0, 20]) for (const flipX of [false, true]) for (const grip of GRIPS) {
      const from = box({ rotation, skewX, flipX }), to = resizeBox(from, grip, { x: grip.hx * 200 + 37, y: grip.hy * 120 + 23 });
      expect(apart(cornerAt(from, 1 - grip.hx, 1 - grip.hy), cornerAt(to, 1 - grip.hx, 1 - grip.hy))).toBeLessThan(1e-6);
    }
  });
  it('stretches freely, keeps proportions on request and grows about the middle with centre', () => {
    const grip = { hx: 1, hy: 1 } as const;
    expect(resizeBox(box(), grip, { x: 300, y: 130 })).toMatchObject({ w: 300, h: 130 });
    const even = resizeBox(box(), grip, { x: 400, y: 240 }, { ratio: true });
    expect(even.w / even.h).toBeCloseTo(200 / 120);
    const middle = resizeBox(box({ rotation: 30 }), grip, { x: 250, y: 150 }, { centre: true });
    expect(apart(cornerAt(middle, 0.5, 0.5), cornerAt(box({ rotation: 30 }), 0.5, 0.5))).toBeLessThan(1e-6);
  });
  it('mirrors through zero only where that is allowed', () => {
    const grip = { hx: 1, hy: 0.5 } as const;
    expect(resizeBox(box(), grip, { x: -150, y: 0 }, { flip: true })).toMatchObject({ w: 150, flipX: true, x: -50 });
    const turned = box({ rotation: 40, skewX: 10 }), past = resizeBox(turned, { hx: 1, hy: 1 }, { x: -90, y: -70 }, { flip: true });
    expect(past).toMatchObject({ flipX: true, flipY: true });
    expect(apart(cornerAt(turned, 0, 0), cornerAt(past, 0, 0))).toBeLessThan(1e-6);
    expect(resizeBox(box(), grip, { x: -150, y: 0 }, { minW: 12 })).toMatchObject({ w: 12, flipX: false, x: 100 });
  });
  it('skews one side and leaves the other where it was', () => {
    for (const grip of GRIPS.filter(g => !isCorner(g))) {
      const from = box({ rotation: 25 }), to = skewBox(from, grip, { x: 40, y: 12 }, true);
      expect(apart(cornerAt(from, 1 - grip.hx, 1 - grip.hy), cornerAt(to, 1 - grip.hx, 1 - grip.hy))).toBeLessThan(1e-6);
      expect(Math.abs(to.skewX) + Math.abs(to.skewY)).toBeGreaterThan(1);
    }
  });
  it('settles on right angles, and on 15 degrees with Shift', () => {
    expect(snapAngle(88.4, false, false)).toBe(90);
    expect(snapAngle(88.4, false, true)).toBe(88.4);
    expect(snapAngle(52, true, false)).toBe(45);
    expect(normalAngle(270)).toBe(-90);
  });
});

describe('text boxes', () => {
  const el = makeTextElement(makeText('A line of words that is long enough to wrap', { size: 24 }), 100, 100, 300, 80);
  it('wraps with side handles, scales with corners, stretches with Ctrl', () => {
    expect(textMode(el, { hx: 1, hy: 0.5 }, none)).toBe('wrap');
    expect(textMode(el, { hx: 1, hy: 1 }, none)).toBe('scale');
    expect(textMode(el, { hx: 1, hy: 1 }, { mod: true, shift: false })).toBe('stretch');
  });
  it('scales letters with the box and keeps the corner', () => {
    const big = resizedElement(el, { hx: 1, hy: 1 }, { x: 600, y: 160 }, none, theme);
    expect(big.type === 'text' && big.text.style.size).toBeCloseTo(48, 0);
    expect([big.x, big.y]).toEqual([100, 100]);
  });
  it('gets taller or shorter with the top and bottom handles and leaves the letters alone', () => {
    const top = { hx: 0.5, hy: 0 } as const, bottom = { hx: 0.5, hy: 1 } as const, needs = textHeight(el.text, el.w, theme);
    for (const rotation of [0, 30, 180]) for (const flipY of [false, true]) for (const grip of [top, bottom]) {
      const from = { ...el, h: needs, rotation, flipY }, to = resizedElement(from, grip, { x: 150, y: grip.hy ? needs + 70 : -70 }, none, theme) as TextElement;
      expect(to).toMatchObject({ w: 300, text: { ...el.text, minHeight: to.h } });
      expect(to.h).toBeCloseTo(needs + 70);
      expect(apart(cornerAt(from, 0.5, 1 - grip.hy), cornerAt(to, 0.5, 1 - grip.hy))).toBeLessThan(1e-6);
      // Back again: the text is the limit, and there the box follows the text as before.
      const back = resizedElement(to, grip, { x: 150, y: grip.hy ? -500 : 900 }, none, theme) as TextElement;
      expect(back.h).toBeCloseTo(needs);
      expect(back.text.minHeight).toBeUndefined();
    }
  });
  it('keeps the height set by hand when lines wrap anew, and scales it at the corners and in groups', () => {
    const tall = { ...el, h: 200, text: { ...el.text, minHeight: 200 } };
    expect(resizedElement(tall, { hx: 1, hy: 0.5 }, { x: 400, y: 0 }, none, theme)).toMatchObject({ w: 400, h: 200, text: { minHeight: 200 } });
    const big = resizedElement(tall, { hx: 1, hy: 1 }, { x: 600, y: 400 }, none, theme) as TextElement;
    expect([big.h, big.text.minHeight]).toEqual([400, 400]);
    const group = resizedElement(makeGroup([tall], 0, 0, 400, 300), { hx: 0.5, hy: 1 }, { x: 0, y: 600 }, none, theme);
    expect(group).toMatchObject({ h: 600, children: [{ h: 400, text: { minHeight: 400, style: { size: 24 } } }] });
    expect(toStretched(tall, theme).text.minHeight).toBeUndefined();
  });
  it('changes only the box when a side of curved text is pulled', () => {
    const bent = { ...el, text: { ...el.text, fit: 'none' as const, curve: { type: 'arc' as const, amount: 40 } } };
    for (const grip of GRIPS) expect(textMode(bent, grip, none)).toBe(isCorner(grip) ? 'scale' : 'box');
  });
  it('turns into stretched text that fills any box', () => {
    const loose = toStretched(el, theme), wide = resizedElement(loose, { hx: 1, hy: 1 }, { x: 640, y: 60 }, none, theme);
    expect([loose.x, loose.y]).toEqual([el.x, el.y]);
    expect(wide).toMatchObject({ w: 640, h: 60, text: { fit: 'stretch' } });
  });
});

describe('snapping', () => {
  const deck = makeDeck(), a = presetShape('rect', 100, 100, 100, 100, { id: 'a' }), b = presetShape('rect', 260, 100, 100, 100, { id: 'b' });
  const targets = snapTargets([a, b], deck, new Set());
  it('pulls edges and centres together and says how', () => {
    const s = snapBox({ x: 103, y: 300, w: 60, h: 60 }, targets, 6);
    expect(s.dx).toBe(-3);
    expect(s.guides.length).toBeGreaterThan(0);
    expect(snapBox({ x: 1280 / 2 - 28, y: 500, w: 60, h: 60 }, targets, 6).dx).toBe(-2);
  });
  it('repeats the space between two neighbours', () => {
    const s = snapBox({ x: 422, y: 104, w: 100, h: 100 }, targets, 6);
    expect(s.dx).toBe(-2);
    expect(s.guides.filter(g => g.kind === 'gap')).toHaveLength(2);
  });
  it('leaves things alone outside the reach, and ignores the moving elements', () => {
    expect(snapBox({ x: 500, y: 500, w: 33, h: 33 }, snapTargets([a], deck, new Set(['a'])), 4)).toMatchObject({ dx: 0, dy: 0 });
  });
  it('finds the centre of an element for line ends', () => {
    expect(snapPoint({ x: 153, y: 148 }, targets, 6)).toMatchObject({ p: { x: 150, y: 150 }, exact: true });
  });
});

describe('finding what was clicked', () => {
  const ring = presetShape('ellipse', 0, 0, 200, 200, { id: 'ring', fill: { type: 'none' }, stroke: makeStroke('@text', 8) }), under = presetShape('rect', 80, 80, 40, 40, { id: 'under' });
  it('lets clicks through the empty middle of an outline', () => {
    expect(hitTest([under, ring], { x: 100, y: 100 }, theme, 4)?.el.id).toBe('under');
    expect(hitTest([under, ring], { x: 1, y: 100 }, theme, 4)?.el.id).toBe('ring');
    expect(hitTest([ring], { x: 100, y: 100 }, theme, 4)?.el.id).not.toBe('ring');
  });
  it('follows the letters of curved text', () => {
    const body = { ...makeText('An arch of words', { size: 40 }, {}, { fit: 'none', vAlign: 'middle' }), curve: { type: 'arc' as const, amount: 60 } };
    const arch = makeTextElement(body, 0, 0, 500, 300, { id: 'arch' }), below = presetShape('rect', 210, 200, 80, 60, { id: 'below' });
    const { glyphs } = layoutCurve(body, 500, 300, theme), g = glyphs[Math.floor(glyphs.length / 2)], p = apply(g.matrix, { x: g.width / 2, y: -8 });
    expect(hitTest([below, arch], p, theme, 4)?.el.id).toBe('arch');
    expect(hitTest([below, arch], { x: 250, y: 240 }, theme, 4)?.el.id).toBe('below');
  });
  it('knows the groups around an element', () => {
    const g = makeGroup([presetShape('rect', 0, 0, 50, 50, { id: 'child' })], 300, 300, 50, 50, { id: 'g' });
    expect(hitTest([g], { x: 320, y: 320 }, theme, 4)?.chain).toEqual(['g', 'child']);
  });
  it('takes everything the marquee touches, by outline and not by bounding box', () => {
    const turned = presetShape('rect', 400, 100, 200, 20, { id: 'turned', rotation: 45 });
    expect(elementsInArea([under, turned], { x: 60, y: 60, w: 30, h: 30 })).toEqual(['under']);
    expect(elementsInArea([turned], { x: 420, y: 160, w: 20, h: 20 }, IDENTITY)).toEqual([]);
    expect(elementsInArea([turned], { x: 490, y: 100, w: 20, h: 20 })).toEqual(['turned']);
  });
});

describe('lines', () => {
  it('moves one end and leaves the other', () => {
    const el = makeLine({ x: 10, y: 20 }, { x: 110, y: 90 });
    setLineEnds(el, moveLineEnd(el, lineEnds(el), 'b', { x: -40, y: 300 }));
    const e = lineEnds(el);
    expect(apart(e.a, { x: 10, y: 20 }) + apart(e.b, { x: -40, y: 300 })).toBeLessThan(1e-6);
  });
  it('straightens to 45 degrees', () => {
    const p = straighten({ x: 0, y: 0 }, { x: 100, y: 92 });
    expect(p.x).toBeCloseTo(p.y);
  });
});

describe('shape handles', () => {
  it('come back to the value they show', () => {
    for (const [preset, adj] of [['roundRect', { r: 0.2 }], ['star', {}], ['rightArrow', {}], ['donut', {}], ['triangle', {}], ['pie', {}]] as const) {
      const at = adjustPoints(preset, 200, 120, adj);
      at.forEach((p, i) => {
        const next = dragAdjust(preset, 200, 120, adj, i, p), again = adjustPoints(preset, 200, 120, next)[i];
        expect(apart(p, again), `${preset} ${i}`).toBeLessThan(0.5);
      });
    }
  });
  it('turns the corner radius', () => {
    const [p] = adjustPoints('roundRect', 200, 120, { r: 0.1 });
    expect(dragAdjust('roundRect', 200, 120, { r: 0.1 }, 0, { x: p.x + 20, y: p.y }).r).toBeGreaterThan(0.2);
  });
});

describe('view', () => {
  const canvas = { w: 1000, h: 700 }, slide = { w: 1280, h: 720 };
  it('fits the slide with a margin', () => {
    const z = fitZoom(canvas, slide);
    expect(z * 1280).toBeLessThan(1000 - 40);
    expect(fitZoom({ w: 0, h: 0 }, slide)).toBe(1);
  });
  it('zooms about the pointer', () => {
    const view = { zoom: 0.7, x: 0, y: 0, fit: true }, at = { x: 620, y: 400 }, next = zoomedView(view, 1.1, at, canvas, slide);
    const under = (v: typeof view) => { const o = originOf(v, canvas, slide); return { x: (at.x - o.x) / v.zoom, y: (at.y - o.y) / v.zoom }; };
    expect(apart(under(view), under(next))).toBeLessThan(1e-6);
    expect(next.fit).toBe(false);
    expect(zoomedView(view, 99, at, canvas, slide).zoom).toBe(8);
  });
  it('brings what is selected out from under a panel, but never pushes its left edge off the canvas', () => {
    const covered = { w: 628, h: 1084, cover: 320 }, view = { zoom: 0.4, x: 0, y: 0, fit: true };
    const edges = (area: { x: number; y: number; w: number; h: number }) => { const o = originOf({ ...view, x: besideCover(view, area, covered, slide) }, covered, slide); return [o.x + area.x * 0.4, o.x + (area.x + area.w) * 0.4].map(Math.round); };
    expect(besideCover(view, { x: 40, y: 0, w: 300, h: 100 }, covered, slide)).toBe(0);
    expect(edges({ x: 900, y: 0, w: 380, h: 720 })).toEqual([140, 292]);
    expect(edges({ x: 100, y: 0, w: 1100, h: 100 })[0]).toBe(16);
    const far = besideCover(view, { x: 900, y: 0, w: 380, h: 720 }, covered, slide);
    expect(clampPan(far, 0, 0.4, covered, slide).x).toBe(far);
  });
});

describe('cropping', () => {
  const el = { w: 300, h: 200, crop: { x: 0.25, y: 0.1, w: 0.5, h: 0.8 } };
  it('goes to a draft and back', () => {
    const c = cropOf(draftOf(el));
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(c[k]).toBeCloseTo(el.crop[k]);
  });
  it('never shows space beside the picture', () => {
    for (const draft of [panPicture(draftOf(el), { x: 9999, y: -9999 }), zoomPicture(draftOf(el), 0.01), resizeFrame(draftOf(el), { hx: 1, hy: 1 }, { x: 5000, y: 5000 }, none)]) {
      const c = cropOf(draft);
      expect(Math.min(c.x, c.y)).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.max(c.x + c.w, c.y + c.h)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
  it('zooms by the factor asked for', () => expect(zoomOf(zoomPicture(draftOf(el), 3))).toBeCloseTo(3));
});

describe('points', () => {
  it('keep their place on the slide when the box follows a moved point', () => {
    const star = presetShape('star', 300, 200, 160, 120, { id: 's', rotation: 30, flipX: true }), slide = makeSlide({ elements: [star] });
    const list = outlineOf(star), place = (i: number) => { const n = outlineOf(star)[0].nodes[i], at = locate(slide, 's')!; return cornerAt(at.el as unknown as Box, n.x / at.el.w, n.y / at.el.h); };
    const before = [2, 3, 6].map(place);
    list[0].nodes[0] = { ...list[0].nodes[0], x: 240, y: -60 };
    writeOutline(star, list);
    [2, 3, 6].map(place).forEach((p, i) => expect(apart(p, before[i])).toBeLessThan(0.01));
    expect(star.geom.kind).toBe('path');
  });
});
