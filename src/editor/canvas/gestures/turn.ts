/** Rotating, dragging the ends of lines, and the yellow adjustment handles. */
import type { LineElement, Pt, ShapeElement, Slide } from '../../../model/types';
import { apply, elementBounds, invert, unionRects, type Mat } from '../../../model/transform';
import { beginGesture, cancelGesture, currentSlide, endGesture, updateGesture, useEditor } from '../../store';
import { adjustPoints, dragAdjust } from '../adjust';
import { aboutPoint, normalAngle, snapAngle, transformElement } from '../boxMath';
import { showDrag } from '../canvasStore';
import { lineBends, lineEnds, moveLineEnd, setLineEnds, straighten, type LineEnds, type LineKey } from '../lineMath';
import { snapPoint, type Guide, type Targets } from '../snap';
import { toSlide } from '../onScreen';
import { elementAt, refitAncestors, slideIndex, type Located } from '../tree';
import { matrixOf, movable, SNAP_PX, targetsFor } from './move';
import type { Session } from './session';

const turnOf = (c: Pt, p: Pt) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
/** -1 inside a mirrored group, where a turn to the right must be stored as a turn to the left. */
const sense = (m: Mat) => (m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1);

export function rotateSession(from: Pt, cursor: string): Session {
  let items: Located[] = [], index = -1, centre: Pt = from, corners: Pt[] = [], pivot: Pt = from;
  return {
    slack: 2, busy: 'rotate', cursor,
    start() {
      const slide = currentSlide();
      items = slide ? movable(slide, useEditor.getState().selection) : [];
      if (!items.length) return;
      index = slideIndex();
      const { parent, el } = items[0];
      if (items.length === 1) centre = apply(matrixOf(items[0]), { x: el.w / 2, y: el.h / 2 });
      else {
        const r = unionRects(items.map(i => elementBounds(i.el)));
        pivot = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        centre = apply(parent, pivot);
        corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([fx, fy]) => apply(parent, { x: r.x + fx * r.w, y: r.y + fy * r.h }));
      }
      beginGesture();
    },
    move(s) {
      if (!items.length) return;
      const { parent, el } = items[0], turned = turnOf(centre, toSlide(s)) - turnOf(centre, from), dir = sense(parent), one = items.length === 1;
      const start = one ? el.rotation * dir : 0, angle = normalAngle(snapAngle(start + turned, s.shift, s.mod)), by = (angle - start) * dir;
      updateGesture(deck => {
        const slide = deck.slides[index] as Slide;
        if (one) elementAt(slide, items[0].path).rotation = Math.round(normalAngle(angle * dir) * 100) / 100;
        else { const m = aboutPoint(pivot, by); for (const it of items) transformElement(elementAt(slide, it.path), m); }
        refitAncestors(slide, items[0].path);
      });
      const spin = aboutPoint(centre, angle - start);
      showDrag({ frame: one ? null : corners.map(p => apply(spin, p)), readout: { text: `${Math.round(angle)}°`, x: s.clientX, y: s.clientY } });
    },
    end(_s, moved) { if (moved) endGesture(); },
    cancel: cancelGesture,
  };
}

/** Applies a change to one element for as long as the drag lasts. */
function oneElement<T extends LineElement | ShapeElement>(type: T['type'], run: (at: Located & { el: T }, targets: Targets) => Pick<Session, 'move'>): Session {
  let inner: Pick<Session, 'move'> | null = null;
  return {
    slack: 2, busy: type === 'line' ? 'line' : 'adjust', cursor: type === 'line' ? 'crosshair' : 'default',
    start() {
      const slide = currentSlide(), at = slide ? movable(slide, useEditor.getState().selection)[0] : undefined;
      if (!slide || at?.el.type !== type) return;
      inner = run(at as Located & { el: T }, targetsFor(slide, [at]));
      beginGesture();
    },
    move(s) { inner?.move(s); },
    end(_s, moved) { if (moved) endGesture(); },
    cancel: cancelGesture,
  };
}

/** Snaps one end of a line: 45 degree steps from the other end with Shift, otherwise nearby points and edges. */
export function snapEnd(p: Pt, other: Pt | null, keys: { shift: boolean; mod: boolean }, targets: Targets, zoom: number): { p: Pt; guides: Guide[] } {
  if (keys.shift && other) return { p: straighten(other, p), guides: [] };
  if (keys.mod) return { p, guides: [] };
  return snapPoint(p, targets, SNAP_PX / zoom);
}

export function lineEndSession(key: LineKey, from: Pt): Session {
  return oneElement<LineElement>('line', (at, targets) => {
    const index = slideIndex(), inv = invert(at.parent), local = lineEnds(at.el), bends = lineBends(at.el, local);
    const on = (p: Pt) => apply(at.parent, p), grabbed = on(key === 'c1' || key === 'c2' ? bends[key] : local[key]);
    const offset = { x: grabbed.x - from.x, y: grabbed.y - from.y };
    return {
      move(s) {
        const p = toSlide(s), wanted = { x: p.x + offset.x, y: p.y + offset.y }, end = key === 'a' || key === 'b';
        const other = on(key === 'a' || key === 'c1' ? (end ? local.b : local.a) : (end ? local.a : local.b));
        const snap = end ? snapEnd(wanted, other, s, targets, useEditor.getState().view.zoom) : { p: s.shift ? straighten(other, wanted) : wanted, guides: [] };
        const next: LineEnds = moveLineEnd(at.el, local, key, apply(inv, snap.p));
        updateGesture(deck => {
          const slide = deck.slides[index] as Slide;
          setLineEnds(elementAt(slide, at.path) as LineElement, next);
          refitAncestors(slide, at.path);
        });
        const len = Math.hypot(snap.p.x - other.x, snap.p.y - other.y), angle = Math.round(turnOf(other, snap.p));
        showDrag({ guides: snap.guides, readout: end ? { text: `${Math.round(len)}  ${angle}°`, x: s.clientX, y: s.clientY } : null });
      },
    };
  });
}

export function adjustSession(handle: number, from: Pt): Session {
  return oneElement<ShapeElement>('shape', at => {
    const index = slideIndex(), { geom, w, h } = at.el, inv = invert(matrixOf(at));
    if (geom.kind !== 'preset') return { move() { /* paths have nodes instead */ } };
    const start = adjustPoints(geom.preset, w, h, geom.adj)[handle], press = apply(inv, from), offset = { x: start.x - press.x, y: start.y - press.y };
    return {
      move(s) {
        const p = apply(inv, toSlide(s)), adj = dragAdjust(geom.preset, w, h, geom.adj, handle, { x: p.x + offset.x, y: p.y + offset.y }, s.shift);
        updateGesture(deck => {
          const el = elementAt(deck.slides[index] as Slide, at.path);
          if (el.type === 'shape' && el.geom.kind === 'preset') el.geom.adj = adj;
        });
      },
    };
  });
}
