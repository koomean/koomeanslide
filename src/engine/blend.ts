import type { Geometry, PathNode, Pt, SubPath } from '../model/types';
import { parsePathData } from '../render/pathdata';
import { geometryPath } from '../render/shapes';

/**
 * Turns one outline into another. Both are cut at matching distances along their length, so they end up with the same
 * number of nodes and every node has a partner. The outlines themselves do not change: corners stay sharp and curves exact.
 */

/** Coordinates of blended outlines run from 0 to this in both directions. */
const UNIT = 1000;
const STEPS = 16;

interface Curve { p0: Pt; c1: Pt; c2: Pt; p3: Pt; length: number }
type Points = readonly [Pt, Pt, Pt, Pt];

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function split([p0, c1, c2, p3]: Points, t: number): [Points, Points] {
  const a = lerp(p0, c1, t), m = lerp(c1, c2, t), d = lerp(c2, p3, t), b = lerp(a, m, t), c = lerp(m, d, t), mid = lerp(b, c, t);
  return [[p0, a, b, mid], [mid, c, d, p3]];
}
const pointOn = (c: Points, t: number): Pt => split(c, t)[0][3];

function lengthOf(c: Points): number {
  let sum = 0, last = c[0];
  for (let i = 1; i <= STEPS; i++) { const p = pointOn(c, i / STEPS); sum += Math.hypot(p.x - last.x, p.y - last.y); last = p; }
  return sum;
}
/** Curve parameter at a distance from the curve's start. */
function paramAt(c: Curve, distance: number): number {
  const points: Points = [c.p0, c.c1, c.c2, c.p3];
  let sum = 0, last = c.p0;
  for (let i = 1; i <= STEPS; i++) {
    const p = pointOn(points, i / STEPS), step = Math.hypot(p.x - last.x, p.y - last.y);
    if (sum + step >= distance) return (i - 1 + (step > 0 ? (distance - sum) / step : 0)) / STEPS;
    sum += step; last = p;
  }
  return 1;
}
const curve = ([p0, c1, c2, p3]: Points): Curve => ({ p0, c1, c2, p3, length: lengthOf([p0, c1, c2, p3]) });

function curvesOf(sub: SubPath, kx: number, ky: number): Curve[] {
  const scale = (p: Pt): Pt => ({ x: p.x * kx, y: p.y * ky }), out: Curve[] = [], { nodes } = sub;
  const count = sub.closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < count; i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length], p0 = scale(a), p3 = scale(b);
    const straight = !a.hout && !b.hin;
    const c = curve([p0, straight ? lerp(p0, p3, 1 / 3) : scale(a.hout ?? a), straight ? lerp(p0, p3, 2 / 3) : scale(b.hin ?? b), p3]);
    if (c.length > 1e-6) out.push(c);
  }
  return out;
}

const total = (curves: Curve[]): number => curves.reduce((n, c) => n + c.length, 0);
const reversed = (curves: Curve[]): Curve[] => curves.map(c => ({ p0: c.p3, c1: c.c2, c2: c.c1, p3: c.p0, length: c.length })).reverse();
const area = (curves: Curve[]): number => curves.reduce((n, { p0, c1, c2, p3 }) =>
  n + (p0.x * c1.y - c1.x * p0.y) + (c1.x * c2.y - c2.x * c1.y) + (c2.x * p3.y - p3.x * c2.y), 0) / 2;

/** Cuts the outline at the given shares of its length, on top of the cuts it already has. */
function cutAt(curves: Curve[], shares: number[]): Curve[] {
  const whole = total(curves), out: Curve[] = [];
  let from = 0, next = 0;
  for (let c of curves) {
    const end = from + c.length;
    while (next < shares.length && shares[next] * whole <= from + 1e-6 * whole) next++;
    while (next < shares.length && shares[next] * whole < end - 1e-6 * whole) {
      const at = shares[next++] * whole, [head, tail] = split([c.p0, c.c1, c.c2, c.p3], paramAt(c, at - from));
      out.push({ ...curve(head), length: at - from });
      c = { ...curve(tail), length: end - at };
      from = at;
    }
    out.push(c);
    from = end;
  }
  return out;
}

function sharesOf(curves: Curve[]): number[] {
  const whole = total(curves), out: number[] = [];
  let at = 0;
  for (const c of curves) { out.push(at / whole); at += c.length; }
  return out;
}

const middle = (curves: Curve[]): Pt => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { p0 } of curves) { x0 = Math.min(x0, p0.x); x1 = Math.max(x1, p0.x); y0 = Math.min(y0, p0.y); y1 = Math.max(y1, p0.y); }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
};

/** Moves the start of a closed outline to the point that lies in the same direction from the centre as `towards`. */
function startNear(curves: Curve[], towards: Pt, centre: Pt): Curve[] {
  const own = middle(curves), want = Math.atan2(towards.y - centre.y, towards.x - centre.x), whole = total(curves);
  let best = 0, least = Infinity, from = 0;
  for (const c of curves) {
    for (let i = 0; i < STEPS; i++) {
      const p = pointOn([c.p0, c.c1, c.c2, c.p3], i / STEPS), angle = Math.atan2(p.y - own.y, p.x - own.x) - want;
      const off = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
      if (off < least - 1e-9) { least = off; best = (from + paramShare(c, i / STEPS) * c.length) / whole; }
    }
    from += c.length;
  }
  if (best < 1e-6) return curves;
  const cut = cutAt(curves, [best]);
  let at = 0, index = 0;
  while (index < cut.length && at / whole < best - 1e-5) at += cut[index++].length;
  return [...cut.slice(index), ...cut.slice(0, index)];
}
/** Share of a curve's length up to a parameter on the sampling grid. */
function paramShare(c: Curve, t: number): number {
  const points: Points = [c.p0, c.c1, c.c2, c.p3];
  let sum = 0, last = c.p0;
  for (let i = 1; i <= Math.round(t * STEPS); i++) { const p = pointOn(points, i / STEPS); sum += Math.hypot(p.x - last.x, p.y - last.y); last = p; }
  return c.length > 0 ? sum / c.length : 0;
}

const collapsed = (curves: Curve[]): Curve[] => { const m = middle(curves); return curves.map(() => ({ p0: m, c1: m, c2: m, p3: m, length: 0 })); };

interface Pair { closed: boolean; a: Curve[]; b: Curve[] }

function pairUp(a: Curve[], b: Curve[], closed: boolean): Pair {
  if (!a.length || !b.length) return { closed, a: a.length ? a : collapsed(b), b: b.length ? b : collapsed(a) };
  let other = b;
  if (closed) {
    if (area(a) * area(other) < 0) other = reversed(other);
    other = startNear(other, a[0].p0, middle(a));
  } else {
    const start = a[0].p0, near = other[0].p0, far = other[other.length - 1].p3;
    if (Math.hypot(far.x - start.x, far.y - start.y) < Math.hypot(near.x - start.x, near.y - start.y)) other = reversed(other);
  }
  const cutA = cutAt(a, sharesOf(other)), cutB = cutAt(other, sharesOf(a));
  // Cuts that nearly coincide can leave one side a piece short; the last point is repeated to even that out.
  const fill = (list: Curve[], n: number): Curve[] => {
    const end = list[list.length - 1].p3;
    while (list.length < n) list.push({ p0: end, c1: end, c2: end, p3: end, length: 0 });
    return list;
  };
  const n = Math.max(cutA.length, cutB.length);
  return { closed, a: fill(cutA, n), b: fill(cutB, n) };
}

/** Null when an open line would have to become a closed shape. */
function prepare(a: SubPath[], b: SubPath[], ka: Pt, kb: Pt): Pair[] | null {
  const pairs: Pair[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const p = a[i] as SubPath | undefined, q = b[i] as SubPath | undefined;
    if (p && q && p.closed !== q.closed) return null;
    const ca = p ? curvesOf(p, ka.x, ka.y) : [], cb = q ? curvesOf(q, kb.x, kb.y) : [];
    if (ca.length || cb.length) pairs.push(pairUp(ca, cb, (p ?? q)!.closed));
  }
  return pairs.length ? pairs : null;
}

interface Size { w: number; h: number }
const cache = new WeakMap<Geometry, { b: Geometry; key: string; pairs: Pair[] | null }>();

/** The outline at t between a and b, or null when they cannot be blended. */
export function blendOutlines(a: Geometry, b: Geometry, sizeA: Size, sizeB: Size, t: number): Geometry | null {
  const key = `${sizeA.w} ${sizeA.h} ${sizeB.w} ${sizeB.h}`;
  let entry = cache.get(a);
  if (!entry || entry.b !== b || entry.key !== key) {
    const outline = (g: Geometry, s: Size): SubPath[] => parsePathData(geometryPath(g, s.w, s.h));
    const unit = (s: Size): Pt => ({ x: UNIT / Math.max(s.w, 0.01), y: UNIT / Math.max(s.h, 0.01) });
    entry = { b, key, pairs: prepare(outline(a, sizeA), outline(b, sizeB), unit(sizeA), unit(sizeB)) };
    cache.set(a, entry);
  }
  if (!entry.pairs) return null;
  const subpaths = entry.pairs.map(({ closed, a: from, b: to }): SubPath => {
    const nodes: PathNode[] = from.map((c, i) => {
      const before = i > 0 ? i - 1 : closed ? from.length - 1 : -1;
      return {
        ...lerp(c.p0, to[i].p0, t), hout: lerp(c.c1, to[i].c1, t),
        ...(before >= 0 ? { hin: lerp(from[before].c2, to[before].c2, t) } : {}),
      };
    });
    const last = from.length - 1;
    if (!closed) nodes.push({ ...lerp(from[last].p3, to[last].p3, t), hin: lerp(from[last].c2, to[last].c2, t) });
    return { closed, nodes };
  });
  const evenOdd = (g: Geometry): boolean => g.kind === 'path' && !!g.evenOdd;
  return { kind: 'path', vw: UNIT, vh: UNIT, subpaths, ...(evenOdd(t < 0.5 ? a : b) ? { evenOdd: true } : {}) };
}
