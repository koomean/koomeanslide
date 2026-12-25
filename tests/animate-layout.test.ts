import { describe, expect, it } from 'vitest';
import { makeAnimation, makeSlide, presetShape } from '../src/model/factory';
import { buildTimeline } from '../src/engine';
import type { Animation, Id } from '../src/model/types';
import { readTiming } from '../src/editor/animate/timing';
import { barBox, fitScale, formatTick, GUTTER, rowsOf, sectionsOf, snapSpan, snapTime, tickSteps, timeAt, totalWidth } from '../src/editor/animate/layout';

const anim = (id: Id, over: Partial<Animation> = {}) => makeAnimation('e1', { id, duration: 1000, ...over });
const slideOf = (animations: Animation[]) => makeSlide({ elements: ['e1', 'e2'].map(id => presetShape('rect', 0, 0, 10, 10, { id })), animations });
const slide = slideOf([
  anim('a'), anim('b', { start: { on: 'after' } }), anim('c', { target: 'e2', start: { on: 'click' }, repeat: { mode: 'until-next' } }), anim('d', { start: { on: 'object', elementId: 'e2' } }),
]);
const tl = buildTimeline(slide);

describe('sections', () => {
  const sections = sectionsOf(tl, 0.1);
  it('lays steps out left to right without gaps', () => {
    expect(sections.map(s => [s.kind, s.number, s.track])).toEqual([['auto', 0, 'm0'], ['click', 1, 'm1'], ['click', 2, 'm2'], ['object', 1, 'o:e2:0']]);
    sections.forEach((s, i) => { if (i) expect(s.x - GUTTER).toBeCloseTo(sections[i - 1].x + sections[i - 1].w); });
    expect(sections[1].w).toBeGreaterThan(200);
  });
  it('finds the time under a position', () => {
    expect(timeAt(sections, sections[1].x + 50, 0.1)).toMatchObject({ ms: 500, section: { index: 1 } });
    expect(timeAt(sections, sections[2].x - 3, 0.1)).toMatchObject({ ms: 0, section: { index: 2 } });
    expect(timeAt(sections, -50, 0.1)).toMatchObject({ ms: 0, section: { index: 0 } });
  });
  it('fits into a width', () => {
    for (const w of [500, 900, 2000]) expect(totalWidth(sectionsOf(tl, fitScale(tl, w)))).toBeLessThanOrEqual(w);
  });
});

describe('ticks and snapping', () => {
  it('keeps labels apart at every zoom', () => {
    for (let scale = 0.004; scale <= 2; scale *= 1.3) {
      const { major, minor } = tickSteps(scale);
      expect(major * scale).toBeGreaterThanOrEqual(Math.min(58, 300_000 * scale));
      expect(major % minor).toBe(0);
    }
    expect(tickSteps(0.1)).toEqual({ major: 1000, minor: 100 });
    expect([0, 500, 1250, 61_000].map(formatTick)).toEqual(['0', '0.5', '1.25', '1:01']);
  });
  it('prefers neighbours to the grid', () => {
    expect(snapTime(430, [450, 900], 30, 100)).toEqual({ ms: 450, guide: 450 });
    expect(snapTime(430, [500], 30, 100)).toEqual({ ms: 400, guide: null });
    expect(snapSpan(410, 500, [950], 60, 100)).toEqual({ ms: 450, guide: 950 });
    expect(snapSpan(20, 500, [500], 30, 100)).toEqual({ ms: 0, guide: 500 });
  });
});

describe('rows and bars', () => {
  it('groups by element and folds', () => {
    const t = readTiming(slide);
    expect(rowsOf(t, new Set(), new Set()).map(r => r.kind + r.key)).toEqual(['elemente1', 'anima', 'animb', 'animd', 'elemente2']);
    expect(rowsOf(t, new Set(['e1']), new Set()).map(r => r.key)).toEqual(['e1', 'e2']);
  });
  it('shows a lane for each property of open keyframes', () => {
    const t = readTiming(slideOf([anim('k', { cls: 'keyframes', tracks: [{ prop: 'x', keys: [] }, { prop: 'opacity', keys: [] }] })]));
    expect(rowsOf(t, new Set(), new Set(['k'])).map(r => r.key)).toEqual(['e1', 'k:x', 'k:opacity']);
  });
  it('stacks overlapping bars', () => {
    const t = readTiming(slideOf([anim('a'), anim('b', { start: { on: 'with' }, delay: 300 }), anim('c', { start: { on: 'after', ref: 'a' } })]));
    const [row] = rowsOf(t, new Set(['e1']), new Set());
    expect(row.kind === 'element' && [row.laneCount, ...row.lanes.values()]).toEqual([2, 0, 1, 0]);
  });
  it('draws repeats as ghosts and loops to the end of the section', () => {
    expect(barBox({ start: 100, end: 1000, pass: 300 }, anim('x', { repeat: { mode: 'count', count: 3 } }), { w: 500 }, 0.1)).toMatchObject({ left: 10, width: 30, ghosts: [30, 60], full: 90, endless: false });
    expect(barBox({ start: 0, end: 1000, pass: 1000 }, anim('x', { repeat: { mode: 'until-next' } }), { w: 304 }, 0.1)).toMatchObject({ full: 300, endless: true, ghosts: [100, 200] });
  });
});
