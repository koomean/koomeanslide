/** What lies under a point or inside a marquee. Pure geometry, so transparent parts never catch a click. */
import type { Id, Pt, Rect, SlideElement, SubPath, TextBody, Theme } from '../../model/types';
import { apply, corners, elementMatrix, IDENTITY, invert, multiply, type Mat } from '../../model/transform';
import { flatten, pathBounds } from '../../geometry/cubic';
import { nearestOnPath } from '../../geometry/edit';
import { localOutline, type LeafElement } from '../../geometry/outline';
import { geometryInset, lineRoute } from '../../render/shapes';
import { hasStroke, isVisible } from '../../render/surface';
import { isCurved, layoutCurve } from '../../render/text/curve';
import { layoutText } from '../../render/text/layout';

/** The outermost element first, the one that was hit last. */
export interface Hit { chain: Id[]; el: LeafElement }

interface Outline { subpaths: SubPath[]; evenOdd: boolean; bounds: Rect; flat: Pt[][] }
const outlines = new WeakMap<SlideElement, Outline>();

function outlineOf(el: LeafElement): Outline {
  let hit = outlines.get(el);
  if (!hit) {
    const { subpaths, evenOdd } = el.type === 'line' ? { subpaths: [lineRoute(el)], evenOdd: false } : localOutline(el);
    hit = { subpaths, evenOdd, bounds: pathBounds(subpaths) ?? { x: 0, y: 0, w: el.w, h: el.h }, flat: subpaths.map(s => flatten(s, 3)) };
    outlines.set(el, hit);
  }
  return hit;
}

/** Winding number of flattened outlines about a point, which is what the default fill rule uses. */
export function winding(flat: Pt[][], p: Pt): number {
  let turns = 0;
  for (const ring of flat) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i], side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
      if (a.y <= p.y) { if (b.y > p.y && side > 0) turns++; } else if (b.y <= p.y && side < 0) turns--;
    }
  }
  return turns;
}

const inRect = (r: Rect, p: Pt, pad: number) => p.x >= r.x - pad && p.y >= r.y - pad && p.x <= r.x + r.w + pad && p.y <= r.y + r.h + pad;

function onText(body: TextBody, w: number, h: number, p: Pt, theme: Theme, pad: number): boolean {
  if (isCurved(body)) {
    // Letter by letter, so the space under an arch stays free.
    const { glyphs, scaleX, scaleY } = layoutCurve(body, w, h, theme), q = { x: p.x / scaleX, y: p.y / scaleY };
    return glyphs.some(g => { const l = apply(invert(g.matrix), q); return l.x >= -pad && l.x <= g.width + pad && l.y >= -g.style.ascent && l.y <= g.style.descent; });
  }
  if (body.curve) return inRect({ x: 0, y: 0, w, h }, p, 0) && body.paragraphs.some(x => x.runs.some(r => r.text));
  const { lines, scaleX, scaleY } = layoutText(body, w, h, theme);
  return lines.some(l => l.width > 0
    && p.x >= l.x * scaleX - pad && p.x <= (l.x + l.width) * scaleX + pad && p.y >= (l.y - l.ascent) * scaleY && p.y <= (l.y + l.descent) * scaleY);
}

/** Does the visible part of the element cover the point? p is in the element's own box, tol in slide px. */
function covers(el: LeafElement, p: Pt, theme: Theme, tol: number): boolean {
  const o = outlineOf(el), stroke = el.stroke && hasStroke(el.stroke, theme) ? el.stroke.width / 2 : 0;
  const near = (reach: number) => inRect(o.bounds, p, reach) && (nearestOnPath(o.subpaths, p)?.distance ?? Infinity) <= reach;
  if (el.type === 'line') return near(Math.max(tol, stroke));
  const solid = el.type === 'image' || !!el.glass || isVisible(el.fill, theme);
  if (solid && inRect(o.bounds, p, 0)) {
    const turns = winding(o.flat, p);
    if (o.evenOdd ? turns % 2 !== 0 : turns !== 0) return true;
  }
  // Thin or tiny things get the same reach as an outline, or they could hardly be caught.
  const slim = Math.min(o.bounds.w, o.bounds.h) < tol * 2;
  if ((stroke || (solid && slim)) && near(Math.max(tol, stroke))) return true;
  if (el.type === 'image' || !el.text) return false;
  if (el.type === 'text') return onText(el.text, el.w, el.h, p, theme, tol);
  const i = geometryInset(el.geom, el.w, el.h);
  return onText(el.text, el.w - i.l - i.r, el.h - i.t - i.b, { x: p.x - i.l, y: p.y - i.t }, theme, tol);
}

type Test = (el: LeafElement, p: Pt) => boolean;
function search(list: SlideElement[], p: Pt, test: Test, chain: Id[]): Hit | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const el = list[i], local = apply(invert(elementMatrix(el)), p);
    if (el.type === 'group') {
      const hit = search(el.children, local, test, [...chain, el.id]);
      if (hit) return hit;
    } else if (test(el, local)) return { chain: [...chain, el.id], el };
  }
  return null;
}

/** Topmost element that is visible at the point; failing that, a text box whose empty part is there. */
export function hitTest(elements: SlideElement[], p: Pt, theme: Theme, tol: number): Hit | null {
  return search(elements, p, (el, q) => covers(el, q, theme, tol), [])
    ?? search(elements, p, (el, q) => el.type === 'text' && inRect({ x: 0, y: 0, w: el.w, h: el.h }, q, 0), []);
}

/* ---------------------------------------------------------------- marquee */

/** Convex shapes overlap unless one side of either separates them. */
export function polygonsTouch(a: Pt[], b: Pt[]): boolean {
  for (const [p, q] of [[a, b], [b, a]]) {
    for (let i = 0; i < p.length; i++) {
      const s = p[i], e = p[(i + 1) % p.length], nx = e.y - s.y, ny = s.x - e.x;
      if (!nx && !ny) continue;
      const span = (pts: Pt[]) => pts.reduce<[number, number]>(([lo, hi], c) => { const d = c.x * nx + c.y * ny; return [Math.min(lo, d), Math.max(hi, d)]; }, [Infinity, -Infinity]);
      const [a0, a1] = span(p), [b0, b1] = span(q);
      if (a1 < b0 || b1 < a0) return false;
    }
  }
  return true;
}

export function touchesArea(el: SlideElement, area: Pt[], parent: Mat): boolean {
  if (el.type === 'group') { const m = multiply(parent, elementMatrix(el)); return el.children.some(c => touchesArea(c, area, m)); }
  if (el.type !== 'line') return polygonsTouch(corners(el, parent), area);
  const m = multiply(parent, elementMatrix(el));
  return outlineOf(el).flat.some(line => line.slice(1).some((b, i) => polygonsTouch([apply(m, line[i]), apply(m, b)], area)));
}

/** Elements a marquee touches. Locked and hidden ones are left alone. */
export function elementsInArea(list: SlideElement[], area: Rect, parent: Mat = IDENTITY): Id[] {
  const { x, y, w, h } = area, quad = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  return list.filter(el => !el.locked && !el.hidden && touchesArea(el, quad, parent)).map(el => el.id);
}
