import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME as theme, makeAnimation, makeDeck, makeGroup, makeSlide, presetShape, solid } from '../src/model/factory';
import { buildTimeline, evaluate, headAt } from '../src/engine';
import { findElement } from '../src/model/transform';
import type { Animation, Slide, SlideElement } from '../src/model/types';
import { changeOf, changesOther, reach, record, removeKeys, restValue, sampleTrack, setKey, shareAt, shiftKeys } from '../src/editor/animate/keys';
import { anchorNodes, endOffset, nextStart, placePath, restCentre } from '../src/editor/animate/paths';

const el = (over: Partial<SlideElement> = {}) => ({ ...presetShape('rect', 100, 100, 200, 100, { id: 'e', morphKey: 'e', fill: solid('#ff0000') }), ...over }) as SlideElement;
const keyed = (over: Partial<Animation> = {}) => makeAnimation('e', { id: 'k', cls: 'keyframes', effect: 'keyframes', start: { on: 'with' }, duration: 1000, easing: 'linear', tracks: [], ...over });

describe('tracks', () => {
  const tracks = setKey(setKey(setKey([], 'x', 0, 0), 'x', 1, 100, 'quadIn'), 'x', 0.5, 20);
  it('keeps keys in order and one per time', () => {
    expect(tracks[0].keys.map(k => k.at)).toEqual([0, 0.5, 1]);
    expect(setKey(tracks, 'x', 1.0001, 7)[0].keys.at(-1)).toEqual({ at: 1, value: 7, easing: 'quadIn' });
  });
  it('reads values as the engine does', () => {
    const slide = makeSlide({ elements: [el()], animations: [keyed({ tracks })] }), deck = makeDeck({ slides: [slide] }), tl = buildTimeline(slide);
    for (const at of [0, 0.2, 0.5, 0.73, 1]) expect(sampleTrack(tracks[0], at, 'linear', theme)).toBeCloseTo(evaluate(tl, slide, deck, headAt(tl, 0, at * 1000)).get('e')!.x, 6);
  });
  it('moves a group of keys together and stops at the ends', () => {
    const { tracks: next, by } = shiftKeys(tracks, [{ prop: 'x', at: 0.5 }, { prop: 'x', at: 1 }], 0.3);
    expect(by).toBe(0);
    expect(next[0].keys).toHaveLength(3);
    expect(shiftKeys(tracks, [{ prop: 'x', at: 0.5 }], -0.9).tracks[0].keys.map(k => [k.at, k.value])).toEqual([[0, 20], [1, 100]]);
  });
  it('drops a track without keys', () => expect(removeKeys(tracks, [0, 0.5, 1].map(at => ({ prop: 'x' as const, at })))).toEqual([]));
});

describe('time inside an animation', () => {
  it('folds passes and the way back', () => {
    const a = keyed({ autoReverse: true, repeat: { mode: 'count', count: 2 } });
    expect([0, 250, 1000, 1250, 2250, 4000].map(ms => shareAt(a, ms))).toEqual([0, 0.25, 1, 0.75, 0.25, 0]);
    expect(shareAt(a, 4200)).toBeNull();
    expect(shareAt(keyed(), -1)).toBeNull();
  });
  it('makes room without moving keys in time', () => {
    const a = keyed({ tracks: [{ prop: 'x', keys: [{ at: 0, value: 0 }, { at: 1, value: 10 }] }] });
    expect(reach(a, 200, 2200)).toMatchObject({ start: 200, duration: 2000, tracks: [{ keys: [{ at: 0 }, { at: 0.5 }] }] });
    expect(reach(a, 1000, 0)).toMatchObject({ start: 0, duration: 2000, tracks: [{ keys: [{ at: 0.5 }, { at: 1 }] }] });
  });
});

describe('recording', () => {
  const rest = (e: SlideElement) => (p: Parameters<typeof restValue>[0]) => restValue(p, e, theme);
  /** The middle of the element on the slide while the animation is at `at`. */
  const shown = (slide: Slide, at: number) => {
    const deck = makeDeck({ slides: [slide] }), tl = buildTimeline(slide), f = evaluate(tl, slide, deck, headAt(tl, 0, at * 1000)).get('e')!;
    return f;
  };
  it('turns a drag into keys that put the element where it was dropped', () => {
    const change = changeOf(el(), el({ x: 160, y: 80 }))!;
    expect(change).toEqual({ x: 60, y: -20 });
    let a = keyed();
    a = { ...a, tracks: record(a, 0.5, change, rest(el()), theme) };
    expect(a.tracks).toEqual([{ prop: 'x', keys: [{ at: 0, value: 0 }, { at: 0.5, value: 60 }] }, { prop: 'y', keys: [{ at: 0, value: 0 }, { at: 0.5, value: -20 }] }]);
    a = { ...a, tracks: record(a, 1, changeOf(el(), el({ x: 110 }))!, rest(el()), theme) };
    expect(a.tracks![0].keys.at(-1)).toEqual({ at: 1, value: 70 });
    expect(shown(makeSlide({ elements: [el()], animations: [a] }), 1)).toMatchObject({ x: 70, y: -20 });
  });
  it('records size, turn, opacity and colour', () => {
    expect(changeOf(el(), el({ w: 400, h: 200, x: 0, y: 50 }))).toEqual({ scale: 2 });
    expect(changeOf(el(), el({ w: 300, x: 50 }))).toEqual({ scaleX: 1.5, scaleY: 1 });
    expect(changeOf(el({ rotation: 350 }), el({ rotation: 20 }))).toEqual({ rotate: 30 });
    expect(changeOf(el({ rotation: 90 }), el({ rotation: 90, w: 300, x: 50 }))).toEqual({ scaleX: 1, scaleY: 1.5 });
    expect(changeOf(el({ opacity: 0.8 }), el({ opacity: 0.4 }))).toEqual({ opacity: 0.5 });
    expect(changeOf(el(), el({ fill: solid('@accent2') } as Partial<SlideElement>), undefined, theme)).toEqual({ fill: '#1a8f6a' });
    expect(changeOf(el(), el({ name: 'x' }))).toBeNull();
    expect(changesOther(el(), el({ name: 'x' }))).toBe(true);
    expect(changesOther(el(), el({ x: 1, opacity: 0.2 }))).toBe(false);
  });
  it('measures offsets along the slide inside a turned group', () => {
    const slide = makeSlide({ elements: [makeGroup([el()], 0, 0, 400, 400, { id: 'g', rotation: 90 })] });
    const { parentMatrix } = findElement(slide, 'e')!;
    const change = changeOf(el(), el({ x: 150 }), parentMatrix)!;
    expect(change.x).toBeUndefined();
    expect(change.y).toBeCloseTo(50);
  });
});

describe('motion paths', () => {
  const path = (id: string, over: Partial<Animation> = {}) => makeAnimation('e', { id, cls: 'path', effect: 'path', path: { nodes: [{ x: 0, y: 0 }, { x: 100, y: 50 }], closed: false, orient: false }, ...over });
  it('starts where the last one ended', () => {
    expect(nextStart([path('a')], 'e')).toEqual({ x: 100, y: 50 });
    expect(nextStart([path('a')], 'e', 'a')).toEqual({ x: 0, y: 0 });
    expect(endOffset(path('a', { autoReverse: true }))).toEqual({ x: 0, y: 0 });
    expect(endOffset(path('a', { after: 'reset' }))).toEqual({ x: 0, y: 0 });
    expect(placePath(path('a').path!, { x: 100, y: 50 }).nodes).toEqual([{ x: 100, y: 50 }, { x: 200, y: 100 }]);
  });
  it('joins a drawn line to the element', () => {
    const line = [{ x: 8, y: 6, hout: { x: 20, y: 6 } }, { x: 90, y: 0, hin: { x: 60, y: 0 } }];
    expect(anchorNodes(line, { x: 0, y: 0 }, 20)[0]).toEqual({ x: 0, y: 0, hout: { x: 12, y: 0 } });
    expect(anchorNodes(line, { x: 0, y: 0 }, 5)).toHaveLength(3);
  });
  it('finds the resting centre through groups', () => {
    const slide = makeSlide({ elements: [makeGroup([el({ x: 0, y: 0 })], 50, 60, 200, 100, { id: 'g' })] });
    expect(restCentre(findElement(slide, 'e')!)).toEqual({ x: 150, y: 110 });
  });
});
