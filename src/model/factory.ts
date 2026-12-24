import type {
  Animation, Deck, DeckSettings, ElementBase, Geometry, GroupElement, Id, ImageElement, ImageFilters, LineElement, Paint,
  Paragraph, Pt, ShapeElement, Slide, SlideElement, Stroke, TextBody, TextElement, TextStyle, Theme, Transition,
} from './types';

export const SLIDE_W = 1280;
export const SLIDE_H = 720;

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function uid(length = 10): Id {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

export const pxToPt = (px: number): number => Math.round(px * 7.5) / 10;
export const ptToPx = (pt: number): number => pt / 0.75;

export const NONE: Paint = { type: 'none' };
export const solid = (color: string): Paint => ({ type: 'solid', color });

export const DEFAULT_THEME: Theme = {
  name: 'Koo Mean',
  colors: {
    bg: '#ffffff', text: '#16233a', bg2: '#eef1f5', text2: '#5a6a82',
    accent1: '#245beb', accent2: '#1a8f6a', accent3: '#f2a900', accent4: '#d0453c', accent5: '#7a4fd6', accent6: '#12a5c4',
  },
  fonts: { heading: 'IBM Plex Sans Thai', body: 'IBM Plex Sans Thai' },
};

export const defaultTextStyle = (over: Partial<TextStyle> = {}): TextStyle => ({
  font: '@body', size: 32, weight: 400, italic: false, underline: false, strike: false,
  color: '@text', letterSpacing: 0, baseline: 'normal', ...over,
});

export const makeParagraph = (text = '', over: Partial<Paragraph> = {}): Paragraph => ({
  runs: [{ text }], align: 'left', lineHeight: 1.35, spaceBefore: 0, spaceAfter: 0, level: 0, bullet: { type: 'none' }, ...over,
});

/** Builds a text body from plain text; each '\n' starts a paragraph. */
export function makeText(text = '', style: Partial<TextStyle> = {}, para: Partial<Paragraph> = {}, over: Partial<TextBody> = {}): TextBody {
  return {
    paragraphs: text.split('\n').map(line => makeParagraph(line, para)),
    style: defaultTextStyle(style), vAlign: 'top', padding: [4, 8, 4, 8], wrap: true, fit: 'height', effects: {}, ...over,
  };
}

export const makeStroke = (color = '@text', width = 2, over: Partial<Stroke> = {}): Stroke => ({
  paint: solid(color), width, dash: 'solid', cap: 'butt', join: 'miter', ...over,
});

export const RECT: Geometry = { kind: 'preset', preset: 'rect', adj: {} };

export const defaultFilters = (): ImageFilters => ({ brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, grayscale: 0, sepia: 0 });

function base(name: string, x: number, y: number, w: number, h: number): ElementBase {
  const id = uid();
  return {
    id, name, x, y, w, h, rotation: 0, skewX: 0, skewY: 0, flipX: false, flipY: false,
    opacity: 1, locked: false, hidden: false, morphKey: id,
  };
}

export type Over<T> = Partial<Omit<T, 'type'>>;

export const makeTextElement = (text: TextBody, x: number, y: number, w: number, h: number, over: Over<TextElement> = {}): TextElement =>
  ({ ...base('Text', x, y, w, h), type: 'text', text, fill: NONE, ...over });

export const makeShape = (geom: Geometry, x: number, y: number, w: number, h: number, over: Over<ShapeElement> = {}): ShapeElement =>
  ({ ...base('Shape', x, y, w, h), type: 'shape', geom, fill: solid('@accent1'), ...over });

export const presetShape = (preset: string, x: number, y: number, w: number, h: number, over: Over<ShapeElement> = {}, adj: Record<string, number> = {}): ShapeElement =>
  makeShape({ kind: 'preset', preset, adj }, x, y, w, h, over);

export const makeImage = (assetId: Id, x: number, y: number, w: number, h: number, over: Over<ImageElement> = {}): ImageElement =>
  ({ ...base('Picture', x, y, w, h), type: 'image', assetId, crop: { x: 0, y: 0, w: 1, h: 1 }, mask: RECT, filters: defaultFilters(), ...over });

/** a and b are slide points. */
export function makeLine(a: Pt, b: Pt, over: Over<LineElement> = {}): LineElement {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  const la = { x: a.x - x, y: a.y - y }, lb = { x: b.x - x, y: b.y - y };
  return {
    ...base('Line', x, y, Math.abs(a.x - b.x), Math.abs(a.y - b.y)), type: 'line', kind: 'straight', a: la, b: lb,
    stroke: makeStroke('@text', 4, { cap: 'round', join: 'round' }), startHead: 'none', endHead: 'none', ...over,
  };
}

export const makeGroup = (children: SlideElement[], x: number, y: number, w: number, h: number, over: Over<GroupElement> = {}): GroupElement =>
  ({ ...base('Group', x, y, w, h), type: 'group', children, ...over });

export const NO_TRANSITION: Transition = { type: 'none', duration: 600, direction: 'left', easing: 'easeInOut', autoAdvance: null };

export const makeSlide = (over: Partial<Slide> = {}): Slide => ({
  id: uid(), name: '', background: solid('@bg'), elements: [], animations: [], transition: { ...NO_TRANSITION }, notes: '', hidden: false, ...over,
});

export const makeAnimation = (target: Id, over: Partial<Animation> = {}): Animation => ({
  id: uid(), target, cls: 'entrance', effect: 'fade', options: {}, start: { on: 'click' }, delay: 0, duration: 500,
  easing: 'easeOut', repeat: { mode: 'count', count: 1 }, autoReverse: false, after: 'hold', ...over,
});

export const defaultSettings = (): DeckSettings => ({ loop: false, overlapClicks: false, showSlideNumbers: false, guides: [], grid: 0 });

export function makeDeck(over: Partial<Deck> = {}): Deck {
  const now = Date.now();
  return {
    format: 'kslide', version: 1, id: uid(16), title: '', createdAt: now, updatedAt: now, size: { w: SLIDE_W, h: SLIDE_H },
    theme: structuredClone(DEFAULT_THEME), slides: [makeSlide()], assets: {}, settings: defaultSettings(), ...over,
  };
}

/**
 * Deep copy with new ids, including group children. Returns the old-to-new id map so animations can follow.
 * keepMorph keeps morphKey, so a copy on the next slide is matched by the morph transition.
 */
export function cloneElements(elements: SlideElement[], keepMorph: boolean): { elements: SlideElement[]; ids: Map<Id, Id> } {
  const ids = new Map<Id, Id>();
  const renew = (el: SlideElement) => {
    const next = uid();
    ids.set(el.id, next);
    el.id = next;
    if (!keepMorph) el.morphKey = next;
    if (el.type === 'group') el.children.forEach(renew);
  };
  const copy = structuredClone(elements);
  copy.forEach(renew);
  return { elements: copy, ids };
}

/** Copies animations onto cloned elements. Animations whose target was not copied are dropped. */
export function cloneAnimations(animations: Animation[], ids: Map<Id, Id>): Animation[] {
  const kept = animations.filter(a => ids.has(a.target));
  const animIds = new Map(kept.map(a => [a.id, uid()]));
  return structuredClone(kept).map(a => {
    a.id = animIds.get(a.id)!;
    a.target = ids.get(a.target)!;
    if ((a.start.on === 'with' || a.start.on === 'after') && a.start.ref) {
      const ref = animIds.get(a.start.ref);
      a.start = ref ? { on: a.start.on, ref } : { on: a.start.on };
    }
    if (a.start.on === 'object') a.start = { on: 'object', elementId: ids.get(a.start.elementId) ?? a.start.elementId };
    return a;
  });
}

export function cloneSlide(slide: Slide, keepMorph = true): Slide {
  const copy = structuredClone(slide);
  const { elements, ids } = cloneElements(copy.elements, keepMorph);
  return { ...copy, id: uid(), elements, animations: cloneAnimations(copy.animations, ids) };
}
