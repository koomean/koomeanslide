/** Where things are on the slide while the overlay edits them. */
import type { Frame } from '../../engine';
import { corners, elementMatrix, IDENTITY, multiply, type Mat } from '../../model/transform';
import type { Id, Pt, SlideElement } from '../../model/types';
import type { Placed } from './parts';

const RAD = Math.PI / 180;

/** Moves, turns and scales about the centre of a box, in the space of its parent. */
export function frameMatrix(el: Pick<SlideElement, 'x' | 'y' | 'w' | 'h'>, f: Pick<Frame, 'x' | 'y' | 'xPct' | 'yPct' | 'scaleX' | 'scaleY' | 'rotate'> | undefined): Mat {
  if (!f) return IDENTITY;
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2, cos = Math.cos(f.rotate * RAD), sin = Math.sin(f.rotate * RAD);
  const dx = f.x + ((f.xPct ?? 0) * el.w) / 100, dy = f.y + ((f.yPct ?? 0) * el.h) / 100;
  return multiply([cos * f.scaleX, sin * f.scaleX, -sin * f.scaleY, cos * f.scaleY, cx + dx, cy + dy], [1, 0, 0, 1, -cx, -cy]);
}

/** Parent space of an element to the slide, with the groups around it as they are animated right now. */
export function shownParent(placed: ReadonlyMap<Id, Placed>, id: Id, frameOf: (id: Id) => Frame | undefined): Mat {
  const parent = placed.get(id)?.parent;
  if (!parent) return IDENTITY;
  return multiply(multiply(shownParent(placed, parent.id, frameOf), frameMatrix(parent, frameOf(parent.id))), elementMatrix(parent));
}

/** The four corners of an element as it is seen now, clockwise from its top left. */
export function shownCorners(placed: ReadonlyMap<Id, Placed>, id: Id, frameOf: (id: Id) => Frame | undefined): [Pt, Pt, Pt, Pt] | null {
  const at = placed.get(id);
  return at ? corners(at.el, multiply(shownParent(placed, id, frameOf), frameMatrix(at.el, frameOf(id)))) : null;
}

export const centreOf = (q: readonly Pt[]): Pt => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 });
export const polygon = (q: readonly Pt[]): string => `M${q.map(p => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L')}Z`;

/** Keeps a move on one axis, or on a diagonal, seen from a fixed point. */
export function steady(from: Pt, to: Pt): Pt {
  const d = Math.hypot(to.x - from.x, to.y - from.y), a = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d };
}
