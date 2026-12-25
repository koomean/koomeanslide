/** Bringing slides from another deck into this one: templates, other files, saved work. */
import type { AssetMeta, Deck, Id, Slide, SlideElement, TextBody, Theme } from '../../model/types';
import { cloneSlide } from '../../model/factory';
import { isColor, resolveColor } from '../../model/color';
import { isPrompt } from '../../model/placeholder';
import { walk } from '../../model/transform';
import { usedAssets } from '../../model/validate';
import { scaleElement } from '../actions';

/** Fields that hold words, where "@text" is just text. */
const WORDS = new Set(['text', 'name', 'notes', 'alt', 'url', 'id', 'morphKey', 'char', 'preset', 'effect']);

/** Replaces theme references with the theme's own values, so slides look the same under another theme. Mutates. */
export function bakeTheme(slide: Slide, theme: Theme): void {
  const visit = (holder: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(holder)) {
      if (typeof value === 'string') {
        if (value === '@heading' || value === '@body') { if (key === 'font') holder[key] = theme.fonts[value === '@heading' ? 'heading' : 'body']; }
        else if (value[0] === '@' && !WORDS.has(key) && isColor(value)) holder[key] = resolveColor(theme, value);
      } else if (value && typeof value === 'object') visit(value as Record<string, unknown>);
    }
  };
  visit(slide as unknown as Record<string, unknown>);
}

/** Scales a slide evenly from one slide size to another and centres it. Mutates. */
export function fitSlide(slide: Slide, from: Deck['size'], to: Deck['size']): void {
  if (from.w === to.w && from.h === to.h) return;
  const k = Math.min(to.w / from.w, to.h / from.h), dx = (to.w - from.w * k) / 2, dy = (to.h - from.h * k) / 2;
  for (const el of slide.elements) {
    // An element that covers the whole slide is a backdrop: it keeps covering, whatever the new shape of the slide.
    if (isBackdrop(el, from)) { stretchBackdrop(el, to); continue; }
    scaleElement(el, k);
    el.x += dx; el.y += dy;
  }
  for (const a of slide.animations) if (a.path) for (const n of a.path.nodes) for (const p of [n, n.hin, n.hout]) if (p) { p.x *= k; p.y *= k; }
}
const isBackdrop = (el: SlideElement, size: Deck['size']): boolean =>
  el.type === 'shape' && !el.rotation && el.geom.kind === 'preset' && el.geom.preset === 'rect' && !el.text
  && el.x <= 1 && el.y <= 1 && el.x + el.w >= size.w - 1 && el.y + el.h >= size.h - 1;
function stretchBackdrop(el: SlideElement, to: Deck['size']): void { el.x = 0; el.y = 0; el.w = to.w; el.h = to.h; }

export interface Transfer { slides: Slide[]; assets: Record<Id, AssetMeta> }

/** Copies slides with new ids, at this deck's size, together with the pictures and fonts they need. */
export function takeSlides(source: Deck, ids: Id[], size: Deck['size'], keepLook: boolean): Transfer {
  const picked = source.slides.filter(s => ids.includes(s.id));
  const newIds = new Map<Id, Id>();
  const slides = picked.map(original => {
    const slide = cloneSlide(original, true);
    newIds.set(original.id, slide.id);
    fitSlide(slide, source.size, size);
    if (keepLook) bakeTheme(slide, source.theme);
    return slide;
  });
  for (const slide of slides) walk(slide.elements, el => {
    if (el.link?.type !== 'slide') return;
    const target = newIds.get(el.link.slideId);
    if (target) el.link = { type: 'slide', slideId: target }; else delete el.link;
  });
  const assets: Transfer['assets'] = {}, fonts = fontsIn(slides);
  for (const id of usedAssets({ ...source, slides })) if (source.assets[id]) assets[id] = source.assets[id];
  for (const meta of Object.values(source.assets)) if (meta.kind === 'font' && meta.family && fonts.has(meta.family)) assets[meta.id] = meta;
  return { slides, assets };
}

function fontsIn(slides: Slide[]): Set<string> {
  const out = new Set<string>();
  const body = (t: TextBody | undefined) => { if (t) { out.add(t.style.font); for (const p of t.paragraphs) for (const r of p.runs) if (r.style?.font) out.add(r.style.font); } };
  for (const s of slides) walk(s.elements, el => { if (el.type === 'text' || el.type === 'shape') body(el.text); });
  return out;
}

/** What a slide is about, for lists where there is no room for a picture. */
export function slideLabel(slide: Slide): string {
  if (slide.name) return slide.name;
  let best = '', size = 0;
  walk(slide.elements, el => {
    const text = (el.type === 'text' || el.type === 'shape') && !isPrompt(el) ? el.text : undefined;
    const words = text?.paragraphs.map(p => p.runs.map(r => r.text).join('')).join(' ').replace(/\s+/g, ' ').trim();
    if (text && words && text.style.size > size) { best = words; size = text.style.size; }
  });
  return best;
}
