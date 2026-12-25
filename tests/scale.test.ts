import { describe, expect, it } from 'vitest';
import { makeAnimation, makeDeck, makeGroup, makeImage, makeLine, makeSlide, makeStroke, makeText, makeTextElement, presetShape, solid } from '../src/model/factory';
import { elementBounds, resizeElement } from '../src/model/transform';
import type { Animation, SlideElement, TextEffects } from '../src/model/types';
import { createEffect, EFFECTS } from '../src/engine';
import { scaleAnimation, scaledCopy, scaleElement } from '../src/engine/scale';
import { setSlideSize } from '../src/editor/actions';
import { fitSlide } from '../src/editor/panels/slideTransfer';
import { openDeck, undo, useEditor } from '../src/editor/store';

const effects: TextEffects = {
  outline: { color: '#000000', width: 3, hollow: true }, shadow: { dx: 4, dy: 5, blur: 6, color: '#000000' }, neon: { color: '#ff0000', intensity: 0.5 },
  glass: { tint: '#ffffff', opacity: 0.5, shine: 0.7 }, echo: { dx: 7, dy: 8, count: 3, color: '#000000' }, extrude: { depth: 9, angle: 45, color: '#000000' },
  glitch: { offset: 11, colorA: '#ff0000', colorB: '#00ff00' }, background: { color: '#ffffff', padding: 12, radius: 13 },
};
/** One of everything that has a size. */
function sample(): SlideElement[] {
  const text = { ...makeText('Hello', { size: 40 }), effects: structuredClone(effects), curve: { type: 'arc' as const, amount: 30 } };
  text.paragraphs[0] = { ...text.paragraphs[0], spaceBefore: 6, spaceAfter: 7, runs: [{ text: 'Hello', style: { size: 50, letterSpacing: 0.05 } }] };
  const look = { shadow: { dx: 3, dy: 4, blur: 5, spread: 6, color: '#000000' }, glass: { blur: 14, tint: '#ffffff', saturation: 1.4, edge: 0.4 }, blur: 8, stroke: makeStroke('#000000', 2) };
  const image = { ...makeImage('p', 10, 20, 200, 100), ...look };
  image.filters = { ...image.filters, blur: 9 };
  return [
    { ...makeTextElement(text, 10, 20, 300, 80), ...look, radius: 15 },
    { ...presetShape('roundRect', 30, 40, 200, 100), ...look, rotation: 30, text: structuredClone(text) },
    image,
    { ...makeLine({ x: 0, y: 0 }, { x: 100, y: 50 }), kind: 'curve', c1: { x: 30, y: 5 }, c2: { x: 60, y: 45 } },
    makeGroup([{ ...presetShape('rect', 5, 6, 50, 60), ...look }], 100, 100, 200, 200),
  ];
}
/** Numbers that say something else than a length: factors, fractions, angles, counts. */
const NOT_PX = new Set(['rotation', 'skewX', 'skewY', 'opacity', 'weight', 'letterSpacing', 'lineHeight', 'level', 'intensity', 'shine', 'count', 'angle', 'saturation', 'edge',
  'brightness', 'contrast', 'hue', 'grayscale', 'sepia', 'amount']);
function compare(a: unknown, b: unknown, k: number, path: string): void {
  if (typeof a === 'number') { const key = path.split('.').at(-1)!, same = NOT_PX.has(key) || /\.(adj|crop)\./.test(path); expect(b, path).toBeCloseTo(same ? a : a * k, 6); return; }
  if (!a || typeof a !== 'object') { expect(b, path).toBe(a); return; }
  for (const [key, v] of Object.entries(a)) compare(v, (b as Record<string, unknown>)[key], k, /^\d+$/.test(key) ? `${path}[]` : `${path}.${key}`);
}
const x = (a: Animation) => a.tracks![0].keys.map(key => key.value);

describe('scaling', () => {
  it('scales every length of an element and nothing else', () => {
    for (const el of sample()) {
      const before = structuredClone(el), copy = scaledCopy(el, 1.5);
      expect(el).toEqual(before);
      compare(el, copy, 1.5, el.type);
      scaleElement(el, 1.5);
      expect(el).toEqual(copy);
    }
  });
  it('keeps every effect in proportion to the slide', () => {
    const k = 1.75, box = { x: 200, y: 150, w: 300, h: 120 }, slide = { w: 1280, h: 720 }, times = (r: typeof box) => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k });
    for (const def of Object.values(EFFECTS)) {
      for (const own of [true, false]) {
        const anim = createEffect(def.cls, def.id, 'e');
        if (!own) anim.options = {}; // an older file may leave options out
        const large = structuredClone(anim);
        scaleAnimation(large, k);
        for (const p of [0, 0.2, 0.55, 0.9, 1]) {
          const ctx = { index: 0, count: 1, color: (c: string) => c, ink: 0 };
          const a = def.frame(p, { ...ctx, options: anim.options, box, slide }), b = def.frame(p, { ...ctx, options: large.options, box: times(box), slide: { w: slide.w * k, h: slide.h * k } });
          // Leaving the slide adds a fixed 2 px, so the scaled one may be that much off.
          // The whip has a touch of motion blur of its own, which no deck stores.
          for (const key of ['x', 'y', 'blur'] as const) if (key !== 'blur' || !def.id.startsWith('whip')) expect(Math.abs((b[key] ?? 0) - (a[key] ?? 0) * k), `${def.id} ${key} at ${p}`).toBeLessThanOrEqual(2 * k);
          // A shake leans a little with its distance.
          for (const key of ['scaleX', 'scaleY', 'rotate', 'opacity', 'brightness', 'letterSpacing'] as const) if (key !== 'rotate' || def.id !== 'shake') expect(b[key], `${def.id} ${key} at ${p}`).toEqual(a[key]);
        }
      }
    }
  });
  it('scales paths and the keyframes that are lengths', () => {
    const path = createEffect('path', 'arc', 'e'), first = structuredClone(path.path!.nodes);
    scaleAnimation(path, 2);
    compare(first, path.path!.nodes, 2, 'node');
    const keys = makeAnimation('e', { cls: 'keyframes', effect: 'keyframes', tracks: (['x', 'y', 'blur', 'scale', 'rotate', 'letterSpacing'] as const).map(prop => ({ prop, keys: [{ at: 0.5, value: 10 }] })) });
    scaleAnimation(keys, 2);
    expect(keys.tracks!.map(t => t.keys[0])).toEqual([20, 20, 20, 10, 10, 10].map(value => ({ at: 0.5, value })));
  });
});

const animated = () => makeSlide({
  elements: sample().map((el, i) => ({ ...el, id: `e${i}` })),
  animations: [makeAnimation('e0', { cls: 'keyframes', effect: 'keyframes', tracks: [{ prop: 'x', keys: [{ at: 0, value: 0 }, { at: 1, value: 600 }] }] }), createEffect('entrance', 'floatIn', 'e1')],
});

describe('changing the slide size', () => {
  it('scales elements, movement, guides and grid evenly and centres them', () => {
    const slide = animated(), deck = makeDeck({ slides: [slide] });
    deck.settings.guides = [{ axis: 'x', at: 640 }, { axis: 'y', at: 100 }];
    deck.settings.grid = 20;
    openDeck(deck);
    setSlideSize(640, 480, 'fit'); // half as large, with 60 px above and below
    const now = useEditor.getState().deck!, [s] = now.slides;
    const el = s.elements[1], was = slide.elements[1];
    expect(el.type === 'shape' && [el.x, el.y, el.stroke!.width, el.blur, el.text!.effects.outline!.width]).toEqual([was.x / 2, was.y / 2 + 60, 1, 4, 1.5]);
    expect(x(s.animations[0])).toEqual([0, 300]);
    expect(s.animations[1].options.distance).toBe(30);
    expect([now.settings.guides, now.settings.grid]).toEqual([[{ axis: 'x', at: 320 }, { axis: 'y', at: 110 }], 10]);
    undo();
    expect(useEditor.getState().deck!.slides).toEqual(deck.slides);
  });
  it('does the same for slides that come from another deck, and lets a backdrop cover the slide', () => {
    const slide = animated();
    slide.elements.unshift({ ...presetShape('rect', 0, 0, 1280, 720, { fill: solid('#112233') }), stroke: makeStroke('#000000', 8) });
    fitSlide(slide, { w: 1280, h: 720 }, { w: 640, h: 480 });
    expect(slide.elements[0]).toMatchObject({ x: 0, y: 0, w: 640, h: 480, stroke: { width: 4 } });
    expect(slide.elements[1]).toMatchObject({ x: 5, y: 70, radius: 7.5 });
    expect(x(slide.animations[0])).toEqual([0, 300]);
  });
});

describe('resizing a group', () => {
  const inside = (rotation: number) => {
    const child = { ...presetShape('rect', 80, 40, 40, 20), rotation }, group = makeGroup([child], 0, 0, 200, 100);
    resizeElement(group, 400, 100);
    return elementBounds(group.children[0]);
  };
  it('widens a child that lies on its side along the group', () => {
    const near = (r: ReturnType<typeof inside>) => Object.values(r).map(v => Math.round(v * 100) / 100);
    expect(near(inside(0))).toEqual([160, 40, 80, 20]);
    expect(near(inside(180))).toEqual([160, 40, 80, 20]);
    // 20 wide and 40 high on screen, so it becomes 40 wide and keeps its height
    for (const turn of [90, -90, 270, 450]) expect(near(inside(turn)), `${turn}`).toEqual([180, 30, 40, 40]);
  });
  it('scales groups in groups and turned lines the same way', () => {
    const line = { ...makeLine({ x: 0, y: 0 }, { x: 40, y: 0 }), x: 30, y: 50, rotation: 90 }, inner = { ...makeGroup([line], 50, 0, 100, 100), rotation: 90 }, outer = makeGroup([inner], 0, 0, 200, 100);
    resizeElement(outer, 200, 200);
    // On screen the line runs across the outer group, whose width did not change.
    expect(outer.children[0]).toMatchObject({ x: 0, y: 50, w: 200, h: 100 });
    const kept = outer.children[0].type === 'group' ? outer.children[0].children[0] : null;
    expect(kept).toMatchObject({ type: 'line', w: 40, h: 0, b: { x: 40, y: 0 } });
    expect(kept!.x + kept!.w / 2).toBe(100);
  });
});
