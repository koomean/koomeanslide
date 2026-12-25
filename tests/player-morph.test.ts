import { describe, expect, it } from 'vitest';
import { restFrame } from '../src/engine';
import { makeGroup, makeLine, makeShape, makeSlide, makeStroke, makeText, makeTextElement, RECT, solid } from '../src/model/factory';
import type { SlideElement } from '../src/model/types';
import { morphFrame, planMorph } from '../src/player/morphPlan';
import { sameLook, scaledCopy } from '../src/player/scale';

const rect = (id: string, key: string, over: object = {}): SlideElement => makeShape(RECT, 0, 0, 100, 50, { id, name: '', morphKey: key, ...over });
const slide = (...elements: SlideElement[]) => makeSlide({ elements });
const none = new Map();

describe('sameLook', () => {
  const samples = (): SlideElement[] => [
    rect('a', 'k', { stroke: makeStroke('@text', 3), shadow: { dx: 2, dy: 3, blur: 4, spread: 0, color: '#00000055' } }),
    makeTextElement(makeText('ป้าย\nLabel', { size: 20 }), 10, 20, 200, 60),
    makeLine({ x: 5, y: 9 }, { x: 80, y: 9 }),
    makeGroup([rect('b', 'l'), makeLine({ x: 0, y: 0 }, { x: 30, y: 40 })], 5, 5, 120, 80),
  ];
  it('recognises an evenly scaled copy', () => {
    for (const el of samples()) expect(sameLook(el, { ...scaledCopy(el, 2.5), id: 'other', x: 400, rotation: 30, opacity: 0.4 })).toBeCloseTo(2.5);
  });
  it('scales a height that was set by hand along with the text', () => {
    const tall = makeTextElement(makeText('Tall', {}, {}, { minHeight: 90 }), 0, 0, 200, 90);
    expect(scaledCopy(tall, 2).text.minHeight).toBe(180);
    expect(scaledCopy(makeTextElement(makeText('Low'), 0, 0, 200, 60), 2).text).not.toHaveProperty('minHeight');
  });
  it('sees a changed outline, colour, text or shape', () => {
    const [shape, text, line] = samples();
    expect(sameLook(shape, { ...scaledCopy(shape, 2), stroke: makeStroke('@text', 3) } as SlideElement)).toBeNull();
    expect(sameLook(shape, { ...shape, fill: solid('#123456') } as SlideElement)).toBeNull();
    expect(sameLook(shape, { ...shape, h: 80 })).toBeNull();
    expect(sameLook(text, { ...text, text: makeText('Other', { size: 20 }) } as SlideElement)).toBeNull();
    expect(sameLook(line, { ...line, endHead: 'triangle' } as SlideElement)).toBeNull();
    expect(sameLook(shape, text)).toBeNull();
  });
});

describe('planMorph', () => {
  it('moves what looks the same and redraws what changes', () => {
    const items = planMorph(slide(rect('a', 'k'), rect('c', 'm')), none, slide(rect('b', 'k', { x: 300 }), rect('d', 'm', { w: 400 })), none);
    expect(items.map(i => `${i.how} ${i.el.id}`)).toEqual(['glide b', 'redraw d']);
    expect(morphFrame(items[0], 0)).toMatchObject({ x: -300, y: 0, scaleX: 1 });
    expect(morphFrame(items[0], 1)).toEqual({ ...restFrame(), x: expect.closeTo(0), y: expect.closeTo(0), rotate: expect.closeTo(0) });
  });
  it('starts from where the animations left an element', () => {
    const moved = { ...restFrame(), x: 40, y: 10, rotate: 90, scaleX: 2, scaleY: 2 };
    const [item] = planMorph(slide(rect('a', 'k')), new Map([['a', moved]]), slide(rect('b', 'k')), none);
    expect(morphFrame(item, 0)).toMatchObject({ x: 40, y: 10, scaleX: 2, scaleY: 2 });
    expect(Math.abs(morphFrame(item, 0).rotate)).toBe(90);
  });
  it('leaves out what was hidden before and what still waits for its entrance', () => {
    const gone = { ...restFrame(), visible: false };
    const items = planMorph(slide(rect('a', 'k'), rect('c', 'm')), new Map([['a', gone]]), slide(rect('b', 'k'), rect('d', 'm')), new Map([['d', gone]]));
    expect(items.map(i => `${i.how} ${i.el.id}`)).toEqual(['leave c', 'enter b']);
  });
  it('leaves out what waits inside a group', () => {
    const gone = { ...restFrame(), visible: false };
    const inner = (id: string) => ({ ...makeGroup([rect(`${id}1`, 'x'), rect(`${id}2`, 'y')], 0, 0, 200, 100), id: `${id}-in`, morphKey: 'in' });
    const group = (id: string) => ({ ...makeGroup([rect(`${id}0`, 'z'), inner(id)], 0, 0, 200, 100), id, morphKey: 'g' });
    const ids = (el: SlideElement): string[] => [el.id, ...(el.type === 'group' ? el.children.flatMap(ids) : [])];
    const plan = (frames: Map<string, typeof gone>) => planMorph(slide(group('a')), none, slide(group('b')), frames).flatMap(i => ids(i.el));
    expect(plan(none)).toEqual(['b', 'b0', 'b-in', 'b1', 'b2']);
    expect(plan(new Map([['b2', gone]]))).toEqual(['b', 'b0', 'b-in', 'b1']);
    expect(plan(new Map([['b-in', gone]]))).toEqual(['b', 'b0']);
  });
  it('keeps leaving elements above what they lay on', () => {
    const items = planMorph(slide(rect('a', 'floor'), rect('x', 'gone'), rect('c', 'top')), none, slide(rect('b', 'floor'), rect('d', 'top')), none);
    expect(items.map(i => i.el.id)).toEqual(['b', 'x', 'd']);
  });
  it('fades between opacities in both directions', () => {
    const at = (from: number, to: number, p: number) => {
      const [item] = planMorph(slide(rect('a', 'k', { opacity: from })), none, slide(rect('b', 'k', { opacity: to })), none);
      return item.el.opacity * morphFrame(item, p).opacity;
    };
    expect([at(1, 0.4, 0), at(1, 0.4, 1), at(0.4, 1, 0), at(0.4, 1, 0.5)].map(v => +v.toFixed(3))).toEqual([1, 0.4, 0.4, 0.7]);
  });
});
