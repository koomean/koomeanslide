import type { MotionPath, PathNode, Pt } from '../model/types';

export interface PathPoint { x: number; y: number; angle: number }

interface Piece {
  p0: Pt; p1: Pt; p2: Pt; p3: Pt;
  straight: boolean;
  /** distance from the start of the path to the start of this piece */
  from: number;
  length: number;
  /** distance along the piece, and speed, at evenly spaced curve parameters; empty for straight pieces */
  table: Float64Array;
  speed: Float64Array;
}
interface Measured { pieces: Piece[]; length: number; start: Pt }

const SAMPLES = 48;
const NONE = new Float64Array(0);
const cache = new WeakMap<MotionPath, Measured>();

const cubic = (a: number, b: number, c: number, d: number, u: number): number => {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
};
const slope = (a: number, b: number, c: number, d: number, u: number): number => {
  const v = 1 - u;
  return 3 * v * v * (b - a) + 6 * v * u * (c - b) + 3 * u * u * (d - c);
};

function makePiece(a: PathNode, b: PathNode, from: number): Piece {
  const straight = !a.hout && !b.hin;
  const p0 = { x: a.x, y: a.y }, p3 = { x: b.x, y: b.y };
  const p1 = a.hout ?? p0, p2 = b.hin ?? p3;
  if (straight) return { p0, p1, p2, p3, straight, from, length: Math.hypot(b.x - a.x, b.y - a.y), table: NONE, speed: NONE };
  const table = new Float64Array(SAMPLES + 1), speed = new Float64Array(SAMPLES + 1);
  speed[0] = Math.hypot(slope(p0.x, p1.x, p2.x, p3.x, 0), slope(p0.y, p1.y, p2.y, p3.y, 0));
  let length = 0, px = p0.x, py = p0.y;
  for (let i = 1; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    const x = cubic(p0.x, p1.x, p2.x, p3.x, u), y = cubic(p0.y, p1.y, p2.y, p3.y, u);
    length += Math.hypot(x - px, y - py);
    table[i] = length;
    speed[i] = Math.hypot(slope(p0.x, p1.x, p2.x, p3.x, u), slope(p0.y, p1.y, p2.y, p3.y, u));
    px = x; py = y;
  }
  return { p0, p1, p2, p3, straight, from, length, table, speed };
}

function measure(path: MotionPath): Measured {
  const hit = cache.get(path);
  if (hit) return hit;
  const { nodes } = path;
  const pieces: Piece[] = [];
  let length = 0;
  const last = path.closed && nodes.length > 1 ? nodes.length : nodes.length - 1;
  for (let i = 0; i < last; i++) {
    const piece = makePiece(nodes[i], nodes[(i + 1) % nodes.length], length);
    if (piece.length < 1e-9) continue;
    pieces.push(piece);
    length += piece.length;
  }
  const result = { pieces, length, start: nodes.length ? { x: nodes[0].x, y: nodes[0].y } : { x: 0, y: 0 } };
  cache.set(path, result);
  return result;
}

/** Total length in px. */
export const pathLength = (path: MotionPath): number => measure(path).length;

/** Curve parameter at a distance along the piece. */
function paramAt(piece: Piece, distance: number): number {
  if (piece.straight) return distance / piece.length;
  const { table, speed } = piece;
  let lo = 0, hi = SAMPLES;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid] <= distance) lo = mid; else hi = mid;
  }
  const span = table[hi] - table[lo], share = span > 0 ? (distance - table[lo]) / span : 0;
  // Speed changes evenly between two samples, so the parameter for a share of the distance is the root of a quadratic.
  const a = speed[lo], b = speed[hi], root = a + Math.sqrt(Math.max(0, a * a + (b * b - a * a) * share));
  return (lo + (root > 0 ? Math.min(1, (share * (a + b)) / root) : share)) / SAMPLES;
}

/** Heading in degrees, clockwise, 0 pointing right. */
function headingAt({ p0, p1, p2, p3, straight }: Piece, u: number): number {
  let dx = p3.x - p0.x, dy = p3.y - p0.y;
  if (!straight) {
    let sx = slope(p0.x, p1.x, p2.x, p3.x, u), sy = slope(p0.y, p1.y, p2.y, p3.y, u);
    if (Math.hypot(sx, sy) < 1e-6) {
      // A handle that sits on its node has no direction there, so look slightly inside the curve.
      const v = u < 0.5 ? u + 1e-3 : u - 1e-3;
      sx = slope(p0.x, p1.x, p2.x, p3.x, v); sy = slope(p0.y, p1.y, p2.y, p3.y, v);
    }
    if (Math.hypot(sx, sy) >= 1e-9) { dx = sx; dy = sy; }
  }
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/**
 * Position and heading at a fraction of the length, so equal steps of t cover equal distances.
 * t outside 0..1 (from an easing that overshoots) runs on along a closed path, or straight past the end of an open one.
 */
export function pointAt(path: MotionPath, t: number): PathPoint {
  const { pieces, length, start } = measure(path);
  if (!pieces.length) return { x: start.x, y: start.y, angle: 0 };
  let distance = t * length, beyond = 0;
  if (path.closed) {
    if (t < 0 || t > 1) distance = (t - Math.floor(t)) * length;
  } else if (t < 0) { beyond = distance; distance = 0; } else if (t > 1) { beyond = distance - length; distance = length; }

  let lo = 0, hi = pieces.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pieces[mid].from <= distance) lo = mid; else hi = mid - 1;
  }
  const piece = pieces[lo];
  const u = paramAt(piece, Math.min(distance - piece.from, piece.length));
  const { p0, p1, p2, p3 } = piece;
  const angle = headingAt(piece, u);
  let x = piece.straight ? p0.x + (p3.x - p0.x) * u : cubic(p0.x, p1.x, p2.x, p3.x, u);
  let y = piece.straight ? p0.y + (p3.y - p0.y) * u : cubic(p0.y, p1.y, p2.y, p3.y, u);
  if (beyond) {
    const r = (angle * Math.PI) / 180;
    x += Math.cos(r) * beyond; y += Math.sin(r) * beyond;
  }
  return { x, y, angle };
}

/** Distance before and after a corner over which an oriented element turns, px. */
const CORNER = 8;

/** Heading for an oriented element. Corners are turned through quickly rather than snapped. */
export function headingOn(path: MotionPath, t: number): number {
  const length = pathLength(path);
  const at = pointAt(path, t).angle;
  if (!(length > 0) || t <= 0 || t >= 1) return at;
  const reach = Math.min(CORNER / length, t, 1 - t);
  const before = pointAt(path, t - reach).angle, after = pointAt(path, t + reach).angle;
  const turn = ((((after - before) % 360) + 540) % 360) - 180;
  return before + turn / 2;
}
