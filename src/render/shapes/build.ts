import type { SubPath } from '../../model/types';
import { num, parsePathData, pathBounds, toPathData } from '../pathdata';

export type XY = readonly [x: number, y: number];
export type Adj = Record<string, number>;
export interface Inset { t: number; r: number; b: number; l: number }
export interface AdjDef { key: string; default: number; min: number; max: number; step: number; label: { en: string; th: string } }
export type ShapeGroup = 'basic' | 'polygon' | 'star' | 'arrow' | 'bubble' | 'flow' | 'symbol';

/** Extra marks drawn over the fill. shade: -1 darkens to black, 1 lightens to white. line: also takes the outline. */
export interface ShapeDetail { d: string; shade?: number; line?: boolean }

export interface ShapeDef {
  id: string;
  label: { en: string; th: string };
  group: ShapeGroup;
  /** natural width / height when the shape is inserted */
  aspect?: number;
  adj: AdjDef[];
  path(w: number, h: number, a: Adj): string;
  inset?(w: number, h: number, a: Adj): Inset;
  details?(w: number, h: number, a: Adj): ShapeDetail[];
}

export const adj = (key: string, value: number, min: number, max: number, step: number, en: string, th: string): AdjDef =>
  ({ key, default: value, min, max, step, label: { en, th } });

export const inset = (t: number, r = t, b = t, l = r): Inset => ({ t, r, b, l });
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export const poly = (points: XY[]): string => `M${points.map(p => `${num(p[0])} ${num(p[1])}`).join('L')}Z`;

export const rectPath = (x: number, y: number, w: number, h: number, reverse = false): string =>
  poly(reverse ? [[x, y], [x, y + h], [x + w, y + h], [x + w, y]] : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);

/** Holes run the other way round (reverse), so they stay open under the default nonzero fill rule. */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number, reverse = false): string {
  const s = reverse ? 0 : 1, r = `A${num(rx)} ${num(ry)} 0 0 ${s}`;
  const q: XY[] = reverse ? [[cx - rx, cy], [cx, cy + ry], [cx + rx, cy]] : [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy]];
  const top = `${num(cx)} ${num(cy - ry)}`;
  return `M${top}${q.map(p => `${r} ${num(p[0])} ${num(p[1])}`).join('')}${r} ${top}Z`;
}

/** Rounds the corners of a polygon. Works for inward corners too. A radius is cut down where a side is too short. */
export function roundPoly(points: XY[], radius: number | number[]): string {
  const n = points.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = points[i], a = points[(i + n - 1) % n], b = points[(i + 1) % n];
    const ax = a[0] - p[0], ay = a[1] - p[1], bx = b[0] - p[0], by = b[1] - p[1];
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const want = Array.isArray(radius) ? radius[i] ?? 0 : radius;
    const cross = ax * by - ay * bx, dot = ax * bx + ay * by;
    const half = Math.abs(Math.atan2(Math.abs(cross), dot)) / 2, tan = Math.tan(half);
    if (want <= 0.01 || la < 0.01 || lb < 0.01 || !Number.isFinite(tan) || tan > 1e4 || tan < 1e-4) {
      d += `${i ? 'L' : 'M'}${num(p[0])} ${num(p[1])}`;
      continue;
    }
    const cut = Math.min(want / tan, la / 2, lb / 2), r = cut * tan;
    d += `${i ? 'L' : 'M'}${num(p[0] + (ax / la) * cut)} ${num(p[1] + (ay / la) * cut)}`;
    d += `A${num(r)} ${num(r)} 0 0 ${cross < 0 ? 1 : 0} ${num(p[0] + (bx / lb) * cut)} ${num(p[1] + (by / lb) * cut)}`;
  }
  return `${d}Z`;
}

const units = new Map<string, { subs: SubPath[]; sx: number; sy: number }>();

/** Stretches a drawing made in any units so its bounds are exactly 0,0 to w,h. */
export function fitPath(d: string, w: number, h: number): string {
  let unit = units.get(d);
  if (!unit) {
    const subs = parsePathData(d), b = pathBounds(subs);
    for (const s of subs) for (const n of s.nodes) for (const p of [n, n.hin, n.hout]) if (p) { p.x -= b.x; p.y -= b.y; }
    unit = { subs, sx: 1 / (b.w || 1), sy: 1 / (b.h || 1) };
    if (units.size > 200) units.clear();
    units.set(d, unit);
  }
  return toPathData(unit.subs, unit.sx * w, unit.sy * h);
}

/** Point on the ellipse of the box in the direction `deg`, clockwise from three o'clock. */
export function onEllipse(w: number, h: number, deg: number, rx = w / 2, ry = h / 2): XY {
  const a = (deg * Math.PI) / 180;
  const t = Math.atan2(rx * Math.sin(a), ry * Math.cos(a));
  return [w / 2 + rx * Math.cos(t), h / 2 + ry * Math.sin(t)];
}

/** Clockwise sweep from start to end, 0 < sweep <= 360. */
export const sweepOf = (start: number, end: number): number => {
  const s = (((end - start) % 360) + 360) % 360;
  return s < 0.01 ? 360 : s;
};
