/** Resizing, skewing and turning boxes. The opposite edge or corner stays exactly where it was, whatever the rotation. */
import type { Pt, SlideElement } from '../../model/types';
import { apply, decompose, elementMatrix, multiply, resizeElement, type Box, type Mat } from '../../model/transform';
import { lineEnds, setLineEnds } from './lineMath';

/** Position of a handle as fractions of the box: 0.5 is the middle of a side. */
export interface Grip { hx: 0 | 0.5 | 1; hy: 0 | 0.5 | 1 }
export const GRIPS: Grip[] = [
  { hx: 0, hy: 0 }, { hx: 0.5, hy: 0 }, { hx: 1, hy: 0 }, { hx: 1, hy: 0.5 }, { hx: 1, hy: 1 }, { hx: 0.5, hy: 1 }, { hx: 0, hy: 1 }, { hx: 0, hy: 0.5 },
];
export const isCorner = (g: Grip): boolean => g.hx !== 0.5 && g.hy !== 0.5;

const deg = (rad: number) => (rad * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;
export const normalAngle = (a: number): number => { const v = ((a % 360) + 360) % 360; return v > 180 ? v - 360 : v; };

/** Moves a box so that the point at fractions ax, ay of it lands on `at`, given in the parent's space. */
export function pin<T extends Box>(box: T, ax: number, ay: number, at: Pt): T {
  const p = apply(elementMatrix(box), { x: ax * box.w, y: ay * box.h });
  return { ...box, x: box.x + at.x - p.x, y: box.y + at.y - p.y };
}

export interface ResizeOptions {
  /** keeps width and height in proportion */
  ratio?: boolean;
  /** grows on both sides of the middle */
  centre?: boolean;
  minW?: number; minH?: number;
  /** lets a side pass the opposite one, which mirrors the box */
  flip?: boolean;
  /** which axis sets the size when in proportion; both by default */
  lead?: 'x' | 'y';
}

/** Box after its handle was dragged to `to`, in the box's own space at the start of the drag. */
export function resizeBox(el: Box, grip: Grip, to: Pt, o: ResizeOptions = {}): Box {
  const ax = o.centre ? 0.5 : 1 - grip.hx, ay = o.centre ? 0.5 : 1 - grip.hy, part = o.centre ? 0.5 : 1;
  const w0 = Math.max(el.w, 1e-6), h0 = Math.max(el.h, 1e-6), minW = o.minW ?? 1, minH = o.minH ?? 1;
  let w = grip.hx === 0.5 ? el.w : (grip.hx === 1 ? to.x - ax * el.w : ax * el.w - to.x) / part;
  let h = grip.hy === 0.5 ? el.h : (grip.hy === 1 ? to.y - ay * el.h : ay * el.h - to.y) / part;
  if (o.ratio) {
    const lead = grip.hx === 0.5 ? 'y' : grip.hy === 0.5 ? 'x' : o.lead;
    let k = lead === 'x' ? w / w0 : lead === 'y' ? h / h0 : (w * w0 + h * h0) / (w0 * w0 + h0 * h0);
    const least = Math.max(Math.min(1, minW / w0), Math.min(1, minH / h0));
    if (!o.flip) k = Math.max(k, least); else if (Math.abs(k) < least) k = k < 0 ? -least : least;
    w = w0 * (grip.hx === 0.5 ? Math.abs(k) : k);
    h = h0 * (grip.hy === 0.5 ? Math.abs(k) : k);
  } else {
    const limit = (v: number, min: number) => (o.flip ? (Math.abs(v) < min ? (v < 0 ? -min : min) : v) : Math.max(min, v));
    if (grip.hx !== 0.5) w = limit(w, minW);
    if (grip.hy !== 0.5) h = limit(h, minH);
  }
  const mirrorX = w < 0, mirrorY = h < 0;
  const next: Box = { ...boxOf(el), w: Math.abs(w), h: Math.abs(h), flipX: el.flipX !== mirrorX, flipY: el.flipY !== mirrorY };
  // The mirrored box carries its fixed side along, so the same fraction of it stays in place.
  return pin(next, ax, ay, apply(elementMatrix(el), { x: ax * el.w, y: ay * el.h }));
}

export const boxOf = (el: Box): Box =>
  ({ x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation, skewX: el.skewX, skewY: el.skewY, flipX: el.flipX, flipY: el.flipY });

const MAX_SKEW = 75;
/** Settles on whole steps of 15 degrees when it comes close. */
function settle(angle: number, free: boolean): number {
  const near = Math.round(angle / 15) * 15;
  return Math.max(-MAX_SKEW, Math.min(MAX_SKEW, !free && Math.abs(near - angle) < 1.8 ? near : angle));
}

/** Slides one side along itself; the opposite side stays. `d` is the movement in the parent's space. */
export function skewBox(el: Box, grip: Grip, d: Pt, free = false): Box {
  const r = rad(el.rotation), cos = Math.cos(r), sin = Math.sin(r), across = grip.hx === 0.5;
  const along = across ? d.x * cos + d.y * sin : -d.x * sin + d.y * cos;
  const size = across ? (grip.hy === 1 ? 1 : -1) * (el.flipY ? -1 : 1) * Math.max(1, el.h) : (grip.hx === 1 ? 1 : -1) * (el.flipX ? -1 : 1) * Math.max(1, el.w);
  const now = across ? el.skewX : el.skewY, angle = settle(deg(Math.atan(Math.tan(rad(now)) + along / size)), free);
  const next: Box = { ...boxOf(el), ...(across ? { skewX: angle } : { skewY: angle }) };
  const ax = 1 - grip.hx, ay = 1 - grip.hy;
  return pin(next, ax, ay, apply(elementMatrix(el), { x: ax * el.w, y: ay * el.h }));
}

/** Angle to turn by: 15 degree steps with Shift, otherwise a light pull towards right angles. */
export function snapAngle(angle: number, step: boolean, free: boolean): number {
  if (step) return Math.round(angle / 15) * 15;
  const right = Math.round(angle / 90) * 90;
  return !free && Math.abs(angle - right) < 2.5 ? right : angle;
}

/** Turn by `angle` degrees and scale by kx, ky about a point. */
export function aboutPoint(p: Pt, angle: number, kx = 1, ky = 1): Mat {
  const r = rad(angle), cos = Math.cos(r), sin = Math.sin(r);
  return multiply(multiply([1, 0, 0, 1, p.x, p.y], [cos * kx, sin * kx, -sin * ky, cos * ky, 0, 0]), [1, 0, 0, 1, -p.x, -p.y]);
}

/** Applies a movement of the parent's space to an element, keeping its settings as plain as possible. Mutates. */
export function transformElement(el: SlideElement, m: Mat): void {
  const [a, b, c, d] = m, near = (v: number) => Math.abs(v) < 1e-9;
  if (el.type === 'line' && (el.kind !== 'elbow' || (near(b) && near(c) && !el.rotation))) {
    const ends = lineEnds(el), at = (p: Pt | undefined) => p && apply(m, p);
    setLineEnds(el, { a: apply(m, ends.a), b: apply(m, ends.b), c1: at(ends.c1), c2: at(ends.c2) });
    return;
  }
  const centre = apply(m, { x: el.x + el.w / 2, y: el.y + el.h / 2 }), quarter = Math.abs(el.rotation % 90);
  if (near(a - d) && near(b + c)) {
    const k = Math.hypot(a, b);
    resizeElement(el, el.w * k, el.h * k);
    el.rotation = normalAngle(el.rotation + deg(Math.atan2(b, a)));
  } else if (near(b) && near(c) && !el.skewX && !el.skewY && (quarter < 1e-6 || quarter > 90 - 1e-6)) {
    const turned = Math.abs(Math.sin(rad(el.rotation))) > 0.5;
    resizeElement(el, el.w * Math.abs(turned ? d : a), el.h * Math.abs(turned ? a : d));
    if ((turned ? d : a) < 0) el.flipX = !el.flipX;
    if ((turned ? a : d) < 0) el.flipY = !el.flipY;
  } else {
    const box = decompose(multiply(m, elementMatrix(el)), el.w, el.h);
    resizeElement(el, box.w, box.h);
    Object.assign(el, { ...box, w: el.w, h: el.h });
  }
  el.x = centre.x - el.w / 2; el.y = centre.y - el.h / 2;
}

/** Text sizes and the space around the text, in the element and everything inside it. Mutates. */
export function scaleTextIn(el: SlideElement, k: number): void {
  if (el.type === 'group') { for (const c of el.children) scaleTextIn(c, k); return; }
  if (el.type !== 'text' && el.type !== 'shape') return;
  const { text } = el, scale = (v: number) => Math.round(v * k * 100) / 100;
  if (!text) return;
  text.style.size = Math.max(1, scale(text.style.size));
  text.padding = text.padding.map(scale) as [number, number, number, number];
  for (const p of text.paragraphs) {
    p.spaceBefore = scale(p.spaceBefore); p.spaceAfter = scale(p.spaceAfter);
    for (const run of p.runs) if (run.style?.size) run.style.size = Math.max(1, scale(run.style.size));
  }
}
