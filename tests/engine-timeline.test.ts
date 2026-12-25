import { describe, expect, it } from 'vitest';
import { createEffect } from '../src/engine/presets';
import { buildTimeline, elementSplits, evaluate, finalHead, headAt, isStepDone, type Playhead, type Timeline } from '../src/engine/timeline';
import { DEFAULT_THEME, makeAnimation, makeGroup, makeSlide, makeText, makeTextElement, presetShape, solid } from '../src/model/factory';
import type { Animation, AnimStart, Deck, Slide, SlideElement } from '../src/model/types';

const box = (id: string, over: Partial<SlideElement> = {}): SlideElement => ({ ...presetShape('rect', 400, 200, 200, 100), id, ...over }) as SlideElement;
const anim = (id: string, start: AnimStart, over: Partial<Animation> = {}): Animation =>
  makeAnimation('a', { id, start, cls: 'emphasis', effect: 'spin', easing: 'linear', duration: 1000, ...over });
const click: AnimStart = { on: 'click' };
const withPrev: AnimStart = { on: 'with' }, afterPrev: AnimStart = { on: 'after' };
const ref = (on: 'with' | 'after', id: string): AnimStart => ({ on, ref: id });
const slideOf = (animations: Animation[], elements: SlideElement[] = [box('a'), box('b'), box('c')]): Slide => makeSlide({ elements, animations });
const deck = (overlapClicks = true): Pick<Deck, 'size' | 'theme' | 'settings'> => ({
  size: { w: 1280, h: 720 }, theme: DEFAULT_THEME, settings: { loop: false, overlapClicks, showSlideNumbers: false, guides: [], grid: 0 },
});
const at = (now: number, ...starts: number[]): Playhead => ({ now, starts, sequences: {} });
/** id: [step, start, end] */
const plan = (tl: Timeline) => Object.fromEntries(tl.steps.flatMap(s => s.items.map(t => [t.anim.id, [s.index, t.start, t.end]])));

describe('buildTimeline', () => {
  it('always has an automatic step', () => {
    const tl = buildTimeline(slideOf([]));
    expect(tl.steps).toEqual([{ index: 0, trigger: 'auto', items: [], duration: 0 }]);
    expect(isStepDone(tl, at(0, 0), 0)).toBe(true);
    expect(evaluate(tl, slideOf([]), deck(), at(0, 0)).size).toBe(0);
  });
  it('chains with and after from the previous animation', () => {
    const tl = buildTimeline(slideOf([
      anim('1', withPrev, { delay: 100 }), anim('2', withPrev, { delay: 50 }), anim('3', afterPrev, { duration: 500 }),
      anim('4', click), anim('5', afterPrev, { delay: 200 }), anim('6', withPrev, { delay: -300 }),
    ]));
    expect(plan(tl)).toEqual({ 1: [0, 100, 1100], 2: [0, 150, 1150], 3: [0, 1150, 1650], 4: [1, 0, 1000], 5: [1, 1200, 2200], 6: [1, 900, 1900] });
    expect(tl.steps.map(s => [s.trigger, s.duration])).toEqual([['auto', 1650], ['click', 2200]]);
  });
  it('joins the step of its reference, forwards and backwards', () => {
    const tl = buildTimeline(slideOf([
      anim('1', ref('after', '3')), anim('2', click, { duration: 400 }), anim('3', click, { delay: 100 }), anim('4', ref('after', '2')),
    ]));
    expect(plan(tl)).toEqual({ 1: [2, 1100, 2100], 2: [1, 0, 400], 3: [2, 100, 1100], 4: [1, 400, 1400] });
  });
  it('does not start before its step', () => {
    expect(plan(buildTimeline(slideOf([anim('1', click), anim('2', withPrev, { delay: -500 })])))).toMatchObject({ 2: [1, 0, 1000] });
  });
  it('breaks circles, self references and missing references with the previous animation', () => {
    const circle = buildTimeline(slideOf([anim('0', click), anim('1', ref('after', '2')), anim('2', ref('after', '1'))]));
    expect(plan(circle)).toEqual({ 0: [1, 0, 1000], 1: [1, 1000, 2000], 2: [1, 2000, 3000] });
    const first = buildTimeline(slideOf([anim('1', ref('after', '3')), anim('2', withPrev), anim('3', afterPrev)]));
    expect(plan(first)).toEqual({ 1: [0, 0, 1000], 2: [0, 0, 1000], 3: [0, 1000, 2000] });
    const others = buildTimeline(slideOf([anim('1', ref('with', '1')), anim('2', click), anim('3', ref('after', 'gone')), anim('4', ref('after', '4'))]));
    expect(plan(others)).toEqual({ 1: [0, 0, 1000], 2: [1, 0, 1000], 3: [1, 1000, 2000], 4: [1, 2000, 3000] });
  });
  it('survives a knot of forward references', () => {
    const n = 60, list = Array.from({ length: n }, (_, i) => anim(String(i), ref('after', String((i * 7 + 3) % n)), { duration: 10 }));
    const tl = buildTimeline(slideOf(list));
    expect(tl.steps.flatMap(s => s.items)).toHaveLength(n);
    expect(Number.isFinite(tl.steps[0].duration)).toBe(true);
  });
  it('skips animations whose element is gone', () => {
    const tl = buildTimeline(slideOf([anim('1', click, { target: 'gone' }), anim('2', withPrev), anim('3', click)]));
    expect(plan(tl)).toEqual({ 2: [0, 0, 1000], 3: [1, 0, 1000] });
  });
  it('counts repeats, reversing and one pass of a loop', () => {
    const tl = buildTimeline(slideOf([
      anim('1', click, { repeat: { mode: 'count', count: 3 }, autoReverse: true }),
      anim('2', click, { repeat: { mode: 'until-slide-end' }, delay: 200 }), anim('3', afterPrev),
    ]));
    expect(plan(tl)).toEqual({ 1: [1, 0, 6000], 2: [2, 200, 1200], 3: [2, 1200, 2200] });
    expect(tl.steps[2].items[0]).toMatchObject({ pass: 1000, infinite: 'until-slide-end' });
  });
  it('puts object triggers in sequences of their own', () => {
    const on: AnimStart = { on: 'object', elementId: 'b' };
    const tl = buildTimeline(slideOf([anim('1', on), anim('2', afterPrev), anim('3', on), anim('4', click), anim('5', ref('with', '3')), anim('6', { on: 'object', elementId: 'gone' })]));
    expect(tl.sequences).toHaveLength(1);
    expect(tl.sequences[0].steps.map(s => s.items.map(t => t.anim.id))).toEqual([['1', '2'], ['3', '5']]);
    expect(tl.sequences[0].steps[0].duration).toBe(2000);
    expect(plan(tl)).toEqual({ 4: [1, 0, 1000], 6: [2, 0, 1000] });
  });
  it('hides only elements that enter before they leave', () => {
    const enter = (id: string, target: string, start = click) => anim(id, start, { target, cls: 'entrance', effect: 'fade' });
    const leave = (id: string, target: string) => anim(id, click, { target, cls: 'exit', effect: 'fadeOut' });
    const tl = buildTimeline(slideOf([enter('1', 'a'), leave('2', 'a'), leave('3', 'b'), enter('4', 'b'), anim('5', click, { target: 'c' })]));
    expect([...tl.hidden]).toEqual(['a']);
  });
  it('takes the order in time, not in the list, to see which comes first', () => {
    const both = (enter: Partial<Animation>, leave: Partial<Animation>) => [...buildTimeline(slideOf([
      anim('in', click, { target: 'a', cls: 'entrance', effect: 'fade', ...enter }), anim('out', withPrev, { target: 'a', cls: 'exit', effect: 'fadeOut', ...leave }),
    ])).hidden];
    expect(both({ delay: 1500 }, { delay: -1500 })).toEqual([]);
    expect(both({}, { delay: 1500 })).toEqual(['a']);
    expect(both({}, {})).toEqual(['a']);
    // An entrance listed first can belong to a later click, or wait for a click on an object.
    const later = [anim('in', ref('with', '2'), { cls: 'entrance', effect: 'fade' }), anim('1', click, { cls: 'exit', effect: 'fadeOut' }), anim('2', click, { target: 'b' })];
    expect([...buildTimeline(slideOf(later)).hidden]).toEqual([]);
    const popup = [anim('in', { on: 'object', elementId: 'b' }, { cls: 'entrance', effect: 'fade' }), anim('out', click, { cls: 'exit', effect: 'fadeOut' })];
    expect([...buildTimeline(slideOf(popup)).hidden]).toEqual(['a']);
    expect([...buildTimeline(slideOf([...popup].reverse())).hidden]).toEqual([]);
  });
  it('adds the stagger of text parts to a pass', () => {
    const text = { ...makeTextElement(makeText('ที่นี่ ดีมาก'), 0, 0, 300, 50), id: 'a' };
    const split = (order: 'forward' | 'center') => anim('1', click, { split: { by: 'letter', stagger: 100, order } });
    expect(buildTimeline(slideOf([split('forward')], [text]), () => 6).steps[1].items[0].pass).toBe(1500);
    expect(buildTimeline(slideOf([split('center')], [text]), () => 6).steps[1].items[0].pass).toBe(1200);
    // Without a count from the layout, clusters are counted here: ที่ นี่ ดี มา ก gives 6 with า on its own.
    expect(buildTimeline(slideOf([split('forward')], [text])).steps[1].items[0].pass).toBe(1000 + 100 * 5);
    expect(buildTimeline(slideOf([split('forward')]), () => 6).steps[1].items[0].pass).toBe(1000);
  });
  it('draws text at the finest split any animation needs', () => {
    const text = { ...makeTextElement(makeText('one two'), 0, 0, 300, 50), id: 'a' };
    const by = (id: string, b: 'word' | 'letter' | 'paragraph') => anim(id, click, { split: { by: b, stagger: 100, order: 'forward' } });
    const slide = slideOf([by('1', 'word'), by('2', 'letter'), by('3', 'paragraph')], [text]);
    expect(elementSplits(slide)).toEqual(new Map([['a', 'letter']]));
    const tl = buildTimeline(slide, (_id, b) => ({ paragraph: 1, word: 2, letter: 6 })[b]);
    expect(tl.steps.slice(1).map(s => s.items[0].pass)).toEqual([1100, 1500, 1000]);
    expect(evaluate(tl, slide, deck(), headAt(tl, 1, 200)).get('a')!.parts).toMatchObject({ by: 'letter' });
  });
});

describe('evaluate', () => {
  const frameOf = (animations: Animation[], head: (tl: Timeline) => Playhead, overlap = true, elements?: SlideElement[]) => {
    const slide = slideOf(animations, elements), tl = buildTimeline(slide, () => 5);
    return evaluate(tl, slide, deck(overlap), head(tl)).get('a')!;
  };
  const enter = (id: string, start: AnimStart, over: Partial<Animation> = {}) => anim(id, start, { cls: 'entrance', effect: 'fade', ...over });
  const leave = (id: string, start: AnimStart, over: Partial<Animation> = {}) => anim(id, start, { cls: 'exit', effect: 'fadeOut', ...over });
  const slideRight = (id: string, start: AnimStart, over: Partial<Animation> = {}) =>
    anim(id, start, { cls: 'path', effect: 'path', path: { nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }], closed: false, orient: false }, ...over });

  it('hides an element until its entrance and shows it afterwards', () => {
    const list = [enter('1', click)];
    expect(frameOf(list, () => at(5000, 0)).visible).toBe(false);
    expect(frameOf(list, () => at(5000, 0, 5000))).toMatchObject({ visible: true, opacity: 0 });
    expect(frameOf(list, () => at(5250, 0, 5000)).opacity).toBeCloseTo(0.25);
    expect(frameOf(list, () => at(9000, 0, 5000))).toMatchObject({ visible: true, opacity: 1 });
  });
  it('hides after an exit and comes back with a new entrance', () => {
    const list = [leave('1', click), enter('2', click)];
    expect(frameOf(list, () => at(10, 0)).visible).toBe(true);
    expect(frameOf(list, () => at(1500, 0, 1000)).opacity).toBeCloseTo(0.5);
    expect(frameOf(list, () => at(2000, 0, 1000)).visible).toBe(false);
    expect(frameOf(list, () => at(3400, 0, 1000, 3000))).toMatchObject({ visible: true, opacity: expect.closeTo(0.4) });
  });
  it('plays a path, a spin and a pulse on one element at once', () => {
    const f = frameOf([slideRight('1', click), anim('2', withPrev), anim('3', withPrev, { effect: 'pulse', options: { amount: 1.5 } })], () => at(500, 0, 0));
    expect(f.x).toBeCloseTo(50);
    expect(f.rotate).toBeCloseTo(180);
    expect(f.scaleX).toBeCloseTo(1.5);
  });
  it('lets the latest path win and adds other movement to it', () => {
    const up = slideRight('2', click, { path: { nodes: [{ x: 0, y: 0 }, { x: 0, y: -80 }], closed: false, orient: false } });
    const list = [slideRight('1', click), up, anim('3', withPrev, { cls: 'keyframes', effect: 'keyframes', tracks: [{ prop: 'x', keys: [{ at: 0, value: 7 }] }] })];
    expect(frameOf(list, () => at(900, 0, 0))).toMatchObject({ x: expect.closeTo(90), y: 0 });
    expect(frameOf(list, () => at(1500, 0, 0, 1000))).toMatchObject({ x: expect.closeTo(7), y: expect.closeTo(-40) });
  });
  it('flies off the slide from where a path left the element', () => {
    const away = { nodes: [{ x: 0, y: 0 }, { x: -300, y: 0 }], closed: false, orient: false };
    const list = [slideRight('1', click, { path: away }), leave('2', click, { effect: 'flyOut', options: { direction: 'right' } })];
    const f = frameOf(list, () => at(2999.999, 0, 0, 2000));
    expect(f.visible).toBe(true);
    expect(400 + f.x).toBeGreaterThanOrEqual(1280);
    expect(frameOf(list, () => at(2000, 0, 0, 2000)).x).toBeCloseTo(-300);
  });
  it('turns with the path when asked to', () => {
    const path = { nodes: [{ x: 0, y: 0 }, { x: 0, y: 100 }], closed: false, orient: true };
    expect(frameOf([slideRight('1', click, { path })], () => at(500, 0, 0)).rotate).toBeCloseTo(90);
    const flat = { nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }], closed: false, orient: true };
    expect(frameOf([slideRight('1', click, { path: flat })], () => at(500, 0, 0)).rotate).toBeCloseTo(0);
  });
  it('keeps, resets or hides at the end', () => {
    const grow = (after: Animation['after']) => frameOf([anim('1', click, { effect: 'grow', options: { amount: 2 }, after })], () => at(4000, 0, 0));
    expect(grow('hold').scaleX).toBe(2);
    expect(grow('reset').scaleX).toBe(1);
    expect(grow('hide').visible).toBe(false);
    expect(frameOf([slideRight('1', click, { after: 'reset' })], () => at(4000, 0, 0)).x).toBe(0);
    expect(frameOf([leave('1', click, { after: 'reset' })], () => at(4000, 0, 0))).toMatchObject({ visible: true, opacity: 1 });
  });
  it('repeats, reverses and lands on the right end', () => {
    const back = { autoReverse: true, repeat: { mode: 'count', count: 2 } as const };
    expect(frameOf([slideRight('1', click, back)], () => at(750, 0, 0)).x).toBeCloseTo(75);
    expect(frameOf([slideRight('1', click, back)], () => at(1250, 0, 0)).x).toBeCloseTo(75);
    expect(frameOf([slideRight('1', click, back)], () => at(3750, 0, 0)).x).toBeCloseTo(25);
    expect(frameOf([slideRight('1', click, back)], () => at(4000, 0, 0)).x).toBeCloseTo(0);
    expect(frameOf([slideRight('1', click, { repeat: { mode: 'count', count: 2.5 } })], () => at(9000, 0, 0)).x).toBeCloseTo(50);
  });
  it('finishes the running pass of a loop when the next step begins', () => {
    const list = [slideRight('1', click, { repeat: { mode: 'until-next' } }), anim('2', click, { target: 'b' })];
    expect(frameOf(list, () => at(12_300, 0, 0)).x).toBeCloseTo(30);
    expect(frameOf(list, () => at(12_700, 0, 0, 12_400)).x).toBeCloseTo(70);
    expect(frameOf(list, () => at(13_000, 0, 0, 12_400)).x).toBeCloseTo(100);
    expect(frameOf(list, () => at(99_999, 0, 0, 12_400)).x).toBeCloseTo(100);
    expect(frameOf(list, () => at(99_999, 0, 0, 12_000)).x).toBeCloseTo(100);
  });
  it('keeps loops until the slide ends running through later steps', () => {
    const list = [slideRight('1', click, { repeat: { mode: 'until-slide-end' } }), anim('2', click, { target: 'b' })];
    for (const overlap of [true, false]) expect(frameOf(list, () => at(50_250, 0, 0, 700), overlap).x).toBeCloseTo(25);
  });
  it('keeps a step that was cut short over, also when the time of its later effects comes', () => {
    // Shown, then taken away again, both later than the click that ends their step.
    const list = [
      anim('in', click, { target: 'a', cls: 'entrance', effect: 'appear', duration: 0, delay: 2000 }),
      anim('out', ref('with', 'in'), { target: 'a', cls: 'exit', effect: 'disappear', duration: 0, delay: 1000 }),
      anim('loop', ref('with', 'in'), { target: 'a', cls: 'emphasis', effect: 'spin', duration: 400, delay: 500, repeat: { mode: 'until-next' } }),
      anim('next', click, { target: 'b' }),
    ];
    for (const now of [1200, 2100, 2600, 2900, 3100, 9000]) {
      const frame = frameOf(list, () => at(now, 0, 100, 1100), false);
      expect([now, frame.visible]).toEqual([now, false]);
    }
  });
  it('ends a step that was cut short in the order it would have played', () => {
    // Red is listed first but was dragged behind blue on the time line.
    const tint = (id: string, start: AnimStart, color: string, delay: number) => anim(id, start, { effect: 'colorFill', options: { color }, delay, duration: 400 });
    const list = [anim('go', click, { target: 'b' }), tint('red', ref('with', 'go'), '#ff0000', 1500), tint('blue', ref('with', 'go'), '#0000ff', 600), anim('next', click, { target: 'c' })];
    for (const second of [250, 700, 2500]) expect([second, frameOf(list, () => at(9000, 0, 0, second), false).fill]).toEqual([second, '#ff0000']);
  });
  it('lets effects overlap clicks, or jumps to their ends', () => {
    const list = [slideRight('1', click), slideRight('late', withPrev, { target: 'b', delay: 5000 }), anim('2', click, { target: 'c' })];
    expect(frameOf(list, () => at(500, 0, 0, 300), true).x).toBeCloseTo(50);
    expect(frameOf(list, () => at(500, 0, 0, 300), false).x).toBeCloseTo(100);
    const slide = slideOf(list), tl = buildTimeline(slide);
    expect(evaluate(tl, slide, deck(false), at(500, 0, 0, 300)).get('b')!.x).toBeCloseTo(100);
    expect(evaluate(tl, slide, deck(true), at(500, 0, 0, 300)).get('b')!.x).toBeCloseTo(0);
  });
  it('replays an object sequence from the start', () => {
    const list = [slideRight('1', { on: 'object', elementId: 'b' })], slide = slideOf(list), tl = buildTimeline(slide);
    const x = (now: number, starts?: number[]) => evaluate(tl, slide, deck(), { now, starts: [0], sequences: starts ? { b: { step: 0, starts } } : {} }).get('a')!.x;
    expect(x(700)).toBe(0);
    expect(x(700, [200])).toBeCloseTo(50);
    expect(x(5000, [200])).toBeCloseTo(100);
    expect(x(5100, [5000])).toBeCloseTo(10);
  });
  it('stops an until-next loop in an object sequence when a main step begins', () => {
    const list = [slideRight('1', { on: 'object', elementId: 'b' }, { repeat: { mode: 'until-next' } }), anim('2', click, { target: 'c' })];
    const slide = slideOf(list), tl = buildTimeline(slide), sequences = { b: { step: 0, starts: [100] } };
    expect(evaluate(tl, slide, deck(), { now: 9350, starts: [0], sequences }).get('a')!.x).toBeCloseTo(25);
    expect(evaluate(tl, slide, deck(), { now: 9350, starts: [0, 2000], sequences }).get('a')!.x).toBeCloseTo(100);
  });
  it('reads keyframes with easing per segment, colours and theme references', () => {
    const tracks: Animation['tracks'] = [
      { prop: 'x', keys: [{ at: 0.5, value: 100, easing: 'linear' }, { at: 0.2, value: 40 }, { at: 1, value: 0, easing: { type: 'steps', count: 2 } }] },
      { prop: 'fill', keys: [{ at: 0, value: '@accent1' }, { at: 1, value: '#ffffff' }] },
      { prop: 'scale', keys: [{ at: 0, value: 2 }] }, { prop: 'scaleX', keys: [{ at: 0, value: 3 }] },
      { prop: 'opacity', keys: [{ at: 0, value: 'nonsense' }] }, { prop: 'rotate', keys: [] },
    ];
    const f = (now: number) => frameOf([anim('1', click, { cls: 'keyframes', effect: 'keyframes', tracks })], () => at(now, 0, 0));
    expect(f(0)).toMatchObject({ x: 40, fill: '#245beb', scaleX: 6, scaleY: 2, opacity: 1, rotate: 0 });
    expect(f(100).x).toBe(40);
    expect(f(350).x).toBeCloseTo(70);
    expect(f(600).x).toBeCloseTo(100);
    expect(f(800).x).toBeCloseTo(50);
    expect(f(1000)).toMatchObject({ x: 0, fill: '#ffffff' });
  });
  it('starts a second colour change from the first', () => {
    const tint = (id: string, color: string) => anim(id, click, { effect: 'colorFill', options: { color } });
    const list = [tint('1', '#ff0000'), tint('2', '#0000ff')], el = [box('a', { fill: solid('#ffffff') })];
    expect(frameOf(list, () => at(1000, 0, 0), true, el).fill).toBe('#ff0000');
    expect(frameOf(list, () => at(2000, 0, 0, 2000), true, el).fill).toBe('#ff0000');
    expect(frameOf(list, () => at(2500, 0, 0, 2000), true, el).fill).toBe('#800080');
  });
  it('turns about another origin without disturbing other effects', () => {
    const f = frameOf([anim('1', click, { effect: 'spin', options: { degrees: 90 }, origin: { x: 0, y: 0 } })], () => at(1000, 0, 0));
    // The 200 x 100 box turns about its top left corner, so its centre goes from (100, 50) to (-50, 100).
    expect(f).toMatchObject({ rotate: 90, x: expect.closeTo(-150), y: expect.closeTo(50) });
    expect(f.origin).toBeUndefined();
  });
  it('keeps slide directions for elements inside a turned group', () => {
    const child = box('a', { x: 0, y: 0 }), group = { ...makeGroup([child], 300, 200, 200, 100), id: 'g', rotation: 90 };
    const f = frameOf([slideRight('1', click)], () => at(1000, 0, 0), true, [group]);
    expect(f.x).toBeCloseTo(0);
    expect(f.y).toBeCloseTo(-100);
  });
  it('plays text parts one after another, in an order that is the same every time', () => {
    const text = { ...makeTextElement(makeText('abcde'), 0, 0, 300, 50), id: 'a' };
    const run = (order: 'forward' | 'backward' | 'center' | 'random', id = '1') => frameOf(
      [enter(id, click, { duration: 100, split: { by: 'letter', stagger: 100, order } })], () => at(150, 0, 0), true, [text],
    ).parts!.frames.map(f => +f.opacity.toFixed(2));
    expect(run('forward')).toEqual([1, 0.5, 0, 0, 0]);
    expect(run('backward')).toEqual([0, 0, 0, 0.5, 1]);
    expect(run('center')).toEqual([0, 0.5, 1, 0.5, 0]);
    expect(run('random')).toEqual(run('random'));
    expect([...run('random')].sort()).toEqual([0, 0, 0, 0.5, 1]);
    expect(new Set(['1', '2', '3', '4', '5', '6'].map(id => run('random', id).join())).size).toBeGreaterThan(1);
  });
  it('is pure: any order of times gives the same frames', () => {
    const slide = slideOf([
      enter('1', withPrev, { effect: 'zoomIn' }), slideRight('2', click, { repeat: { mode: 'until-next' } }), anim('3', withPrev, { effect: 'tada', target: 'b' }), leave('4', click),
    ]), tl = buildTimeline(slide), d = deck();
    const heads = [0, 400, 1200, 2600, 3100, 9000].map(now => at(now, 0, 1000, 3000));
    const once = heads.map(h => [...evaluate(tl, slide, d, h)]);
    const again = [...heads].reverse().map(h => [...evaluate(tl, slide, d, h)]).reverse();
    expect(again).toEqual(once);
  });
});

describe('playheads', () => {
  const slide = slideOf([
    makeAnimation('a', { id: 'in', cls: 'entrance', effect: 'fade', start: withPrev, duration: 400, easing: 'linear' }),
    anim('loop', click, { duration: 300, repeat: { mode: 'until-next' }, options: { degrees: 90 } }),
    anim('idle', click, { target: 'b', duration: 1000, repeat: { mode: 'until-slide-end' } }),
    anim('grow', click, { target: 'c', effect: 'grow', options: { amount: 2 } }),
  ]);
  const tl = buildTimeline(slide);
  it('scrubs one step with the earlier ones finished', () => {
    const f = evaluate(tl, slide, deck(), headAt(tl, 3, 250));
    expect(f.get('a')).toMatchObject({ visible: true, opacity: 1, rotate: 90 });
    expect(f.get('b')!.rotate).toBeCloseTo(90); // the idle loop has run 1000 + 250 ms
    expect(f.get('c')!.scaleX).toBeCloseTo(1.25);
    expect(evaluate(tl, slide, deck(), headAt(tl, 0, 100)).get('a')!.opacity).toBeCloseTo(0.25);
  });
  it('clamps steps out of range', () => {
    expect(headAt(tl, 99, 0).starts).toHaveLength(4);
    expect(headAt(tl, -4, 0).starts).toEqual([0]);
  });
  it('shows a finished slide at rest', () => {
    const f = evaluate(tl, slide, deck(), finalHead(tl));
    expect(f.get('a')).toMatchObject({ visible: true, opacity: 1, rotate: 90 });
    expect(f.get('b')!.rotate).toBeCloseTo(360);
    expect(f.get('c')!.scaleX).toBe(2);
    expect(tl.steps.every(s => isStepDone(tl, finalHead(tl), s.index))).toBe(true);
  });
  it('knows when a step is done', () => {
    expect(isStepDone(tl, at(399, 0), 0)).toBe(false);
    expect(isStepDone(tl, at(400, 0), 0)).toBe(true);
    expect(isStepDone(tl, at(400, 0), 1)).toBe(false);
    expect(isStepDone(tl, at(700, 0, 400), 1)).toBe(true);
    expect(isStepDone(tl, at(700, 0, 400), 9)).toBe(false);
  });
});

describe('speed', () => {
  it('evaluates a battle map of 200 animations well within a frame', () => {
    const elements = Array.from({ length: 100 }, (_, i) => box(`e${i}`, { x: (i * 37) % 1100, y: (i * 53) % 600 }));
    const animations = elements.flatMap((el, i) => [
      { ...createEffect('path', ['spiral', 'loop', 'wave', 'figureEight'][i % 4], el.id), start: withPrev, delay: i * 10, path: { ...createEffect('path', 'loop', el.id).path!, orient: true } },
      { ...createEffect('emphasis', ['pulse', 'spin', 'shake', 'colorFill'][i % 4], el.id), start: withPrev, repeat: { mode: 'until-slide-end' as const } },
    ]);
    const slide = slideOf(animations, elements), tl = buildTimeline(slide), d = deck();
    for (let i = 0; i < 300; i++) evaluate(tl, slide, d, at(i * 7, 0));
    const from = performance.now();
    for (let i = 0; i < 300; i++) evaluate(tl, slide, d, at(i * 7, 0));
    const each = (performance.now() - from) / 300;
    console.info(`evaluate: ${each.toFixed(3)} ms for 200 animations`);
    expect(each).toBeLessThan(4);
  });
});
