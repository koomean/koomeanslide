/**
 * Smart guides: pulls a moving box, edge or point to the slide, other elements, deck guides, equal gaps and the grid.
 * Everything is in slide coordinates.
 */
import type { Deck, Id, Pt, Rect, SlideElement } from '../../model/types';
import { elementBounds } from '../../model/transform';

export type Axis = 'x' | 'y';
/** line: things that share an edge or centre, at x (axis 'x') or y. gap: a measured distance along the axis. point: a marked point. */
export type Guide =
  | { kind: 'line'; axis: Axis; at: number; from: number; to: number }
  | { kind: 'gap'; axis: Axis; from: number; to: number; at: number; label: string }
  | { kind: 'point'; x: number; y: number };

interface Edge { at: number; /** extent across the axis, for the length of the guide line */ from: number; to: number; box?: Rect }
export interface Targets { x: Edge[]; y: Edge[]; boxes: Rect[]; grid: number }

const KEY = { x: ['x', 'w', 'y', 'h'], y: ['y', 'h', 'x', 'w'] } as const;
const other = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');
/** start and end of a box along an axis */
const span = (r: Rect, axis: Axis): [number, number] => { const [p, s] = KEY[axis]; return [r[p], r[p] + r[s]]; };

/** Everything a drag may snap to. Built once when the drag begins. */
export function snapTargets(elements: SlideElement[], deck: Pick<Deck, 'size' | 'settings'>, moving: Set<Id>, extra: Rect[] = []): Targets {
  const { w, h } = deck.size;
  const boxes = [...elements.filter(el => !moving.has(el.id) && !el.hidden).map(el => elementBounds(el)), ...extra];
  const out: Targets = { x: [], y: [], boxes, grid: deck.settings.grid };
  for (const at of [0, w / 2, w]) out.x.push({ at, from: 0, to: h });
  for (const at of [0, h / 2, h]) out.y.push({ at, from: 0, to: w });
  for (const g of deck.settings.guides) out[g.axis].push({ at: g.at, from: 0, to: g.axis === 'x' ? h : w });
  for (const box of boxes) {
    for (const axis of ['x', 'y'] as const) {
      const [a, b] = span(box, axis), [from, to] = span(box, other(axis));
      for (const at of b - a < 0.5 ? [a] : [a, (a + b) / 2, b]) out[axis].push({ at, from, to, box });
    }
  }
  return out;
}

/** Whole px where nobody can see the difference, tenths when zoomed in. Keeps positions easy to read. */
export const tidy = (v: number, zoom: number): number => (zoom > 1.5 ? Math.round(v * 10) / 10 : Math.round(v));

export const tidyRect = (r: Rect, zoom: number): Rect => ({ x: tidy(r.x, zoom), y: tidy(r.y, zoom), w: tidy(r.w, zoom), h: tidy(r.h, zoom) });

interface Best { d: number; size: number }
const better = (best: Best | null, d: number, limit: number): Best | null =>
  (Math.abs(d) <= limit && (!best || Math.abs(d) < best.size - 1e-6) ? { d, size: Math.abs(d) } : best);

/* ------------------------------------------------------------- equal gaps */

/** Boxes in the same row (axis x) or column (axis y) as the moving box, in order. */
function lane(boxes: Rect[], box: Rect, axis: Axis): Rect[] {
  const [a, b] = span(box, other(axis));
  return boxes.filter(r => { const [c, d] = span(r, other(axis)); return c < b && a < d; }).sort((p, q) => span(p, axis)[0] - span(q, axis)[0]);
}

interface GapSpot { d: number; pairs: [Rect | null, Rect | null][]; gap: number }

/** Positions that would make two neighbouring gaps equal. A null in a pair stands for the moving box. */
function gapSpots(row: Rect[], box: Rect, axis: Axis): GapSpot[] {
  const [a, b] = span(box, axis), size = b - a, out: GapSpot[] = [];
  const left = row.filter(r => span(r, axis)[1] <= a + size / 2).at(-1), right = row.find(r => span(r, axis)[0] >= b - size / 2);
  if (left && right) {
    const free = span(right, axis)[0] - span(left, axis)[1] - size;
    if (free > 0) out.push({ d: span(left, axis)[1] + free / 2 - a, pairs: [[left, null], [null, right]], gap: free / 2 });
  }
  for (let i = 0; i + 1 < row.length; i++) {
    const p = row[i], q = row[i + 1], gap = span(q, axis)[0] - span(p, axis)[1];
    if (gap <= 0.5) continue;
    out.push({ d: span(q, axis)[1] + gap - a, pairs: [[p, q], [q, null]], gap });
    out.push({ d: span(p, axis)[0] - gap - b, pairs: [[null, p], [p, q]], gap });
  }
  return out;
}

const label = (v: number) => String(Math.round(v));

/** The measured line between two boxes that face each other along an axis. */
function gapBetween(p: Rect, q: Rect, axis: Axis): Guide | null {
  const [, from] = span(p, axis), [to] = span(q, axis);
  if (to - from < 1) return null;
  const [a, b] = span(p, other(axis)), [c, d] = span(q, other(axis)), lo = Math.max(a, c), hi = Math.min(b, d);
  return { kind: 'gap', axis, from, to, at: hi >= lo ? (lo + hi) / 2 : (a + b) / 2, label: label(to - from) };
}

/* ------------------------------------------------------------ moving a box */

export interface Snapped { dx: number; dy: number; guides: Guide[] }
const shifted = (r: Rect, dx: number, dy: number): Rect => ({ x: r.x + dx, y: r.y + dy, w: r.w, h: r.h });

export function snapBox(box: Rect, targets: Targets, limit: number, axes: { x: boolean; y: boolean } = { x: true, y: true }): Snapped {
  const move = { x: 0, y: 0 }, spots: Partial<Record<Axis, GapSpot[]>> = {};
  for (const axis of ['x', 'y'] as const) {
    if (!axes[axis]) continue;
    const [a, b] = span(box, axis), own = [a, (a + b) / 2, b];
    let best: Best | null = null;
    for (const edge of targets[axis]) for (const v of own) best = better(best, edge.at - v, limit);
    spots[axis] = gapSpots(lane(targets.boxes, box, axis), box, axis);
    for (const s of spots[axis]) best = better(best, s.d, limit);
    if (!best && targets.grid > 0) best = better(null, Math.round(a / targets.grid) * targets.grid - a, limit);
    move[axis] = best?.d ?? 0;
  }
  const at = shifted(box, move.x, move.y), guides: Guide[] = [], even: Partial<Record<Axis, true>> = {}, evenly = new Set<Guide>();
  for (const axis of ['x', 'y'] as const) {
    if (!axes[axis]) continue;
    guides.push(...lineGuides(at, targets, axis));
    // Measured again where the box ended up: the other axis may have moved it out of the row.
    const spot = gapSpots(lane(targets.boxes, at, axis), at, axis).find(s => Math.abs(s.d) < 0.05);
    if (spot) for (const [p, q] of spot.pairs) { const g = gapBetween(p ?? at, q ?? at, axis); if (g) { guides.push(g); even[axis] = true; evenly.add(g); } }
  }
  // Where equal spaces are shown, the distance along an edge would only repeat them.
  return { dx: move.x, dy: move.y, guides: guides.filter(g => g.kind !== 'gap' || !even[g.axis] || evenly.has(g)) };
}

/** One line per edge or centre that is now shared, with the distance to the nearest box on it. */
function lineGuides(box: Rect, targets: Targets, axis: Axis): Guide[] {
  const [a, b] = span(box, axis), [from, to] = span(box, other(axis)), out: Guide[] = [];
  for (const at of b - a < 0.5 ? [a] : [a, (a + b) / 2, b]) {
    const on = targets[axis].filter(e => Math.abs(e.at - at) < 0.05);
    if (!on.length) continue;
    const near = on.filter(e => e.box).sort((p, q) => distance(p, from, to) - distance(q, from, to))[0];
    const reach = on.some(e => !e.box) ? on.filter(e => !e.box || e === near) : near ? [near] : [];
    out.push({ kind: 'line', axis, at, from: Math.min(from, ...reach.map(e => e.from)), to: Math.max(to, ...reach.map(e => e.to)) });
    if (near?.box && !out.some(g => g.kind === 'gap')) {
      const across = other(axis), first = span(near.box, across)[0] < from;
      const g = gapBetween(first ? near.box : box, first ? box : near.box, across);
      if (g?.kind === 'gap') out.push({ ...g, at });
    }
  }
  return out;
}
const distance = (e: Edge, from: number, to: number) => Math.max(0, e.from - to, from - e.to);

/* -------------------------------------------------------- edges and points */

/** Snaps the position of an edge or point on one axis. */
export function snapEdge(at: number, axis: Axis, targets: Targets, limit: number, cross: [number, number]): { at: number; guide: Guide | null } {
  let best: Best | null = null;
  for (const edge of targets[axis]) best = better(best, edge.at - at, limit);
  if (!best && targets.grid > 0) {
    const g = better(null, Math.round(at / targets.grid) * targets.grid - at, limit) as Best | null;
    return { at: at + (g?.d ?? 0), guide: null };
  }
  if (!best) return { at, guide: null };
  const to = at + best.d, on = targets[axis].filter(e => Math.abs(e.at - to) < 0.05);
  return { at: to, guide: { kind: 'line', axis, at: to, from: Math.min(cross[0], ...on.map(e => e.from)), to: Math.max(cross[1], ...on.map(e => e.to)) } };
}

export interface SnappedPoint { p: Pt; guides: Guide[]; /** the point sits on an edge middle, corner or centre of a box */ exact: boolean }

/** For the ends of lines and for pen nodes: first the marked points of nearby elements, then their edges one axis at a time. */
export function snapPoint(p: Pt, targets: Targets, limit: number): SnappedPoint {
  let found: Pt | null = null, near = limit * 1.4;
  for (const { x, y, w, h } of targets.boxes) {
    if (p.x < x - near || p.x > x + w + near || p.y < y - near || p.y > y + h + near) continue;
    for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
      const q = { x: x + w * fx, y: y + h * fy }, d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < near) { near = d; found = q; }
    }
  }
  if (found) return { p: found, guides: [{ kind: 'point', ...(found as Pt) }], exact: true };
  const sx = snapEdge(p.x, 'x', targets, limit * 0.7, [p.y, p.y]), sy = snapEdge(p.y, 'y', targets, limit * 0.7, [p.x, p.x]);
  return { p: { x: sx.at, y: sy.at }, guides: [sx.guide, sy.guide].filter((g): g is Guide => !!g), exact: false };
}
