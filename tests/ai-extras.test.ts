import { beforeAll, describe, expect, it, vi } from 'vitest';
import icons from '../src/ai/icons.json';
import { buildAiDeck } from '../src/ai/build';
import type { IconSet } from '../src/ai/icons';
import { readAnswer } from '../src/ai/read';
import { walk } from '../src/model/transform';
import type { AssetMeta, Deck, LineElement, ShapeElement, Slide, SlideElement, TextElement } from '../src/model/types';
import { validateDeck } from '../src/model/validate';
import { timelineOf } from '../src/player/timelines';
import { roughMeasurer, setMeasurer } from '../src/render/text/measure';

beforeAll(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { documentElement: { lang: '' } });
  setMeasurer(roughMeasurer);
});

const PHOTO: AssetMeta = { id: 'a'.repeat(64), kind: 'image', mime: 'image/jpeg', name: 'p', size: 9, w: 900, h: 600 };
/** What the app shows in the end, after everything it does not take was put right. */
const make = (slides: object[], more = {}): { deck: Deck; codes: string[] } => {
  const { deck, issues } = buildAiDeck(readAnswer(JSON.stringify({ slides, ...more }))!, { icons: icons as IconSet, pictures: new Map([['photo:bee', PHOTO]]) });
  return { deck: validateDeck(JSON.parse(JSON.stringify(deck))), codes: issues.map(i => i.code) };
};
const free = (...elements: object[]): Slide => make([{ layout: 'free', title: 'T', elements }]).deck.slides[0];
const called = (slide: Slide, name: string): SlideElement => { let found: SlideElement | undefined; walk(slide.elements, el => { if (el.name === name) found ??= el; }); if (!found) throw new Error(name); return found; };
const text = { type: 'text', text: 'Hello', name: 'a', x: 100, y: 200, w: 400, size: 60 };
/** When each effect of an element begins, in ms of its own step or sequence. */
const starts = (slide: Slide, name: string): string[] => {
  const { id } = called(slide, name), tl = timelineOf(slide), by = new Map(slide.animations.map(a => [a.id, a]));
  const all = [...tl.steps.map((s, i) => [String(i), s] as const), ...tl.sequences.flatMap(q => q.steps.map(step => [`on ${called(slide, 'button').id === q.elementId ? 'button' : '?'}`, step] as const))];
  return all.flatMap(([where, step]) => step.items.filter(i => i.anim.target === id).map(i => `${where}: ${by.get(i.anim.id)!.effect} at ${i.start}`));
};

describe('looks', () => {
  it('give letters their effects, with colours of the style', () => {
    const el = called(free({ ...text, effects: { neon: { color: 'accent2' }, outline: { width: 5, color: 'white' } }, curve: 40, letterSpacing: 0.1, underline: true, color: ['accent1', '#ff0000'] }), 'a') as TextElement;
    expect(el.text.effects).toEqual({
      neon: { color: '@accent2', intensity: 0.7 }, outline: { color: '#ffffff', width: 5, hollow: false },
      fill: { type: 'linear', angle: 0, stops: [{ at: 0, color: '@accent1' }, { at: 1, color: '#ff0000' }] },
    });
    expect([el.text.curve, el.text.style.letterSpacing, el.text.style.underline]).toEqual([{ type: 'arc', amount: 40 }, 0.1, true]);
  });
  it('know effects by their names alone', () => {
    for (const [effects, keys] of [['neon', ['neon']], [['3D', 'shadow'], ['extrude', 'shadow']], ['hollow', ['outline']], ['nothing', []], [{ glitch: true }, ['glitch']]] as const) expect(Object.keys((called(free({ ...text, effects }), 'a') as TextElement).text.effects).sort()).toEqual(keys);
    expect((called(free({ ...text, effects: 'hollow' }), 'a') as TextElement).text.effects.outline?.hollow).toBe(true);
    expect((called(free({ ...text, glow: 'accent3' }), 'a') as TextElement).text.effects.neon?.color).toBe('@accent3');
  });
  it('dress every kind of thing', () => {
    const shape = { type: 'shape', shape: 'rect', name: 'a', x: 100, y: 200, w: 200, h: 100 };
    expect(called(free({ ...shape, shadow: true, glass: { blur: 30 }, blur: 3, blend: 'multiply', skewX: 10, flip: 'x', link: 'https://example.com/' }), 'a')).toMatchObject({ shadow: { dy: 8 }, glass: { blur: 30, edge: 1 }, blur: 3, blend: 'multiply', skewX: 10, flipX: true, flipY: false, link: { type: 'url', url: 'https://example.com/' } });
    expect(called(free({ ...shape, glow: 'accent2', link: 'javascript:alert(1)' }), 'a')).toMatchObject({ shadow: { dx: 0, dy: 0, color: '@accent2' } });
    expect(called(free({ ...shape, link: 'javascript:alert(1)' }), 'a').link).toBeUndefined();
    expect(called(free({ type: 'picture', search: 'bee', shape: 'circle', filters: { grayscale: 1 }, name: 'a', x: 9, y: 200, w: 300, h: 300 }), 'a')).toMatchObject({ type: 'image', mask: { preset: 'ellipse' }, filters: { grayscale: 1, contrast: 1 } });
  });
  it('lead to other slides, also when slides before them were divided or left out', () => {
    const { deck } = make([{ title: 'One', items: Array.from({ length: 24 }, (_, i) => `Point ${i}`) }, {}, { layout: 'free', title: 'Menu', elements: [{ ...text, link: 4 }, { ...text, name: 'b', y: 400, link: 'next' }, { ...text, name: 'c', y: 500, link: 77 }] }, { title: 'Four', text: 'x' }]);
    const menu = deck.slides.find(s => s.name === 'Menu')!;
    expect(called(menu, 'a').link).toEqual({ type: 'slide', slideId: deck.slides.find(s => s.name === 'Four')!.id });
    expect([called(menu, 'b').link, called(menu, 'c').link]).toEqual([{ type: 'action', action: 'next' }, undefined]);
  });
  it('put a chart and a group where they belong', () => {
    const slide = free({ type: 'chart', name: 'chart', chart: { type: 'bar', labels: ['a', 'b'], values: [1, 2] }, x: 700, y: 200, w: 500, h: 300 }, { name: 'a', elements: [{ type: 'shape', shape: 'ellipse', x: 100, y: 300, w: 50, h: 50 }, { type: 'shape', shape: 'ellipse', x: 200, y: 400, w: 50, h: 50, name: 'inner', loop: 'pulse' }] });
    expect(called(slide, 'a')).toMatchObject({ type: 'group', x: 100, y: 300, w: 150, h: 150 });
    expect(called(slide, 'inner')).toMatchObject({ x: 100, y: 100 });
    const chart = called(slide, 'chart');
    expect(chart.x >= 690 && chart.x + chart.w <= 1210 && chart.y >= 190 && chart.y + chart.h <= 510).toBe(true);
    expect(slide.animations.map(a => a.effect)).toEqual(['pulse']);
  });
});

describe('lines, shapes and letters', () => {
  it('bends arrows to a side and leads them around corners', () => {
    const slide = free({ type: 'arrow', name: 'a', x1: 100, y1: 300, x2: 500, y2: 300, bend: 60 }, { type: 'line', name: 'b', x1: 100, y1: 400, x2: 500, y2: 600, elbow: true });
    const a = called(slide, 'a') as LineElement, y = (p?: { y: number }) => a.y + p!.y;
    expect(a).toMatchObject({ kind: 'curve', endHead: 'triangle' });
    // The middle of the curve is 60 px above the ends.
    expect([y(a.a), y(a.b), Math.round((y(a.a) + 3 * y(a.c1) + 3 * y(a.c2) + y(a.b)) / 8)]).toEqual([300, 300, 240]);
    expect(called(slide, 'b')).toMatchObject({ kind: 'elbow', x: 100, y: 400, w: 400, h: 200 });
  });
  it('takes the settings of a shape and the name of a font', () => {
    const slide = free({ type: 'shape', shape: 'star', name: 'a', x: 100, y: 200, w: 200, h: 200, adjust: { points: 8, inner: 'x' } }, { ...text, name: 'b', y: 450, font: 'kanit' }, { ...text, name: 'c', y: 550, font: 'Comic Sans' });
    expect((called(slide, 'a') as ShapeElement).geom).toMatchObject({ kind: 'preset', preset: 'star', adj: { points: 8 } });
    expect([called(slide, 'b'), called(slide, 'c')].map(el => (el as TextElement).text.style.font)).toEqual(['Kanit', '@body']);
  });
});

describe('motion', () => {
  it('knows ready-made paths by name, and several places in a row', () => {
    const slide = free({ ...text, move: 'arcUp' }, { ...text, name: 'b', y: 300, move: [[0, 0], [100, 0], [100, 50]] }, { ...text, name: 'c', y: 400, move: 'nowhere' });
    expect(slide.animations.map(a => a.path!.nodes.map(n => [n.x, n.y]))).toEqual([[[0, 0], [300, 0]], [[0, 0], [100, 0], [100, 50]]]);
  });
  it('counts times from the click, whatever the order', () => {
    const slide = free({ ...text, step: 1, delay: 900, in: 'flyIn', from: 'right', ease: 'backOut' }, { ...text, name: 'b', y: 300, step: 1, in: 'fade' }, { ...text, name: 'c', y: 400, step: 1, delay: 300, in: 'zoomIn', ms: 200, loop: 'pulse' });
    expect([starts(slide, 'b'), starts(slide, 'c'), starts(slide, 'a')]).toEqual([['1: fade at 0'], ['1: zoomIn at 300', '1: pulse at 500'], ['1: flyIn at 900']]);
    expect(slide.animations.find(a => a.effect === 'flyIn')).toMatchObject({ options: { direction: 'right' }, easing: 'backOut' });
  });
  it('takes things away at a later click', () => {
    const slide = free({ ...text, step: 1, until: 3, out: 'zoomOut' }, { ...text, name: 'b', step: 3 }, { ...text, name: 'c', y: 500, until: 1 });
    expect([starts(slide, 'a'), starts(slide, 'b'), starts(slide, 'c')]).toEqual([['1: fade at 0', '3: zoomOut at 0'].map(s => s.replace('3:', '2:')), ['2: fade at 0'], ['1: fadeOut at 0']]);
  });
  it('starts when a certain thing is clicked', () => {
    const slide = free({ type: 'shape', shape: 'roundRect', name: 'button', text: 'Show', x: 100, y: 600, w: 200, h: 60 }, { ...text, on: 'button', in: 'rise' }, { ...text, name: 'b', y: 300, on: 'button', delay: 400 }, { ...text, name: 'c', y: 400, on: 'nobody' });
    expect([starts(slide, 'a'), starts(slide, 'b'), starts(slide, 'c')]).toEqual([['on button: rise at 0'], ['on button: fade at 400'], []]);
  });
  it('lets text come letter by letter, and moves by keyframes', () => {
    const slide = free({ ...text, in: 'rise', by: 'letters', stagger: 20, order: 'center' }, { ...text, name: 'b', y: 400, ms: 3000, repeat: 'loop', alternate: true, keys: { x: [[0, 0], [50, 200, 'spring'], [100, 0]], textColor: [[0, 'accent1'], [100, 'red']], nothing: [[0, 1], [1, 2]] } });
    expect(slide.animations[0].split).toEqual({ by: 'letter', stagger: 20, order: 'center' });
    expect(slide.animations[1]).toMatchObject({
      cls: 'keyframes', duration: 3000, repeat: { mode: 'until-slide-end' }, autoReverse: true,
      tracks: [{ prop: 'x', keys: [{ at: 0, value: 0 }, { at: 0.5, value: 200, easing: { type: 'spring' } }, { at: 1, value: 0 }] }, { prop: 'textColor', keys: [{ at: 0, value: '@accent1' }, { at: 1, value: '#e03131' }] }],
    });
  });
  it('comes after what the layout does by itself, and before its clicks', () => {
    const { deck } = make([{ layout: 'bullets', title: 'T', items: ['a', 'b'], animate: 'click', elements: [{ ...text, y: 560, in: 'fade' }, { ...text, name: 'b', y: 620, step: 1 }] }]), slide = deck.slides[0];
    expect(starts(slide, 'a')[0]).toMatch(/^0: fade/);
    expect(starts(slide, 'b')).toEqual(['3: fade at 0']);
  });
  it('is left out where nothing may move', () => {
    expect(make([{ layout: 'free', title: 'T', animate: 'none', elements: [{ ...text, in: 'fade', step: 2, keys: { x: [[0, 0], [1, 9]] } }] }]).deck.slides[0].animations).toEqual([]);
  });
});

describe('slides', () => {
  it('change the way they are asked to, and may go on by themselves', () => {
    const { deck } = make([{ title: 'a', text: 'x' }, { title: 'b', text: 'x', transition: { type: 'push', direction: 'up', ms: 1200 }, advance: 4 }, { title: 'c', text: 'x', transition: 'cube' }, { title: 'd', text: 'x' }], { loop: true });
    expect(deck.slides.map(s => s.transition)).toMatchObject([{ type: 'fade', autoAdvance: null }, { type: 'push', direction: 'up', duration: 1200, autoAdvance: 4000 }, { type: 'cube', duration: 700 }, { type: 'morph', duration: 800 }]);
    expect(deck.settings.loop).toBe(true);
  });
  it('stay out of the show when they are hidden, and links still lead there', () => {
    const { deck } = make([{ layout: 'free', title: 'Map', elements: [{ ...text, link: 2 }] }, { title: 'Detail', text: 'x', hidden: true }, { title: 'End', text: 'x' }]);
    expect(deck.slides.map(s => s.hidden)).toEqual([false, true, false]);
    expect(called(deck.slides[0], 'a').link).toEqual({ type: 'slide', slideId: deck.slides[1].id });
  });
  it('survive nonsense in every field', () => {
    const odd: unknown[] = [null, true, -1, 'x', [], {}, [[]], { a: { b: 1 } }, 1e99, '1e999', ['a', 1, null]];
    const fields = ['shadow', 'glow', 'glass', 'blur', 'blend', 'skewX', 'flip', 'link', 'effects', 'effect', 'curve', 'letterSpacing', 'fill', 'color', 'keys', 'ease', 'repeat', 'by', 'stagger', 'from', 'options', 'on', 'until', 'step', 'move', 'orbit', 'elements', 'filters', 'shape', 'name', 'key', 'loop', 'out', 'in', 'emphasis', 'chart', 'radius', 'angle', 'bend', 'elbow', 'adjust', 'font', 'x2'];
    for (const type of ['text', 'shape', 'picture', 'chart', 'line', 'path', 'icon', 'group', undefined]) for (const v of odd) for (const f of fields) {
      const made = make([{ layout: 'free', title: 'T', transition: v, advance: v, elements: [{ type, text: 'a', d: 'M0 0L9 9', icon: 'leaf', search: 'bee', x: 100, y: 200, [f]: v }, { ...text, [f]: v, in: 'fade' }] }]);
      expect(made.deck.slides).toHaveLength(1);
      expect(() => timelineOf(made.deck.slides[0])).not.toThrow();
    }
  }, 60_000);
});
