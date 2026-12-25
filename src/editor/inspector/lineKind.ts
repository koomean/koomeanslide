import type { LineElement, Pt } from '../../model/types';
import { apply, boundsOfPoints, elementMatrix } from '../../model/transform';

/** Changes how a line runs between its ends, which stay where they are on the slide. Mutates. */
export function setLineKind(el: LineElement, kind: LineElement['kind']): void {
  if (el.kind === kind) return;
  const before = apply(elementMatrix(el), el.a);
  el.kind = kind;
  if (kind !== 'curve') { delete el.c1; delete el.c2; } else {
    const { a, b } = el, dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
    if (Math.min(Math.abs(dx), Math.abs(dy)) > length * 0.12) {
      // An S that leaves and arrives level, like a connector.
      el.c1 = { x: a.x + dx / 2, y: a.y };
      el.c2 = { x: a.x + dx / 2, y: b.y };
    } else {
      // Nearly level or upright lines would still look straight, so they get a bow to one side.
      const nx = (dy / length) * length * 0.3, ny = (-dx / length) * length * 0.3;
      el.c1 = { x: a.x + dx * 0.25 + nx, y: a.y + dy * 0.25 + ny };
      el.c2 = { x: a.x + dx * 0.75 + nx, y: a.y + dy * 0.75 + ny };
    }
  }
  refitLine(el, before);
}

/** Makes the box the bounds of the points again and keeps point a at `anchor` on the slide. Mutates. */
export function refitLine(el: LineElement, anchor: Pt = apply(elementMatrix(el), el.a)): void {
  const points = [el.a, el.b, el.c1, el.c2].filter((p): p is Pt => !!p), box = boundsOfPoints(points);
  for (const p of points) { p.x -= box.x; p.y -= box.y; }
  el.x += box.x; el.y += box.y; el.w = box.w; el.h = box.h;
  const now = apply(elementMatrix(el), el.a);
  el.x += anchor.x - now.x;
  el.y += anchor.y - now.y;
}
