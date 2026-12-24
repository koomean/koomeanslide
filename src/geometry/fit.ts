import type { PathNode, Pt } from '../model/types';
import { dist, type Cubic, pointOn } from './cubic';

/* Least-squares cubic fitting after Philip J. Schneider, "An Algorithm for Automatically Fitting Digitized Curves". */

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
const unit = (v: Pt): Pt => { const l = Math.hypot(v.x, v.y); return l > 1e-9 ? { x: v.x / l, y: v.y / l } : { x: 0, y: 0 }; };
const along = (p: Pt, dir: Pt, d: number): Pt => ({ x: p.x + dir.x * d, y: p.y + dir.y * d });

function chordLengths(pts: Pt[]): number[] {
  const u = [0];
  for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + dist(pts[i], pts[i - 1]));
  const total = u[u.length - 1] || 1;
  return u.map(v => v / total);
}

function fitOnce(pts: Pt[], u: number[], t1: Pt, t2: Pt): Cubic {
  const first = pts[0], last = pts[pts.length - 1];
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < pts.length; i++) {
    const t = u[i], s = 1 - t;
    const b0 = s * s * s, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b3 = t * t * t;
    const a1 = { x: t1.x * b1, y: t1.y * b1 }, a2 = { x: t2.x * b2, y: t2.y * b2 };
    c00 += dot(a1, a1); c01 += dot(a1, a2); c11 += dot(a2, a2);
    const rest = {
      x: pts[i].x - (first.x * (b0 + b1) + last.x * (b2 + b3)),
      y: pts[i].y - (first.y * (b0 + b1) + last.y * (b2 + b3)),
    };
    x0 += dot(a1, rest); x1 += dot(a2, rest);
  }
  const det = c00 * c11 - c01 * c01;
  const chord = dist(first, last);
  let l1 = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0;
  let l2 = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
  // Negative or runaway lengths come from noisy input; the usual third of the chord is a safe curve.
  const tiny = 1e-6 * chord;
  if (l1 < tiny || l2 < tiny || l1 > chord * 4 || l2 > chord * 4) l1 = l2 = chord / 3;
  return [first, along(first, t1, l1), along(last, t2, l2), last];
}

function reparameterise(pts: Pt[], u: number[], [a, b, c, d]: Cubic): number[] {
  const d1 = [sub(b, a), sub(c, b), sub(d, c)].map(v => ({ x: v.x * 3, y: v.y * 3 }));
  const d2 = [sub(d1[1], d1[0]), sub(d1[2], d1[1])].map(v => ({ x: v.x * 2, y: v.y * 2 }));
  return u.map((t, i) => {
    const s = 1 - t;
    const p = pointOn([a, b, c, d], t);
    const q1 = { x: s * s * d1[0].x + 2 * s * t * d1[1].x + t * t * d1[2].x, y: s * s * d1[0].y + 2 * s * t * d1[1].y + t * t * d1[2].y };
    const q2 = { x: s * d2[0].x + t * d2[1].x, y: s * d2[0].y + t * d2[1].y };
    const off = sub(p, pts[i]);
    const den = dot(q1, q1) + dot(off, q2);
    return Math.abs(den) < 1e-12 ? t : Math.min(1, Math.max(0, t - dot(off, q1) / den));
  });
}

function worst(pts: Pt[], u: number[], curve: Cubic): { error: number; index: number } {
  let error = 0, index = pts.length >> 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const v = sub(pointOn(curve, u[i]), pts[i]);
    const e = dot(v, v);
    if (e >= error) { error = e; index = i; }
  }
  return { error, index };
}

/** Direction over a few points, so one jittery sample does not bend the tangent. */
function tangentAt(pts: Pt[], from: number, step: 1 | -1, reach: number): Pt {
  let i = from + step;
  while (i + step >= 0 && i + step < pts.length && dist(pts[i], pts[from]) < reach) i += step;
  return unit(sub(pts[i], pts[from]));
}

function fitRun(pts: Pt[], t1: Pt, t2: Pt, tolerance: number, depth: number, out: Cubic[]): void {
  if (pts.length === 2) {
    const third = dist(pts[0], pts[1]) / 3;
    out.push([pts[0], along(pts[0], t1, third), along(pts[1], t2, third), pts[1]]);
    return;
  }
  const limit = tolerance * tolerance;
  let u = chordLengths(pts);
  let curve = fitOnce(pts, u, t1, t2);
  let miss = worst(pts, u, curve);
  for (let i = 0; i < 8 && miss.error > limit && miss.error < limit * 64; i++) {
    u = reparameterise(pts, u, curve);
    curve = fitOnce(pts, u, t1, t2);
    miss = worst(pts, u, curve);
  }
  if (miss.error <= limit || depth > 24) { out.push(curve); return; }
  const at = Math.min(pts.length - 2, Math.max(1, miss.index));
  const reach = Math.max(tolerance * 1.5, 1);
  const back = tangentAt(pts, at, -1, reach), ahead = tangentAt(pts, at, 1, reach);
  let mid = unit(sub(back, ahead));
  if (!mid.x && !mid.y) mid = { x: -back.y, y: back.x };
  fitRun(pts.slice(0, at + 1), t1, mid, tolerance, depth + 1, out);
  fitRun(pts.slice(at), { x: -mid.x, y: -mid.y }, t2, tolerance, depth + 1, out);
}

/** Ramer-Douglas-Peucker. Returns the indexes that stay. */
export function thin(pts: Pt[], tolerance: number): number[] {
  const keep = new Set([0, pts.length - 1]);
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    if (hi - lo < 2) continue;
    const a = pts[lo], b = pts[hi], ab = sub(b, a), len = Math.hypot(ab.x, ab.y);
    let far = 0, at = -1;
    for (let i = lo + 1; i < hi; i++) {
      const ap = sub(pts[i], a);
      const d = len > 1e-9 ? Math.abs(ab.x * ap.y - ab.y * ap.x) / len : Math.hypot(ap.x, ap.y);
      if (d > far) { far = d; at = i; }
    }
    if (at > 0 && far > tolerance) { keep.add(at); stack.push([lo, at], [at, hi]); }
  }
  return [...keep].sort((x, y) => x - y);
}

/** Points where the hand clearly changed direction: a sharp turn with a real side on both ends. */
export function cornerIndexes(pts: Pt[], tolerance: number): number[] {
  const kept = thin(pts, tolerance * 1.5);
  const side = Math.max(tolerance * 5, 6);
  const out: number[] = [];
  for (let i = 1; i < kept.length - 1; i++) {
    const p = pts[kept[i - 1]], q = pts[kept[i]], r = pts[kept[i + 1]];
    if (dist(p, q) < side || dist(q, r) < side) continue;
    if (dot(unit(sub(q, p)), unit(sub(r, q))) < 0.5) out.push(kept[i]);
  }
  return out;
}

/** Fits curves through the points and stays within `tolerance` of them. Corners given by index are kept sharp. */
export function fitCurve(points: Pt[], tolerance: number, corners: number[] = []): PathNode[] {
  const pts: Pt[] = [];
  const marks = new Set(corners);
  const sharp = new Set<number>();
  points.forEach((p, i) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    const prev = pts[pts.length - 1];
    if (!prev || dist(prev, p) > 1e-6) pts.push({ x: p.x, y: p.y });
    if (marks.has(i)) sharp.add(pts.length - 1);
  });
  if (pts.length < 2) return pts.map(p => ({ ...p }));

  const tol = Math.max(tolerance, 1e-3);
  const stops = [0, ...[...sharp].filter(i => i > 0 && i < pts.length - 1).sort((a, b) => a - b), pts.length - 1];
  const nodes: PathNode[] = [{ ...pts[0] }];
  for (let s = 0; s < stops.length - 1; s++) {
    const run = pts.slice(stops[s], stops[s + 1] + 1);
    if (thin(run, tol * 0.5).length === 2) { nodes.push({ ...run[run.length - 1] }); continue; }
    const curves: Cubic[] = [];
    const reach = Math.max(tol * 2, 1);
    fitRun(run, tangentAt(run, 0, 1, reach), tangentAt(run, run.length - 1, -1, reach), tol, 0, curves);
    curves.forEach(([, b, c, d], i) => {
      nodes[nodes.length - 1].hout = { ...b };
      nodes.push({ x: d.x, y: d.y, hin: { ...c }, ...(i < curves.length - 1 ? { smooth: true } : {}) });
    });
  }
  return nodes;
}
