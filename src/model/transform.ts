import type { ElementBase, GroupElement, Pt, Rect, Slide, SlideElement } from './types';

/** Affine matrix in the CSS/SVG order [a, b, c, d, e, f]. */
export type Mat = [number, number, number, number, number, number];
export const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

const rad = (deg: number) => (deg * Math.PI) / 180;

/** m followed by n in the child's space: multiply(parent, child). */
export function multiply(m: Mat, n: Mat): Mat {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Mat): Mat {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return [
    m[3] / det, -m[1] / det, -m[2] / det, m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

export const apply = (m: Mat, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });

export type Box = Pick<ElementBase, 'x' | 'y' | 'w' | 'h' | 'rotation' | 'skewX' | 'skewY' | 'flipX' | 'flipY'>;

/**
 * Local box space (0..w, 0..h) to parent space.
 * Order: move to the centre, rotate, skewX then skewY as one matrix, flip, move back.
 */
export function elementMatrix(el: Box): Mat {
  const r = rad(el.rotation), cos = Math.cos(r), sin = Math.sin(r);
  let m: Mat = [cos, sin, -sin, cos, el.x + el.w / 2, el.y + el.h / 2];
  if (el.skewX || el.skewY) m = multiply(m, [1, Math.tan(rad(el.skewY)), Math.tan(rad(el.skewX)), 1, 0, 0]);
  if (el.flipX || el.flipY) m = multiply(m, [el.flipX ? -1 : 1, 0, 0, el.flipY ? -1 : 1, 0, 0]);
  return multiply(m, [1, 0, 0, 1, -el.w / 2, -el.h / 2]);
}

export const matrixCss = (m: Mat): string => `matrix(${m.map(v => +v.toFixed(5)).join(',')})`;

export function corners(el: Box, parent: Mat = IDENTITY): [Pt, Pt, Pt, Pt] {
  const m = multiply(parent, elementMatrix(el));
  return [apply(m, { x: 0, y: 0 }), apply(m, { x: el.w, y: 0 }), apply(m, { x: el.w, y: el.h }), apply(m, { x: 0, y: el.h })];
}

export function boundsOfPoints(points: Pt[]): Rect {
  if (!points.length) return { x: 0, y: 0, w: 0, h: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Axis-aligned bounds in the space of `parent`. */
/** The upright box around a rectangle that was moved by a matrix. */
export const boundsOfCorners = ({ x, y, w, h }: Rect, m: Mat): Rect => boundsOfPoints([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }].map(p => apply(m, p)));
export const elementBounds = (el: Box, parent: Mat = IDENTITY): Rect => boundsOfPoints(corners(el, parent));

export function unionRects(rects: Rect[]): Rect {
  return boundsOfPoints(rects.flatMap(r => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }]));
}

export const rectsTouch = (a: Rect, b: Rect): boolean =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

/* ----------------------------------------------------------- tree helpers */

export function walk(elements: SlideElement[], visit: (el: SlideElement, parent: GroupElement | null, matrix: Mat) => void,
  parent: GroupElement | null = null, matrix: Mat = IDENTITY): void {
  for (const el of elements) {
    visit(el, parent, matrix);
    if (el.type === 'group') walk(el.children, visit, el, multiply(matrix, elementMatrix(el)));
  }
}

export interface Found { el: SlideElement; parent: GroupElement | null; list: SlideElement[]; index: number; parentMatrix: Mat }

export function findElement(slide: Pick<Slide, 'elements'>, id: string): Found | null {
  const search = (list: SlideElement[], parent: GroupElement | null, matrix: Mat): Found | null => {
    for (let index = 0; index < list.length; index++) {
      const el = list[index];
      if (el.id === id) return { el, parent, list, index, parentMatrix: matrix };
      if (el.type === 'group') {
        const hit = search(el.children, el, multiply(matrix, elementMatrix(el)));
        if (hit) return hit;
      }
    }
    return null;
  };
  return search(slide.elements, null, IDENTITY);
}

/**
 * Resizes an element's box and everything that depends on it: line points and group children scale along.
 * Mutates el, so it can run inside an Immer recipe.
 */
export function resizeElement(el: SlideElement, w: number, h: number): void {
  const nw = Math.max(el.type === 'line' ? 0 : 1, w), nh = Math.max(el.type === 'line' ? 0 : 1, h);
  const kx = el.w ? nw / el.w : 1, ky = el.h ? nh / el.h : 1;
  if (el.type === 'line') {
    for (const p of [el.a, el.b, el.c1, el.c2]) if (p) { p.x *= kx; p.y *= ky; }
  } else if (el.type === 'group') {
    for (const child of el.children) {
      // The width of a child that lies on its side runs along the group's height. In between, the nearer one counts.
      const onSide = Math.abs((((child.rotation % 180) + 180) % 180) - 90) < 45;
      const cx = (child.x + child.w / 2) * kx, cy = (child.y + child.h / 2) * ky;
      resizeElement(child, child.w * (onSide ? ky : kx), child.h * (onSide ? kx : ky));
      child.x = cx - child.w / 2; child.y = cy - child.h / 2;
    }
  } else if (el.type === 'text' && el.text.minHeight) el.text.minHeight *= ky;
  el.w = nw; el.h = nh;
}

/** Shrinks a group's box to its children and shifts the group so nothing moves on screen. Mutates. */
export function refitGroup(group: GroupElement): void {
  if (!group.children.length) return;
  const b = unionRects(group.children.map(c => elementBounds(c)));
  const m = elementMatrix(group);
  const centre = apply(m, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  for (const c of group.children) { c.x -= b.x; c.y -= b.y; }
  group.w = Math.max(1, b.w); group.h = Math.max(1, b.h);
  group.x = centre.x - group.w / 2; group.y = centre.y - group.h / 2;
}

/** Puts el where `m` takes it, m being either way between a group's space and that of its parent. Mutates. */
function carry(el: SlideElement, m: Mat, group: GroupElement, turn: number): void {
  const centre = apply(m, { x: el.x + el.w / 2, y: el.y + el.h / 2 });
  if (group.skewX || group.skewY) {
    const box = decompose(multiply(m, elementMatrix(el)), el.w, el.h);
    resizeElement(el, box.w, box.h);
    Object.assign(el, { ...box, w: el.w, h: el.h });
  } else {
    // Kept as they are, so that a mirrored picture is still one that is flipped, and an angle stays the angle one typed.
    const way = group.flipX === group.flipY ? 1 : -1, angle = turn + way * el.rotation;
    el.rotation = (Math.abs(angle) > 180 ? angle - 360 * Math.sign(angle) : angle) || 0;
    el.skewX = way * el.skewX || 0; el.skewY = way * el.skewY || 0;
    el.flipX = el.flipX !== group.flipX; el.flipY = el.flipY !== group.flipY;
  }
  el.x = centre.x - el.w / 2; el.y = centre.y - el.h / 2;
}
/** A child that leaves its group keeps its place on the slide and its look. Mutates the child. */
export function leaveGroup(child: SlideElement, group: GroupElement): void {
  carry(child, elementMatrix(group), group, group.rotation);
  child.opacity *= group.opacity;
}
/** The reverse, for an element that goes into a group. */
export function joinGroup(el: SlideElement, group: GroupElement): void {
  carry(el, invert(elementMatrix(group)), group, group.flipX === group.flipY ? -group.rotation : group.rotation);
  if (group.opacity > 0) el.opacity = Math.min(1, el.opacity / group.opacity);
}

/** Splits a matrix back into rotation, skew and flip for a box of w x h. Used when ungrouping or merging. */
export function decompose(m: Mat, w: number, h: number): Box {
  const centre = apply(m, { x: w / 2, y: h / 2 });
  let [a, b, c, d] = m;
  const det = a * d - b * c;
  const flipY = det < 0;
  if (flipY) { c = -c; d = -d; }
  const sx = Math.hypot(a, b) || 1e-9;
  const rotation = Math.atan2(b, a);
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  const shear = cos * c + sin * d;
  const sy = -sin * c + cos * d || 1e-9;
  const nw = w * sx, nh = h * Math.abs(sy);
  return {
    x: centre.x - nw / 2, y: centre.y - nh / 2, w: nw, h: nh,
    rotation: (rotation * 180) / Math.PI,
    skewX: (Math.atan(shear / sy) * 180) / Math.PI, skewY: 0,
    flipX: false, flipY,
  };
}
