/** Resizing by the eight handles. What a handle does to text depends on how the text fits its box; see textMode. */
import type { Deck, Pt, Rect, Slide, SlideElement, TextBody, TextElement, Theme } from '../../../model/types';
import { apply, elementMatrix, invert, resizeElement, unionRects, elementBounds, type Box, type Mat } from '../../../model/transform';
import { pxToPt } from '../../../model/factory';
import { textHeight } from '../../../render/text/layout';
import { beginGesture, cancelGesture, currentSlide, endGesture, updateGesture, useEditor } from '../../store';
import { boxOf, isCorner, pin, resizeBox, scaleTextIn, skewBox, transformElement, type Grip } from '../boxMath';
import { showDrag } from '../canvasStore';
import { snapEdge, tidy, type Guide, type Targets } from '../snap';
import { toSlide } from '../onScreen';
import { toStretched } from '../text/stretch';
import { deltaIn, elementAt, refitAncestors, slideIndex, type Located } from '../tree';
import { matrixOf, movable, SNAP_PX, targetsFor } from './move';
import type { Sample, Session } from './session';

const hasText = (body: TextBody | undefined): boolean => !!body?.paragraphs.some(p => p.runs.some(r => r.text));
const anyInside = (el: SlideElement, test: (e: SlideElement) => boolean): boolean => (el.type === 'group' ? el.children.some(c => anyInside(c, test)) : test(el));

/** Mirrored letters are never wanted from a drag, so boxes with text stop at their smallest size instead. */
export const canFlip = (el: SlideElement): boolean =>
  !anyInside(el, e => (e.type === 'text' && e.text.fit !== 'stretch') || (e.type === 'shape' && hasText(e.text)));
/** Pictures, and groups or selections that hold pictures or text, keep their proportions at the corners. Shift inverts this. */
const keepsRatio = (el: SlideElement): boolean => el.type === 'image' || (el.type === 'group' && anyInside(el, e => e.type === 'image' || e.type === 'text'));

/**
 * wrap: the side handles of a box that follows its text change the width, and lines break anew.
 * tall: its top and bottom handles change the height, which stays until the text needs more. The letters keep their size.
 * scale: its corners make the text itself larger or smaller, evenly.
 * stretch: the letters deform with the box, with Ctrl or Cmd on any handle, or Shift on a corner.
 * box: everything else simply takes the new size.
 */
export type TextMode = 'wrap' | 'tall' | 'scale' | 'stretch' | 'box';
export function textMode(el: SlideElement, grip: Grip, keys: Pick<Sample, 'mod' | 'shift'>): TextMode {
  if (el.type !== 'text' || el.text.fit === 'stretch') return 'box';
  if (keys.mod) return 'stretch';
  if (isCorner(grip) && (el.text.fit === 'height' || (el.text.curve && el.text.fit === 'none'))) return keys.shift ? 'stretch' : 'scale';
  if (el.text.fit !== 'height' || el.text.curve) return 'box';
  return grip.hy === 0.5 ? 'wrap' : 'tall';
}
const canSkew = (el: SlideElement): boolean => el.type === 'shape' || el.type === 'image' || (el.type === 'text' && el.text.fit === 'stretch');

const place = (el: SlideElement, box: Box): void => { resizeElement(el, box.w, box.h); Object.assign(el, box, { w: el.w, h: el.h }); };

/** The element after a handle of `el` went to `to`, in the element's space at the start. */
export function resizedElement(el: SlideElement, grip: Grip, to: Pt, keys: Pick<Sample, 'mod' | 'shift' | 'alt'>, theme: Theme, lead?: 'x' | 'y'): SlideElement {
  const mode = textMode(el, grip, keys), next = structuredClone(el);
  if (mode === 'wrap' || mode === 'scale') {
    const text = next as TextElement, { size } = text.text.style, [, pr, , pl] = text.text.padding;
    const box = resizeBox(el, grip, to, { ratio: mode === 'scale', centre: keys.alt, minW: mode === 'wrap' ? pl + pr + size * 0.7 : (el.w * 4) / size, minH: 1, lead });
    if (mode === 'wrap') text.text.wrap = true;
    else {
      scaleTextIn(text, box.w / el.w);
      if (text.text.minHeight) text.text.minHeight *= box.w / el.w;
    }
    const w = box.w, h = text.text.curve ? (el.h * w) / el.w : textHeight(text.text, w, theme);
    const ax = keys.alt || grip.hx === 0.5 ? 0.5 : 1 - grip.hx, ay = mode === 'wrap' ? 0 : keys.alt ? 0.5 : 1 - grip.hy;
    Object.assign(text, pin({ ...boxOf(el), w, h }, ax, ay, apply(elementMatrix(el), { x: ax * el.w, y: ay * el.h })));
    return text;
  }
  if (mode === 'tall') {
    const { text } = next as TextElement, needs = textHeight({ ...text, minHeight: undefined }, el.w, theme), box = resizeBox(el, grip, to, { centre: keys.alt, minH: needs, lead });
    if (box.h - needs > 0.5) text.minHeight = box.h; else delete text.minHeight;
    return Object.assign(next, box);
  }
  const ratio = isCorner(grip) && mode !== 'stretch' && keepsRatio(el) !== keys.shift;
  const box = resizeBox(el, grip, to, { ratio, centre: keys.alt, flip: canFlip(el), minW: 2, minH: 2, lead });
  if (el.type === 'group' && ratio && el.w) scaleTextIn(next, box.w / el.w);
  place(next, box);
  return next;
}

/** Slide axis along which a side handle moves, when the box is upright. Null when it is turned or skewed. */
function upright(m: Mat): { x: 'x' | 'y'; y: 'x' | 'y' } | null {
  const [a, b, c, d] = m.map(Math.abs), flat = 1e-4;
  if (b < flat && c < flat) return { x: 'x', y: 'y' };
  return a < flat && d < flat ? { x: 'y', y: 'x' } : null;
}

function snapHandle(p: Pt, grip: Grip, m: Mat, targets: Targets, limit: number, ratio: boolean): { p: Pt; guides: Guide[]; lead?: 'x' | 'y' } {
  const axes = upright(m);
  if (!axes) return { p, guides: [] };
  const uses = { x: false, y: false };
  if (grip.hx !== 0.5) uses[axes.x] = true;
  if (grip.hy !== 0.5) uses[axes.y] = true;
  const sx = uses.x ? snapEdge(p.x, 'x', targets, limit, [p.y, p.y]) : null, sy = uses.y ? snapEdge(p.y, 'y', targets, limit, [p.x, p.x]) : null;
  const dx = sx ? Math.abs(sx.at - p.x) : 0, dy = sy ? Math.abs(sy.at - p.y) : 0;
  if (ratio && isCorner(grip)) {
    // In proportion only one side can land on a guide: the one that is nearer.
    const onX = !!sx?.guide && (!sy?.guide || dx <= dy), pick = onX ? sx : sy?.guide ? sy : null;
    if (!pick) return { p, guides: [] };
    const axis = onX ? 'x' : 'y';
    return { p: { ...p, [axis]: pick.at }, guides: [pick.guide!], lead: axes.x === axis ? 'x' : 'y' };
  }
  const { zoom } = useEditor.getState().view, at = (s: typeof sx, v: number) => (!s ? v : s.guide || s.at !== v ? s.at : tidy(v, zoom));
  return { p: { x: at(sx, p.x), y: at(sy, p.y) }, guides: [sx?.guide, sy?.guide].filter((g): g is Guide => !!g) };
}

const sizeText = (el: { w: number; h: number }) => `${Math.round(el.w)} × ${Math.round(el.h)}`;

export function resizeSession(grip: Grip, from: Pt, cursor: string): Session {
  let items: Located[] = [], targets: Targets, index = -1, stretched: Located | null = null;
  let frame: Box, offset: Pt;
  const theme = () => useEditor.getState().deck!.theme;
  const gripAt = (m: Mat, box: { w: number; h: number }) => apply(m, { x: grip.hx * box.w, y: grip.hy * box.h });

  const single = (s: Sample, pointer: Pt) => {
    const at = items[0], { zoom } = useEditor.getState().view;
    if (s.mod && !isCorner(grip) && canSkew(at.el)) {
      const box = skewBox(at.el, grip, deltaIn(at.parent, { x: pointer.x - from.x, y: pointer.y - from.y }), s.shift);
      write(slide => place(elementAt(slide, at.path), box));
      showDrag({ busy: 'skew', guides: [], readout: { text: `${Math.round(grip.hx === 0.5 ? box.skewX : box.skewY)}°`, x: s.clientX, y: s.clientY } });
      return;
    }
    const mode = textMode(at.el, grip, s);
    if (mode === 'stretch') stretched ??= { ...at, el: toStretched(at.el as TextElement, theme()) };
    const base = mode === 'stretch' ? stretched! : at, m = matrixOf(base);
    const off = mode === 'stretch' ? minus(gripAt(m, base.el), from) : offset, wanted = { x: pointer.x + off.x, y: pointer.y + off.y };
    const even = mode === 'scale' || (isCorner(grip) && mode === 'box' && keepsRatio(base.el) !== s.shift);
    const snap = s.mod || mode === 'scale' ? { p: wanted, guides: [] as Guide[], lead: undefined } : snapHandle(wanted, grip, m, targets, SNAP_PX / zoom, even);
    const next = resizedElement(base.el, grip, apply(invert(m), snap.p), mode === 'stretch' ? { ...s, mod: false, shift: false } : s, theme(), snap.lead);
    write(slide => { Object.assign(elementAt(slide, at.path), next); });
    const text = mode === 'scale' && next.type === 'text' ? `${pxToPt(next.text.style.size)} pt` : sizeText(next);
    showDrag({ busy: 'resize', guides: snap.guides, readout: { text, x: s.clientX, y: s.clientY } });
  };

  const several = (s: Sample, pointer: Pt) => {
    const { parent } = items[0], wanted = { x: pointer.x + offset.x, y: pointer.y + offset.y }, { zoom } = useEditor.getState().view;
    const even = isCorner(grip) && items.some(i => keepsRatio(i.el) || i.el.type === 'text') !== s.shift;
    const snap = s.mod ? { p: wanted, guides: [] as Guide[], lead: undefined } : snapHandle(wanted, grip, parent, targets, SNAP_PX / zoom, even);
    const to = apply(invert(parent), snap.p), box = resizeBox(frame, grip, { x: to.x - frame.x, y: to.y - frame.y },
      { ratio: even, centre: s.alt, flip: items.every(i => canFlip(i.el)), minW: 2, minH: 2, lead: snap.lead });
    const m = boxToBox(frame, box);
    write(slide => {
      for (const it of items) {
        const el = elementAt(slide, it.path);
        if (even) scaleTextIn(el, box.w / Math.max(1e-6, frame.w));
        transformElement(el, m);
      }
    });
    showDrag({ busy: 'resize', guides: snap.guides, readout: { text: sizeText(box), x: s.clientX, y: s.clientY } });
  };

  const write = (recipe: (slide: Slide) => void) => updateGesture((deck) => {
    const slide = (deck as Deck).slides[index];
    recipe(slide);
    refitAncestors(slide, items[0].path);
  });

  return {
    slack: 2, busy: 'resize', cursor,
    start() {
      const slide = currentSlide();
      items = slide ? movable(slide, useEditor.getState().selection) : [];
      if (!slide || !items.length) return;
      index = slideIndex();
      targets = targetsFor(slide, items);
      if (items.length > 1) {
        const r = unionRects(items.map(i => elementBounds(i.el)));
        frame = { ...r, rotation: 0, skewX: 0, skewY: 0, flipX: false, flipY: false };
        offset = minus(apply(items[0].parent, { x: r.x + grip.hx * r.w, y: r.y + grip.hy * r.h }), from);
      } else offset = minus(gripAt(matrixOf(items[0]), items[0].el), from);
      beginGesture();
    },
    move(s) {
      if (!items.length) return;
      if (items.length > 1) several(s, toSlide(s)); else single(s, toSlide(s));
    },
    end(_s, moved) { if (moved) endGesture(); },
    cancel: cancelGesture,
  };
}

const minus = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });

/** Matrix that carries the old frame onto the new one, mirrored where the new one is. */
export function boxToBox(from: Rect, to: Box): Mat {
  const kx = to.w / Math.max(1e-6, from.w), ky = to.h / Math.max(1e-6, from.h);
  return [
    to.flipX ? -kx : kx, 0, 0, to.flipY ? -ky : ky,
    to.flipX ? to.x + to.w + from.x * kx : to.x - from.x * kx, to.flipY ? to.y + to.h + from.y * ky : to.y - from.y * ky,
  ];
}
