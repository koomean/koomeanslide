import { type Frame, restFrame } from '../engine/frame';
import { matchMorph } from '../engine/transition';
import { isUnseen } from '../model/placeholder';
import { resizeElement } from '../model/transform';
import type { Id, Slide, SlideElement } from '../model/types';
import { sameLook, scaledCopy, solidPaint } from './scale';

/**
 * How one element gets from the old slide to the new one.
 * glide: it looks the same on both, so the browser only moves, turns and scales one drawing. redraw: its look changes, so
 * it is drawn again on every frame.
 */
export type MorphItem =
  | { how: 'glide'; el: SlideElement; a: SlideElement; k: number; opacity: number }
  | { how: 'redraw'; el: SlideElement; a: SlideElement }
  | { how: 'leave'; el: SlideElement }
  | { how: 'enter'; el: SlideElement };

/** The element as an animation has left it, as a plain element. Null when it cannot be seen. */
function bake(el: SlideElement, frames: Map<Id, Frame>): SlideElement | null {
  const f = frames.get(el.id);
  let out: SlideElement = el;
  if (el.type === 'group' && el.children.some(c => touches(c, frames))) {
    out = { ...el, children: el.children.flatMap(c => bake(c, frames) ?? []) };
  }
  if (!f) return out;
  if (!f.visible || f.opacity <= 0.001) return null;
  const cx = el.x + el.w / 2 + f.x + ((f.xPct ?? 0) / 100) * el.w, cy = el.y + el.h / 2 + f.y + ((f.yPct ?? 0) / 100) * el.h;
  if (f.scaleX !== 1 || f.scaleY !== 1) {
    if (Math.abs(f.scaleX - f.scaleY) < 1e-6 && f.scaleX > 0) out = scaledCopy(out, f.scaleX);
    else { out = structuredClone(out); resizeElement(out, Math.max(0.01, out.w * Math.abs(f.scaleX)), Math.max(0.01, out.h * Math.abs(f.scaleY))); }
  }
  out = { ...out, x: cx - out.w / 2, y: cy - out.h / 2, rotation: out.rotation + f.rotate, opacity: out.opacity * f.opacity };
  if (f.fill && (out.type === 'shape' || out.type === 'text')) out.fill = solidPaint(f.fill);
  return out;
}
const touches = (el: SlideElement, frames: Map<Id, Frame>): boolean => frames.has(el.id) || (el.type === 'group' && el.children.some(c => touches(c, frames)));

/**
 * What to draw while one slide turns into the next, back to front. Animated elements start from where their animations
 * left them, and what waits for its entrance on the new slide stays out.
 */
export function planMorph(from: Slide, fromFrames: Map<Id, Frame>, to: Slide, toFrames: Map<Id, Frame>): MorphItem[] {
  const old: Slide = { ...from, elements: from.elements.flatMap(el => (isUnseen(el) ? [] : bake(el, fromFrames) ?? [])) };
  // Inside groups too: what waits there would be seen during the morph and vanish at its end.
  const arrived = (el: SlideElement): SlideElement[] => {
    if (isUnseen(el) || toFrames.get(el.id)?.visible === false) return [];
    return [el.type === 'group' && el.children.some(c => isUnseen(c) || touches(c, toFrames)) ? { ...el, children: el.children.flatMap(arrived) } : el];
  };
  const next: Slide = { ...to, elements: to.elements.flatMap(arrived) };
  const { pairs, leaving, entering } = matchMorph(old, next);
  const partner = new Map(pairs.map(([a, b]) => [b, a])), fresh = new Set(entering), gone = new Set(leaving);
  const items: MorphItem[] = next.elements.flatMap((el): MorphItem[] => {
    if (fresh.has(el)) return [{ how: 'enter', el }];
    const a = partner.get(el);
    if (!a) return [];
    const k = sameLook(a, el), most = Math.max(a.opacity, el.opacity);
    // Drawn at the higher of both opacities, because a frame can only take opacity away.
    if (k !== null) return [{ how: 'glide', el: most === el.opacity ? el : { ...el, opacity: most }, a, k, opacity: el.opacity }];
    return [{ how: 'redraw', el, a }];
  });
  // What leaves keeps its place in the stack: right above whatever it lay on before.
  const placeOf = new Map(pairs.map(([a, b]) => [a, b]));
  let below: SlideElement | null = null;
  for (const el of old.elements) {
    if (!gone.has(el)) { below = placeOf.get(el) ?? below; continue; }
    const under = below, at = under ? items.findIndex(i => i.el === under || i.el.id === under.id) + 1 : 0;
    items.splice(at, 0, { how: 'leave', el });
    below = el;
  }
  return items;
}

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const turn = (from: number, to: number): number => ((((to - from) % 360) + 540) % 360) - 180;

/** Where a planned element is at p, relative to how it is drawn. p is eased and may overshoot. */
export function morphFrame(item: MorphItem, p: number): Frame {
  const f = restFrame();
  if (item.how === 'leave') f.opacity = clamp(1 - 1.8 * p);
  if (item.how === 'enter') f.opacity = clamp((p - 0.35) / 0.65);
  if (item.how === 'glide') {
    const { a, el, k, opacity } = item, rest = 1 - p;
    f.x = (a.x + a.w / 2 - el.x - el.w / 2) * rest;
    f.y = (a.y + a.h / 2 - el.y - el.h / 2) * rest;
    f.scaleX = f.scaleY = Math.max(0.001, 1 / k + (1 - 1 / k) * p);
    f.rotate = -turn(a.rotation, el.rotation) * rest;
    f.opacity = el.opacity > 0 ? (a.opacity + (opacity - a.opacity) * clamp(p)) / el.opacity : 0;
  }
  return f;
}
