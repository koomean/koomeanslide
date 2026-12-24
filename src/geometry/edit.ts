import type { Geometry, PathNode, Pt, Rect, SubPath } from '../model/types';
import { geometryPath } from '../render/shapes';
import { parsePathData } from '../render/pathdata';
import {
  derivative, dist, flatten, isCurved, lerp, mapSubpaths, pathBounds, pointOn, segment, segmentCount, sides, splitCubic,
} from './cubic';
import { cornerIndexes, fitCurve, thin } from './fit';

/*
 * Node editing. Every function returns new subpaths and leaves its input alone, so results can be
 * assigned inside an Immer recipe or kept for undo. Subpaths, nodes and sides are addressed by index;
 * side i runs from node i to the next one.
 */

export type PathGeometry = Extract<Geometry, { kind: 'path' }>;
export type HandleKey = 'hin' | 'hout';
export interface PathHit { sub: number; segment: number; t: number; point: Pt; distance: number }

const other = (key: HandleKey): HandleKey => (key === 'hin' ? 'hout' : 'hin');

function edit(subpaths: SubPath[], sub: number, change: (s: SubPath) => SubPath | null): SubPath[] {
  if (!subpaths[sub]) return subpaths;
  const next = change({ closed: subpaths[sub].closed, nodes: subpaths[sub].nodes.map(n => ({ ...n })) });
  return subpaths.flatMap((s, i) => (i !== sub ? [s] : next ? [next] : []));
}

const neighbours = (s: SubPath, i: number): [PathNode | undefined, PathNode | undefined] => {
  const n = s.nodes.length;
  return [s.nodes[i - 1] ?? (s.closed && n > 1 ? s.nodes[n - 1] : undefined), s.nodes[i + 1] ?? (s.closed && n > 1 ? s.nodes[0] : undefined)];
};

/* ------------------------------------------------------------------ nodes */

/** Adds a node on side `segment` at t. The outline does not change. The new node has index segment + 1. */
export function insertNode(subpaths: SubPath[], sub: number, segmentIndex: number, t: number): SubPath[] {
  return edit(subpaths, sub, s => {
    if (segmentIndex < 0 || segmentIndex >= segmentCount(s)) return s;
    const a = s.nodes[segmentIndex], b = s.nodes[(segmentIndex + 1) % s.nodes.length];
    const at = Math.min(1, Math.max(0, t));
    let node: PathNode;
    if (isCurved(a, b)) {
      const [left, right] = splitCubic(segment(a, b), at);
      a.hout = left[1];
      b.hin = right[2];
      node = { ...right[0], hin: left[2], hout: right[1], smooth: true };
    } else {
      node = lerp(a, b, at);
    }
    s.nodes.splice(segmentIndex + 1, 0, node);
    return s;
  });
}

/** Removes a node. A subpath left with a single node disappears. */
export function deleteNode(subpaths: SubPath[], sub: number, index: number): SubPath[] {
  return edit(subpaths, sub, s => {
    if (!s.nodes[index]) return s;
    s.nodes.splice(index, 1);
    return s.nodes.length < 2 ? null : s;
  });
}

/** Moves a node and carries its handles along. */
export function moveNode(subpaths: SubPath[], sub: number, index: number, to: Pt): SubPath[] {
  return edit(subpaths, sub, s => {
    const n = s.nodes[index];
    if (!n) return s;
    const dx = to.x - n.x, dy = to.y - n.y;
    const shift = (p: Pt | undefined) => p && { x: p.x + dx, y: p.y + dy };
    s.nodes[index] = clean({ ...n, x: to.x, y: to.y, hin: shift(n.hin), hout: shift(n.hout) });
    return s;
  });
}

/** Turns the opposite handle so both stay in one line. It keeps its own length. */
export function constrainHandles(node: PathNode, moved: HandleKey): PathNode {
  const lead = node[moved], follow = node[other(moved)];
  if (!node.smooth || !lead || !follow) return node;
  const len = dist(lead, node);
  if (len < 1e-6) return node;
  const k = dist(follow, node) / len;
  return { ...node, [other(moved)]: { x: node.x - (lead.x - node.x) * k, y: node.y - (lead.y - node.y) * k } };
}

/**
 * Moves one handle; `to` undefined removes it. On a smooth node the opposite handle follows,
 * unless `split` is set, which turns the node into a corner.
 */
export function moveHandle(subpaths: SubPath[], sub: number, index: number, handle: HandleKey, to: Pt | undefined, split = false): SubPath[] {
  return edit(subpaths, sub, s => {
    const n = s.nodes[index];
    if (!n) return s;
    const next: PathNode = { ...n, [handle]: to && { x: to.x, y: to.y } };
    if (split || !to) next.smooth = undefined;
    s.nodes[index] = clean(constrainHandles(next, handle));
    return s;
  });
}

/** Corner to smooth gives the node handles in one line with its neighbours; smooth to corner takes the handles away. */
export function toggleSmooth(subpaths: SubPath[], sub: number, index: number): SubPath[] {
  return setSmooth(subpaths, sub, index, !subpaths[sub]?.nodes[index]?.smooth);
}

export function setSmooth(subpaths: SubPath[], sub: number, index: number, smooth: boolean): SubPath[] {
  return edit(subpaths, sub, s => {
    const n = s.nodes[index];
    if (!n) return s;
    if (!smooth) { s.nodes[index] = { x: n.x, y: n.y }; return s; }
    const [prev, next] = neighbours(s, index);
    // The line between the incoming and outgoing sides decides the direction; existing handles count first.
    const from = n.hin ?? prev ?? n, to = n.hout ?? next ?? n;
    let dx = to.x - from.x, dy = to.y - from.y;
    let len = Math.hypot(dx, dy);
    if (len < 1e-6) { dx = 1; dy = 0; len = 1; }
    dx /= len; dy /= len;
    const back = n.hin ? dist(n.hin, n) : prev ? dist(prev, n) / 3 : 0;
    const ahead = n.hout ? dist(n.hout, n) : next ? dist(next, n) / 3 : 0;
    s.nodes[index] = clean({
      x: n.x, y: n.y, smooth: true,
      hin: back > 0 ? { x: n.x - dx * back, y: n.y - dy * back } : undefined,
      hout: ahead > 0 ? { x: n.x + dx * ahead, y: n.y + dy * ahead } : undefined,
    });
    return s;
  });
}

/** Makes one side straight or gives it handles to bend. */
export function setSegmentCurved(subpaths: SubPath[], sub: number, segmentIndex: number, curved: boolean): SubPath[] {
  return edit(subpaths, sub, s => {
    if (segmentIndex < 0 || segmentIndex >= segmentCount(s)) return s;
    const a = s.nodes[segmentIndex], b = s.nodes[(segmentIndex + 1) % s.nodes.length];
    a.hout = curved ? a.hout ?? lerp(a, b, 1 / 3) : undefined;
    b.hin = curved ? b.hin ?? lerp(a, b, 2 / 3) : undefined;
    if (!curved) { a.smooth = undefined; b.smooth = undefined; }
    s.nodes = s.nodes.map(clean);
    return s;
  });
}

function clean(n: PathNode): PathNode {
  const out: PathNode = { x: n.x, y: n.y };
  if (n.hin) out.hin = { x: n.hin.x, y: n.hin.y };
  if (n.hout) out.hout = { x: n.hout.x, y: n.hout.y };
  if (n.smooth) out.smooth = true;
  return out;
}

/* ---------------------------------------------------------------- hit test */

/** Closest point on the outline, or null for an empty path. */
export function nearestOnPath(subpaths: SubPath[], p: Pt): PathHit | null {
  let best: PathHit | null = null;
  const take = (sub: number, seg: number, t: number, point: Pt) => {
    const distance = dist(point, p);
    if (!best || distance < best.distance) best = { sub, segment: seg, t, point, distance };
  };
  subpaths.forEach((s, si) => {
    if (s.nodes.length === 1) take(si, 0, 0, { x: s.nodes[0].x, y: s.nodes[0].y });
    for (const { from, curve, curved } of sides(s)) {
      if (!curved) {
        const [a, , , b] = curve;
        const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const t = len2 ? Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2)) : 0;
        take(si, from, t, lerp(a, b, t));
        continue;
      }
      const steps = 24;
      let t = 0, d = Infinity;
      for (let i = 0; i <= steps; i++) {
        const e = dist(pointOn(curve, i / steps), p);
        if (e < d) { d = e; t = i / steps; }
      }
      // Halving search around the best sample; robust where Newton could leave the interval.
      for (let h = 1 / steps; h > 1e-6; h /= 2) {
        for (const c of [t - h, t + h]) {
          if (c < 0 || c > 1) continue;
          const e = dist(pointOn(curve, c), p);
          if (e < d) { d = e; t = c; }
        }
      }
      take(si, from, t, pointOn(curve, t));
    }
  });
  return best;
}

/** Tangent angle in degrees at a hit, for a direction marker or a motion path. */
export function angleAt(subpaths: SubPath[], hit: Pick<PathHit, 'sub' | 'segment' | 't'>): number {
  const s = subpaths[hit.sub];
  if (!s || hit.segment >= segmentCount(s)) return 0;
  const c = segment(s.nodes[hit.segment], s.nodes[(hit.segment + 1) % s.nodes.length]);
  let d = derivative(c, hit.t);
  if (Math.hypot(d.x, d.y) < 1e-6) d = { x: c[3].x - c[0].x, y: c[3].y - c[0].y };
  return (Math.atan2(d.y, d.x) * 180) / Math.PI;
}

/* -------------------------------------------------------- open, close, join */

/** Closes a subpath. Ends that already meet become one node. */
export function closePath(subpaths: SubPath[], sub: number, tolerance = 0.5): SubPath[] {
  return edit(subpaths, sub, s => {
    if (s.closed || s.nodes.length < 2) return s;
    const first = s.nodes[0], last = s.nodes[s.nodes.length - 1];
    if (s.nodes.length > 2 && dist(first, last) <= tolerance) {
      if (last.hin) first.hin = { x: last.hin.x + first.x - last.x, y: last.hin.y + first.y - last.y };
      s.nodes.pop();
    }
    return { closed: true, nodes: s.nodes };
  });
}

/** Cuts a closed subpath at a node, or an open one into two. */
export function openPath(subpaths: SubPath[], sub: number, index: number): SubPath[] {
  const s = subpaths[sub];
  if (!s?.nodes[index]) return subpaths;
  const split = (n: PathNode): [PathNode, PathNode] => [
    clean({ x: n.x, y: n.y, hout: n.hout }), clean({ x: n.x, y: n.y, hin: n.hin }),
  ];
  const [start, end] = split(s.nodes[index]);
  if (s.closed) {
    const nodes = [start, ...s.nodes.slice(index + 1), ...s.nodes.slice(0, index), end];
    return subpaths.map((p, i) => (i === sub ? { closed: false, nodes } : p));
  }
  if (index === 0 || index === s.nodes.length - 1) return subpaths;
  return subpaths.flatMap((p, i) => (i !== sub ? [p] : [
    { closed: false, nodes: [...s.nodes.slice(0, index), end] }, { closed: false, nodes: [start, ...s.nodes.slice(index + 1)] },
  ]));
}

export function reversePath(s: SubPath): SubPath {
  return { closed: s.closed, nodes: s.nodes.map(n => clean({ ...n, hin: n.hout, hout: n.hin })).reverse() };
}

export type PathEnd = 'start' | 'end';

/** Joins the ends of two open subpaths, or closes one when both ends are its own. Ends within `tolerance` become one node. */
export function joinPaths(subpaths: SubPath[], a: number, aEnd: PathEnd, b: number, bEnd: PathEnd, tolerance = 0.5): SubPath[] {
  const p = subpaths[a], q = subpaths[b];
  if (!p || !q || p.closed || q.closed) return subpaths;
  if (a === b) return aEnd === bEnd ? subpaths : closePath(subpaths, a, tolerance);
  const left = (aEnd === 'end' ? p : reversePath(p)).nodes.map(clean);
  const right = (bEnd === 'start' ? q : reversePath(q)).nodes.map(clean);
  const tail = left[left.length - 1], head = right[0];
  if (tail && head && dist(tail, head) <= tolerance) {
    if (head.hout) tail.hout = { x: head.hout.x + tail.x - head.x, y: head.hout.y + tail.y - head.y };
    right.shift();
  }
  const joined: SubPath = { closed: false, nodes: [...left, ...right] };
  return subpaths.flatMap((s, i) => (i === Math.min(a, b) ? [joined] : i === Math.max(a, b) ? [] : [s]));
}

/* ------------------------------------------------------ freehand, simplify */

/** Turns pointer samples into a few smooth nodes that stay within `tolerance` px of the drawn line. */
export function freehandToNodes(points: Pt[], tolerance: number): PathNode[] {
  return fitCurve(points, tolerance, cornerIndexes(points, tolerance));
}

/** As freehandToNodes, and closes the outline when the pointer came back to within `closeWithin` px of its start. */
export function freehandToSubPath(points: Pt[], tolerance: number, closeWithin = 0): SubPath {
  const nodes = freehandToNodes(points, tolerance);
  const first = nodes[0], last = nodes[nodes.length - 1];
  if (nodes.length < 3 || !closeWithin || dist(first, last) > closeWithin) return { closed: false, nodes };
  return closePath([{ closed: false, nodes }], 0, closeWithin)[0];
}

/** Drops nodes that do not matter: refits each stretch between corners and keeps the result only when it is shorter. */
export function simplifyPath(subpaths: SubPath[], tolerance: number): SubPath[] {
  return subpaths.map(s => {
    if (s.nodes.length < 3) return s;
    const points: Pt[] = [{ x: s.nodes[0].x, y: s.nodes[0].y }];
    const corners: number[] = [];
    for (const { to, curve, curved } of sides(s)) {
      if (curved) points.push(...flatten({ closed: false, nodes: [{ ...curve[0], hout: curve[1] }, { ...curve[3], hin: curve[2] }] }, 2).slice(1));
      else points.push(curve[3]);
      if (isCorner(s, to)) corners.push(points.length - 1);
    }
    const curvedPath = s.nodes.some(n => n.hin || n.hout);
    const nodes: PathNode[] = curvedPath
      ? fitCurve(points, tolerance, corners)
      : thin(points, tolerance).map(i => ({ ...points[i] }));
    const next = s.closed ? closePath([{ closed: false, nodes }], 0, 1e-3)[0] : { closed: false, nodes };
    return next.nodes.length < s.nodes.length ? next : s;
  });
}

function isCorner(s: SubPath, i: number): boolean {
  const n = s.nodes[i];
  if (n.smooth) return false;
  const [prev, next] = neighbours(s, i);
  if (!prev || !next) return true;
  const a = n.hin ?? prev.hout ?? prev, b = n.hout ?? next.hin ?? next;
  const u = { x: n.x - a.x, y: n.y - a.y }, v = { x: b.x - n.x, y: b.y - n.y };
  const len = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
  return len < 1e-9 || (u.x * v.x + u.y * v.y) / len < 0.94;
}

/* --------------------------------------------------------------- geometry */

/** Any outline as editable nodes in a w x h box. */
export function toPathGeometry(geom: Geometry, w: number, h: number): PathGeometry {
  const vw = Math.max(w, 1e-3), vh = Math.max(h, 1e-3);
  if (geom.kind === 'preset') return { kind: 'path', vw, vh, subpaths: tidy(parsePathData(geometryPath(geom, vw, vh))) };
  const sx = vw / (geom.vw || 1), sy = vh / (geom.vh || 1);
  const subpaths = mapSubpaths(geom.subpaths, p => ({ x: p.x * sx, y: p.y * sy }));
  return { kind: 'path', vw, vh, subpaths, ...(geom.evenOdd ? { evenOdd: true } : {}) };
}

/** Path data often ends on its start point before it closes. That extra node would be a trap while editing. */
function tidy(subpaths: SubPath[]): SubPath[] {
  return subpaths.filter(s => s.nodes.length > 1).map(s => {
    if (!s.closed || s.nodes.length < 3 || dist(s.nodes[0], s.nodes[s.nodes.length - 1]) > 1e-3) return s;
    return closePath([{ closed: false, nodes: s.nodes }], 0, 1e-3)[0];
  });
}

/**
 * Recomputes the tight box after an edit. `rect` is that box in the space the nodes were given in;
 * the geometry's nodes are relative to its top-left corner.
 */
export function normalizePath(subpaths: SubPath[], evenOdd?: boolean): { geom: PathGeometry; rect: Rect } {
  const b = pathBounds(subpaths) ?? { x: 0, y: 0, w: 0, h: 0 };
  // A flat path still needs a box that can be scaled.
  const rect: Rect = { x: b.x, y: b.y, w: Math.max(b.w, 1), h: Math.max(b.h, 1) };
  const moved = mapSubpaths(subpaths, p => ({ x: p.x - rect.x, y: p.y - rect.y }));
  return { geom: { kind: 'path', vw: rect.w, vh: rect.h, subpaths: moved, ...(evenOdd ? { evenOdd: true } : {}) }, rect };
}
