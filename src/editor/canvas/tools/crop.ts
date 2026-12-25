/** Cropping: the frame and the whole picture are kept apart until the crop is applied. Both are in the element's box as it was. */
import { create } from 'zustand';
import type { ImageElement, Pt, Rect, Slide } from '../../../model/types';
import { apply, elementMatrix, invert } from '../../../model/transform';
import { mutate, setTool, useEditor } from '../../store';
import { boxOf, pin, type Grip, isCorner } from '../boxMath';
import { matrixOf } from '../gestures/move';
import { startSession } from '../gestures/session';
import { claimPinch } from '../gestures/viewDrag';
import { toSlide } from '../onScreen';
import { deltaIn, elementAt, locate, refitAncestors, type Located } from '../tree';

export interface CropDraft { frame: Rect; picture: Rect }
export interface CropState { at: (Located & { el: ImageElement }) | null; slideId: string; draft: CropDraft }
const NONE: CropState = { at: null, slideId: '', draft: { frame: { x: 0, y: 0, w: 1, h: 1 }, picture: { x: 0, y: 0, w: 1, h: 1 } } };
export const useCrop = create<CropState>(() => NONE);

const MIN = 8;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, v));

export function draftOf(el: Pick<ImageElement, 'w' | 'h' | 'crop'>): CropDraft {
  const { crop, w, h } = el, pw = w / Math.max(1e-3, crop.w), ph = h / Math.max(1e-3, crop.h);
  return { frame: { x: 0, y: 0, w, h }, picture: { x: -crop.x * pw, y: -crop.y * ph, w: pw, h: ph } };
}
export function cropOf({ frame: f, picture: p }: CropDraft): Rect {
  const w = clamp(f.w / p.w, 1e-3, 1), h = clamp(f.h / p.h, 1e-3, 1);
  return { x: clamp((f.x - p.x) / p.w, 0, 1 - w), y: clamp((f.y - p.y) / p.h, 0, 1 - h), w, h };
}

/** Moves the picture under the frame, which it always covers. */
export function panPicture({ frame: f, picture: p }: CropDraft, d: Pt): CropDraft {
  return { frame: f, picture: { ...p, x: clamp(p.x + d.x, f.x + f.w - p.w, f.x), y: clamp(p.y + d.y, f.y + f.h - p.h, f.y) } };
}

/** 1 means the picture just covers the frame. */
export const zoomOf = ({ frame: f, picture: p }: CropDraft): number => Math.min(p.w / f.w, p.h / f.h);
export const MAX_CROP_ZOOM = 8;
export function zoomPicture(draft: CropDraft, zoom: number, about?: Pt): CropDraft {
  const { frame: f, picture: p } = draft, k = clamp(zoom, 1, MAX_CROP_ZOOM) / zoomOf(draft), c = about ?? { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  return panPicture({ frame: f, picture: { x: c.x - (c.x - p.x) * k, y: c.y - (c.y - p.y) * k, w: p.w * k, h: p.h * k } }, { x: 0, y: 0 });
}

/** Drags a side or corner of the frame inside the picture. Shift keeps the frame's proportions, Alt grows both sides. */
export function resizeFrame({ frame: f, picture: p }: CropDraft, grip: Grip, to: Pt, keys: { shift: boolean; alt: boolean }): CropDraft {
  let x0 = f.x, y0 = f.y, x1 = f.x + f.w, y1 = f.y + f.h;
  if (grip.hx === 0) x0 = clamp(to.x, p.x, x1 - MIN); else if (grip.hx === 1) x1 = clamp(to.x, x0 + MIN, p.x + p.w);
  if (grip.hy === 0) y0 = clamp(to.y, p.y, y1 - MIN); else if (grip.hy === 1) y1 = clamp(to.y, y0 + MIN, p.y + p.h);
  if (keys.alt) {
    if (grip.hx === 0) x1 = clamp(f.x + f.w + f.x - x0, x0 + MIN, p.x + p.w); else if (grip.hx === 1) x0 = clamp(f.x - (x1 - f.x - f.w), p.x, x1 - MIN);
    if (grip.hy === 0) y1 = clamp(f.y + f.h + f.y - y0, y0 + MIN, p.y + p.h); else if (grip.hy === 1) y0 = clamp(f.y - (y1 - f.y - f.h), p.y, y1 - MIN);
  }
  if (keys.shift && isCorner(grip)) {
    // The smaller of the two sizes stays inside the picture on both axes.
    const k = Math.min((x1 - x0) / f.w, (y1 - y0) / f.h), w = f.w * k, h = f.h * k;
    if (keys.alt) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - w / 2; x1 = cx + w / 2; y0 = cy - h / 2; y1 = cy + h / 2; }
    else { if (grip.hx === 0) x0 = x1 - w; else x1 = x0 + w; if (grip.hy === 0) y0 = y1 - h; else y1 = y0 + h; }
  }
  return { frame: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, picture: p };
}

/* ------------------------------------------------------------- open, close */

export function openCrop(id: string): boolean {
  const { deck, slideId } = useEditor.getState(), slide = deck?.slides.find(s => s.id === slideId), at = slide ? locate(slide, id) : null;
  if (at?.el.type !== 'image') return false;
  useCrop.setState({ at: at as Located & { el: ImageElement }, slideId, draft: draftOf(at.el) });
  let start: CropDraft | null = null;
  claimPinch({
    start() { start = useCrop.getState().draft; },
    change(scale, move, about) {
      const { at: now } = useCrop.getState();
      if (!start || !now) return;
      const m = matrixOf(now), { zoom } = useEditor.getState().view, d = deltaIn(m, { x: move.x / zoom, y: move.y / zoom });
      useCrop.setState({ draft: panPicture(zoomPicture(start, zoomOf(start) * scale, apply(invert(m), toSlide(about))), d) });
    },
  });
  return true;
}

/** The picture with the crop of the draft, in its place on the slide. */
export function croppedElement(el: ImageElement, draft: CropDraft): ImageElement {
  const { frame: f } = draft;
  return { ...el, ...pin({ ...boxOf(el), w: f.w, h: f.h }, 0, 0, apply(elementMatrix(el), { x: f.x, y: f.y })), crop: cropOf(draft) };
}

/** Leaves the crop. The change is one undo step, and none when nothing moved. */
export function closeCrop(keep: boolean): void {
  const { at, draft, slideId } = useCrop.getState();
  claimPinch(null);
  useCrop.setState(NONE);
  if (!at || !keep || !changed(at.el, draft)) return;
  const { deck } = useEditor.getState(), index = deck?.slides.findIndex(s => s.id === slideId) ?? -1, now = deck && index >= 0 ? locate(deck.slides[index], at.id) : null;
  // Undo or another change may have replaced the picture meanwhile; then the draft is about something that is gone.
  if (now?.el !== at.el) return;
  const next = croppedElement(at.el, draft);
  mutate(d => {
    const slide = d.slides[index] as Slide;
    Object.assign(elementAt(slide, at.path), boxOf(next), { crop: next.crop });
    refitAncestors(slide, at.path);
  });
}

function changed(el: ImageElement, draft: CropDraft): boolean {
  const c = cropOf(draft), { frame: f } = draft, far = (a: number, b: number, by: number) => Math.abs(a - b) > by;
  return far(f.x, 0, 0.01) || far(f.y, 0, 0.01) || far(f.w, el.w, 0.01) || far(f.h, el.h, 0.01) || (['x', 'y', 'w', 'h'] as const).some(k => far(c[k], el.crop[k], 1e-5));
}

export function cancelCrop(): void { closeCrop(false); setTool({ id: 'select' }); }
export function applyCrop(): void { setTool({ id: 'select' }); }

/** Shows the whole picture again, at the scale it has now. */
export function resetCrop(): void {
  const { at, draft } = useCrop.getState();
  if (at) useCrop.setState({ draft: { frame: { ...draft.picture }, picture: draft.picture } });
}

/* ------------------------------------------------------------------ drags */

export function pressPicture(e: PointerEvent, outside: boolean): void {
  const { at, draft } = useCrop.getState(), from = toSlide(e);
  if (!at) return;
  const m = matrixOf(at);
  startSession({
    busy: 'adjust', cursor: 'grabbing', slack: 3,
    move(s) { const p = toSlide(s); useCrop.setState({ draft: panPicture(draft, deltaIn(m, { x: p.x - from.x, y: p.y - from.y })) }); },
    end(_s, moved) { if (!moved && outside) applyCrop(); },
    cancel() { useCrop.setState({ draft }); },
  }, e);
}

export function pressFrame(e: PointerEvent, grip: Grip, cursor: string): void {
  const { at, draft } = useCrop.getState();
  if (!at) return;
  const inv = invert(matrixOf(at)), { frame: f } = draft, press = apply(inv, toSlide(e));
  const offset = { x: f.x + grip.hx * f.w - press.x, y: f.y + grip.hy * f.h - press.y };
  startSession({
    busy: 'adjust', cursor,
    move(s) { const p = apply(inv, toSlide(s)); useCrop.setState({ draft: resizeFrame(draft, grip, { x: p.x + offset.x, y: p.y + offset.y }, s) }); },
    end() { /* the draft stays until the crop is applied */ },
    cancel() { useCrop.setState({ draft }); },
  }, e);
}
