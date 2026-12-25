import { describe, expect, it } from 'vitest';
import type { Animation, AnimStart, Id, Slide } from '../src/model/types';
import { makeAnimation, makeGroup, makeSlide, presetShape } from '../src/model/factory';
import { type DragAim, dragBars, type DragPlan, type Grip, NEW_CLICK_W, SHORTEST, sectionAt } from '../src/editor/animate/drag';
import { insertAnims } from '../src/editor/animate/moves';
import { sectionsOf, timeAt } from '../src/editor/animate/layout';
import { frameMatrix, polygon, shownCorners, steady } from '../src/editor/animate/overlayMath';
import { placedOf } from '../src/editor/animate/parts';
import { nextStart, placePath, pullHandle } from '../src/editor/animate/paths';
import { readTiming } from '../src/editor/animate/timing';

const anim = (id: Id, start: AnimStart, over: Partial<Animation> = {}): Animation => makeAnimation(`e_${id}`, { id, start, duration: 1000, ...over });
const slideOf = (animations: Animation[]): Slide => makeSlide({ elements: animations.map((a, i) => presetShape('rect', i * 100, 0, 100, 100, { id: a.target })), animations });
const SCALE = 0.1;

/** a starts by itself; click 1 holds b, c (0.5 s later) and d after them; click 2 holds e. */
const base = slideOf([anim('a', { on: 'with' }), anim('b', { on: 'click' }), anim('c', { on: 'with' }, { delay: 500 }), anim('d', { on: 'after' }), anim('e', { on: 'click' })]);
function drag(grip: Grip, ids: Id[], aim: Partial<DragAim>, slide = base) {
  const timing = readTiming(slide), sections = sectionsOf(timing.tl, SCALE), lead = timing.byId.get(ids[0])!, home = sections.find(s => s.track === lead.track)!;
  const plan: DragPlan = { grip, slide, timing, sections, lead: ids[0], ids, scale: SCALE }, from = home.x + (lead.start + 200) * SCALE;
  const result = dragBars(plan, { dx: 0, x: from + (aim.dx ?? 0), playhead: null, snap: true, stay: false, ...aim }), now = readTiming({ ...slide, animations: result.animations });
  return { ...result, sections, at: Object.fromEntries(now.slots.map(s => [s.anim.id, `${s.track}:${Math.round(s.start)}-${Math.round(s.end)}`])) as Record<Id, string>, steps: now.tl.steps.length };
}

describe('dragging bars', () => {
  it('moves in whole tenths and leaves the others', () => {
    const r = drag('move', ['c'], { dx: 23.4 });
    expect(r.at).toEqual({ a: 'm0:0-1000', b: 'm1:0-1000', c: 'm1:700-1700', d: 'm1:1700-2700', e: 'm2:0-1000' });
    expect(r).toMatchObject({ start: 700, duration: 1000, step: 1, over: 'm1' });
  });
  it('snaps to the ends of other bars and to the playhead, with a guide', () => {
    expect(drag('move', ['c'], { dx: 46 })).toMatchObject({ start: 1000, guide: 1000 });
    expect(drag('move', ['c'], { dx: 13.8, playhead: { step: 1, ms: 640 } })).toMatchObject({ start: 640, guide: 640 });
    expect(drag('move', ['c'], { dx: 13.8, playhead: { step: 2, ms: 640 } }).start).toBe(600);
  });
  it('goes by hundredths when snapping is off', () => expect(drag('move', ['c'], { dx: 13.8, snap: false }).start).toBe(640));
  it('stops at the start of the step, all bars together', () => {
    const r = drag('move', ['c', 'b'], { dx: -90, stay: true });
    expect([r.at.b, r.at.c]).toEqual(['m1:0-1000', 'm1:500-1500']);
  });
  it('changes the length at the right edge, for every picked bar', () => {
    const r = drag('end', ['b', 'e'], { dx: 30.5 });
    expect([r.at.b, r.at.e, r.at.c]).toEqual(['m1:0-1300', 'm2:0-1300', 'm1:500-1500']);
    expect(drag('end', ['b'], { dx: -900 }).duration).toBe(SHORTEST);
  });
  it('changes delay and length at the left edge and keeps the end', () => {
    expect(drag('start', ['c'], { dx: 20 }).at.c).toBe('m1:700-1500');
    expect(drag('start', ['c'], { dx: -200 }).at.c).toBe('m1:0-1500');
    expect(drag('start', ['c'], { dx: 500 })).toMatchObject({ duration: SHORTEST });
  });
  it('counts both ways of a bar that plays backwards', () => {
    const slide = slideOf([anim('a', { on: 'click' }, { autoReverse: true })]);
    expect(drag('end', ['a'], { dx: 40 }, slide)).toMatchObject({ duration: 1200, at: { a: 'm1:0-2400' } });
  });
});

describe('dragging into another step', () => {
  const sections = sectionsOf(readTiming(base).tl, SCALE), last = sections[sections.length - 1], before = sections[1];
  it('knows the step under the pointer', () => {
    expect(sectionAt(sections, sections[2].x + 5)?.track).toBe('m2');
    expect(sectionAt(sections, -50)?.track).toBe('m0');
    expect(sectionAt(sections, last.x + last.w + NEW_CLICK_W / 2)).toBeNull();
  });
  it('puts bars where they are dropped and keeps the ones left behind', () => {
    const x = sections[2].x + (300 + 200) * SCALE, r = drag('move', ['c'], { dx: x - (before.x + 700 * SCALE), x });
    expect(r.at).toEqual({ a: 'm0:0-1000', b: 'm1:0-1000', c: 'm2:300-1300', d: 'm1:1500-2500', e: 'm2:0-1000' });
    expect(r.over).toBe('m2');
  });
  it('makes a new click at the end', () => {
    const r = drag('move', ['c'], { dx: 999, x: last.x + last.w + 40 });
    expect(r.at.c).toBe('m3:0-1000');
    expect(r).toMatchObject({ over: null, steps: 4 });
  });
  it('stays in its step while asked to', () => expect(drag('move', ['c'], { dx: 999, x: last.x + last.w + 40, stay: true }).over).toBe('m1'));
  it('agrees with the time under the pointer', () => expect(timeAt(sections, sections[2].x + 50, SCALE).ms).toBeCloseTo(500, 5));
});

describe('adding at a moment', () => {
  it('counts the delay from the group that is playing then', () => {
    const slide = slideOf([anim('a', { on: 'click' }), anim('b', { on: 'after' }), anim('c', { on: 'after' })]), made = anim('n', { on: 'with' }, { target: 'e_a' }), at = (ms: number) => insertAnims(slide, [made], { step: 1, ms }).find(a => a.id === 'n')!;
    expect(at(0).delay).toBe(0);
    expect(at(400).delay).toBeGreaterThanOrEqual(0);
    expect(at(2500).delay).toBe(500);
    const all = readTiming({ ...slide, animations: insertAnims(slide, [made], { step: 1, ms: 400 }) });
    expect(all.slots.map(s => [s.anim.id, s.start]).sort()).toEqual([['a', 0], ['b', 1000], ['c', 2000], ['n', 400]]);
  });
});

describe('drawing on the slide', () => {
  const near = (p: { x: number; y: number }, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 6); expect(p.y).toBeCloseTo(y, 6); };
  const still = { x: 0, y: 0, xPct: 0, yPct: 0, scaleX: 1, scaleY: 1, rotate: 0 };
  it('finds the corners of an element where it is seen', () => {
    const slide = makeSlide({ elements: [presetShape('rect', 100, 100, 200, 100, { id: 'r' })] }), placed = placedOf(slide);
    near(shownCorners(placed, 'r', () => undefined)![0], 100, 100);
    near(shownCorners(placed, 'r', () => ({ ...still, x: 50, rotate: 90 }) as never)![0], 300, 50);
    near(shownCorners(placed, 'r', () => ({ ...still, scaleX: 2, scaleY: 2 }) as never)![2], 400, 250);
  });
  it('follows the groups around it', () => {
    const child = presetShape('rect', 0, 0, 100, 100, { id: 'c' }), group = makeGroup([child], 300, 200, 100, 100, { id: 'g' });
    const placed = placedOf(makeSlide({ elements: [group] })), rest = shownCorners(placed, 'c', () => undefined)!, moved = shownCorners(placed, 'c', id => (id === 'g' ? { ...still, x: 40 } as never : undefined))!;
    near(moved[0], rest[0].x + 40, rest[0].y);
  });
  it('keeps the centre in place while turning', () => {
    const [a, b, c, d, e, f] = frameMatrix({ x: 10, y: 20, w: 80, h: 40 }, { ...still, rotate: 33, scaleX: 1.5 });
    near({ x: a * 50 + c * 40 + e, y: b * 50 + d * 40 + f }, 50, 40);
  });
  it('holds a direction with shift', () => { near(steady({ x: 0, y: 0 }, { x: 100, y: 8 }), Math.hypot(100, 8), 0); });
  it('writes a closed outline', () => expect(polygon([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }])).toBe('M0.00 0.00L1.00 0.00L1.00 1.00Z'));
  it('starts the next path at the end of the last, except after a reset or a closed one', () => {
    const path = { nodes: [{ x: 0, y: 0 }, { x: 90, y: 30 }], closed: false, orient: false }, one = (over: Partial<Animation> = {}) => makeAnimation('x', { id: 'p', cls: 'path', path, ...over });
    expect(nextStart([one()], 'x')).toEqual({ x: 90, y: 30 });
    expect(nextStart([one({ after: 'reset' })], 'x')).toEqual({ x: 0, y: 0 });
    expect(nextStart([one({ path: { ...path, closed: true } })], 'x')).toEqual({ x: 0, y: 0 });
    expect(nextStart([one()], 'x', 'p')).toEqual({ x: 0, y: 0 });
    expect(placePath(path, { x: 90, y: 30 }).nodes[1]).toMatchObject({ x: 180, y: 60 });
  });
  it('pulls both handles out of a point', () => {
    const [, n] = pullHandle([{ x: 0, y: 0 }, { x: 100, y: 0 }], 1, { x: 130, y: 20 });
    expect(n).toMatchObject({ smooth: true, hout: { x: 130, y: 20 } });
    near(n.hin!, 70, -20);
  });
});
