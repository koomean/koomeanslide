/** Moving and zooming the view: hand drag, wheel and trackpad, and two fingers. */
import type { Pt } from '../../../model/types';
import { setView, useEditor, type View } from '../../store';
import { useCanvas } from '../canvasStore';
import { slideSize, toStage } from '../onScreen';
import { clampPan, panBy, zoomedView, zoomTo } from '../view';
import { cancelSession, type Session } from './session';

export function panSession(e: { clientX: number; clientY: number }, onClick?: () => void, slack = 0): Session {
  const from = { x: e.clientX, y: e.clientY }, { view } = useEditor.getState();
  return {
    busy: 'pan', cursor: 'grabbing', slack,
    move(s) {
      const to = clampPan(view.x + s.clientX - from.x, view.y + s.clientY - from.y, view.zoom, useCanvas.getState().size, slideSize());
      setView({ ...to, fit: false });
    },
    end(_s, moved) { if (!moved) onClick?.(); },
  };
}

/** Wheel turns pan; with Ctrl or Cmd, which is also how trackpads report a pinch, they zoom about the pointer. */
export function onWheel(e: WheelEvent): void {
  if ((e.target as Element).closest?.('.cv-flat')) return;
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.ctrlKey || e.metaKey) {
    const step = Math.max(-60, Math.min(60, dy));
    zoomTo(useEditor.getState().view.zoom * Math.exp(-step * 0.01), toStage(e));
  } else if (e.shiftKey && !dx) panBy(-dy, 0);
  else panBy(-dx, -dy);
}

/** Safari reports trackpad pinches with its own events. */
export function watchSafariPinch(root: HTMLElement): () => void {
  type GestureEvent = Event & { scale: number; clientX: number; clientY: number };
  let zoom = 1;
  const start = (e: Event) => { e.preventDefault(); zoom = useEditor.getState().view.zoom; };
  const change = (e: Event) => { e.preventDefault(); if (!touches.size) zoomTo(zoom * (e as GestureEvent).scale, toStage(e as GestureEvent)); };
  root.addEventListener('gesturestart', start);
  root.addEventListener('gesturechange', change);
  return () => { root.removeEventListener('gesturestart', start); root.removeEventListener('gesturechange', change); };
}

/* ----------------------------------------------------------- two fingers */

interface Pinch { view: View; middle: Pt; spread: number; ids: [number, number] }
const touches = new Map<number, { clientX: number; clientY: number }>();
let pinch: Pinch | null = null;
let frame = 0;

/** What two fingers change instead of the view, while a tool wants them for itself. */
export interface PinchTarget { start(): void; change(scale: number, move: Pt, about: { clientX: number; clientY: number }): void }
let claimed: PinchTarget | null = null;
export const claimPinch = (target: PinchTarget | null): void => { claimed = target; };

/** True from the moment a second finger lands until all fingers are up, so the last one does not start a drag. */
export const isPinching = (): boolean => pinch !== null;

function pair(ids: [number, number]): { middle: { clientX: number; clientY: number }; spread: number } | null {
  const a = touches.get(ids[0]), b = touches.get(ids[1]);
  return a && b ? { middle: { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }, spread: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) } : null;
}

function apply(): void {
  frame = 0;
  const now = pinch && pair(pinch.ids);
  if (!pinch || !now) return;
  const k = now.spread / pinch.spread, at = toStage(now.middle), move = { x: at.x - pinch.middle.x, y: at.y - pinch.middle.y };
  if (claimed) { claimed.change(k, move, now.middle); return; }
  const canvas = useCanvas.getState().size, slide = slideSize(), next = zoomedView(pinch.view, pinch.view.zoom * k, pinch.middle, canvas, slide);
  setView({ ...next, ...clampPan(next.x + move.x, next.y + move.y, next.zoom, canvas, slide) });
}

const onMove = (e: PointerEvent) => {
  const t = touches.get(e.pointerId);
  if (!t) return;
  t.clientX = e.clientX; t.clientY = e.clientY;
  if (pinch) frame ||= requestAnimationFrame(apply);
};
const onUp = (e: PointerEvent) => {
  if (!touches.delete(e.pointerId)) return;
  if (pinch && frame) { cancelAnimationFrame(frame); frame = 0; }
  if (touches.size) return;
  pinch = null;
  for (const type of ['pointerup', 'pointercancel'] as const) window.removeEventListener(type, onUp, true);
  window.removeEventListener('pointermove', onMove, true);
};

/** Follows fingers on the canvas. True when this press belongs to a two finger gesture and nothing else should use it. */
export function trackTouch(e: PointerEvent): boolean {
  if (e.pointerType !== 'touch') return false;
  if (!touches.size) {
    window.addEventListener('pointermove', onMove, true);
    for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, onUp, true);
  }
  touches.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
  if (touches.size < 2) return false;
  if (!pinch) {
    cancelSession();
    const ids = [...touches.keys()].slice(-2) as [number, number], at = pair(ids)!;
    pinch = { view: useEditor.getState().view, middle: toStage(at.middle), spread: at.spread, ids };
    claimed?.start();
  }
  return true;
}
