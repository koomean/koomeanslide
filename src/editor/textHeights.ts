import type { Draft } from 'immer';
import type { Deck, Slide, SlideElement } from '../model/types';
import { elementMatrix, apply, findElement } from '../model/transform';
import { textHeight } from '../render/text/layout';

/** Changes the height and moves the box so its top edge stays where it was, also when the box is rotated. */
export function setHeightKeepingTop(el: Draft<SlideElement> | SlideElement, h: number): void {
  const before = apply(elementMatrix(el), { x: el.w / 2, y: 0 });
  el.h = h;
  const after = apply(elementMatrix(el), { x: el.w / 2, y: 0 });
  el.x += before.x - after.x;
  el.y += before.y - after.y;
}

function grows(el: SlideElement): el is Extract<SlideElement, { type: 'text' }> {
  return el.type === 'text' && el.text.fit === 'height' && !el.text.curve;
}

/** After an edit, boxes that follow their text get the right height. Only elements that changed are measured. */
export function fixTextHeights(before: Deck, after: Deck, draft: Draft<Deck>): void {
  const themeChanged = before.theme !== after.theme;
  after.slides.forEach((slide, i) => {
    const old = before.slides[i]?.id === slide.id ? before.slides[i] : before.slides.find(s => s.id === slide.id);
    if (old?.elements === slide.elements && !themeChanged) return;
    const known = new Map<string, SlideElement>();
    if (old && !themeChanged) index(old.elements, known);
    visit(slide.elements, known, el => {
      const h = textHeight(el.text, el.w, after.theme);
      if (Math.abs(h - el.h) < 0.5) return;
      const target = findElement(draft.slides[i] as Slide, el.id);
      if (target) setHeightKeepingTop(target.el, h);
    });
  });
}

function index(list: SlideElement[], into: Map<string, SlideElement>): void {
  for (const el of list) { into.set(el.id, el); if (el.type === 'group') index(el.children, into); }
}
function visit(list: SlideElement[], known: Map<string, SlideElement>, measure: (el: Extract<SlideElement, { type: 'text' }>) => void): void {
  for (const el of list) {
    if (known.get(el.id) === el) continue;
    if (el.type === 'group') visit(el.children, known, measure);
    else if (grows(el)) measure(el);
  }
}
