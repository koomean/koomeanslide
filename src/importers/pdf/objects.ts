import type { ImageElement, Pt, Rect, SlideElement, SubPath } from '../../model/types';
import { makeImage, makeLine, makeShape, NONE, presetShape, RECT } from '../../model/factory';
import { decompose, multiply } from '../../model/transform';
import { flatten, mapSubpaths } from '../../geometry/cubic';
import { nearestOnPath, normalizePath } from '../../geometry/edit';
import { ellipsePath, roundRectPath } from '../../geometry/outline';
import type { Rule } from './layout';
import { intersect, isBox, type Drawing, type Placed } from './walk';

const right = (r: Rect) => r.x + r.w, bottom = (r: Rect) => r.y + r.h;
const inside = (a: Rect, b: Rect, slack = 1) => a.x >= b.x - slack && a.y >= b.y - slack && right(a) <= right(b) + slack && bottom(a) <= bottom(b) + slack;

/** One drawn path as a line, rectangle or editable outline. */
export function pathElement(d: Drawing): SlideElement | null {
  const over = { fill: d.fill, ...(d.stroke ? { stroke: d.stroke } : {}), ...(d.blend ? { blend: d.blend } : {}) };
  const first = d.subpaths[0];
  if (isBox(d.subpaths) && (first.closed || !d.stroke)) {
    const b = d.stroke || !d.clip ? d.bounds : intersect(d.clip, d.bounds);
    return b.w > 0.05 && b.h > 0.05 ? presetShape('rect', b.x, b.y, Math.max(0.5, b.w), Math.max(0.5, b.h), { ...over, name: 'Rectangle' }) : null;
  }
  if (d.fill.type === 'none') {
    if (!d.stroke) return null;
    if (d.subpaths.length === 1 && first.nodes.length === 2 && !first.closed) {
      const [a, b] = first.nodes, curved = a.hout || b.hin;
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), local = (p: { x: number; y: number }) => ({ x: p.x - x, y: p.y - y });
      return makeLine(a, b, { stroke: d.stroke, ...(d.blend ? { blend: d.blend } : {}), ...(curved ? { kind: 'curve' as const, c1: local(a.hout ?? a), c2: local(b.hin ?? b) } : {}) });
    }
  }
  const known = d.fill.type !== 'none' || first.closed ? presetOf(d) : null;
  if (known) return known.preset === 'ellipse' ? presetShape('ellipse', d.bounds.x, d.bounds.y, d.bounds.w, d.bounds.h, { ...over, name: 'Ellipse' })
    : presetShape('roundRect', d.bounds.x, d.bounds.y, d.bounds.w, d.bounds.h, { ...over, name: 'Rectangle' }, { r: known.r });
  const { geom, rect } = normalizePath(d.subpaths, d.evenOdd);
  return makeShape(geom, rect.x, rect.y, rect.w, rect.h, { ...over, fill: d.fill.type === 'none' ? NONE : d.fill, name: 'Drawing' });
}

/** Recognises upright ellipses and rounded rectangles, which are easier to edit as such than as nodes. */
function presetOf(d: Drawing): { preset: 'ellipse' | 'roundRect'; r: number } | null {
  if (d.subpaths.length !== 1) return null;
  const { x, y, w, h } = d.bounds, side = Math.min(w, h), slack = Math.max(0.15, side * 0.01), { nodes } = d.subpaths[0];
  if (side < 2 || nodes.length < 4 || nodes.length > 24) return null;
  // Corner radius, from how far along the top and the left side the outline stays on the edge of the box.
  const along = (on: (p: Pt) => boolean, at: (p: Pt) => number) => { const all = nodes.filter(on).map(at); return all.length ? [Math.min(...all), Math.max(...all)] : null; };
  const top = along(p => Math.abs(p.y - y) < slack, p => p.x - x), left = along(p => Math.abs(p.x - x) < slack, p => p.y - y);
  if (!top || !left) return null;
  const rx = top[0], ry = left[0], round = Math.abs(rx - w / 2) < slack && Math.abs(ry - h / 2) < slack;
  if (!round && (Math.abs(rx - ry) > slack * 2 || rx < slack)) return null;
  const model = round ? ellipsePath(x + w / 2, y + h / 2, w / 2, h / 2) : mapSubpaths([roundRectPath(w, h, rx)], p => ({ x: p.x + x, y: p.y + y }))[0];
  const fits = (a: SubPath, b: SubPath) => flatten(a, 4).every(p => (nearestOnPath([b], p)?.distance ?? Infinity) < slack * 2);
  const closed = { closed: true, nodes };
  return fits(closed, model) && fits(model, closed) ? { preset: round ? 'ellipse' : 'roundRect', r: Math.min(0.5, rx / side) } : null;
}

/** Many programs draw a shape twice: first its fill, then its outline. */
export function mergeOutlines(list: (Drawing | Placed)[]): (Drawing | Placed)[] {
  const out: (Drawing | Placed)[] = [];
  const near = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 1;
  const size = (d: Drawing) => d.subpaths.reduce((n, s) => n + s.nodes.length, 0);
  for (const d of list) {
    const last = out[out.length - 1];
    if (d.kind === 'path' && d.stroke && d.fill.type === 'none' && last?.kind === 'path' && !last.stroke && last.fill.type !== 'none' && near(d.bounds, last.bounds)
      && d.subpaths.length === last.subpaths.length && Math.abs(size(d) - size(last)) <= d.subpaths.length && d.blend === last.blend) out[out.length - 1] = { ...last, stroke: d.stroke };
    else out.push(d);
  }
  return out;
}

/** Horizontal edges that keep the rows of a table apart. */
export function rulesOf(list: (Drawing | Placed)[]): Rule[] {
  const rules: Rule[] = [];
  for (const d of list) {
    if (d.kind !== 'path' || d.bounds.w < 20) continue;
    const { x, y, w, h } = d.bounds;
    if (h < 3) rules.push({ y: y + h / 2, x0: x, x1: x + w });
    else if (isBox(d.subpaths)) rules.push({ y, x0: x, x1: x + w }, { y: y + h, x0: x, x1: x + w });
  }
  return rules.slice(0, 2000);
}

/** Parts of a path outside its clip are cut away with the boolean engine. */
export async function clipped(d: Drawing, el: SlideElement): Promise<SlideElement | null> {
  if (!d.clip || el.type !== 'shape' || inside(d.bounds, d.clip, 2) || isBox(d.subpaths) || d.fill.type === 'none') return el;
  const { combineElements } = await import('../../geometry/boolean');
  const { x, y, w, h } = d.clip;
  const out = await combineElements('intersect', [el, presetShape('rect', x, y, Math.max(0.5, w), Math.max(0.5, h))], { name: '', colors: {} as never, fonts: { heading: '', body: '' } });
  return out[0] ?? null;
}

/** Outlined letters and icons arrive as many tiny paths. Neighbours of one colour become one element. */
export function mergeSmall(list: (Drawing | Placed)[]): (Drawing | Placed)[] {
  const out: (Drawing | Placed)[] = [];
  for (const d of list) {
    const last = out[out.length - 1];
    const small = (r: Rect) => r.w < 60 && r.h < 60;
    if (d.kind === 'path' && last?.kind === 'path' && !d.stroke && !last.stroke && small(d.bounds) && last.bounds.h < 90 && d.evenOdd === last.evenOdd && d.blend === last.blend
      && d.fill.type === 'solid' && last.fill.type === 'solid' && d.fill.color === last.fill.color && !(isBox(d.subpaths) && isBox(last.subpaths))) {
      const reach = Math.max(6, d.bounds.h * 0.6), b = last.bounds, r = d.bounds;
      const apart = r.x > right(b) + reach || right(r) < b.x - reach || r.y > bottom(b) + 2 || bottom(r) < b.y - 2;
      // Overlapping pieces could turn into holes, so only separate ones are joined.
      const over = Math.min(right(b), right(r)) - Math.max(b.x, r.x) > 1 && last.subpaths.some(s => s.nodes.some(n => n.x > r.x && n.x < right(r) && n.y > r.y && n.y < bottom(r)));
      if (!apart && !over) {
        const x = Math.min(b.x, r.x), y = Math.min(b.y, r.y);
        out[out.length - 1] = { ...last, subpaths: [...last.subpaths, ...d.subpaths], bounds: { x, y, w: Math.max(right(b), right(r)) - x, h: Math.max(bottom(b), bottom(r)) - y } };
        continue;
      }
    }
    out.push(d);
  }
  return out;
}

/** A picture in its place. The clip becomes a crop, or a mask when it is not a rectangle. */
export function imageElement(p: Placed, assetId: string, slide: Rect): ImageElement | null {
  const m = p.matrix, w = Math.hypot(m[0], m[1]), h = Math.hypot(m[2], m[3]);
  if (w < 1 || h < 1) return null;
  // A PDF picture fills the unit square with its top edge at y = 1.
  const box = decompose(multiply(m, [1 / w, 0, 0, -1 / h, 0, 1]), w, h);
  const el = makeImage(assetId, box.x, box.y, box.w, box.h, { rotation: ((box.rotation % 360) + 360) % 360, skewX: Math.abs(box.skewX) < 0.05 ? 0 : box.skewX, flipX: box.flipX, flipY: box.flipY, opacity: p.opacity, ...(p.blend ? { blend: p.blend } : {}) });
  if (Math.abs(el.rotation) < 0.01 || Math.abs(el.rotation - 360) < 0.01) el.rotation = 0;
  // pdf.js has no word for a half turn plus a flip: that is a picture flipped the other way.
  if (el.flipY && Math.abs(el.rotation - 180) < 0.01) { el.rotation = 0; el.flipY = false; el.flipX = true; }
  if (!p.clip) return el;
  const whole = { x: el.x, y: el.y, w: el.w, h: el.h };
  if (el.rotation || el.skewX || el.flipX || el.flipY) return el;
  const seen = intersect(intersect(p.clip, slide), whole);
  if (seen.w < 1 || seen.h < 1) return null;
  if (!inside(whole, seen, 0.5)) {
    el.crop = { x: (seen.x - whole.x) / whole.w, y: (seen.y - whole.y) / whole.h, w: seen.w / whole.w, h: seen.h / whole.h };
    Object.assign(el, seen);
  }
  if (p.clipPath) el.mask = maskOf(p.clipPath, seen) ?? RECT;
  return el;
}

function maskOf(subpaths: SubPath[], box: Rect): ImageElement['mask'] | null {
  if (!subpaths.length || subpaths.reduce((n, s) => n + s.nodes.length, 0) > 2000) return null;
  return { kind: 'path', vw: box.w, vh: box.h, subpaths: mapSubpaths(subpaths, q => ({ x: q.x - box.x, y: q.y - box.y })).map(s => ({ ...s, closed: true })) };
}
