import { describe, expect, it } from 'vitest';
import { ease, EASING_NAMES } from '../src/engine/easing';
import { combine, restFrame } from '../src/engine/frame';
import { headingOn, pathLength, pointAt } from '../src/engine/path';
import { PATH_PRESETS } from '../src/engine/presets';
import type { Easing, MotionPath } from '../src/model/types';

const samples = Array.from({ length: 101 }, (_, i) => i / 100);

describe('easing', () => {
  const others: Easing[] = [
    { type: 'bezier', p: [0.3, 1.45, 0.5, 1] }, { type: 'bezier', p: [1, 0, 0, 1] }, { type: 'steps', count: 4 },
    { type: 'spring', bounce: 0 }, { type: 'spring', bounce: 0.5 }, { type: 'spring', bounce: 1 },
  ];
  it.each([...EASING_NAMES, ...others])('%j starts at 0, ends at 1 and clamps', easing => {
    expect(ease(easing, 0)).toBe(0);
    expect(ease(easing, 1)).toBe(1);
    expect(ease(easing, -3)).toBe(0);
    expect(ease(easing, 7)).toBe(1);
    expect(ease(easing, NaN)).toBe(0);
    for (const t of samples) expect(Number.isFinite(ease(easing, t))).toBe(true);
  });
  it.each([...EASING_NAMES, ...others.filter(e => typeof e === 'object' && e.type !== 'steps')])('%j has no jumps near its ends', easing => {
    expect(Math.abs(ease(easing, 0.0005))).toBeLessThan(0.02);
    expect(Math.abs(ease(easing, 0.9995) - 1)).toBeLessThan(0.02);
  });
  it('matches the CSS curves', () => {
    expect(ease('ease', 0.5)).toBeCloseTo(0.8024, 3);
    expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5, 5);
    expect(ease({ type: 'bezier', p: [0, 0, 1, 1] }, 0.37)).toBeCloseTo(0.37, 5);
  });
  it('overshoots only where it should', () => {
    const peak = (e: Easing) => Math.max(...samples.map(t => ease(e, t)));
    expect(peak('backOut')).toBeGreaterThan(1.05);
    expect(peak({ type: 'spring', bounce: 0.6 })).toBeGreaterThan(1.1);
    expect(peak({ type: 'spring', bounce: 0 })).toBeLessThanOrEqual(1.0001);
    expect(peak('cubicOut')).toBeLessThanOrEqual(1);
    expect(Math.min(...samples.map(t => ease('backIn', t)))).toBeLessThan(-0.05);
  });
  it('steps in equal stairs', () => {
    expect([0.1, 0.25, 0.49, 0.5, 0.99].map(t => ease({ type: 'steps', count: 4 }, t))).toEqual([0, 0.25, 0.25, 0.5, 0.75]);
  });
});

describe('combine', () => {
  it('adds offsets, multiplies factors and replaces clips and colours', () => {
    const f = restFrame();
    combine(f, { x: 10, scaleX: 2, opacity: 0.5, rotate: 30, clip: 'inset(1%)', fill: '#111111', letterSpacing: 0.1, blur: 2, draw: 0.5 });
    combine(f, { x: 5, scaleX: 1.5, opacity: 0.5, rotate: -10, clip: 'inset(2%)', fill: '#222222', letterSpacing: 0.1, blur: 3, draw: 0.5 });
    expect(f).toMatchObject({ x: 15, scaleX: 3, opacity: 0.25, rotate: 20, clip: 'inset(2%)', fill: '#222222', letterSpacing: 0.2, blur: 5, draw: 0.25, visible: true });
    combine(f, { visible: false });
    combine(f, { visible: true });
    expect(f.visible).toBe(false);
  });
});

describe('motion paths', () => {
  const path = (over: Partial<MotionPath>): MotionPath => ({ nodes: [], closed: false, orient: false, ...over });
  it('moves at an even speed along an uneven curve', () => {
    // The handles are bunched at one end, so the raw curve parameter would race and then crawl.
    const p = path({ nodes: [{ x: 0, y: 0, hout: { x: 5, y: 0 } }, { x: 400, y: 100, hin: { x: 380, y: -300 } }] });
    const steps = Array.from({ length: 200 }, (_, i) => { const a = pointAt(p, i / 200), b = pointAt(p, (i + 1) / 200); return Math.hypot(b.x - a.x, b.y - a.y); });
    const mean = pathLength(p) / 200;
    expect(Math.max(...steps)).toBeLessThan(mean * 1.03);
    expect(Math.min(...steps)).toBeGreaterThan(mean * 0.97);
  });
  it('measures a circle and comes back to its start', () => {
    const circle = PATH_PRESETS.find(p => p.id === 'circle')!, p = path(circle);
    expect(pathLength(p)).toBeCloseTo(2 * Math.PI * 150, 0);
    expect(pointAt(p, 1).x).toBeCloseTo(0, 3);
    expect(pointAt(p, 0.25)).toMatchObject({ x: expect.closeTo(150, 0), y: expect.closeTo(150, 0) });
    expect(pointAt(p, 1.25).y).toBeCloseTo(150, 0);
  });
  it('gives the heading, 0 to the right and 90 down', () => {
    const p = path({ nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] });
    expect(pointAt(p, 0.2).angle).toBe(0);
    expect(pointAt(p, 0.8).angle).toBe(90);
    expect(headingOn(p, 0)).toBe(0);
    expect(headingOn(p, 0.5)).toBeCloseTo(45, 5);
    expect(headingOn(p, 1)).toBe(90);
  });
  it('turns the short way when a heading crosses 180 degrees', () => {
    const p = path({ nodes: [{ x: 0, y: 0 }, { x: -100, y: 5 }, { x: -200, y: 0 }] });
    expect(Math.abs(headingOn(p, 0.5))).toBeCloseTo(180, 0);
  });
  it('runs past the ends of an open path in a straight line', () => {
    const p = path({ nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }] });
    expect(pointAt(p, 1.1).x).toBeCloseTo(110);
    expect(pointAt(p, -0.1).x).toBeCloseTo(-10);
  });
  it('survives empty, single-point and zero-length paths', () => {
    expect(pointAt(path({}), 0.5)).toEqual({ x: 0, y: 0, angle: 0 });
    expect(pointAt(path({ nodes: [{ x: 7, y: 8 }], closed: true }), 0.5)).toEqual({ x: 7, y: 8, angle: 0 });
    expect(pointAt(path({ nodes: [{ x: 7, y: 8 }, { x: 7, y: 8 }] }), 0.5)).toEqual({ x: 7, y: 8, angle: 0 });
  });
  it('has a tangent where a handle sits on its node', () => {
    const p = path({ nodes: [{ x: 0, y: 0, hout: { x: 0, y: 0 } }, { x: 100, y: 0, hin: { x: 60, y: 0 } }] });
    expect(pointAt(p, 0).angle).toBeCloseTo(0, 3);
  });
  it('offers varied presets that start at rest and stay near 300 px', () => {
    expect(PATH_PRESETS.length).toBeGreaterThanOrEqual(16);
    expect(new Set(PATH_PRESETS.map(p => p.id)).size).toBe(PATH_PRESETS.length);
    for (const preset of PATH_PRESETS) {
      expect(preset.nodes[0], preset.id).toMatchObject({ x: 0, y: 0 });
      const pts = samples.map(t => pointAt(path(preset), t));
      const span = Math.max(Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)), Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)));
      expect(span, preset.id).toBeGreaterThan(200);
      expect(span, preset.id).toBeLessThan(400);
    }
  });
  it('keeps smooth presets free of kinks', () => {
    for (const id of ['circle', 'oval', 'figureEight', 'wave', 'spiral', 'loop', 'uTurn', 'sCurve', 'arcUp']) {
      const p = path(PATH_PRESETS.find(x => x.id === id)!);
      for (let i = id === 'spiral' ? 30 : 0; i < 400; i++) {
        const turn = pointAt(p, (i + 1) / 400).angle - pointAt(p, i / 400).angle, short = Math.abs(((turn % 360) + 540) % 360 - 180);
        expect(short, `${id} at ${i / 400}`).toBeLessThan(12);
      }
    }
  });
});
