import { describe, expect, it } from 'vitest';
import type { PathNode, Pt, SubPath } from '../src/model/types';
import { flatten, pathBounds, pointOn, segment, sides, signedArea, splitCubic, type Cubic } from '../src/geometry/cubic';
import {
  angleAt, closePath, deleteNode, freehandToNodes, freehandToSubPath, insertNode, joinPaths, moveHandle, moveNode, nearestOnPath, normalizePath,
  openPath, reversePath, setSegmentCurved, simplifyPath, toggleSmooth, toPathGeometry,
} from '../src/geometry/edit';
import { ellipsePath } from '../src/geometry/outline';

const square: SubPath = { closed: true, nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] };
const bend: SubPath = { closed: false, nodes: [{ x: 0, y: 0, hout: { x: 0, y: 80 } }, { x: 100, y: 0, hin: { x: 100, y: 80 } }] };

const samples = (s: SubPath, n = 50): Pt[] => [...sides(s)].flatMap(({ curve }) => Array.from({ length: n + 1 }, (_, i) => pointOn(curve, i / n)));
const gap = (points: Pt[], s: SubPath) => Math.max(...points.map(p => nearestOnPath([s], p)!.distance));
const collinear = (n: PathNode) => {
  const ax = n.x - n.hin!.x, ay = n.y - n.hin!.y, bx = n.hout!.x - n.x, by = n.hout!.y - n.y;
  return Math.abs(ax * by - ay * bx) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) < 1e-6 && ax * bx + ay * by > 0;
};

describe('curves', () => {
  it('splits a cubic without changing its shape', () => {
    const c: Cubic = [{ x: 0, y: 0 }, { x: 30, y: 90 }, { x: 120, y: -60 }, { x: 100, y: 40 }];
    const [left, right] = splitCubic(c, 0.3);
    for (const t of [0, 0.25, 0.5, 1]) {
      const a = pointOn(left, t), b = pointOn(c, t * 0.3), d = pointOn(right, t), e = pointOn(c, 0.3 + t * 0.7);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-9);
      expect(Math.hypot(d.x - e.x, d.y - e.y)).toBeLessThan(1e-9);
    }
  });

  it('measures bounds at the real turning points', () => {
    const b = pathBounds([bend])!;
    expect(b.h).toBeCloseTo(60, 6); // the control points reach 80
    expect(b.w).toBeCloseTo(100, 6);
  });

  it('gives the exact area of curved outlines', () => {
    expect(Math.abs(signedArea(square))).toBeCloseTo(10_000, 6);
    expect(Math.abs(signedArea(ellipsePath(0, 0, 50, 20))) / (Math.PI * 1000)).toBeCloseTo(1, 3);
    expect(signedArea(reversePath(square))).toBeCloseTo(-signedArea(square), 6);
  });
});

describe('nodes', () => {
  it('inserts a node on a curve and keeps the outline', () => {
    const [next] = insertNode([bend], 0, 0, 0.4);
    expect(next.nodes).toHaveLength(3);
    expect(next.nodes[1].smooth).toBe(true);
    expect(collinear(next.nodes[1])).toBe(true);
    expect(gap(samples(bend), next)).toBeLessThan(0.01);
    expect(bend.nodes).toHaveLength(2); // the input is left alone
  });

  it('inserts on the closing side of a square', () => {
    const [next] = insertNode([square], 0, 3, 0.5);
    expect(next.nodes[4]).toEqual({ x: 0, y: 50 });
  });

  it('removes nodes and drops what is no longer a path', () => {
    expect(deleteNode([square], 0, 1)[0].nodes).toHaveLength(3);
    expect(deleteNode([bend, square], 0, 0)).toEqual([square]);
    expect(deleteNode([square], 0, 9)[0].nodes).toHaveLength(4);
  });

  it('carries handles along when a node moves', () => {
    const [next] = moveNode([bend], 0, 0, { x: 10, y: -5 });
    expect(next.nodes[0]).toEqual({ x: 10, y: -5, hout: { x: 10, y: 75 } });
  });

  it('keeps handles of a smooth node in line, each with its own length', () => {
    const [s] = insertNode([bend], 0, 0, 0.5);
    const before = Math.hypot(s.nodes[1].hin!.x - s.nodes[1].x, s.nodes[1].hin!.y - s.nodes[1].y);
    const [next] = moveHandle([s], 0, 1, 'hout', { x: 60, y: 110 });
    expect(collinear(next.nodes[1])).toBe(true);
    expect(Math.hypot(next.nodes[1].hin!.x - next.nodes[1].x, next.nodes[1].hin!.y - next.nodes[1].y)).toBeCloseTo(before, 6);
    const [split] = moveHandle([s], 0, 1, 'hout', { x: 60, y: 110 }, true);
    expect(split.nodes[1].smooth).toBeUndefined();
    expect(split.nodes[1].hin).toEqual(s.nodes[1].hin);
    expect(moveHandle([s], 0, 1, 'hin', undefined)[0].nodes[1].hin).toBeUndefined();
  });

  it('turns a corner smooth and back', () => {
    const smooth = toggleSmooth([square], 0, 1);
    expect(collinear(smooth[0].nodes[1])).toBe(true);
    expect(toggleSmooth(smooth, 0, 1)[0].nodes[1]).toEqual({ x: 100, y: 0 });
    // The first node of an open path has only one side to take a direction from.
    expect(toggleSmooth([{ closed: false, nodes: square.nodes }], 0, 0)[0].nodes[0].hin).toBeUndefined();
  });

  it('bends and straightens one side', () => {
    const curved = setSegmentCurved([square], 0, 3, true);
    expect(curved[0].nodes[3].hout).toBeDefined();
    expect(curved[0].nodes[0].hin).toBeDefined();
    expect(setSegmentCurved(curved, 0, 3, false)[0]).toEqual(square);
  });
});

describe('hit test', () => {
  it('finds the closest point on straight and curved sides', () => {
    expect(nearestOnPath([square], { x: 40, y: -7 })).toMatchObject({ sub: 0, segment: 0, t: 0.4, point: { x: 40, y: 0 }, distance: 7 });
    const hit = nearestOnPath([square, bend], { x: 50, y: 61 })!;
    const direct = nearestOnPath([bend], { x: 50, y: 61 })!;
    expect(direct.t).toBeCloseTo(0.5, 4);
    expect(direct.distance).toBeCloseTo(1, 4);
    expect(hit.sub).toBe(1);
    expect(angleAt([bend], direct)).toBeCloseTo(0, 3);
    expect(nearestOnPath([], { x: 0, y: 0 })).toBeNull();
  });
});

describe('open, close and join', () => {
  it('closes and merges ends that meet', () => {
    const [closed] = closePath([{ closed: false, nodes: [...square.nodes, { x: 0, y: 0.2 }] }], 0);
    expect(closed).toEqual(square);
  });

  it('opens at a node and closes again to the same outline', () => {
    const [opened] = openPath([square], 0, 2);
    expect(opened.closed).toBe(false);
    expect(opened.nodes).toHaveLength(5);
    expect(opened.nodes[0]).toMatchObject({ x: 100, y: 100 });
    expect(closePath([opened], 0)[0].nodes).toHaveLength(4);
    expect(openPath([{ closed: false, nodes: square.nodes }], 0, 1)).toHaveLength(2);
  });

  it('joins ends whichever way the paths run', () => {
    const a: SubPath = { closed: false, nodes: [{ x: 0, y: 0 }, { x: 10, y: 0 }] };
    const b: SubPath = { closed: false, nodes: [{ x: 30, y: 0 }, { x: 10.2, y: 0, hin: { x: 12, y: 5 } }] };
    const joined = joinPaths([a, b], 0, 'end', 1, 'end');
    expect(joined).toHaveLength(1);
    expect(joined[0].nodes.map(n => n.x)).toEqual([0, 10, 30]);
    expect(joined[0].nodes[1].hout!.x).toBeCloseTo(11.8, 6);
    expect(joinPaths([a, b], 0, 'start', 1, 'start')[0].nodes.map(n => n.x)).toEqual([10, 0, 30, 10.2]);
    expect(joinPaths([bend], 0, 'start', 0, 'end')[0].closed).toBe(true);
  });
});

describe('freehand', () => {
  it('fits a noisy circle with few smooth nodes', () => {
    const points = Array.from({ length: 181 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 180, r = 100 + Math.sin(i * 12.9898) * 0.6;
      return { x: 200 + r * Math.cos(a), y: 200 + r * Math.sin(a) };
    });
    const nodes = freehandToNodes(points, 2);
    expect(nodes.length).toBeLessThan(14);
    expect(gap(points, { closed: false, nodes })).toBeLessThan(2.5);
    expect(nodes.slice(1, -1).every(n => n.smooth && collinear(n))).toBe(true);
    expect(freehandToSubPath(points, 2, 12).closed).toBe(true);
  });

  it('keeps sharp corners and straight sides', () => {
    const side = (a: Pt, b: Pt) => Array.from({ length: 20 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 20, y: a.y + ((b.y - a.y) * i) / 20 }));
    const points = [...side({ x: 0, y: 0 }, { x: 200, y: 0 }), ...side({ x: 200, y: 0 }, { x: 200, y: 150 }), { x: 200, y: 150 }];
    expect(freehandToNodes(points, 2)).toEqual([{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 150 }]);
  });

  it('copes with a tap, repeated points and bad numbers', () => {
    expect(freehandToNodes([], 2)).toEqual([]);
    expect(freehandToNodes([{ x: 5, y: 5 }, { x: 5, y: 5 }], 2)).toEqual([{ x: 5, y: 5 }]);
    expect(freehandToNodes([{ x: 0, y: 0 }, { x: NaN, y: 1 }, { x: 9, y: 0 }], 2)).toEqual([{ x: 0, y: 0 }, { x: 9, y: 0 }]);
  });
});

describe('simplify', () => {
  it('takes out nodes that change nothing', () => {
    let path = [ellipsePath(100, 100, 100, 60)];
    for (let i = 0; i < 12; i++) path = insertNode(path, 0, i, 0.5);
    const [next] = simplifyPath(path, 0.5);
    expect(next.nodes.length).toBeLessThan(path[0].nodes.length);
    expect(gap(samples(path[0], 10), next)).toBeLessThan(1);
    const line: SubPath = { closed: false, nodes: [0, 10, 20, 30].map(x => ({ x, y: 0 })) };
    expect(simplifyPath([line], 0.5)[0].nodes).toEqual([{ x: 0, y: 0 }, { x: 30, y: 0 }]);
    expect(simplifyPath([square], 0.5)[0]).toEqual(square);
  });
});

describe('geometry', () => {
  it('turns presets into editable nodes without a doubled start', () => {
    const rect = toPathGeometry({ kind: 'preset', preset: 'rect', adj: {} }, 200, 100);
    expect(rect.subpaths).toHaveLength(1);
    expect(rect.subpaths[0].nodes).toHaveLength(4);
    const donut = toPathGeometry({ kind: 'preset', preset: 'donut', adj: { hole: 0.5 } }, 100, 100);
    expect(donut.subpaths).toHaveLength(2);
    expect(donut.subpaths.every(s => s.closed && s.nodes.length === 4)).toBe(true);
    // The hole runs the other way, so it stays open under the nonzero rule.
    expect(Math.sign(signedArea(donut.subpaths[0]))).toBe(-Math.sign(signedArea(donut.subpaths[1])));
  });

  it('scales a path geometry to the element', () => {
    const g = toPathGeometry({ kind: 'path', vw: 100, vh: 100, subpaths: [bend], evenOdd: true }, 200, 50);
    expect(g).toMatchObject({ vw: 200, vh: 50, evenOdd: true });
    expect(g.subpaths[0].nodes[0].hout).toEqual({ x: 0, y: 40 });
  });

  it('recomputes the tight box after an edit', () => {
    const moved = moveNode([{ closed: false, nodes: bend.nodes }], 0, 1, { x: 150, y: 20 });
    const { geom, rect } = normalizePath(moved);
    const b = pathBounds(moved)!;
    expect(rect).toEqual(b);
    expect(geom.vw).toBe(rect.w);
    expect(pathBounds(geom.subpaths)).toMatchObject({ x: 0, y: 0 });
    expect(flatten(geom.subpaths[0])[0].x + rect.x).toBeCloseTo(0, 6);
    expect(normalizePath([{ closed: false, nodes: [{ x: 5, y: 5 }, { x: 25, y: 5 }] }]).rect).toEqual({ x: 5, y: 5, w: 20, h: 1 });
  });

  it('uses the exact segment between nodes', () => {
    expect(segment(square.nodes[0], square.nodes[1])[2]).toEqual({ x: 100, y: 0 });
  });
});
