/**
 * The view: zoom is screen px per slide px, and x, y is how far the middle of the slide sits from the middle of the
 * canvas in screen px. Changing only the zoom therefore keeps the slide centred, and 0, 0 is always "centred".
 */
import type { Pt, Rect } from '../../model/types';
import { setView, useEditor, type View } from '../store';
import { useCanvas } from './canvasStore';

export const MIN_ZOOM = 0.1, MAX_ZOOM = 8;
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

/** cover: px on the right that lie under a panel */
interface Size { w: number; h: number; cover?: number }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const clampZoom = (z: number): number => clamp(Number.isFinite(z) ? z : 1, MIN_ZOOM, MAX_ZOOM);

/** Zoom that shows the whole slide with a comfortable margin. */
export function fitZoom(canvas: Size, slide: Size): number {
  if (canvas.w < 1 || canvas.h < 1) return 1;
  const margin = clamp(Math.min(canvas.w, canvas.h) * 0.075, 14, 56);
  return clampZoom(Math.min((canvas.w - margin * 2) / slide.w, (canvas.h - margin * 2) / slide.h));
}

/** Screen position of the slide's top-left corner, relative to the canvas. */
export const originOf = (view: View, canvas: Size, slide: Size): Pt => ({
  x: canvas.w / 2 + view.x - (slide.w * view.zoom) / 2,
  y: canvas.h / 2 + view.y - (slide.h * view.zoom) / 2,
});

/** Keeps part of the slide in reach: it can be pushed aside, never lost. */
export function clampPan(x: number, y: number, zoom: number, canvas: Size, slide: Size): Pt {
  const reach = (view: number, size: number) => Math.max(0, (size * zoom - view) / 2) + view * 0.38;
  const rx = reach(canvas.w, slide.w), ry = reach(canvas.h, slide.h);
  return { x: clamp(x, -rx - (canvas.cover ?? 0), rx), y: clamp(y, -ry, ry) };
}

/** Pan that brings an area of the slide out from under the panel on the right, as far as its left edge allows. */
export function besideCover(view: View, area: Rect, canvas: Size, slide: Size): number {
  const gap = 16, left = originOf(view, canvas, slide).x + area.x * view.zoom, hidden = left + area.w * view.zoom + gap - (canvas.w - (canvas.cover ?? 0));
  return view.x - Math.max(0, Math.min(hidden, left - gap));
}

/** Pan that keeps the slide point under `at` (canvas px) in place while the zoom changes. */
export function zoomedView(view: View, zoom: number, at: Pt, canvas: Size, slide: Size): View {
  const next = clampZoom(zoom), k = next / view.zoom, px = at.x - canvas.w / 2, py = at.y - canvas.h / 2;
  return { zoom: next, fit: false, ...clampPan(px - (px - view.x) * k, py - (py - view.y) * k, next, canvas, slide) };
}

/* ----------------------------------------------------------- live actions */

const now = () => {
  const { view, deck } = useEditor.getState();
  return { view, canvas: useCanvas.getState().size, slide: deck?.size ?? { w: 1280, h: 720 } };
};

export function fitView(): void {
  const { canvas, slide } = now();
  setView({ zoom: fitZoom(canvas, slide), x: 0, y: 0, fit: true });
}
/** Zooms about a canvas position, or the middle of the canvas. */
export function zoomTo(zoom: number, at?: Pt): void {
  const { view, canvas, slide } = now();
  setView(zoomedView(view, zoom, at ?? { x: canvas.w / 2, y: canvas.h / 2 }, canvas, slide));
}
export function zoomStep(dir: 1 | -1): void {
  const { zoom } = useEditor.getState().view;
  const next = dir > 0 ? ZOOM_STEPS.find(z => z > zoom * 1.01) : [...ZOOM_STEPS].reverse().find(z => z < zoom * 0.99);
  if (next) zoomTo(next);
}
export function panBy(dx: number, dy: number): void {
  const { view, canvas, slide } = now(), to = clampPan(view.x + dx, view.y + dy, view.zoom, canvas, slide);
  if (to.x !== view.x || to.y !== view.y) setView({ ...to, fit: false });
}
/** Shows an area of the slide as large as fits, up to `max` zoom. */
export function showRect(rect: Rect, max = 2): void {
  const { canvas, slide } = now(), cover = canvas.cover ?? 0;
  const zoom = clamp(Math.min((canvas.w - cover - 32) / Math.max(1, rect.w), (canvas.h - 32) / Math.max(1, rect.h)), fitZoom(canvas, slide), max);
  const cx = rect.x + rect.w / 2 - slide.w / 2, cy = rect.y + rect.h / 2 - slide.h / 2;
  setView({ zoom, fit: false, ...clampPan(-cx * zoom - cover / 2, -cy * zoom, zoom, canvas, slide) });
}

/** Moves closer to an area for a while. Returns the way back, which does nothing once someone has moved the view since. */
export function closeUp(rect: Rect, max: number): () => void {
  const { view } = useEditor.getState();
  showRect(rect, max);
  const mine = useEditor.getState().view;
  return () => { if (useEditor.getState().view === mine) setView(view); };
}
