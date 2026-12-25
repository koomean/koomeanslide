import { isColor, THEME_COLOR_KEYS } from './color';
import { defaultFilters, defaultSettings, defaultTextStyle, DEFAULT_THEME, makeSlide, makeText, NONE, RECT, SLIDE_H, SLIDE_W, solid, uid } from './factory';
import type {
  Animation, AnimClass, AnimProp, AnimStart, ArrowHead, AssetMeta, Bullet, Color, DashStyle, Deck, DeckSettings, Easing, EasingName, ElementBase,
  Geometry, Glass, GradientStop, Id, ImageFilters, Keyframe, MotionPath, Paint, Paragraph, PathNode, Pt, Rect, Repeat, Run, Shadow, Slide,
  SlideElement, Stroke, SubPath, TextBody, TextCurve, TextEffects, TextSplit, TextStyle, Theme, Track, Transition, TransitionType,
} from './types';
import { boundsOfCorners, elementMatrix, unionRects } from './transform';

export type DeckErrorCode =
  /** the file or object is not a Koo Mean Slide deck */
  | 'not-a-deck'
  /** made by a later version of the app */
  | 'newer-version'
  /** broken bytes, a failed checksum, or a missing part */
  | 'damaged'
  /** over one of LIMITS, or over the file size limits */
  | 'too-large'
  /** groups nested deeper than LIMITS.groupDepth */
  | 'too-deep'
  /** a file entry that only a crafted file would contain */
  | 'unsafe';

export class DeckError extends Error {
  readonly code: DeckErrorCode;
  readonly detail?: string;
  constructor(code: DeckErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'DeckError';
    this.code = code;
    this.detail = detail;
  }
}

/**
 * A deck with too many parts is refused, not cut, so nothing is lost silently. Only over-long text and extra guides are
 * cut, and an over-long link is dropped. The editor should stop at the same numbers.
 */
export const LIMITS = {
  slides: 500, elementsPerSlide: 2000, animationsPerSlide: 4000, pathNodes: 20000, groupDepth: 8, assets: 2000,
  paragraphs: 2000, runs: 2000, runText: 50_000, notes: 100_000, title: 300, name: 200, url: 2048,
  stops: 64, keys: 2000, tracks: 64, guides: 200,
} as const;

export const IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif'] as const;
export const FONT_MIMES = ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'] as const;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ASSET_ID = /^[0-9a-f]{64}$/;
/** Preset, effect and option names. The first character is a letter, which rules out __proto__. */
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const OPTION_TEXT = /^[@#A-Za-z0-9 _.%+-]{0,100}$/;
/** Font names end up inside CSS strings, so quotes, backslashes, brackets and separators are not allowed. */
const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._+-]{0,79}$/u;

export const isAssetId = (v: unknown): v is Id => typeof v === 'string' && ASSET_ID.test(v);
export const isFontName = (v: unknown): v is string => typeof v === 'string' && FONT_NAME.test(v);

/* ---------------------------------------------------------------- readers */

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown): Raw => (isObj(v) ? v : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const num = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const optNum = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
const bool = (v: unknown, fallback = false): boolean => (typeof v === 'boolean' ? v : fallback);
const color = (v: unknown, fallback: Color): Color => (isColor(v) ? v : fallback);

/** Longer lists are declared as a Record over the model's union, so a member added there and not here fails to compile. */
const pick = <T extends string>(v: unknown, allowed: Record<T, unknown>, fallback: NoInfer<T>): T =>
  typeof v === 'string' && Object.hasOwn(allowed, v) ? (v as T) : fallback;

/** Copies only defined values, so optional fields stay absent instead of becoming undefined. */
function put<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined): void {
  if (value !== undefined) target[key] = value;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Cuts at a grapheme boundary, so a Thai vowel or tone mark never loses its consonant. */
export function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max + 256);
  return head.slice(0, graphemes.segment(head).containing(max)?.index ?? max);
}

// Characters that XML cannot carry would break SVG export. Tab, newline and the soft break \v are handled by the callers.
const CONTROL = /[\u0000-\u0008\u000c\u000e-\u001f\u007f\ufffe\uffff]/g;
const LONE_SURROGATE = /[\ud800-\udfff]/gu;
const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? capText(v.slice(0, max * 4 + 1024).replace(CONTROL, '').replace(LONE_SURROGATE, '\ufffd'), max) : '';
const line = (v: unknown, max: number): string => clean(v, max).replace(/[\t\n\v\r]+/g, ' ');

function capped(v: unknown, max: number, what: string): unknown[] {
  const items = list(v);
  if (items.length > max) throw new DeckError('too-large', what);
  return items;
}

/* ------------------------------------------------------------------ paint */

const COORD = 1e6;
const point = (v: unknown): Pt => { const r = obj(v); return { x: num(r.x, -COORD, COORD, 0), y: num(r.y, -COORD, COORD, 0) }; };
const optPoint = (v: unknown): Pt | undefined => (isObj(v) ? point(v) : undefined);

function readStops(v: unknown): GradientStop[] {
  return capped(v, LIMITS.stops, 'gradient stops').filter(isObj).map(s => ({ at: num(s.at, 0, 1, 0), color: color(s.color, '@accent1') }));
}

const FITS = { cover: 1, contain: 1, stretch: 1, tile: 1 } as const;

function readPaint(v: unknown, fallback: Paint): Paint {
  if (!isObj(v)) return fallback;
  switch (v.type) {
    case 'none': return { type: 'none' };
    case 'solid': return { type: 'solid', color: color(v.color, fallback.type === 'solid' ? fallback.color : '@accent1') };
    case 'linear': {
      const stops = readStops(v.stops);
      return stops.length ? { type: 'linear', angle: num(v.angle, -36000, 36000, 0), stops } : fallback;
    }
    case 'radial': {
      const stops = readStops(v.stops);
      return stops.length ? { type: 'radial', cx: num(v.cx, -10, 10, 0.5), cy: num(v.cy, -10, 10, 0.5), r: num(v.r, 0, 20, 0.5), stops } : fallback;
    }
    case 'image': return isAssetId(v.assetId)
      ? { type: 'image', assetId: v.assetId, fit: pick(v.fit, FITS, 'cover'), opacity: num(v.opacity, 0, 1, 1) } : fallback;
    default: return fallback;
  }
}

const DASHES: Record<DashStyle, 1> = { solid: 1, dash: 1, dot: 1, dashdot: 1, longdash: 1 };

function readStroke(v: unknown): Stroke {
  const r = obj(v);
  return {
    paint: readPaint(r.paint, solid('@text')), width: num(r.width, 0, 2000, 2), dash: pick(r.dash, DASHES, 'solid'),
    cap: pick(r.cap, { butt: 1, round: 1, square: 1 }, 'butt'), join: pick(r.join, { miter: 1, round: 1, bevel: 1 }, 'miter'),
  };
}
const optStroke = (v: unknown): Stroke | undefined => (isObj(v) ? readStroke(v) : undefined);

/* --------------------------------------------------------------- geometry */

function readNodes(v: unknown, budget: { left: number }): PathNode[] {
  const raw = list(v);
  budget.left -= raw.length;
  if (budget.left < 0) throw new DeckError('too-large', 'path nodes');
  return raw.filter(isObj).map(n => {
    const node: PathNode = point(n);
    put(node, 'hin', optPoint(n.hin));
    put(node, 'hout', optPoint(n.hout));
    put(node, 'smooth', typeof n.smooth === 'boolean' ? n.smooth : undefined);
    return node;
  });
}

function readNumbers(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj(v)).slice(0, 32)) {
    if (NAME.test(key) && typeof value === 'number' && Number.isFinite(value)) out[key] = num(value, -COORD, COORD, 0);
  }
  return out;
}

function readGeometry(v: unknown): Geometry {
  const r = obj(v);
  if (r.kind === 'path') {
    const budget = { left: LIMITS.pathNodes };
    const subpaths: SubPath[] = capped(r.subpaths, LIMITS.pathNodes, 'paths').filter(isObj)
      .map(s => ({ closed: bool(s.closed), nodes: readNodes(s.nodes, budget) }));
    const geom: Geometry = { kind: 'path', vw: num(r.vw, 0.001, COORD, 100), vh: num(r.vh, 0.001, COORD, 100), subpaths };
    put(geom, 'evenOdd', typeof r.evenOdd === 'boolean' ? r.evenOdd : undefined);
    return geom;
  }
  if (r.kind === 'preset' && typeof r.preset === 'string' && NAME.test(r.preset)) return { kind: 'preset', preset: r.preset, adj: readNumbers(r.adj) };
  return structuredClone(RECT);
}

/* ------------------------------------------------------------------- text */

const FONT_REFS = new Set(['@heading', '@body']);

function readStyle(v: unknown): Partial<TextStyle> {
  const r = obj(v), out: Partial<TextStyle> = {};
  if (typeof r.font === 'string' && (FONT_REFS.has(r.font) || isFontName(r.font))) out.font = r.font;
  put(out, 'size', optNum(r.size, 0.5, 5000));
  put(out, 'weight', optNum(r.weight, 1, 1000));
  for (const key of ['italic', 'underline', 'strike'] as const) if (typeof r[key] === 'boolean') out[key] = r[key];
  if (isColor(r.color)) out.color = r.color;
  put(out, 'letterSpacing', optNum(r.letterSpacing, -10, 100));
  if (r.baseline === 'normal' || r.baseline === 'super' || r.baseline === 'sub') out.baseline = r.baseline;
  if (isColor(r.highlight)) out.highlight = r.highlight;
  return out;
}

function readRun(r: Raw): Run {
  const run: Run = { text: clean(r.text, LIMITS.runText).replace(/\r\n?|\n/g, '\v') };
  if (isObj(r.style)) run.style = readStyle(r.style);
  return run;
}

function readBullet(v: unknown): Bullet {
  const r = obj(v);
  if (r.type === 'char') return { type: 'char', char: line(r.char, 16) || '\u2022' };
  if (r.type === 'number') return { type: 'number', format: pick(r.format, { '1.': 1, '1)': 1, 'a.': 1, 'A.': 1, 'i.': 1, 'I.': 1 }, '1.') };
  return { type: 'none' };
}

const readParagraph = (r: Raw): Paragraph => ({
  runs: capped(r.runs, LIMITS.runs, 'text runs').filter(isObj).map(readRun),
  align: pick(r.align, { left: 1, center: 1, right: 1, justify: 1 }, 'left'),
  lineHeight: num(r.lineHeight, 0.05, 50, 1.35), spaceBefore: num(r.spaceBefore, -5000, 5000, 0), spaceAfter: num(r.spaceAfter, -5000, 5000, 0),
  level: Math.round(num(r.level, 0, 8, 0)), bullet: readBullet(r.bullet),
});

function readEffects(v: unknown): TextEffects {
  const r = obj(v), out: TextEffects = {};
  const shift = (n: unknown) => num(n, -10000, 10000, 0);
  if (isObj(r.fill)) out.fill = readPaint(r.fill, solid('@accent1'));
  if (isObj(r.outline)) out.outline = { color: color(r.outline.color, '@text'), width: num(r.outline.width, 0, 500, 1), hollow: bool(r.outline.hollow) };
  if (isObj(r.shadow)) out.shadow = { dx: shift(r.shadow.dx), dy: shift(r.shadow.dy), blur: num(r.shadow.blur, 0, 2000, 0), color: color(r.shadow.color, '#00000066') };
  if (isObj(r.neon)) out.neon = { color: color(r.neon.color, '@accent1'), intensity: num(r.neon.intensity, 0, 1, 0.5) };
  if (isObj(r.glass)) out.glass = { tint: color(r.glass.tint, '#ffffff'), opacity: num(r.glass.opacity, 0, 1, 0.5), shine: num(r.glass.shine, 0, 1, 0.5) };
  if (isObj(r.echo)) out.echo = { dx: shift(r.echo.dx), dy: shift(r.echo.dy), count: Math.round(num(r.echo.count, 0, 50, 3)), color: color(r.echo.color, '@accent1') };
  if (isObj(r.extrude)) out.extrude = { depth: num(r.extrude.depth, 0, 1000, 8), angle: num(r.extrude.angle, -36000, 36000, 45), color: color(r.extrude.color, '@text2') };
  if (isObj(r.glitch)) out.glitch = { offset: num(r.glitch.offset, -1000, 1000, 4), colorA: color(r.glitch.colorA, '#00ffff'), colorB: color(r.glitch.colorB, '#ff00ff') };
  if (isObj(r.background)) out.background = { color: color(r.background.color, '@bg2'), padding: num(r.background.padding, 0, 5000, 8), radius: num(r.background.radius, 0, 5000, 0) };
  return out;
}

function readCurve(v: unknown): TextCurve | undefined {
  const r = obj(v);
  if (r.type === 'arc') return { type: 'arc', amount: num(r.amount, -100, 100, 0) };
  if (r.type === 'wave') return { type: 'wave', amplitude: num(r.amplitude, -20, 20, 0), cycles: num(r.cycles, 0, 100, 1) };
  if (r.type === 'rise') return { type: 'rise', angle: num(r.angle, -89, 89, 0) };
  return undefined;
}

function readText(v: unknown): TextBody {
  const r = obj(v), blank = makeText();
  const paragraphs = capped(r.paragraphs, LIMITS.paragraphs, 'paragraphs').filter(isObj).map(readParagraph);
  const pad = list(r.padding);
  const body: TextBody = {
    paragraphs: paragraphs.length ? paragraphs : blank.paragraphs,
    style: { ...defaultTextStyle(), ...readStyle(r.style) },
    vAlign: pick(r.vAlign, { top: 1, middle: 1, bottom: 1 }, 'top'),
    padding: blank.padding.map((d, i) => num(pad[i], -5000, 5000, d)) as TextBody['padding'],
    wrap: bool(r.wrap, true), fit: pick(r.fit, { none: 1, height: 1, shrink: 1, stretch: 1 }, 'none'), effects: readEffects(r.effects),
  };
  if (body.fit === 'height') put(body, 'minHeight', optNum(r.minHeight, 0, 20000));
  put(body, 'curve', readCurve(r.curve));
  return body;
}

/* --------------------------------------------------------------- elements */

/** One namespace of ids. The first owner of an id keeps it; later owners and unusable ids get a new one. */
class Ids {
  private readonly used = new Set<Id>();
  claim(raw: unknown): Id {
    let id = typeof raw === 'string' && ID.test(raw) && !this.used.has(raw) ? raw : uid();
    while (this.used.has(id)) id = uid();
    this.used.add(id);
    return id;
  }
}

/** Raw id to final id. References follow the first owner. */
class Refs {
  private readonly map = new Map<unknown, Id>();
  add(raw: unknown, id: Id): void { if (typeof raw === 'string' && !this.map.has(raw)) this.map.set(raw, id); }
  get(raw: unknown): Id | undefined { return this.map.get(raw); }
}

interface Context { slides: Refs; elementIds: Ids; animationIds: Ids }
interface SlideContext extends Context { elements: Refs; morphKeys: Set<string>; count: number; painted: Map<Id, Rect>; vast: Set<Id> }

function safeUrl(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > LIMITS.url || /[\u0000-\u001f\u007f]/.test(v)) return undefined;
  return /^(https?:|mailto:)/i.test(v) && URL.canParse(v) ? v : undefined;
}

function readLink(v: unknown, ctx: SlideContext): ElementBase['link'] {
  const r = obj(v);
  if (r.type === 'url') { const url = safeUrl(r.url); return url === undefined ? undefined : { type: 'url', url }; }
  if (r.type === 'slide') { const slideId = ctx.slides.get(r.slideId); return slideId === undefined ? undefined : { type: 'slide', slideId }; }
  if (r.type === 'action') return { type: 'action', action: pick(r.action, { next: 1, prev: 1, first: 1, last: 1 }, 'next') };
  return undefined;
}

const BLENDS: Record<NonNullable<ElementBase['blend']>, 1> =
  { normal: 1, multiply: 1, screen: 1, overlay: 1, darken: 1, lighten: 1, 'color-dodge': 1, 'soft-light': 1 };

const readShadow = (r: Raw): Shadow => ({
  dx: num(r.dx, -10000, 10000, 0), dy: num(r.dy, -10000, 10000, 0), blur: num(r.blur, 0, 2000, 0), spread: num(r.spread, -2000, 2000, 0), color: color(r.color, '#00000066'),
});
const readGlass = (r: Raw): Glass => ({ blur: num(r.blur, 0, 500, 12), tint: color(r.tint, '#ffffff33'), saturation: num(r.saturation, 0, 10, 1), edge: num(r.edge, 0, 100, 0) });

function readBase(r: Raw, name: string, ctx: SlideContext): ElementBase {
  const id = ctx.elementIds.claim(r.id);
  ctx.elements.add(r.id, id);
  // Two elements with one key on the same slide cannot both be matched, so later ones get their own.
  let morphKey = typeof r.morphKey === 'string' && ID.test(r.morphKey) && !ctx.morphKeys.has(r.morphKey) ? r.morphKey : id;
  while (ctx.morphKeys.has(morphKey)) morphKey = uid();
  ctx.morphKeys.add(morphKey);
  const minSize = r.type === 'line' ? 0 : 0.01;
  const base: ElementBase = {
    id, name: typeof r.name === 'string' ? line(r.name, LIMITS.name) : name,
    x: num(r.x, -COORD, COORD, 0), y: num(r.y, -COORD, COORD, 0), w: num(r.w, minSize, COORD, 100), h: num(r.h, minSize, COORD, 100),
    rotation: num(r.rotation, -36000, 36000, 0), skewX: num(r.skewX, -89, 89, 0), skewY: num(r.skewY, -89, 89, 0),
    flipX: bool(r.flipX), flipY: bool(r.flipY), opacity: num(r.opacity, 0, 1, 1), locked: bool(r.locked), hidden: bool(r.hidden), morphKey,
  };
  if (isObj(r.shadow)) base.shadow = readShadow(r.shadow);
  if (isObj(r.glass)) base.glass = readGlass(r.glass);
  put(base, 'blur', optNum(r.blur, 0, 500));
  if (r.blend !== undefined) base.blend = pick(r.blend, BLENDS, 'normal');
  put(base, 'link', readLink(r.link, ctx));
  if (typeof r.alt === 'string') base.alt = clean(r.alt, 2000);
  return base;
}

const readCrop = (v: unknown): Rect => {
  const r = obj(v);
  return { x: num(r.x, -100, 100, 0), y: num(r.y, -100, 100, 0), w: num(r.w, 0.0001, 200, 1), h: num(r.h, 0.0001, 200, 1) };
};

function readFilters(v: unknown): ImageFilters {
  const r = obj(v), d = defaultFilters();
  return {
    brightness: num(r.brightness, 0, 10, d.brightness), contrast: num(r.contrast, 0, 10, d.contrast), saturation: num(r.saturation, 0, 10, d.saturation),
    hue: num(r.hue, -3600, 3600, d.hue), blur: num(r.blur, 0, 500, d.blur), grayscale: num(r.grayscale, 0, 1, d.grayscale), sepia: num(r.sepia, 0, 1, d.sepia),
  };
}

/** Only a shape can wait for a picture. The mark is dropped wherever filling the box in could not take it away again. */
const readPlaceholder = (v: unknown, picture: boolean): ElementBase['placeholder'] => (v === 'text' || v === 'words' || (picture && v === 'picture') ? v : undefined);

const HEADS: Record<ArrowHead, 1> = { none: 1, arrow: 1, triangle: 1, circle: 1, diamond: 1, bar: 1 };

/** depth is how many groups enclose this list. */
function readElements(v: unknown, ctx: SlideContext, depth: number): SlideElement[] {
  const out: SlideElement[] = [];
  for (const r of list(v)) {
    if (++ctx.count > LIMITS.elementsPerSlide) throw new DeckError('too-large', 'elements');
    const el = isObj(r) ? readElement(r, ctx, depth) : undefined;
    if (el) out.push(calm(el, ctx));
  }
  return out;
}

/** In square px, about forty slides. */
const MAX_BLURRED = 40_000_000;
const textOf = (el: SlideElement): TextBody | undefined => (el.type === 'text' || el.type === 'shape' ? el.text : undefined);

/** About where an element paints, in its own coordinates. What it draws past its box counts too, and so does what a group holds. */
function paintedBox(el: SlideElement, known: Map<Id, Rect>): Rect {
  let box: Rect = { x: 0, y: 0, w: el.w, h: el.h };
  if (el.type === 'line') box = unionRects([box, ...[el.a, el.b, el.c1, el.c2].flatMap(p => (p ? [{ ...p, w: 0, h: 0 }] : []))]);
  if (el.type === 'group') box = unionRects([box, ...el.children.map(c => boundsOfCorners(known.get(c.id) ?? c, elementMatrix(c)))]);
  // Text may run out of its box. No letter is wider than it is high.
  const text = textOf(el), words = text ? text.paragraphs.flatMap(p => p.runs).reduce((sum, r) => sum + r.text.length * (r.style?.size ?? text.style.size) ** 2, 0) : 0;
  if (words > box.w * box.h) { const w = Math.max(1, box.w); box = { ...box, w, h: words / w }; }
  const more = Math.max(0, el.shadow?.spread ?? 0) + ('stroke' in el ? el.stroke?.width ?? 0 : 0);
  return { x: box.x - more, y: box.y - more, w: box.w + 2 * more, h: box.h + 2 * more };
}

/** Blurring takes time by the pixel. On something many times larger than a slide it would stop the whole page, so it is left out. */
function calm(el: SlideElement, ctx: SlideContext): SlideElement {
  const box = paintedBox(el, ctx.painted);
  ctx.painted.set(el.id, box);
  if (box.w * box.h <= MAX_BLURRED) return el;
  ctx.vast.add(el.id);
  delete el.blur;
  if (el.shadow) el.shadow.blur = 0;
  if (el.glass) el.glass.blur = 0;
  if (el.type === 'image') el.filters.blur = 0;
  const effects = textOf(el)?.effects;
  if (effects?.shadow) effects.shadow.blur = 0;
  delete effects?.neon;
  return el;
}

function readElement(r: Raw, ctx: SlideContext, depth: number): SlideElement | undefined {
  switch (r.type) {
    case 'text': {
      const el: SlideElement = { ...readBase(r, 'Text', ctx), type: 'text', text: readText(r.text), fill: readPaint(r.fill, NONE) };
      put(el, 'stroke', optStroke(r.stroke));
      put(el, 'radius', optNum(r.radius, 0, 10000));
      put(el, 'placeholder', readPlaceholder(r.placeholder, false));
      return el;
    }
    case 'shape': {
      const el: SlideElement = { ...readBase(r, 'Shape', ctx), type: 'shape', geom: readGeometry(r.geom), fill: readPaint(r.fill, solid('@accent1')) };
      put(el, 'stroke', optStroke(r.stroke));
      if (isObj(r.text)) el.text = readText(r.text);
      put(el, 'placeholder', readPlaceholder(r.placeholder, true));
      return el;
    }
    case 'image': {
      if (!isAssetId(r.assetId)) return undefined;
      const el: SlideElement = {
        ...readBase(r, 'Picture', ctx), type: 'image', assetId: r.assetId, crop: readCrop(r.crop), mask: readGeometry(r.mask), filters: readFilters(r.filters),
      };
      put(el, 'stroke', optStroke(r.stroke));
      return el;
    }
    case 'line': {
      const el: SlideElement = {
        ...readBase(r, 'Line', ctx), type: 'line', kind: pick(r.kind, { straight: 1, curve: 1, elbow: 1 }, 'straight'),
        a: point(r.a), b: point(r.b), stroke: readStroke(r.stroke), startHead: pick(r.startHead, HEADS, 'none'), endHead: pick(r.endHead, HEADS, 'none'),
      };
      put(el, 'c1', optPoint(r.c1));
      put(el, 'c2', optPoint(r.c2));
      return el;
    }
    case 'group': {
      if (depth >= LIMITS.groupDepth) throw new DeckError('too-deep', 'groups');
      return { ...readBase(r, 'Group', ctx), type: 'group', children: readElements(r.children, ctx, depth + 1) };
    }
    default: return undefined;
  }
}

/* -------------------------------------------------------------- animation */

const EASINGS: Record<EasingName, 1> = {
  linear: 1, ease: 1, easeIn: 1, easeOut: 1, easeInOut: 1, quadIn: 1, quadOut: 1, quadInOut: 1, cubicIn: 1, cubicOut: 1, cubicInOut: 1,
  expoIn: 1, expoOut: 1, expoInOut: 1, sineIn: 1, sineOut: 1, sineInOut: 1, backIn: 1, backOut: 1, backInOut: 1,
  elasticIn: 1, elasticOut: 1, elasticInOut: 1, bounceIn: 1, bounceOut: 1, bounceInOut: 1,
};

function readEasing(v: unknown): Easing | undefined {
  if (typeof v === 'string') return Object.hasOwn(EASINGS, v) ? (v as EasingName) : undefined;
  const r = obj(v);
  if (r.type === 'bezier' && Array.isArray(r.p)) {
    const [x1, y1, x2, y2] = r.p;
    return { type: 'bezier', p: [num(x1, 0, 1, 0), num(y1, -20, 20, 0), num(x2, 0, 1, 1), num(y2, -20, 20, 1)] };
  }
  if (r.type === 'steps') return { type: 'steps', count: Math.round(num(r.count, 1, 1000, 4)) };
  if (r.type === 'spring') return { type: 'spring', bounce: num(r.bounce, 0, 1, 0.3) };
  return undefined;
}

type ValueKind = 'number' | 'color';
const PROPS: Record<AnimProp, ValueKind> = {
  x: 'number', y: 'number', scale: 'number', scaleX: 'number', scaleY: 'number', rotate: 'number', rotateX: 'number', rotateY: 'number',
  skewX: 'number', skewY: 'number', opacity: 'number', blur: 'number', brightness: 'number', saturate: 'number',
  fill: 'color', stroke: 'color', textColor: 'color', draw: 'number', letterSpacing: 'number',
};

function readTracks(v: unknown): Track[] {
  const tracks: Track[] = [];
  for (const r of capped(v, LIMITS.tracks, 'tracks').filter(isObj)) {
    if (typeof r.prop !== 'string' || !Object.hasOwn(PROPS, r.prop)) continue;
    const prop = r.prop as AnimProp, keys: Keyframe[] = [];
    for (const k of capped(r.keys, LIMITS.keys, 'keyframes').filter(isObj)) {
      const value = PROPS[prop] === 'color' ? (isColor(k.value) ? k.value : undefined) : prop === 'blur' ? optNum(k.value, 0, 500) : optNum(k.value, -COORD, COORD);
      if (value === undefined) continue;
      const key: Keyframe = { at: num(k.at, 0, 1, 0), value };
      put(key, 'easing', readEasing(k.easing));
      keys.push(key);
    }
    tracks.push({ prop, keys });
  }
  return tracks;
}

function readOptions(v: unknown): Animation['options'] {
  const out: Animation['options'] = {};
  for (const [key, value] of Object.entries(obj(v)).slice(0, 32)) {
    if (!NAME.test(key)) continue;
    if (typeof value === 'boolean' || (typeof value === 'string' && OPTION_TEXT.test(value))) out[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = num(value, -COORD, COORD, 0);
  }
  return out;
}

const DAY = 86_400_000;
/** Effects that blur what they move. */
const BLURRING = /^(blurIn|blurOut|blurPulse|whip|whipOut)$/;
const CLASSES: Record<AnimClass, string> = { entrance: 'fade', emphasis: 'pulse', exit: 'fade', path: 'path', keyframes: 'keyframes' };

const readSplit = (r: Raw): TextSplit => ({
  by: pick(r.by, { paragraph: 1, word: 1, letter: 1 }, 'paragraph'), stagger: num(r.stagger, 0, DAY, 50),
  order: pick(r.order, { forward: 1, backward: 1, center: 1, random: 1 }, 'forward'),
});
const readPath = (r: Raw): MotionPath => ({ nodes: readNodes(r.nodes, { left: LIMITS.pathNodes }), closed: bool(r.closed), orient: bool(r.orient) });

function readRepeat(v: unknown): Repeat {
  const r = obj(v);
  if (r.mode === 'until-next' || r.mode === 'until-slide-end') return { mode: r.mode };
  return { mode: 'count', count: num(r.count, 0, 100_000, 1) };
}

function readStart(v: unknown, self: Id, animations: Refs, elements: Refs): AnimStart {
  const r = obj(v);
  if (r.on === 'with' || r.on === 'after') {
    const ref = animations.get(r.ref);
    return ref !== undefined && ref !== self ? { on: r.on, ref } : { on: r.on };
  }
  if (r.on === 'object') {
    const elementId = elements.get(r.elementId);
    if (elementId !== undefined) return { on: 'object', elementId };
  }
  return { on: 'click' };
}

/** Animations of elements that no longer exist are dropped; what refers to them falls back to the previous animation. */
function readAnimations(v: unknown, ctx: SlideContext): Animation[] {
  const refs = new Refs();
  const kept = capped(v, LIMITS.animationsPerSlide, 'animations').filter(isObj).flatMap(r => {
    const target = ctx.elements.get(r.target);
    if (target === undefined) return [];
    const id = ctx.animationIds.claim(r.id);
    refs.add(r.id, id);
    return [{ r, id, target }];
  });
  return kept.map(({ r, id, target }) => {
    const cls = pick(r.cls, CLASSES, 'entrance');
    const calmer = ctx.vast.has(target) && BLURRING.test(String(r.effect));
    const anim: Animation = {
      id, target, cls, effect: typeof r.effect === 'string' && NAME.test(r.effect) && !calmer ? r.effect : CLASSES[cls], options: readOptions(r.options),
      start: readStart(r.start, id, refs, ctx.elements), delay: num(r.delay, -DAY, DAY, 0), duration: num(r.duration, 0, DAY, 500),
      easing: readEasing(r.easing) ?? 'easeOut', repeat: readRepeat(r.repeat), autoReverse: bool(r.autoReverse),
      after: pick(r.after, { hold: 1, reset: 1, hide: 1 }, 'hold'),
    };
    if (isObj(r.origin)) anim.origin = { x: num(r.origin.x, -100, 100, 0.5), y: num(r.origin.y, -100, 100, 0.5) };
    if (isObj(r.split)) anim.split = readSplit(r.split);
    if (isObj(r.path)) anim.path = readPath(r.path);
    if (Array.isArray(r.tracks)) anim.tracks = readTracks(r.tracks).filter(track => track.prop !== 'blur' || !ctx.vast.has(target));
    return anim;
  });
}

const TRANSITIONS: Record<TransitionType, 1> = {
  none: 1, fade: 1, dissolve: 1, push: 1, cover: 1, uncover: 1, wipe: 1, split: 1, iris: 1, clock: 1,
  blinds: 1, zoom: 1, flip: 1, cube: 1, swing: 1, blur: 1, fadeBlack: 1, morph: 1,
};

function readTransition(v: unknown): Transition {
  const r = obj(v);
  return {
    type: pick(r.type, TRANSITIONS, 'none'), duration: num(r.duration, 0, DAY, 600),
    direction: pick(r.direction, { left: 1, right: 1, up: 1, down: 1, in: 1, out: 1 }, 'left'),
    easing: readEasing(r.easing) ?? 'easeInOut', autoAdvance: optNum(r.autoAdvance, 0, DAY) ?? null,
  };
}

/* ------------------------------------------------------------------- deck */

function readSlide(r: Raw, id: Id, shared: Context): Slide {
  const ctx: SlideContext = { ...shared, elements: new Refs(), morphKeys: new Set(), count: 0, painted: new Map(), vast: new Set() };
  const elements = readElements(r.elements, ctx, 0);
  return {
    id, name: line(r.name, LIMITS.name), background: readPaint(r.background, solid('@bg')), elements, animations: readAnimations(r.animations, ctx),
    transition: readTransition(r.transition), notes: clean(r.notes, LIMITS.notes), hidden: bool(r.hidden),
  };
}

function readTheme(v: unknown): Theme {
  const r = obj(v), colors = obj(r.colors), fonts = obj(r.fonts);
  const theme: Theme = { name: typeof r.name === 'string' ? line(r.name, LIMITS.name) : DEFAULT_THEME.name, colors: { ...DEFAULT_THEME.colors }, fonts: { ...DEFAULT_THEME.fonts } };
  for (const key of THEME_COLOR_KEYS) {
    const value = colors[key];
    // Theme colours are literals: a reference to another theme colour could point back at itself.
    if (isColor(value) && value.startsWith('#')) theme.colors[key] = value;
  }
  if (isFontName(fonts.heading)) theme.fonts.heading = fonts.heading;
  if (isFontName(fonts.body)) theme.fonts.body = fonts.body;
  return theme;
}

function readAsset(id: Id, r: Raw): AssetMeta | undefined {
  const kind = r.kind === 'font' ? 'font' : r.kind === 'image' ? 'image' : undefined;
  const mimes: readonly string[] = kind === 'font' ? FONT_MIMES : IMAGE_MIMES;
  if (!kind || typeof r.mime !== 'string' || !mimes.includes(r.mime)) return undefined;
  const meta: AssetMeta = { id, kind, mime: r.mime, name: line(r.name, LIMITS.name), size: num(r.size, 0, 2 ** 40, 0) };
  put(meta, 'w', optNum(r.w, 0, COORD));
  put(meta, 'h', optNum(r.h, 0, COORD));
  if (isFontName(r.family)) meta.family = r.family;
  put(meta, 'weight', optNum(r.weight, 1, 1000));
  if (typeof r.italic === 'boolean') meta.italic = r.italic;
  return meta;
}

function readAssets(v: unknown): Record<Id, AssetMeta> {
  const entries = Object.entries(obj(v));
  if (entries.length > LIMITS.assets) throw new DeckError('too-large', 'assets');
  const out: Record<Id, AssetMeta> = {};
  for (const [id, raw] of entries) {
    const meta = isAssetId(id) && isObj(raw) ? readAsset(id, raw) : undefined;
    if (meta) out[id] = meta;
  }
  return out;
}

function readSettings(v: unknown): DeckSettings {
  const r = obj(v), d = defaultSettings();
  return {
    loop: bool(r.loop, d.loop), overlapClicks: bool(r.overlapClicks, d.overlapClicks), showSlideNumbers: bool(r.showSlideNumbers, d.showSlideNumbers),
    guides: list(r.guides).slice(0, LIMITS.guides).filter(isObj).map(g => ({ axis: g.axis === 'y' ? 'y' : 'x', at: num(g.at, -COORD, COORD, 0) })),
    grid: num(r.grid, 0, 5000, d.grid),
  };
}

/**
 * Rebuilds a deck from known fields only, so nothing unexpected from a file or the network reaches the app.
 * Small faults are repaired with safe defaults. Throws DeckError when the input is not a deck or breaks a limit.
 */
export function validateDeck(input: unknown): Deck {
  if (!isObj(input) || input.format !== 'kslide' || !Array.isArray(input.slides)) throw new DeckError('not-a-deck');
  if (typeof input.version !== 'number' || !(input.version >= 1)) throw new DeckError('not-a-deck', 'version');
  if (input.version > 1) throw new DeckError('newer-version');

  const slideIds = new Ids(), shared: Context = { slides: new Refs(), elementIds: new Ids(), animationIds: new Ids() };
  const rawSlides = capped(input.slides, LIMITS.slides, 'slides').filter(isObj).map(r => {
    const id = slideIds.claim(r.id);
    shared.slides.add(r.id, id);
    return { r, id };
  });
  const slides = rawSlides.map(({ r, id }) => readSlide(r, id, shared));
  const size = obj(input.size), now = Date.now();
  return {
    format: 'kslide', version: 1, id: new Ids().claim(input.id), title: line(input.title, LIMITS.title),
    createdAt: num(input.createdAt, 0, 8.64e15, now), updatedAt: num(input.updatedAt, 0, 8.64e15, now),
    size: { w: num(size.w, 16, 20000, SLIDE_W), h: num(size.h, 16, 20000, SLIDE_H) },
    theme: readTheme(input.theme), slides: slides.length ? slides : [makeSlide()], assets: readAssets(input.assets), settings: readSettings(input.settings),
  };
}

/* ----------------------------------------------------------------- assets */

function visitElements(elements: SlideElement[], visit: (el: SlideElement) => void): void {
  for (const el of elements) { visit(el); if (el.type === 'group') visitElements(el.children, visit); }
}

function textBodies(deck: Deck): TextBody[] {
  const out: TextBody[] = [];
  for (const slide of deck.slides) visitElements(slide.elements, el => { if ((el.type === 'text' || el.type === 'shape') && el.text) out.push(el.text); });
  return out;
}

/** Calls back with every object that names an image asset. The callback may replace `assetId`. */
export function visitImageRefs(deck: Deck, visit: (holder: { assetId: Id }) => void): void {
  const paint = (p: Paint | undefined) => { if (p?.type === 'image') visit(p); };
  for (const slide of deck.slides) {
    paint(slide.background);
    visitElements(slide.elements, el => {
      if (el.type === 'image') visit(el);
      if (el.type === 'text' || el.type === 'shape') paint(el.fill);
      if (el.type !== 'group') paint(el.stroke?.paint);
    });
  }
  for (const body of textBodies(deck)) paint(body.effects.fill);
}

/** Pictures the deck shows and uploaded fonts whose family it uses. */
export function usedAssets(deck: Deck): Set<Id> {
  const used = new Set<Id>();
  visitImageRefs(deck, holder => used.add(holder.assetId));
  const families = new Set([deck.theme.fonts.heading, deck.theme.fonts.body]);
  for (const body of textBodies(deck)) {
    families.add(body.style.font);
    for (const p of body.paragraphs) for (const run of p.runs) if (run.style?.font) families.add(run.style.font);
  }
  for (const meta of Object.values(deck.assets)) if (meta.kind === 'font' && meta.family && families.has(meta.family)) used.add(meta.id);
  return used;
}
