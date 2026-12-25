import { describe, expect, it } from 'vitest';
import { createTransition, matchMorph, morphElement, transitionFrame, TRANSITIONS } from '../src/engine/transition';
import {
  DEFAULT_THEME, makeGroup, makeImage, makeLine, makeSlide, makeStroke, makeText, makeTextElement, presetShape, solid,
} from '../src/model/factory';
import type { GroupElement, ImageElement, LineElement, Paint, ShapeElement, SlideElement, TextElement, Transition } from '../src/model/types';

const size = { w: 1280, h: 720 };
const directions: Transition['direction'][] = ['left', 'right', 'up', 'down', 'in', 'out'];
const make = (type: Transition['type'], direction: Transition['direction'] = 'left'): Transition =>
  ({ type, duration: 800, direction, easing: 'linear', autoAdvance: null });

describe('transitionFrame', () => {
  it.each(TRANSITIONS.map(t => t.type))('%s starts on the old slide and ends on the new one', type => {
    for (const direction of directions) {
      const tr = make(type, direction), start = transitionFrame(tr, 0, size), end = transitionFrame(tr, 1, size);
      expect(end.from).toBeNull();
      expect(end.to.frame).toEqual({});
      expect(end.cover).toBeUndefined();
      if (type === 'none') continue;
      const { from, to } = start, f = to.frame;
      expect(from, direction).not.toBeNull();
      // The old slide stands still and nothing of the new one shows over it.
      expect(from!.frame.x ?? 0).toBeCloseTo(0); expect(from!.frame.y ?? 0).toBeCloseTo(0);
      expect(from!.frame.rotateX ?? 0).toBeCloseTo(0); expect(from!.frame.rotateY ?? 0).toBeCloseTo(0);
      expect(from!.frame.opacity ?? 1).toBe(1);
      const gone = f.visible === false || f.opacity === 0 || f.clip === 'inset(50%)' || Math.abs(f.x ?? 0) >= size.w || Math.abs(f.y ?? 0) >= size.h || to.z < from!.z;
      expect(gone, `${type} ${direction}`).toBe(true);
    }
  });
  it.each(TRANSITIONS.map(t => t.type))('%s stays finite all the way, even with a springy easing', type => {
    for (const direction of directions) for (let i = 0; i <= 20; i++) {
      const { from, to, cover } = transitionFrame({ ...make(type, direction), easing: 'backInOut' }, i / 20, size);
      expect(JSON.stringify([from, to])).not.toMatch(/null,"|NaN|Infinity/);
      for (const v of [...Object.values(from?.frame ?? {}), ...Object.values(to.frame)]) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      if (cover) expect(cover).toMatch(/^rgba\(0, 0, 0, [\d.]+\)$/);
    }
  });
  it('moves the way the direction says', () => {
    const push = (d: Transition['direction']) => transitionFrame(make('push', d), 0.25, size);
    expect(push('left')).toMatchObject({ from: { frame: { x: -320 } }, to: { frame: { x: 960 } } });
    expect(push('right')).toMatchObject({ from: { frame: { x: 320 } }, to: { frame: { x: -960 } } });
    expect(push('up')).toMatchObject({ from: { frame: { y: -180 } }, to: { frame: { y: 540 } } });
    expect(push('down')).toMatchObject({ from: { frame: { y: 180 } }, to: { frame: { y: -540 } } });
    const clip = (d: Transition['direction']) => transitionFrame(make('wipe', d), 0.25, size).to.frame.clip;
    expect([clip('left'), clip('right'), clip('up'), clip('down')]).toEqual([
      'inset(0% 0% 0% 75%)', 'inset(0% 75% 0% 0%)', 'inset(75% 0% 0% 0%)', 'inset(0% 0% 75% 0%)',
    ]);
  });
  it('applies the transition\'s easing', () => {
    expect(transitionFrame({ ...make('fade'), easing: 'quadIn' }, 0.5, size).to.frame.opacity).toBeCloseTo(0.25);
  });
  it('keeps the shared edge of the cube together', () => {
    for (const d of ['left', 'right', 'up', 'down'] as const) {
      const { from, to } = transitionFrame(make('cube', d), 0.3, size), axis = d === 'left' || d === 'right' ? 'x' : 'y', span = axis === 'x' ? size.w : size.h;
      const edge = (s: typeof to) => (s.frame[axis] ?? 0) + s.frame.origin![axis] * span;
      expect(edge(from!)).toBeCloseTo(edge(to));
      expect(from!.perspective).toBeGreaterThan(0);
      const turn = axis === 'x' ? 'rotateY' : 'rotateX';
      expect(Math.abs(from!.frame[turn]! - to.frame[turn]!)).toBeCloseTo(90);
    }
  });
  it('shows one side of the card at a time', () => {
    const early = transitionFrame(make('flip'), 0.4, size), late = transitionFrame(make('flip'), 0.6, size);
    expect([early.from!.frame.visible, early.to.frame.visible]).toEqual([true, false]);
    expect([late.from!.frame.visible, late.to.frame.visible]).toEqual([false, true]);
  });
  it('is black in the middle of a fade through black', () => {
    expect(transitionFrame(make('fadeBlack'), 0.5, size).cover).toBe('rgba(0, 0, 0, 1)');
  });
  it('creates transitions with their own defaults', () => {
    expect(createTransition('clock')).toMatchObject({ type: 'clock', direction: 'right', autoAdvance: null });
    expect(createTransition('push', 500)).toMatchObject({ direction: 'left', autoAdvance: 500 });
  });
});

const named = <T extends SlideElement>(el: T, morphKey: string, name = el.name): T => ({ ...el, morphKey, name });
const shape = (over: Partial<ShapeElement> = {}): ShapeElement => ({ ...presetShape('rect', 0, 0, 100, 100), ...over });
const morph = <T extends SlideElement>(a: T, b: T, p = 0.5): T => morphElement(a, b, p, DEFAULT_THEME) as T;

describe('matchMorph', () => {
  it('matches by key, then type and name, then picture', () => {
    const a = [named(shape(), 'k1', 'One'), named(shape(), 'k2', 'Flag'), named(makeImage('pic', 0, 0, 9, 9), 'k3', 'P1'), named(shape(), 'k4', 'Gone'), named(makeTextElement(makeText('x'), 0, 0, 9, 9), 'k9', 'Same')];
    const b = [named(makeImage('pic', 5, 5, 9, 9), 'q1', 'P2'), named(shape(), 'q2', 'Flag'), named(shape(), 'k1', 'Renamed'), named(shape(), 'q4', 'New'), named(shape(), 'q9', 'Same')];
    const m = matchMorph(makeSlide({ elements: a }), makeSlide({ elements: b }));
    expect(m.pairs.map(([p, q]) => [p.name, q.name])).toEqual([['P1', 'P2'], ['Flag', 'Flag'], ['One', 'Renamed']]);
    expect(m.leaving.map(e => e.name)).toEqual(['Gone', 'Same']);
    expect(m.entering.map(e => e.name)).toEqual(['New', 'Same']);
  });
  it('gives each element one partner and skips hidden ones', () => {
    const a = [named(shape(), 'a', 'Dot'), named(shape(), 'b', 'Dot')], b = ['c', 'd', 'e'].map(k => named(shape({ hidden: k === 'c' }), k, 'Dot'));
    const m = matchMorph(makeSlide({ elements: a }), makeSlide({ elements: b }));
    expect(m.pairs.map(([p, q]) => p.morphKey + q.morphKey)).toEqual(['ad', 'be']);
    expect([m.leaving, m.entering]).toEqual([[], []]);
  });
});

describe('morphElement', () => {
  it('returns each end unchanged, under the new id', () => {
    const a = shape({ x: 10 }), b = shape({ x: 90 });
    expect(morph(a, b, 0)).toEqual({ ...a, id: b.id });
    expect(morph(a, b, 1)).toBe(b);
  });
  it('moves the box and turns the short way', () => {
    const m = morph(shape({ x: 0, w: 100, rotation: 350, opacity: 1 }), shape({ x: 200, w: 300, rotation: 20, opacity: 0.5 }));
    expect(m).toMatchObject({ x: 100, w: 200, rotation: 365, opacity: 0.75 });
    expect(morph(shape({ rotation: 10 }), shape({ rotation: -170 })).rotation).toBeCloseTo(-80);
    expect(morph(shape({ x: 0, opacity: 1 }), shape({ x: 100, opacity: 1 }), 1.1)).toMatchObject({ x: expect.closeTo(110), opacity: 1 });
  });
  it('blends fills', () => {
    const fill = (a: Paint, b: Paint) => morph(shape({ fill: a }), shape({ fill: b })).fill;
    expect(fill(solid('#000000'), solid('#ffffff'))).toEqual(solid('#808080'));
    expect(fill({ type: 'none' }, solid('@accent1'))).toEqual(solid('#245beb80'));
    const two: Paint = { type: 'linear', angle: 0, stops: [{ at: 0, color: '#000000' }, { at: 1, color: '#ffffff' }] };
    expect(fill(two, { ...two, angle: 90, stops: [{ at: 0.5, color: '#ffffff' }, { at: 1, color: '#000000' }] }))
      .toEqual({ type: 'linear', angle: 45, stops: [{ at: 0.25, color: '#808080' }, { at: 1, color: '#808080' }] });
    expect(fill(solid('#000000'), two)).toMatchObject({ type: 'linear', stops: [{ color: '#000000' }, { color: '#808080' }] });
    const three = fill(two, { type: 'linear', angle: 0, stops: [{ at: 0, color: '#000000' }, { at: 0.5, color: '#ffffff' }, { at: 1, color: '#000000' }] });
    expect(three).toMatchObject({ stops: [{ at: 0, color: '#000000' }, { at: 0.5, color: '#c0c0c0' }, { at: 1, color: '#808080' }] });
  });
  it('grows a stroke that only one side has', () => {
    expect(morph(shape(), shape({ stroke: makeStroke('#000000', 8) })).stroke!.width).toBe(4);
  });
  it('blends one outline into another with matching nodes', () => {
    const a = shape({ geom: { kind: 'preset', preset: 'rect', adj: {} } }), b = shape({ geom: { kind: 'preset', preset: 'ellipse', adj: {} }, w: 200 });
    const nodes = (p: number) => { const g = morph(a, b, p).geom; return g.kind === 'path' ? g.subpaths[0].nodes : []; };
    // Close to either end the outline is that shape, corners included.
    const corner = (p: number, x: number, y: number) => Math.min(...nodes(p).map(n => Math.hypot(n.x - x, n.y - y)));
    for (const [x, y] of [[0, 0], [1000, 0], [1000, 1000], [0, 1000]]) expect(corner(0.0001, x, y)).toBeLessThan(1);
    for (const n of nodes(0.9999)) expect(Math.hypot(n.x - 500, n.y - 500)).toBeCloseTo(500, -1);
    expect(nodes(0.5).length).toBe(nodes(0.9).length);
    // Points travel outwards along their own direction instead of sliding round the shape.
    nodes(0.0001).forEach((n, i) => { const m = nodes(0.9999)[i]; expect((n.x - 500) * (m.x - 500) + (n.y - 500) * (m.y - 500)).toBeGreaterThan(0); });
  });
  it('blends shapes with a different number of outlines', () => {
    const pick = (preset: string) => shape({ geom: { kind: 'preset', preset, adj: {} } });
    for (const [from, to] of [['donut', 'star'], ['smile', 'rect'], ['arrowRight', 'heart'], ['bracketLeft', 'rect'], ['cloud', 'gear']]) {
      for (const p of [0.01, 0.5, 0.99]) expect(JSON.stringify(morph(pick(from), pick(to), p).geom)).not.toMatch(/null|NaN/);
    }
  });
  it('blends adjustments of the same preset', () => {
    const star = (inner: number) => shape({ geom: { kind: 'preset', preset: 'star', adj: { points: 5, inner } } });
    expect(morph(star(0.2), star(0.6)).geom).toMatchObject({ preset: 'star', adj: { points: 5, inner: expect.closeTo(0.4) } });
  });
  it('blends text size and colour when the words are the same', () => {
    const text = (size: number, color: string, words = 'สวัสดี') => makeTextElement(makeText(words, { size, color }), 0, 0, 100, 50);
    const m: TextElement = morph(text(20, '#000000'), text(60, '#ffffff'));
    expect(m.text.style).toMatchObject({ size: 40, color: '#808080' });
    expect(m.text.paragraphs[0].runs.map(r => r.text).join('')).toBe('สวัสดี');
  });
  it('pairs runs that are cut in different places', () => {
    const a = makeTextElement(makeText('abcdef'), 0, 0, 100, 50), b = structuredClone(a);
    a.text.paragraphs[0].runs = [{ text: 'ab', style: { size: 10 } }, { text: 'cdef' }];
    b.text.paragraphs[0].runs = [{ text: 'abcd' }, { text: 'ef', style: { size: 100 } }];
    expect(morph(a, b).text.paragraphs[0].runs.map(r => [r.text, r.style?.size])).toEqual([['ab', 21], ['cd', undefined], ['ef', 66]]);
  });
  it('fades between different words', () => {
    const a = makeTextElement(makeText('one', { color: '#000000' }), 0, 0, 100, 50), b = makeTextElement(makeText('two', { color: '#000000' }), 0, 0, 100, 50);
    const at = (p: number) => { const t = morph(a, b, p).text; return [t.paragraphs[0].runs[0].text, t.style.color]; };
    expect(at(0.25)).toEqual(['one', '#00000080']);
    expect(at(0.5)).toEqual(['two', '#00000000']);
    expect(at(0.75)).toEqual(['two', '#00000080']);
  });
  it('bends lines and moves their points', () => {
    const a = makeLine({ x: 0, y: 0 }, { x: 90, y: 0 }), b: LineElement = { ...makeLine({ x: 0, y: 0 }, { x: 90, y: 90 }), kind: 'curve', c1: { x: 0, y: 60 }, c2: { x: 90, y: 30 } };
    expect(morph(a, b)).toMatchObject({ kind: 'curve', b: { x: 90, y: 45 }, c1: { x: 15, y: 30 }, c2: { x: 75, y: 15 } });
  });
  it('blends picture crops and filters', () => {
    const a = makeImage('pic', 0, 0, 100, 100), b: ImageElement = { ...makeImage('pic', 0, 0, 100, 100, { crop: { x: 0.5, y: 0, w: 0.5, h: 1 } }), filters: { ...a.filters, blur: 10 } };
    expect(morph(a, b)).toMatchObject({ crop: { x: 0.25, w: 0.75 }, filters: { blur: 5, brightness: 1 }, opacity: 1 });
    expect(morph(a, { ...b, assetId: 'other' }, 0.4).opacity).toBeCloseTo(0.2);
  });
  it('morphs children of groups and fades the rest', () => {
    const a = makeGroup([named(shape({ x: 0 }), 'c1', 'A'), named(shape(), 'old', 'B')], 0, 0, 200, 100);
    const b = makeGroup([named(shape({ x: 100 }), 'c1', 'A'), named(shape(), 'new', 'C')], 0, 0, 200, 100);
    const early: GroupElement = morph(a, b, 0.25), late = morph(a, b, 0.75);
    // B lay over A, and stays there while it goes.
    expect(early.children.map(c => [c.name, c.x, c.opacity])).toEqual([['A', 25, 1], ['B', 0, 0.5], ['C', 0, 0]]);
    expect(late.children.map(c => [c.name, c.opacity])).toEqual([['A', 1], ['C', 0.5]]);
  });
});
