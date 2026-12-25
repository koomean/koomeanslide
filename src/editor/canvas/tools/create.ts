/** Text, shape and line tools: click for a ready size, drag for a chosen one. */
import type { Id, Pt, Rect, Slide, SlideElement } from '../../../model/types';
import { makeLine, makeStroke, makeText, makeTextElement } from '../../../model/factory';
import { SHAPES } from '../../../render/shapes';
import { newShape } from '../../panels/insert/newShapes';
import { addElements } from '../../actions';
import { beginGesture, cancelGesture, currentSlide, endGesture, updateGesture, useEditor, type Tool } from '../../store';
import { showDrag, toolUsed } from '../canvasStore';
import { snapEnd } from '../gestures/turn';
import { SLACK } from '../gestures/press';
import { startSession, type Sample, type Session } from '../gestures/session';
import { SNAP_PX } from '../gestures/move';
import { setLineEnds, type LineEnds } from '../lineMath';
import { snapPoint, snapTargets, tidy, tidyRect, type Targets } from '../snap';
import { slideSize, toSlide } from '../onScreen';
import { closeText, lastEntry, openText } from '../text/session';
import { slideIndex } from '../tree';

type CreateTool = Extract<Tool, { id: 'text' | 'shape' | 'line' }>;

const zoomNow = () => useEditor.getState().view.zoom;
function targets(): Targets {
  const { deck } = useEditor.getState(), slide = currentSlide();
  return deck && slide ? snapTargets(slide.elements, deck, new Set()) : { x: [], y: [], boxes: [], grid: 0 };
}

/** Rectangle between two points; ratio keeps width : height, centre grows it around the first point. */
export function dragRect(from: Pt, to: Pt, ratio: number | null, centre: boolean): Rect {
  let dx = to.x - from.x, dy = to.y - from.y;
  if (ratio) {
    const w = Math.max(Math.abs(dx), Math.abs(dy) * ratio);
    dx = (dx < 0 ? -1 : 1) * w; dy = (dy < 0 ? -1 : 1) * (w / ratio);
  }
  if (centre) return { x: from.x - Math.abs(dx), y: from.y - Math.abs(dy), w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 };
  return { x: Math.min(from.x, from.x + dx), y: Math.min(from.y, from.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
}

/** Draws one element while the pointer is down. The element appears with the first movement. */
function drawSession(tool: CreateTool, slack: number, make: () => SlideElement, shape: (el: SlideElement, s: Sample) => void, click: () => void): Session {
  let index = -1, el: SlideElement | null = null;
  return {
    busy: 'draw', cursor: 'crosshair', slack,
    start() {
      index = slideIndex();
      el = make();
      useEditor.setState({ groupId: null });
      beginGesture();
    },
    move(s) {
      if (!el) return;
      const next = structuredClone(el);
      shape(next, s);
      updateGesture(deck => { (deck.slides[index] as Slide).elements.push(next); });
    },
    end(_s, moved) {
      if (!moved || !el) { click(); return; }
      useEditor.setState({ selection: [el.id] });
      endGesture();
      toolUsed(tool);
    },
    cancel: cancelGesture,
  };
}

function shapeSession(tool: Extract<Tool, { id: 'shape' }>, at: Pt, slack: number): Session {
  const near = targets(), from = snapPoint(at, near, SNAP_PX / zoomNow()).p, ratio = SHAPES.find(s => s.id === tool.preset)?.aspect ?? 1;
  return drawSession(tool, slack, () => newShape(tool.preset), (el, s) => {
    const p = toSlide(s), snap = s.mod || s.shift ? { p, guides: [] } : snapPoint(p, near, SNAP_PX / zoomNow());
    const r = tidyRect(dragRect(from, snap.p, s.shift ? ratio : null, s.alt), zoomNow());
    Object.assign(el, { x: r.x, y: r.y, w: Math.max(1, r.w), h: Math.max(1, r.h) });
    showDrag({ guides: snap.guides, readout: { text: `${Math.round(r.w)} × ${Math.round(r.h)}`, x: s.clientX, y: s.clientY } });
  }, () => {
    const el = newShape(tool.preset), size = slideSize(), k = Math.min(1, (size.w * 0.6) / el.w, (size.h * 0.6) / el.h);
    el.w *= k; el.h *= k;
    Object.assign(el, tidyRect({ x: at.x - el.w / 2, y: at.y - el.h / 2, w: el.w, h: el.h }, zoomNow()));
    addElements([el]);
    toolUsed(tool);
  });
}

function lineSession(tool: Extract<Tool, { id: 'line' }>, at: Pt, slack: number): Session {
  const near = targets(), from = snapPoint(at, near, SNAP_PX / zoomNow()).p;
  const make = () => makeLine(from, from, { kind: tool.kind, endHead: tool.arrow ? 'triangle' : 'none', ...(tool.dash ? { stroke: makeStroke('@text', 4, { dash: 'dash' }) } : {}) });
  return drawSession(tool, slack, make, (el, s) => {
    const p = toSlide(s), snap = snapEnd(p, from, s, near, zoomNow());
    if (el.type === 'line') setLineEnds(el, curveEnds(tool.kind, from, snap.p));
    const len = Math.hypot(snap.p.x - from.x, snap.p.y - from.y);
    showDrag({ guides: snap.guides, readout: { text: String(Math.round(len)), x: s.clientX, y: s.clientY } });
  }, () => {
    const el = make(), half = slideSize().w * 0.1, drop = tool.kind === 'straight' ? 0 : half * 0.45;
    setLineEnds(el, curveEnds(tool.kind, { x: at.x - half, y: at.y - drop }, { x: at.x + half, y: at.y + drop }));
    addElements([el]);
    toolUsed(tool);
  });
}
/** A new curve leaves and arrives level, or upright when it is taller than wide. */
function curveEnds(kind: 'straight' | 'curve' | 'elbow', a: Pt, b: Pt): LineEnds {
  if (kind !== 'curve') return { a, b };
  const level = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  return level ? { a, b, c1: { x: mx, y: a.y }, c2: { x: mx, y: b.y } } : { a, b, c1: { x: a.x, y: my }, c2: { x: b.x, y: my } };
}

/* ------------------------------------------------------------------- text */

/** An empty box at a point, or across a dragged width, with the caret already in it. */
export function addTextAt(at: Pt, width?: number): Id {
  const body = makeText('', {}, {}, { wrap: width !== undefined }), line = body.style.size * body.paragraphs[0].lineHeight, [pt, , pb, pl] = body.padding;
  const h = line + pt + pb, zoom = zoomNow(), x = tidy(width === undefined ? at.x - pl : at.x, zoom), y = tidy(width === undefined ? at.y - h / 2 : at.y, zoom);
  const el = makeTextElement(body, x, y, width === undefined ? body.style.size : tidy(width, zoom), h);
  const since = lastEntry();
  addElements([el]);
  openText(el.id, { fresh: true, since, caret: 'end' });
  return el.id;
}

function textSession(tool: Extract<Tool, { id: 'text' }>, at: Pt, slack: number): Session {
  let area: Rect | null = null;
  const near = targets();
  return {
    busy: 'draw', cursor: 'crosshair', slack,
    move(s) {
      const p = toSlide(s), snap = s.mod ? { p, guides: [] } : snapPoint(p, near, SNAP_PX / zoomNow());
      area = dragRect(at, snap.p, null, false);
      showDrag({ marquee: area, guides: snap.guides, readout: { text: String(Math.round(area.w)), x: s.clientX, y: s.clientY } });
    },
    end(_s, moved) {
      if (moved && area && area.w > 24) addTextAt({ x: area.x, y: area.y }, area.w); else addTextAt(at);
      toolUsed(tool);
    },
  };
}

export function pressCreate(e: PointerEvent, tool: CreateTool): void {
  closeText();
  const at = toSlide(e), slack = e.pointerType === 'touch' ? SLACK.touch : SLACK.mouse;
  startSession(tool.id === 'text' ? textSession(tool, at, slack) : tool.id === 'shape' ? shapeSession(tool, at, slack) : lineSession(tool, at, slack), e);
}
