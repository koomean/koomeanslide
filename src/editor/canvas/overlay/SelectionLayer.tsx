/** Outlines and handles of what is selected. */
import { useShallow } from 'zustand/react/shallow';
import type { LineElement, ShapeElement, SlideElement } from '../../../model/types';
import { apply, corners, elementBounds, elementMatrix, IDENTITY, multiply, unionRects, type Mat } from '../../../model/transform';
import { linePath } from '../../../render/shapes';
import { currentSlide, selectedElements, useEditor } from '../../store';
import { adjustPoints } from '../adjust';
import { useCanvas } from '../canvasStore';
import { grab } from '../gestures/press';
import { resizeSession } from '../gestures/resize';
import { adjustSession, lineEndSession, rotateSession } from '../gestures/turn';
import { lineBends, lineEnds, type LineKey } from '../lineMath';
import { toSlide } from '../onScreen';
import { activeMatrix, locate } from '../tree';
import { Handles } from './Handles';
import { polygon, useViewBox, type ViewBox } from './useViewBox';

export function SelectionLayer() {
  const els = useEditor(useShallow(selectedElements)), tool = useEditor(s => s.tool.id), still = useEditor(s => s.scrub === null), groupId = useEditor(s => s.groupId);
  const slide = useEditor(currentSlide), view = useViewBox(), frame = useCanvas(s => s.frame), touch = useCanvas(s => s.touch), editing = useEditor(s => s.editingId !== null);
  if (!slide || !still || (tool !== 'select' && tool !== 'hand')) return null;
  const parent = activeMatrix(slide, groupId), one = els.length === 1 ? els[0] : null;
  return (
    <g>
      {groupId && <OpenGroup id={groupId} view={view} />}
      {els.length > 1 && <path className="cv-each" d={els.map(el => (el.type === 'line' ? linePathOn(el, parent, view) : polygon(corners(el, parent).map(view.at)))).join('')} />}
      {els.length > 1 && <Several els={els} parent={parent} view={view} touch={touch} frame={frame} />}
      {one?.type === 'line' && <LineSelection el={one} parent={parent} view={view} touch={touch} />}
      {one && one.type !== 'line' && <BoxSelection el={one} parent={parent} view={view} touch={touch} editing={editing} />}
    </g>
  );
}

const linePathOn = (el: LineElement, parent: Mat, view: ViewBox): string => {
  const m = multiply(parent, elementMatrix(el)), pts = [el.a, el.b].map(p => view.at(apply(m, p)));
  return `M${pts[0].x} ${pts[0].y}L${pts[1].x} ${pts[1].y}`;
};

function OpenGroup({ id, view }: { id: string; view: ViewBox }) {
  const slide = useEditor(currentSlide), at = slide && locate(slide, id);
  return at ? <path className="cv-group" d={polygon(corners(at.el, at.parent).map(view.at))} /> : null;
}

function Several({ els, parent, view, touch, frame }: { els: SlideElement[]; parent: Mat; view: ViewBox; touch: boolean; frame: { x: number; y: number }[] | null }) {
  if (frame) return <path className="cv-box" d={polygon(frame.map(view.at))} />;
  const free = els.filter(e => !e.locked), r = unionRects((free.length ? free : els).map(e => elementBounds(e))), m = multiply(parent, [1, 0, 0, 1, r.x, r.y]);
  return (
    <>
      <path className={free.length ? 'cv-box' : 'cv-box is-locked'} d={polygon([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => view.at(apply(m, { x: x * r.w, y: y * r.h }))))} />
      {free.length > 0 && <Handles view={view} m={m} w={r.w} h={r.h} touch={touch} rotate onResize={resizeSession} onRotate={rotateSession} />}
    </>
  );
}

function BoxSelection({ el, parent, view, touch, editing }: { el: Exclude<SlideElement, LineElement>; parent: Mat; view: ViewBox; touch: boolean; editing: boolean }) {
  const m = parent === IDENTITY ? elementMatrix(el) : multiply(parent, elementMatrix(el)), quad = corners(el, parent).map(view.at);
  return (
    <>
      <path className={`cv-box${el.locked ? ' is-locked' : ''}`} d={polygon(quad)} />
      {el.locked ? <LockBadge x={quad[0].x} y={quad[0].y} /> : !(editing && touch) && (
        <Handles view={view} m={m} w={el.w} h={el.h} touch={touch} rotate={!editing} upsideDown={el.flipY} onResize={resizeSession} onRotate={rotateSession}
          sides={el.type === 'text' && el.text.fit === 'height' ? 'wide' : 'all'} />
      )}
      {el.type === 'shape' && !el.locked && !editing && <AdjustHandles el={el} m={m} view={view} touch={touch} />}
    </>
  );
}

function LockBadge({ x, y }: { x: number; y: number }) {
  return (
    <g className="cv-lock" transform={`translate(${x} ${y})`}>
      <circle r="10" /><rect x="-4.2" y="-1.4" width="8.4" height="6.2" rx="1.4" /><path d="M-2.6-1.4v-1.8a2.6 2.6 0 0 1 5.2 0v1.8" />
    </g>
  );
}

function AdjustHandles({ el, m, view, touch }: { el: ShapeElement; m: Mat; view: ViewBox; touch: boolean }) {
  if (el.geom.kind !== 'preset' || Math.min(el.w, el.h) * view.zoom < (touch ? 60 : 26)) return null;
  const r = touch ? 8 : 5.5;
  return (
    <g className="cv-adjusts">
      {adjustPoints(el.geom.preset, el.w, el.h, el.geom.adj).map((p, i) => {
        const at = view.at(apply(m, p));
        return (
          <g key={i} transform={`translate(${at.x} ${at.y})`}>
            <path className="cv-adjust" d={`M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`} />
            <circle className="cv-hit" data-cv={`adjust-${i}`} r={touch ? 18 : 9} onPointerDown={e => grab(e, () => adjustSession(i, toSlide(e)))} />
          </g>
        );
      })}
    </g>
  );
}

function LineSelection({ el, parent, view, touch }: { el: LineElement; parent: Mat; view: ViewBox; touch: boolean }) {
  const ends = lineEnds(el), bends = el.kind === 'curve' ? lineBends(el, ends) : null, on = (p: { x: number; y: number }) => view.at(apply(parent, p));
  const a = on(ends.a), b = on(ends.b), c1 = bends && on(bends.c1), c2 = bends && on(bends.c2);
  // The line's own path, moved to the canvas, shows what is selected without covering it.
  const m = multiply(parent, elementMatrix(el)), z = view.zoom;
  if (el.locked) return <><path className="cv-box is-locked" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} /><LockBadge x={a.x} y={a.y} /></>;
  const knob = (key: LineKey, p: { x: number; y: number }, bend: boolean) => (
    <g key={key}>
      {bend ? <rect className="cv-knob" x={p.x - 4.5} y={p.y - 4.5} width="9" height="9" rx="2" transform={`rotate(45 ${p.x} ${p.y})`} /> : <circle className="cv-knob" cx={p.x} cy={p.y} r={touch ? 8 : 5.5} />}
      <circle className="cv-hit is-cross" data-cv={`line-${key}`} cx={p.x} cy={p.y} r={touch ? 22 : 10} onPointerDown={e => grab(e, () => lineEndSession(key, toSlide(e)))} />
    </g>
  );
  return (
    <g>
      <path className="cv-line" d={linePath(el)} vectorEffect="non-scaling-stroke" transform={`matrix(${m[0] * z} ${m[1] * z} ${m[2] * z} ${m[3] * z} ${view.o.x + m[4] * z} ${view.o.y + m[5] * z})`} />
      {c1 && c2 && <path className="cv-stem" d={`M${a.x} ${a.y}L${c1.x} ${c1.y}M${b.x} ${b.y}L${c2.x} ${c2.y}`} />}
      {c1 && c2 && [knob('c1', c1, true), knob('c2', c2, true)]}
      {knob('a', a, false)}{knob('b', b, false)}
    </g>
  );
}
