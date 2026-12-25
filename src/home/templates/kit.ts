import { createEffect } from '../../engine/presets';
import { normalizePath } from '../../geometry/edit';
import {
  makeAnimation, makeDeck, makeGroup, makeLine, makeSlide, makeStroke, makeText, makeTextElement, NONE, NO_TRANSITION, presetShape, makeShape, solid,
  type Over,
} from '../../model/factory';
import { elementBounds, unionRects } from '../../model/transform';
import type {
  Animation, AnimClass, AnimProp, AnimStart, Bullet, Color, Deck, Easing, GradientStop, GroupElement, LineElement, Paint, Paragraph, PathNode, Pt, Repeat,
  ShapeElement, Slide, SlideElement, Stroke, TextBody, TextEffects, TextElement, TextSplit, TextStyle, Theme, Transition,
} from '../../model/types';
import { parsePathData } from '../../render/pathdata';
import { settle, startsAt } from './steps';
import { textHeight } from '../../render/text/layout';
import { t } from '../../ui/i18n';

/* ----------------------------------------------------------------- paint */

type Stops = (Color | [at: number, color: Color])[];
const spread = (stops: Stops): GradientStop[] => stops.map((s, i) => (typeof s === 'string' ? { at: i / Math.max(1, stops.length - 1), color: s } : { at: s[0], color: s[1] }));
/** Angle 0 runs left to right, 90 top to bottom. */
export const lin = (angle: number, ...stops: Stops): Paint => ({ type: 'linear', angle, stops: spread(stops) });
export const rad = (cx: number, cy: number, r: number, ...stops: Stops): Paint => ({ type: 'radial', cx, cy, r, stops: spread(stops) });
const paint = (p: Paint | Color | undefined): Paint => (p === undefined ? NONE : typeof p === 'string' ? solid(p) : p);
export const ink = (color: Color, width: number, over: Partial<Stroke> = {}): Stroke => makeStroke(color, width, { cap: 'round', join: 'round', ...over });

/* ------------------------------------------------------------------ text */

export interface Type extends Partial<Omit<TextStyle, 'baseline'>> {
  align?: Paragraph['align'];
  /** line height */
  lh?: number;
  /** space after each paragraph */
  gap?: number;
  bullet?: Bullet;
  /** a fixed height; the text is made smaller if it does not fit */
  h?: number;
  v?: TextBody['vAlign'];
  fx?: TextEffects;
  curve?: TextBody['curve'];
  pad?: TextBody['padding'];
}

function textBody(words: string, { align, lh, gap, bullet, h, v, fx, curve, pad, ...style }: Type): TextBody {
  const para: Partial<Paragraph> = { ...(align && { align }), ...(lh && { lineHeight: lh }), ...(gap && { spaceAfter: gap }), ...(bullet && { bullet }) };
  const body = makeText(words, style, para, { padding: pad ?? [0, 0, 0, 0], effects: fx ?? {}, fit: h === undefined ? 'height' : 'shrink', ...(v && { vAlign: v }), ...(curve && { curve }) });
  // *Stars* mark words in the accent colour, so a sentence can stay one text box.
  for (const p of body.paragraphs) {
    const parts = p.runs[0].text.split('*');
    if (parts.length > 2) p.runs = parts.flatMap((text, i) => (text ? [{ text, ...(i % 2 ? { style: { color: '@accent1' } } : {}) }] : []));
  }
  return body;
}

/* ------------------------------------------------------------- animation */

export interface Play {
  /** with: together with the one before (default). after: when that one is over. An animation: together with that one. An element: when it is clicked. */
  on?: 'click' | 'with' | 'after' | Animation | SlideElement;
  delay?: number;
  /** ms after the start of the step. `delay` counts from the animation this one runs with, so delays in a loop would add up. */
  at?: number;
  ms?: number;
  ease?: Easing;
  repeat?: Repeat | number;
  auto?: boolean;
  after?: Animation['after'];
  origin?: Pt;
  split?: TextSplit;
  options?: Animation['options'];
}
export const LOOP: Repeat = { mode: 'until-slide-end' };
export const UNTIL_CLICK: Repeat = { mode: 'until-next' };
export type Key = [at: number, value: number | string, easing?: Easing];

function timing({ on = 'with', delay, ms, ease, repeat, auto, after, origin, split, options }: Play, base: Animation): Partial<Animation> {
  const start: AnimStart = typeof on === 'string' ? { on } : 'target' in on ? { on: 'with', ref: on.id } : { on: 'object', elementId: on.id };
  return {
    start, ...(delay !== undefined && { delay }), ...(ms !== undefined && { duration: ms }), ...(ease && { easing: ease }),
    ...(repeat !== undefined && { repeat: typeof repeat === 'number' ? { mode: 'count' as const, count: repeat } : repeat }),
    ...(auto && { autoReverse: true }), ...(after && { after }), ...(origin && { origin }), ...(split && { split }), ...(options && { options: { ...base.options, ...options } }),
  };
}

/* ------------------------------------------------------------------ page */

const UNNAMED = new Set(['Text', 'Shape', 'Picture', 'Line', 'Group']);

/** Collects one slide. Elements land in the order they are added, back to front. */
export class Page {
  readonly elements: SlideElement[] = [];
  readonly animations: Animation[] = [];
  private readonly theme: Theme;
  constructor(theme: Theme) { this.theme = theme; }

  /** `key` ties an element to the one with the same key on the slide before, for morph. */
  add<T extends SlideElement>(el: T, key?: string): T {
    // The names every new element gets would make morph take strangers for the same thing.
    if (UNNAMED.has(el.name)) el.name = '';
    if (key) el.morphKey = key;
    this.elements.push(el);
    return el;
  }
  text(words: string, x: number, y: number, w: number, type: Type, key?: string, over: Over<TextElement> = {}): TextElement {
    const text = textBody(words, type);
    return this.add(makeTextElement(text, x, y, w, type.h ?? textHeight(text, w, this.theme), over), key);
  }
  shape(preset: string, x: number, y: number, w: number, h: number, fill?: Paint | Color, over: Over<ShapeElement> = {}, adj: Record<string, number> = {}, key?: string): ShapeElement {
    return this.add(presetShape(preset, x, y, w, h, { fill: paint(fill), ...over }, adj), key);
  }
  rect(x: number, y: number, w: number, h: number, fill?: Paint | Color, over: Over<ShapeElement> = {}, key?: string): ShapeElement { return this.shape('rect', x, y, w, h, fill, over, {}, key); }
  /** r in px. */
  round(x: number, y: number, w: number, h: number, r: number, fill?: Paint | Color, over: Over<ShapeElement> = {}, key?: string): ShapeElement {
    return this.shape('roundRect', x, y, w, h, fill, over, { r: Math.min(0.5, r / Math.min(w, h)) }, key);
  }
  /** A circle or ellipse by its centre. */
  dot(cx: number, cy: number, r: number, fill?: Paint | Color, over: Over<ShapeElement> = {}, key?: string, ry = r): ShapeElement {
    return this.shape('ellipse', cx - r, cy - ry, 2 * r, 2 * ry, fill, over, {}, key);
  }
  /** An outline in SVG path notation, in slide px. */
  draw(d: string, fill?: Paint | Color, over: Over<ShapeElement> = {}, key?: string): ShapeElement { return this.add(drawn(d, fill, over), key); }
  line(ax: number, ay: number, bx: number, by: number, stroke: Stroke, over: Over<LineElement> = {}, key?: string): LineElement {
    return this.add(makeLine({ x: ax, y: ay }, { x: bx, y: by }, { stroke, ...over }), key);
  }
  /** An invisible area that starts animations when it is clicked: { on: area }. */
  button(x: number, y: number, w: number, h: number, alt: string): ShapeElement { return this.rect(x, y, w, h, '#ffffff00', { alt }); }
  /** Makes one element out of some that were added to a scratch page. */
  group(build: (page: Page) => void, key?: string, over: Over<GroupElement> = {}): GroupElement {
    const inner = new Page(this.theme);
    build(inner);
    this.animations.push(...inner.animations);
    return this.add(grouped(inner.elements, over), key);
  }

  fx(el: SlideElement, cls: AnimClass, effect: string, play: Play = {}): Animation {
    const base = createEffect(cls, effect, el.id), made = { ...base, ...timing(play, base) };
    return this.play(made, play);
  }
  enter(el: SlideElement, effect: string, play: Play = {}): Animation { return this.fx(el, 'entrance', effect, play); }
  stress(el: SlideElement, effect: string, play: Play = {}): Animation { return this.fx(el, 'emphasis', effect, play); }
  leave(el: SlideElement, effect: string, play: Play = {}): Animation { return this.fx(el, 'exit', effect, play); }
  /** Moves along an outline given relative to where the element rests: 'M0 0C…'. */
  move(el: SlideElement, d: string, play: Play & { orient?: boolean } = {}): Animation {
    const [sub] = parsePathData(d), base = makeAnimation(el.id, { cls: 'path', effect: 'path', duration: 1600, easing: 'sineInOut' });
    const made: Animation = { ...base, ...timing(play, base), path: { nodes: sub.nodes, closed: sub.closed, orient: !!play.orient } };
    return this.play(made, play);
  }
  keys(el: SlideElement, tracks: Partial<Record<AnimProp, Key[]>>, play: Play = {}): Animation {
    const base = makeAnimation(el.id, { cls: 'keyframes', effect: 'keyframes', duration: 1500, easing: 'linear' });
    const made: Animation = {
      ...base, ...timing(play, base),
      tracks: Object.entries(tracks).map(([prop, keys]) => ({ prop: prop as AnimProp, keys: keys.map(([at, value, easing]) => ({ at, value, ...(easing && { easing }) })) })),
    };
    return this.play(made, play);
  }
  private play(anim: Animation, { at }: Play): Animation {
    if (at !== undefined) startsAt(anim, at);
    this.animations.push(anim);
    return anim;
  }

  slide(over: { back?: Paint | Color; notes?: string; transition?: Partial<Transition>; name?: string } = {}): Slide {
    return makeSlide({
      name: over.name ?? '', background: over.back === undefined ? solid('@bg') : paint(over.back), elements: this.elements, animations: settle(this.animations),
      transition: { ...NO_TRANSITION, ...over.transition }, notes: over.notes ?? '',
    });
  }
}

export function drawn(d: string, fill?: Paint | Color, over: Over<ShapeElement> = {}): ShapeElement {
  const { geom, rect } = normalizePath(parsePathData(d));
  return makeShape(geom, rect.x, rect.y, rect.w, rect.h, { fill: paint(fill), ...over });
}

export function grouped(elements: SlideElement[], over: Over<GroupElement> = {}): GroupElement {
  const box = unionRects(elements.map(e => elementBounds(e)));
  return makeGroup(elements.map(e => ({ ...e, x: e.x - box.x, y: e.y - box.y })), box.x, box.y, box.w, box.h, over);
}

/* ---------------------------------------------------------------- helpers */

/** The same numbers every time, so a template looks the same on every build. */
export function dice(seed: number): (from?: number, to?: number) => number {
  let s = seed;
  return (from = 0, to = 1) => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return from + (to - from) * (s / 4294967296);
  };
}

/** A smooth curve through points, in SVG path notation. */
export function through(points: readonly (readonly [number, number])[], tension = 1 / 6): string {
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  return `M${points[0].join(' ')}` + points.slice(1).map((to, i) => {
    const from = points[i], a = at(i - 1), b = at(i + 2);
    return `C${from[0] + (to[0] - a[0]) * tension} ${from[1] + (to[1] - a[1]) * tension} ${to[0] - (b[0] - from[0]) * tension} ${to[1] - (b[1] - from[1]) * tension} ${to[0]} ${to[1]}`;
  }).join('');
}

export interface Look { colors: [bg: string, text: string, bg2: string, text2: string, a1: string, a2: string, a3: string, a4: string, a5: string, a6: string]; heading: string; body: string }
export function makeTheme(name: string, { colors: [bg, text, bg2, text2, accent1, accent2, accent3, accent4, accent5, accent6], heading, body }: Look): Theme {
  return { name, colors: { bg, text, bg2, text2, accent1, accent2, accent3, accent4, accent5, accent6 }, fonts: { heading, body } };
}
export const deckOf = (title: string, theme: Theme, slides: Slide[], settings: Partial<Deck['settings']> = {}): Deck => {
  const deck = makeDeck({ title, theme, slides });
  return { ...deck, settings: { ...deck.settings, ...settings } };
};
export const MORPH = (duration = 900): Partial<Transition> => ({ type: 'morph', duration, easing: 'cubicInOut' });
export { t, solid };
export type { PathNode };
