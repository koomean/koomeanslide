import type { ArrowHead, LineElement, Pt, SubPath } from '../../model/types';
import { slicePath, subPathLength, toPathData } from '../pathdata';
import { ellipsePath, poly, type XY } from './build';

/** The full route from a to b, before heads shorten it. */
export function lineRoute(el: Pick<LineElement, 'kind' | 'a' | 'b' | 'c1' | 'c2'>): SubPath {
  const { a, b } = el, p = (q: Pt): Pt => ({ x: q.x, y: q.y });
  if (el.kind === 'curve') {
    const c1 = el.c1 ?? { x: a.x + (b.x - a.x) / 2, y: a.y }, c2 = el.c2 ?? { x: a.x + (b.x - a.x) / 2, y: b.y };
    return { closed: false, nodes: [{ ...p(a), hout: p(c1) }, { ...p(b), hin: p(c2) }] };
  }
  const dx = b.x - a.x, dy = b.y - a.y;
  if (el.kind === 'elbow' && Math.abs(dx) > 0.01 && Math.abs(dy) > 0.01) {
    const bends: Pt[] = Math.abs(dx) >= Math.abs(dy)
      ? [{ x: a.x + dx / 2, y: a.y }, { x: a.x + dx / 2, y: b.y }]
      : [{ x: a.x, y: a.y + dy / 2 }, { x: b.x, y: a.y + dy / 2 }];
    return { closed: false, nodes: [p(a), ...bends, p(b)] };
  }
  return { closed: false, nodes: [p(a), p(b)] };
}

export interface LineHead { at: 'start' | 'end'; kind: Exclude<ArrowHead, 'none'>; /** filled with the stroke paint */ d: string }

const CHEVRON = Math.PI / 5; // half the opening angle of the open arrow

/** Head length along the line and how far the line itself must stop short of the endpoint. */
function headSize(kind: ArrowHead, sw: number, capped: boolean): { length: number; cut: number } {
  const length = 4 + sw * 3, cap = capped ? sw / 2 : 0;
  if (kind === 'triangle') return { length, cut: length * 0.72 + cap };
  if (kind === 'arrow') return { length, cut: (sw / Math.sin(CHEVRON)) * 0.72 + cap };
  if (kind === 'circle') return { length: length * 0.85, cut: length * 0.42 };
  if (kind === 'diamond') return { length: length * 1.05, cut: length * 0.52 };
  if (kind === 'bar') return { length: sw, cut: sw / 2 + cap };
  return { length: 0, cut: 0 };
}

/** The head with its tip on the origin and the line arriving from the left. */
function headShape(kind: ArrowHead, sw: number, k: number): XY[] | 'circle' {
  const length = headSize(kind, sw, false).length * k, half = length * 0.46;
  if (kind === 'triangle') return [[0, 0], [-length, -half], [-length, half]];
  if (kind === 'diamond') return [[0, 0], [-length / 2, -length / 2], [-length, 0], [-length / 2, length / 2]];
  if (kind === 'bar') { const r = (4 + sw * 3) * 0.5 * k; return [[0, -r], [0, r], [-sw * k, r], [-sw * k, -r]]; }
  if (kind === 'arrow') {
    // An outlined chevron whose outer point is exactly the tip.
    const t = sw * k, cos = Math.cos(CHEVRON), sin = Math.sin(CHEVRON), arm = length * 1.05;
    const ox = -arm * cos, oy = arm * sin, ix = ox - t * sin, iy = oy - t * cos;
    return [[0, 0], [ox, oy], [ix, iy], [-t / sin, 0], [ix, -iy], [ox, -oy]];
  }
  return 'circle';
}

interface Plan { route: SubPath; total: number; k: number; cutStart: number; cutEnd: number }
function plan(el: LineElement): Plan {
  const route = lineRoute(el), total = subPathLength(route), sw = el.stroke.width, capped = el.stroke.cap !== 'butt';
  const s = headSize(el.startHead, sw, capped), e = headSize(el.endHead, sw, capped);
  // On a line shorter than its heads, both heads shrink together.
  const need = Math.max(s.length, s.cut) + Math.max(e.length, e.cut), k = need > total * 0.9 && need > 0 ? (total * 0.9) / need : 1;
  return { route, total, k, cutStart: s.cut * k, cutEnd: e.cut * k };
}

/** Path data of the line itself. With heads it stops inside them, so the head's tip is the exact endpoint. */
export function linePath(el: LineElement): string {
  const { route, total, cutStart, cutEnd } = plan(el);
  if (!cutStart && !cutEnd) return toPathData([route]);
  return toPathData([slicePath(route, cutStart, total - cutEnd)]);
}

/**
 * Unit direction a head points in: the end tangent, taken over the stretch of line the head covers. On a tight bend the
 * tangent at the very last point would turn the head away from the line that runs into it.
 */
function direction(route: SubPath, total: number, end: boolean, reach: number): Pt {
  const nodes = route.nodes, tip = end ? nodes[nodes.length - 1] : nodes[0], back = Math.min(total, Math.max(reach, 0.5));
  const piece = end ? slicePath(route, total - back, total).nodes[0] : slicePath(route, 0, back).nodes.at(-1)!;
  const dx = tip.x - piece.x, dy = tip.y - piece.y, len = Math.hypot(dx, dy);
  return len > 1e-6 ? { x: dx / len, y: dy / len } : { x: end ? 1 : -1, y: 0 };
}

/** Closed outlines for the arrow heads, each with its tip exactly on the endpoint. */
export function lineHeads(el: LineElement): LineHead[] {
  const { route, total, k } = plan(el), out: LineHead[] = [];
  for (const at of ['start', 'end'] as const) {
    const kind = at === 'start' ? el.startHead : el.endHead;
    if (kind === 'none') continue;
    const tip = at === 'start' ? el.a : el.b, size = headSize(kind, el.stroke.width, false);
    const dir = direction(route, total, at === 'end', Math.max(size.cut, size.length) * k), shape = headShape(kind, el.stroke.width, k);
    if (shape === 'circle') {
      const r = (size.length * k) / 2;
      out.push({ at, kind, d: ellipsePath(tip.x - dir.x * r, tip.y - dir.y * r, r, r) });
    } else {
      out.push({ at, kind, d: poly(shape.map(([x, y]): XY => [tip.x + x * dir.x - y * dir.y, tip.y + x * dir.y + y * dir.x])) });
    }
  }
  return out;
}
