import { describe, expect, it } from 'vitest';
import type { LineElement } from '../src/model/types';
import { makeLine, makeStroke } from '../src/model/factory';
import { parsePathData, pathBounds } from '../src/render/pathdata';
import { geometryPath, lineHeads, linePath, presetDetails, presetInset, presetPath, SHAPES } from '../src/render/shapes';

const IDS = `rect roundRect ellipse triangle rightTriangle diamond parallelogram trapezoid plus donut frame halfCircle pie chord arcBand lShape diagStripe
snipRect roundTop teardrop cube can polygon star burst arrowRight arrowLeft arrowUp arrowDown arrowLeftRight arrowUpDown arrowQuad arrowNotched arrowBent
arrowUTurn arrowCurved chevron pentagonArrow bubbleRect bubbleRound bubbleEllipse bubbleCloud flowTerminator flowDocument flowManualInput flowPredefined
flowDelay flowDisplay heart cloud lightning moon sun gear drop ribbon wave flag check cross smile bracketLeft bracketRight braceLeft braceRight`.split(/\s+/);
const SIZES = [[200, 200], [400, 30], [30, 400], [1, 1], [0, 50], [1280, 720]];
const bounds = (d: string) => pathBounds(parsePathData(d));

describe('presets', () => {
  it('offers every id in the contract once, with both languages', () => {
    expect(SHAPES.map(s => s.id).sort()).toEqual([...IDS].sort());
    for (const s of SHAPES) {
      expect(s.label.en).toBeTruthy(); expect(s.label.th).toMatch(/[ก-๙]/);
      for (const a of s.adj) { expect(a.default).toBeGreaterThanOrEqual(a.min); expect(a.default).toBeLessThanOrEqual(a.max); }
    }
  });

  it.each(IDS)('%s draws finite closed outlines at any size and adjustment', id => {
    const { adj } = SHAPES.find(s => s.id === id)!;
    const sets = [{}, Object.fromEntries(adj.map(a => [a.key, a.min])), Object.fromEntries(adj.map(a => [a.key, a.max])), Object.fromEntries(adj.map(a => [a.key, NaN]))];
    for (const [w, h] of SIZES) for (const set of sets) {
      const d = presetPath(id, w, h, set);
      expect(d).toMatch(/^M/); expect(d).not.toMatch(/NaN|Infinity|undefined|e/);
      const subs = parsePathData(d);
      expect(subs.length).toBeGreaterThan(0); expect(subs.every(s => s.closed)).toBe(true);
      const i = presetInset(id, w, h, set);
      expect(Object.values(i).every(v => Number.isFinite(v) && v >= -0.01)).toBe(true);
      for (const x of presetDetails(id, w, h, set)) expect(x.d).not.toMatch(/NaN|Infinity/);
    }
  });

  it.each(IDS.filter(id => !/^bubble|pie|chord|arcBand|arrowCurved|arrowBent/.test(id)))('%s fills its box without leaving it', id => {
    const b = bounds(presetPath(id, 240, 160, {}));
    expect(b.x).toBeGreaterThan(-1); expect(b.y).toBeGreaterThan(-1); expect(b.x + b.w).toBeLessThan(241); expect(b.y + b.h).toBeLessThan(161);
    expect(b.w).toBeGreaterThan(228); expect(b.h).toBeGreaterThan(150);
  });

  it('leaves room for text inside', () => {
    for (const s of SHAPES) { const i = presetInset(s.id, 300, 200, {}); expect(i.l + i.r).toBeLessThan(300); expect(i.t + i.b).toBeLessThan(200); }
  });
  it('falls back to a rectangle for an unknown preset', () => expect(presetPath('no-such', 10, 20, {})).toBe(presetPath('rect', 10, 20, {})));
  it('gives a polygon and a star the asked number of corners', () => {
    expect(parsePathData(presetPath('polygon', 100, 100, { sides: 7 }))[0].nodes).toHaveLength(7);
    expect(parsePathData(presetPath('star', 100, 100, { points: 6 }))[0].nodes).toHaveLength(12);
  });
  it('winds holes the other way, so they stay open under the nonzero rule', () => {
    const area = (n: { x: number; y: number }[]) => n.reduce((s, p, i) => s + p.x * n[(i + 1) % n.length].y - n[(i + 1) % n.length].x * p.y, 0);
    for (const id of ['donut', 'frame', 'gear']) {
      const [outer, hole] = parsePathData(presetPath(id, 100, 100, {}));
      expect(Math.sign(area(outer.nodes))).toBe(-Math.sign(area(hole.nodes)));
    }
  });
});

describe('bubbles', () => {
  const tips = [[0.2, 1.5], [1.4, 0.5], [0.5, -0.5], [-0.4, 0.5], [1.4, 1.4], [-0.5, -0.5], [0.98, 1.2]];
  it.each(['bubbleRect', 'bubbleRound', 'bubbleEllipse'])('%s reaches the tip in one unbroken outline', id => {
    for (const [tipX, tipY] of tips) {
      const subs = parsePathData(presetPath(id, 200, 100, { tipX, tipY, r: 0.5 }));
      expect(subs).toHaveLength(1);
      expect(subs[0].nodes.some(n => Math.hypot(n.x - 200 * tipX, n.y - 100 * tipY) < 0.01)).toBe(true);
    }
  });
  it('has no tail when the tip is inside', () => {
    expect(bounds(presetPath('bubbleEllipse', 200, 100, { tipX: 0.5, tipY: 0.5 }))).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
  });
  it('leads to the thought with separate dots', () => expect(parsePathData(presetPath('bubbleCloud', 200, 100, { tipX: 0, tipY: 1.6 }))).toHaveLength(4));
});

describe('geometryPath', () => {
  it('scales custom paths from their own box to the element', () => {
    expect(geometryPath({ kind: 'path', vw: 10, vh: 10, subpaths: [{ closed: true, nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }] }, 100, 50)).toBe('M0 0L100 0L100 50Z');
  });
});

describe('lines', () => {
  const line = (over: Partial<LineElement> = {}) => makeLine({ x: 0, y: 0 }, { x: 200, y: 0 }, { stroke: makeStroke('#000000', 6), ...over });
  const end = (d: string) => parsePathData(d)[0].nodes.at(-1)!;

  it('runs from end to end without heads', () => expect(linePath(line())).toBe('M0 0L200 0'));
  it.each(['arrow', 'triangle', 'circle', 'diamond', 'bar'] as const)('puts the tip of a %s on the endpoint and stops the line inside it', kind => {
    const el = line({ endHead: kind, startHead: kind }), [start, finish] = lineHeads(el).map(h => bounds(h.d));
    expect(finish.x + finish.w).toBeCloseTo(200, 1); expect(start.x).toBeCloseTo(0, 1);
    const stop = end(linePath(el)).x;
    expect(stop).toBeLessThan(200); expect(stop).toBeGreaterThan(finish.x - 0.5);
  });
  it('makes heads grow with the stroke', () => {
    const size = (w: number) => bounds(lineHeads(line({ endHead: 'triangle', stroke: makeStroke('#000000', w) }))[0].d).w;
    expect(size(12)).toBeGreaterThan(size(4) * 2);
  });
  it('turns the head along the end of a curve', () => {
    const el = { ...line({ endHead: 'triangle' }), kind: 'curve' as const, b: { x: 100, y: 100 }, c1: { x: 100, y: 0 }, c2: { x: 100, y: 40 } };
    const [tip, l, r] = parsePathData(lineHeads(el)[0].d)[0].nodes;
    expect(tip).toMatchObject({ x: 100, y: 100 });
    expect((l.x + r.x) / 2).toBeCloseTo(100, 0); expect((l.y + r.y) / 2).toBeLessThan(85);
  });
  it('keeps both heads apart on a very short line', () => {
    const el = { ...line({ startHead: 'triangle', endHead: 'triangle' }), b: { x: 12, y: 0 } };
    const [a, b] = lineHeads(el).map(h => bounds(h.d));
    expect(a.x + a.w).toBeLessThanOrEqual(b.x + 0.01);
  });
  it('routes elbows at right angles', () => {
    const { nodes } = parsePathData(linePath({ ...line(), kind: 'elbow', b: { x: 100, y: 60 } }))[0];
    expect(nodes.map(n => [n.x, n.y])).toEqual([[0, 0], [50, 0], [50, 60], [100, 60]]);
  });
  it('survives a line without length', () => {
    const el = { ...line({ endHead: 'arrow' }), b: { x: 0, y: 0 } };
    expect(linePath(el) + lineHeads(el)[0].d).not.toMatch(/NaN|Infinity/);
  });
});
