/** Drawing by hand. Each stroke becomes a smooth path with few points. */
import { create } from 'zustand';
import type { Pt } from '../../../model/types';
import { freehandToSubPath } from '../../../geometry/edit';
import { useEditor } from '../../store';
import { isToolKept, keepTool, releaseTool, toolUsed } from '../canvasStore';
import { startSession } from '../gestures/session';
import { panSession } from '../gestures/viewDrag';
import { toSlide } from '../onScreen';
import { addPath } from './pen';

export interface DrawState {
  /** the stroke under the pointer, in slide coordinates */
  points: Pt[] | null;
  color: string;
  width: number;
  /** a pen was used, so fingers move the page instead of leaving marks */
  stylus: boolean;
  /** the person chose whether the tool stays after a stroke; null follows the pointer type */
  stay: boolean | null;
}
export const useDraw = create<DrawState>(() => ({ points: null, color: '@text', width: 4, stylus: false, stay: null }));

/** Handwriting takes many strokes, so with a finger or a pen the tool stays. With a mouse it stays when it is locked. */
export const staysDrawing = (pointerType: string): boolean => useDraw.getState().stay ?? (pointerType !== 'mouse' || isToolKept());

export function setStay(stay: boolean): void {
  useDraw.setState({ stay });
  if (stay) keepTool(); else releaseTool();
}

export function pressDraw(e: PointerEvent): void {
  const pen = e.pointerType === 'pen';
  if (pen && !useDraw.getState().stylus) useDraw.setState({ stylus: true });
  if (e.pointerType === 'touch' && useDraw.getState().stylus) { startSession(panSession(e), e); return; }
  const { slideId } = useEditor.getState(), points: Pt[] = [toSlide(e)];
  const add = (list: { clientX: number; clientY: number }[]) => {
    const least = 0.7 / useEditor.getState().view.zoom;
    for (const c of list) { const p = toSlide(c), last = points.at(-1)!; if (Math.hypot(p.x - last.x, p.y - last.y) >= least) points.push(p); }
  };
  const clear = () => useDraw.setState({ points: null });
  startSession({
    busy: 'draw', cursor: 'crosshair',
    start() { useDraw.setState({ points: [...points] }); },
    move(s) { add(s.trail); useDraw.setState({ points: [...points] }); },
    end() {
      clear();
      const { zoom } = useEditor.getState().view, { color, width } = useDraw.getState(), { tool } = useEditor.getState();
      // A tap leaves a dot: a stroke too short to see, made round by its caps.
      const sub = points.length > 1 ? freehandToSubPath(points, 1.4 / zoom, 9 / zoom) : { closed: false, nodes: [points[0], { x: points[0].x + 0.1, y: points[0].y }] };
      addPath(sub.nodes.length > 1 ? sub : { closed: false, nodes: [points[0], points.at(-1)!] }, slideId, { color, width });
      if (staysDrawing(e.pointerType)) useEditor.setState({ selection: [] });
      else toolUsed(tool);
    },
    cancel: clear,
  }, e);
}
