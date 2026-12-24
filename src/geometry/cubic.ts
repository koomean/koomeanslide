import type { PathNode, Pt, Rect, SubPath } from '../model/types';

/** Start, first control, second control, end. */
export type Cubic = [Pt, Pt, Pt, Pt];

export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/** The side between two nodes, or null for a straight one. */
export function isCurved(a: PathNode, b: PathNode): boolean {
  return !!(a.hout || b.hin);
}

export const segment = (a: PathNode, b: PathNode): Cubic => [
  { x: a.x, y: a.y }, a.hout ?? { x: a.x, y: a.y }, b.hin ?? { x: b.x, y: b.y }, { x: b.x, y: b.y },
];

export const segmentCount = (sub: SubPath): number =>
  sub.nodes.length < 2 ? 0 : sub.closed ? sub.nodes.length : sub.nodes.length - 1;

/** Every side of a subpath, with the indexes of its two nodes. */
export function* sides(sub: SubPath): Generator<{ from: number; to: number; curve: Cubic; curved: boolean }> {
  const n = segmentCount(sub);
  for (let from = 0; from < n; from++) {
    const to = (from + 1) % sub.nodes.length;
    const a = sub.nodes[from], b = sub.nodes[to];
    yield { from, to, curve: segment(a, b), curved: isCurved(a, b) };
  }
}

export function pointOn([a, b, c, d]: Cubic, t: number): Pt {
  const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return { x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y };
}

export function derivative([a, b, c, d]: Cubic, t: number): Pt {
  const u = 1 - t, k0 = 3 * u * u, k1 = 6 * u * t, k2 = 3 * t * t;
  return {
    x: k0 * (b.x - a.x) + k1 * (c.x - b.x) + k2 * (d.x - c.x),
    y: k0 * (b.y - a.y) + k1 * (c.y - b.y) + k2 * (d.y - c.y),
  };
}

/** De Casteljau split. Both halves together trace exactly the same curve. */
export function splitCubic([a, b, c, d]: Cubic, t: number): [Cubic, Cubic] {
  const ab = lerp(a, b, t), bc = lerp(b, c, t), cd = lerp(c, d, t);
  const abc = lerp(ab, bc, t), bcd = lerp(bc, cd, t);
  const mid = lerp(abc, bcd, t);
  return [[a, ab, abc, mid], [mid, bcd, cd, d]];
}

function extremaOf(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), c = p1 - p0;
  const roots: number[] = [];
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-9) roots.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      roots.push((-b + s) / (2 * a), (-b - s) / (2 * a));
    }
  }
  return roots.filter(t => t > 0 && t < 1);
}

/** Tight bounds from the points where the curve turns, not from its control points. */
export function pathBounds(subpaths: SubPath[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (p: Pt) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
  for (const sub of subpaths) {
    sub.nodes.forEach(add);
    for (const { curve, curved } of sides(sub)) {
      if (!curved) continue;
      const [a, b, c, d] = curve;
      for (const t of [...extremaOf(a.x, b.x, c.x, d.x), ...extremaOf(a.y, b.y, c.y, d.y)]) add(pointOn(curve, t));
    }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** Signed area by Green's theorem, exact for cubics. Open subpaths count as if closed by a straight side. */
export function signedArea(sub: SubPath): number {
  const n = sub.nodes.length;
  if (n < 2) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = sub.nodes[i], b = sub.nodes[(i + 1) % n];
    const last = i === n - 1 && !sub.closed;
    const [p0, p1, p2, p3] = last ? segment({ x: a.x, y: a.y }, { x: b.x, y: b.y }) : segment(a, b);
    sum += (3 * (
      (p3.y - p0.y) * (p1.x + p2.x) - (p3.x - p0.x) * (p1.y + p2.y)
      + p1.y * (p0.x - p2.x) - p1.x * (p0.y - p2.y)
      + p3.y * (p2.x + p0.x / 3) - p3.x * (p2.y + p0.y / 3)
    )) / 20;
  }
  return sum;
}

/** Points along a subpath, close enough together for hit tests and refitting. */
export function flatten(sub: SubPath, step = 4): Pt[] {
  const out: Pt[] = sub.nodes.length ? [{ x: sub.nodes[0].x, y: sub.nodes[0].y }] : [];
  for (const { curve, curved } of sides(sub)) {
    if (!curved) { out.push(curve[3]); continue; }
    const rough = dist(curve[0], curve[1]) + dist(curve[1], curve[2]) + dist(curve[2], curve[3]);
    const n = Math.min(200, Math.max(8, Math.ceil(rough / step)));
    for (let i = 1; i <= n; i++) out.push(pointOn(curve, i / n));
  }
  return out;
}

/** Even-odd test against the flattened outline. */
export function insideOutline(sub: SubPath, p: Pt): boolean {
  const poly = flatten(sub, 2);
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function mapNode(n: PathNode, f: (p: Pt) => Pt): PathNode {
  const at = f(n);
  const out: PathNode = { x: at.x, y: at.y };
  if (n.hin) out.hin = f(n.hin);
  if (n.hout) out.hout = f(n.hout);
  if (n.smooth) out.smooth = true;
  return out;
}

export const mapSubpaths = (subpaths: SubPath[], f: (p: Pt) => Pt): SubPath[] =>
  subpaths.map(s => ({ closed: s.closed, nodes: s.nodes.map(n => mapNode(n, f)) }));
