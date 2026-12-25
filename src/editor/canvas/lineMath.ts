/** Lines are edited by their ends. Both ends and the bends live in the parent's space here. */
import type { LineElement, Pt } from '../../model/types';
import { apply, elementMatrix } from '../../model/transform';
import { pathBounds } from '../../geometry/cubic';
import { lineRoute } from '../../render/shapes';

export interface LineEnds { a: Pt; b: Pt; c1?: Pt; c2?: Pt }
export type LineKey = keyof LineEnds;

export function lineEnds(el: LineElement): LineEnds {
  const m = elementMatrix(el), at = (p: Pt) => apply(m, p);
  return { a: at(el.a), b: at(el.b), ...(el.c1 ? { c1: at(el.c1) } : {}), ...(el.c2 ? { c2: at(el.c2) } : {}) };
}

/** Bends of a curve, also when the line still uses the automatic ones. */
export function lineBends(el: Pick<LineElement, 'kind'>, ends: LineEnds): { c1: Pt; c2: Pt } {
  const [from, to] = lineRoute({ ...ends, kind: el.kind }).nodes;
  return { c1: ends.c1 ?? from.hout ?? ends.a, c2: ends.c2 ?? to.hin ?? ends.b };
}

/** Puts the ends back into the element with a box that hugs the line and no rotation. Mutates. */
export function setLineEnds(el: LineElement, ends: LineEnds): void {
  const box = pathBounds([lineRoute({ ...ends, kind: el.kind })])!, rel = (p: Pt): Pt => ({ x: p.x - box.x, y: p.y - box.y });
  el.x = box.x; el.y = box.y; el.w = box.w; el.h = box.h;
  el.rotation = 0; el.skewX = 0; el.skewY = 0; el.flipX = false; el.flipY = false;
  el.a = rel(ends.a); el.b = rel(ends.b);
  if (el.kind === 'curve' && ends.c1) el.c1 = rel(ends.c1); else delete el.c1;
  if (el.kind === 'curve' && ends.c2) el.c2 = rel(ends.c2); else delete el.c2;
}

/** Moves one end or bend. An end takes its own bend along, so the curve keeps leaving it in the same direction. */
export function moveLineEnd(el: Pick<LineElement, 'kind'>, ends: LineEnds, key: LineKey, to: Pt): LineEnds {
  if (key === 'c1' || key === 'c2') return { ...ends, ...lineBends(el, ends), [key]: to };
  const from = ends[key], bend = key === 'a' ? 'c1' : 'c2', held = ends[bend];
  return { ...ends, [key]: to, ...(held ? { [bend]: { x: held.x + to.x - from.x, y: held.y + to.y - from.y } } : {}) };
}

/** Nearest point on the 45 degree rays from `from`. */
export function straighten(from: Pt, to: Pt, step = 45): Pt {
  const dx = to.x - from.x, dy = to.y - from.y, unit = (step * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / unit) * unit, len = dx * Math.cos(angle) + dy * Math.sin(angle);
  return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len };
}
