import { LOOP, UNTIL_CLICK, type Key, type Play } from '../home/templates/kit';
import type { Animation, AnimProp, Easing, ElementBase, Repeat, SlideElement, TextEffects, TextSplit } from '../model/types';
import { SHAPES } from '../render/shapes';
import { colorOf } from './colors';
import { isRaw, numberOf, words, type Raw } from './read';

/* Looks and motion that go beyond what the short instructions tell. The skill describes them, see skills/koo-mean-slide.
 * Ranges are not looked after here, because validateDeck does that for the finished deck. */

export const has = (r: Raw, name: string): boolean => r[name] !== undefined && r[name] !== null && r[name] !== '';
/** A number kept between two others, or `other` where nothing is written. */
export const within = (v: unknown, low: number, high: number, other: number): number => (v === undefined || v === null || v === '' ? other : Math.min(high, Math.max(low, numberOf(v))));
const plain = (v: unknown): string => words(v).toLowerCase().replace(/[^a-z\d]/g, '');
const number = (v: unknown, other: number): number => { const n = typeof v === 'number' || (typeof v === 'string' && /\d/.test(v)) ? numberOf(v) : NaN; return Number.isFinite(n) ? n : other; };

/** Settings as they are written, with the colours turned into those of the app. */
function settings(v: unknown): Raw {
  return isRaw(v) ? Object.fromEntries(Object.entries(v).slice(0, 32).map(([key, x]) => [key, typeof x === 'string' ? colorOf(x) ?? x : isRaw(x) ? settings(x) : x])) : {};
}

/* ----------------------------------------------------------------- looks */

const EFFECTS: Record<string, keyof TextEffects> = { neon: 'neon', glow: 'neon', outline: 'outline', hollow: 'outline', shadow: 'shadow', echo: 'echo', extrude: 'extrude', '3d': 'extrude', glitch: 'glitch', glass: 'glass', background: 'background', highlight: 'background' };
const USUAL: Record<string, Raw> = {
  neon: { color: '@accent1', intensity: 0.7 }, outline: { color: '@accent1', width: 2, hollow: false }, hollow: { color: '@accent1', width: 2, hollow: true }, shadow: { dx: 0, dy: 6, blur: 14, color: '#00000066' }, echo: { dx: 5, dy: 5, count: 4, color: '@accent2' },
  extrude: { depth: 10, angle: 45, color: '@accent2' }, glitch: { offset: 4, colorA: '#00ffff', colorB: '#ff00ff' }, glass: { tint: '#ffffff', opacity: 0.4, shine: 0.6 }, background: { color: '@accent1', padding: 10, radius: 8 },
};
/** "neon", ["outline", "shadow"], or { "neon": { "color": "accent2" } }. */
function textEffects(v: unknown): TextEffects {
  const asked: [string, unknown][] = isRaw(v) ? Object.entries(v) : (Array.isArray(v) ? v : words(v).split(/[\s,]+/)).map(name => [words(name), {}]), out: Record<string, unknown> = {};
  for (const [name, own] of asked.slice(0, 12)) {
    const key = plain(name), effect = Object.hasOwn(EFFECTS, key) ? EFFECTS[key] : undefined;
    if (effect && own !== false) out[effect] = { ...USUAL[key === 'hollow' ? key : effect], ...(typeof own === 'string' ? { color: colorOf(own) } : settings(own)) };
  }
  return out as TextEffects;
}

const LINKS: Record<string, 'next' | 'prev' | 'first' | 'last'> = { next: 'next', prev: 'prev', previous: 'prev', back: 'prev', first: 'first', start: 'first', last: 'last', end: 'last' };
/** `toSlide` gives the link for a number, because the ids of slides are not known yet. */
function linkOf(v: unknown, toSlide: (n: number) => NonNullable<ElementBase['link']>): ElementBase['link'] {
  const text = words(v), key = plain(v);
  if (/^(https?:\/\/|mailto:)/i.test(text)) return { type: 'url', url: text };
  if (Object.hasOwn(LINKS, key)) return { type: 'action', action: LINKS[key] };
  const n = /^(?:slide\s*)?(\d{1,3})$/i.exec(text)?.[1];
  return n ? toSlide(Number(n)) : undefined;
}

/** Shadows, glow, frosted glass, bent text and the like. */
export function dress(el: SlideElement, r: Raw, toSlide: (n: number) => NonNullable<ElementBase['link']>): void {
  const body = el.type === 'text' || el.type === 'shape' ? el.text : undefined;
  if (r.shadow && r.shadow !== 'none') el.shadow = { dx: 0, dy: 8, blur: 24, spread: 0, color: '#00000055', ...(typeof r.shadow === 'string' ? { color: colorOf(r.shadow) ?? '#00000055' } : settings(r.shadow)) };
  if (r.glow && el.type !== 'text') el.shadow = { dx: 0, dy: 0, blur: 36, spread: 4, color: colorOf(r.glow) ?? '@accent1' };
  if (r.glass) el.glass = { blur: 14, tint: '#ffffff2e', saturation: 1.3, edge: 1, ...settings(r.glass) };
  if (r.blur) el.blur = number(r.blur, 0);
  if (r.blend) el.blend = words(r.blend) as ElementBase['blend'];
  if (r.skewX !== undefined) el.skewX = number(r.skewX, 0);
  if (r.skewY !== undefined) el.skewY = number(r.skewY, 0);
  const flip = plain(r.flip);
  if (/x|both|horizontal/.test(flip)) el.flipX = true;
  if (/y|both|vertical/.test(flip)) el.flipY = true;
  if (r.link !== undefined) el.link = linkOf(r.link, toSlide);
  if (r.describe && !el.alt) el.alt = words(r.describe).slice(0, 500);
  if (el.type === 'image') {
    if (isRaw(r.filters)) el.filters = { ...el.filters, ...settings(r.filters) };
    const mask = SHAPES.find(s => s.id.toLowerCase() === (plain(r.shape) === 'circle' ? 'ellipse' : plain(r.shape)));
    if (mask) el.mask = { kind: 'preset', preset: mask.id, adj: {} };
  }
  if (!body) return;
  body.effects = { ...textEffects(r.effects ?? r.effect), ...(r.glow && el.type === 'text' ? textEffects({ neon: { color: colorOf(r.glow) ?? '@accent1' } }) : {}) };
  // Several colours blend over the letters.
  const blend = Array.isArray(r.color) ? r.color.map(colorOf).filter(c => c !== undefined).slice(0, 8) : [];
  if (blend.length > 1) body.effects.fill = { type: 'linear', angle: number(r.angle, 0), stops: blend.map((color, i) => ({ at: i / (blend.length - 1), color })) };
  if (r.letterSpacing !== undefined) body.style.letterSpacing = number(r.letterSpacing, 0);
  if (r.underline === true) body.style.underline = true;
  if (r.curve !== undefined) body.curve = (isRaw(r.curve) ? r.curve : { type: 'arc', amount: number(r.curve, 0) }) as unknown as typeof body.curve;
}

/* ---------------------------------------------------------------- motion */

const EASINGS = ['linear', 'ease', 'easeIn', 'easeOut', 'easeInOut', ...['quad', 'cubic', 'expo', 'sine', 'back', 'elastic', 'bounce'].flatMap(k => [`${k}In`, `${k}Out`, `${k}InOut`])];
/** A name, "spring", or the four numbers of a Bézier curve. */
function easeOf(v: unknown): Easing | undefined {
  if (Array.isArray(v) && v.length === 4) return { type: 'bezier', p: v.map(x => number(x, 0)) as [number, number, number, number] };
  if (isRaw(v)) return v as unknown as Easing;
  const key = plain(v).replace(/^ease(?=(?:quad|cubic|expo|sine|back|elastic|bounce))/, '');
  return key === 'spring' ? { type: 'spring', bounce: 0.35 } : EASINGS.find(e => e.toLowerCase() === key) as Easing | undefined;
}
function repeatOf(v: unknown): Repeat | number | undefined {
  if (v === undefined || v === null || v === false) return undefined;
  if (/click|next/.test(plain(v))) return UNTIL_CLICK;
  const n = v === true ? NaN : number(v, NaN);
  return Number.isFinite(n) ? Math.max(1, n) : LOOP;
}
const splitOf = (r: Raw): TextSplit | undefined => {
  const by = plain(r.by).replace(/s$/, ''), order = plain(r.order);
  return by === 'letter' || by === 'word' || by === 'paragraph' ? { by, stagger: number(r.stagger, by === 'letter' ? 35 : by === 'word' ? 90 : 220), order: order === 'backward' || order === 'center' || order === 'random' ? order : 'forward' } : undefined;
};
const SIDES = ['left', 'right', 'up', 'down', 'upLeft', 'upRight', 'downLeft', 'downRight'];
/** Settings of the effects: a side in "from", or everything in "options". */
function optionsOf(r: Raw): Animation['options'] | undefined {
  const from = plain(r.from), side = SIDES.find(s => s.toLowerCase() === (from === 'top' ? 'up' : from === 'bottom' ? 'down' : from)), own = settings(r.options) as Animation['options'];
  const all = { ...(side && { direction: side }), ...own };
  return Object.keys(all).length ? all : undefined;
}

export interface Way { coming: Partial<Play>; again: Partial<Play>; orient: boolean }
/** How the effects of an element run: `coming` for the way in, `again` for those that may repeat. */
export function wayOf(r: Raw): Way {
  const ease = easeOf(r.ease ?? r.easing), split = splitOf(r), options = optionsOf(r), repeat = repeatOf(r.repeat), both = { ...(ease && { ease }), ...(split && { split }), ...(options && { options }) };
  return { coming: both, again: { ...both, ...(repeat !== undefined && { repeat }), ...((r.alternate === true || r.yoyo === true) && { auto: true }) }, orient: r.orient === true };
}

const PROPS: AnimProp[] = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotate', 'rotateX', 'rotateY', 'skewX', 'skewY', 'opacity', 'blur', 'brightness', 'saturate', 'fill', 'stroke', 'textColor', 'draw', 'letterSpacing'];
/** { "x": [[0, 0], [0.5, 200, "backOut"], [1, 0]] }: what a property is at each part of the time. */
export function keysOf(v: unknown): Partial<Record<AnimProp, Key[]>> | undefined {
  if (!isRaw(v)) return undefined;
  const out: Partial<Record<AnimProp, Key[]>> = {};
  for (const [name, list] of Object.entries(v)) {
    const prop = PROPS.find(p => p.toLowerCase() === plain(name));
    if (!prop || !Array.isArray(list)) continue;
    const raw = list.slice(0, 500).map(k => (Array.isArray(k) ? k : isRaw(k) ? [k.at ?? k.time, k.value, k.easing ?? k.ease] : [])).filter(k => k.length > 1), colour = prop === 'fill' || prop === 'stroke' || prop === 'textColor';
    // Times may also be written in percent or in milliseconds.
    const last = Math.max(1, ...raw.map(k => number(k[0], 0)));
    const keys = raw.flatMap(([at, value, ease]): Key[] => { const to = colour ? colorOf(value) : number(value, NaN), e = easeOf(ease); return to === undefined || Number.isNaN(to) ? [] : [[number(at, 0) / last, to, ...(e ? [e] as const : [])] as Key]; });
    if (keys.length > 1) out[prop] = keys.sort((a, b) => a[0] - b[0]);
  }
  return Object.keys(out).length ? out : undefined;
}
