import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, makeAnimation, makeGroup, makeSlide, presetShape } from '../src/model/factory';
import type { Animation, AnimStart, Slide, SlideElement } from '../src/model/types';
import { keySlide } from '../src/player/keySlide';

const deck = { size: { w: 1280, h: 720 }, theme: DEFAULT_THEME, settings: { loop: false, overlapClicks: true, showSlideNumbers: false, guides: [], grid: 0 } };
const box = (id: string, over: Partial<SlideElement> = {}): SlideElement => ({ ...presetShape('rect', 100, 200, 200, 100), id, ...over }) as SlideElement;
const click: AnimStart = { on: 'click' }, together: AnimStart = { on: 'with' };
const enter = (id: string, start: AnimStart = click): Animation => makeAnimation(id, { start, cls: 'entrance', effect: 'fade' });
const leave = (id: string, start: AnimStart = click): Animation => makeAnimation(id, { start, cls: 'exit', effect: 'fade' });
const ids = (s: Slide): string[] => s.elements.map(e => e.id);

describe('keySlide', () => {
  it('gives a slide back as it is when nothing on it differs', () => {
    const still = makeSlide({ elements: [box('a')] }), entering = makeSlide({ elements: [box('a'), box('b')], animations: [enter('a'), enter('b')] });
    expect(keySlide(deck, still)).toBe(still);
    expect(keySlide(deck, entering)).toBe(entering);
  });
  it('shows one of the captions that take each other’s place, the last one', () => {
    const slide = makeSlide({ elements: [box('map'), box('one'), box('two'), box('three')],
      animations: [enter('one', together), leave('one'), enter('two', together), leave('two'), enter('three', together)] });
    expect(ids(keySlide(deck, slide))).toEqual(['map', 'three']);
  });
  it('does not end up empty when everything leaves before the next slide', () => {
    const slide = makeSlide({ elements: [box('a'), box('b')], animations: [enter('a'), enter('b'), leave('a'), leave('b', together)] });
    expect(ids(keySlide(deck, slide))).toEqual(['a', 'b']);
  });
  it('shows the end when many things have made room for a few', () => {
    const slide = makeSlide({ elements: ['a', 'b', 'c', 'late'].map(id => box(id)), animations: [leave('a'), leave('b', together), leave('c', together), enter('late')] });
    expect(ids(keySlide(deck, slide))).toEqual(['late']);
  });
  it('draws a slide as designed when everything comes and goes by itself', () => {
    const slide = makeSlide({ elements: [box('a')], animations: [enter('a', together), leave('a', { on: 'after' })] });
    expect(keySlide(deck, slide)).toBe(slide);
  });
  it('puts what has moved where it moved to', () => {
    const path = { nodes: [{ x: 0, y: 0 }, { x: 300, y: -50 }], closed: false, orient: false };
    const slide = makeSlide({ elements: [box('a')], animations: [makeAnimation('a', { start: click, cls: 'path', effect: 'path', path })] });
    expect(keySlide(deck, slide).elements[0]).toMatchObject({ x: 400, y: 150, w: 200, h: 100, rotation: 0 });
    expect(slide.elements[0]).toMatchObject({ x: 100, y: 200 });
  });
  it('leaves out hidden members of a group and keeps the rest', () => {
    const group = makeGroup([box('in'), box('out')], 0, 0, 400, 400);
    const slide = makeSlide({ elements: [group, box('next')], animations: [leave('out'), enter('next', together), enter('next', click)] });
    const [first] = keySlide(deck, slide).elements;
    expect(first.type === 'group' && first.children.map(c => c.id)).toEqual(['in']);
  });
  it('does not count what nobody ever sees', () => {
    const slide = makeSlide({ elements: [box('a'), box('b'), box('ghost', { hidden: true })], animations: [enter('ghost', together), leave('b'), leave('ghost', together)] });
    expect(ids(keySlide(deck, slide)).filter(id => id !== 'ghost')).toEqual(['a', 'b']);
  });
  it('rests loops instead of stopping them halfway', () => {
    const slide = makeSlide({ elements: [box('a')], animations: [makeAnimation('a', { start: together, cls: 'emphasis', effect: 'spin', repeat: { mode: 'until-slide-end' } })] });
    expect(keySlide(deck, slide)).toBe(slide);
  });
});
