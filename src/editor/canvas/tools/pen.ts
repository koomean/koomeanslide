/** The pen: click for corners, drag for curves, click the first point to close. The path becomes an element when it is finished. */
import { create } from 'zustand';
import type { Id, PathNode, Pt, SubPath } from '../../../model/types';
import { makeShape, makeStroke, NONE, solid } from '../../../model/factory';
import { normalizePath } from '../../../geometry/edit';
import { t } from '../../../ui/i18n';
import { currentSlide, mutate, useEditor } from '../../store';
import { showDrag, toolUsed } from '../canvasStore';
import { SNAP_PX } from '../gestures/move';
import { startSession } from '../gestures/session';
import { straighten } from '../lineMath';
import { snapPoint, snapTargets, type Guide } from '../snap';
import { toSlide } from '../onScreen';

export interface PenState {
  slideId: Id;
  nodes: PathNode[];
  /** where the next point would go */
  tip: Pt | null;
  /** the pointer is over the first point, so a click closes the outline */
  closing: boolean;
}
const EMPTY: PenState = { slideId: '', nodes: [], tip: null, closing: false };
export const usePen = create<PenState>(() => EMPTY);
export const penBusy = (): boolean => usePen.getState().nodes.length > 0;

const reach = (touch: boolean) => (touch ? 22 : 9) / useEditor.getState().view.zoom;
const near = (a: Pt, b: Pt, d: number) => Math.hypot(a.x - b.x, a.y - b.y) <= d;

function placed(p: Pt, keys: { shift: boolean; mod: boolean }): { p: Pt; guides: Guide[] } {
  const { nodes } = usePen.getState(), last = nodes.at(-1), { deck, view } = useEditor.getState(), slide = currentSlide();
  if (keys.shift && last) return { p: straighten(last, p), guides: [] };
  return keys.mod || !deck || !slide ? { p, guides: [] } : snapPoint(p, snapTargets(slide.elements, deck, new Set()), SNAP_PX / view.zoom);
}

/** Puts the element for a finished outline on the slide it was drawn on. */
export function addPath(sub: SubPath, slideId: Id, style: 'pen' | { color: string; width: number }): void {
  const { geom, rect } = normalizePath([sub]), hand = style !== 'pen';
  const stroke = hand ? makeStroke(style.color, style.width, { cap: 'round', join: 'round' }) : makeStroke('@text', 4, { cap: 'round', join: 'round' });
  const el = makeShape(geom, rect.x, rect.y, rect.w, rect.h, {
    name: hand ? t('Drawing', 'ภาพวาด') : t('Path', 'เส้นทาง'), ...(sub.closed && !hand ? { fill: solid('@accent1') } : { fill: NONE, stroke }),
  });
  useEditor.setState({ groupId: null });
  mutate(deck => { deck.slides.find(s => s.id === slideId)?.elements.push(el); }, useEditor.getState().slideId === slideId ? { select: [el.id] } : {});
}

/** Ends the path as it is. With a single point there is nothing to keep. */
export function finishPen(closed = false): void {
  const { nodes, slideId } = usePen.getState();
  usePen.setState(EMPTY);
  if (nodes.length < 2) return;
  addPath({ closed: closed && nodes.length > 1, nodes }, slideId, 'pen');
  const { tool } = useEditor.getState();
  if (tool.id === 'pen') toolUsed(tool);
}

export function dropLastPoint(): void {
  usePen.setState(s => ({ nodes: s.nodes.slice(0, -1) }));
}

export function movePen(e: PointerEvent): void {
  const { nodes } = usePen.getState(), raw = toSlide(e), closing = nodes.length > 1 && near(nodes[0], raw, reach(false));
  const { p, guides } = closing ? { p: { x: nodes[0].x, y: nodes[0].y }, guides: [] } : placed(raw, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey });
  usePen.setState({ tip: p, closing });
  showDrag({ guides });
}

export function pressPen(e: PointerEvent): void {
  const { nodes } = usePen.getState(), raw = toSlide(e), touch = e.pointerType === 'touch', first = nodes[0], last = nodes.at(-1);
  const close = nodes.length > 1 && near(first, raw, reach(touch));
  if (!close && last && nodes.length > 1 && near(last, raw, reach(touch) * 0.7)) { finishPen(); return; }
  const at = close ? { x: first.x, y: first.y } : placed(raw, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey }).p, before = nodes;
  if (!close) usePen.setState({ nodes: [...nodes, { ...at }], slideId: useEditor.getState().slideId, tip: null, closing: false });

  startSession({
    busy: 'draw', cursor: 'crosshair', slack: touch ? 8 : 3,
    move(s) {
      const p = s.shift ? straighten(at, toSlide(s)) : toSlide(s), back = { x: 2 * at.x - p.x, y: 2 * at.y - p.y };
      const list = usePen.getState().nodes;
      // Closing with a drag bends the last side into the first point. Alt leaves the side that is already there alone.
      if (close) usePen.setState({ nodes: [{ ...first, hin: back, ...(first.hout && !s.alt ? { smooth: true } : {}) }, ...list.slice(1)] });
      else usePen.setState({ nodes: [...list.slice(0, -1), { ...at, hout: p, ...(s.alt ? {} : { hin: back, smooth: true }) }] });
    },
    end() { if (close) finishPen(true); },
    cancel() { usePen.setState({ nodes: before }); },
  }, e);
}
