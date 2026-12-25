import { mixColor, resolveColor, withAlpha } from '../model/color';
import { isUnseen } from '../model/placeholder';
import type {
  Color, ElementBase, Geometry, GradientStop, GroupElement, ImageElement, LineElement, Paint, PathNode, Pt, Run, ShapeElement,
  Slide, SlideElement, Stroke, SubPath, TextBody, TextElement, TextStyle, Theme,
} from '../model/types';
import { presetInset } from '../render/shapes';
import { blendOutlines } from './blend';

export interface MorphMatch {
  pairs: [SlideElement, SlideElement][];
  leaving: SlideElement[];
  entering: SlideElement[];
}

/** Finds the elements that are the same thing on both slides: by morph key, then by type and name, then by picture. */
function match(from: SlideElement[], to: SlideElement[]): MorphMatch {
  const a = from.filter(e => !isUnseen(e)), b = to.filter(e => !isUnseen(e));
  const partner = new Map<SlideElement, SlideElement>(), taken = new Set<SlideElement>();
  const pass = (key: (e: SlideElement) => string | null): void => {
    const waiting = new Map<string, SlideElement[]>();
    for (const el of a) {
      const k = taken.has(el) ? null : key(el);
      if (k === null) continue;
      const list = waiting.get(k);
      if (list) list.push(el); else waiting.set(k, [el]);
    }
    for (const el of b) {
      const k = partner.has(el) ? null : key(el), hit = k === null ? undefined : waiting.get(k)?.shift();
      if (hit) { partner.set(el, hit); taken.add(hit); }
    }
  };
  pass(e => (e.morphKey ? `${e.type} ${e.morphKey}` : null));
  pass(e => (e.name ? `${e.type} ${e.name}` : null));
  pass(e => (e.type === 'image' ? e.assetId : null));
  return {
    pairs: b.filter(e => partner.has(e)).map(e => [partner.get(e)!, e]),
    leaving: a.filter(e => !taken.has(e)),
    entering: b.filter(e => !partner.has(e)),
  };
}

export const matchMorph = (from: Slide, to: Slide): MorphMatch => match(from.elements, to.elements);

/* ---------------------------------------------------------- interpolation */

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixPt = (a: Pt, b: Pt, t: number): Pt => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** The nearer way round. */
const turn = (a: number, b: number, t: number): number => a + ((((b - a) % 360) + 540) % 360 - 180) * t;

type Gradient = Extract<Paint, { type: 'linear' | 'radial' }>;
const isGradient = (p: Paint): p is Gradient => p.type === 'linear' || p.type === 'radial';

function colorAt(stops: GradientStop[], at: number, theme: Theme): string {
  const list = [...stops].sort((a, b) => a.at - b.at);
  if (!list.length) return 'transparent';
  const next = list.findIndex(s => s.at >= at);
  if (next === 0) return resolveColor(theme, list[0].color);
  if (next < 0) return resolveColor(theme, list[list.length - 1].color);
  const a = list[next - 1], b = list[next];
  return mixColor(resolveColor(theme, a.color), resolveColor(theme, b.color), b.at > a.at ? (at - a.at) / (b.at - a.at) : 1);
}

function mixStops(a: GradientStop[], b: GradientStop[], t: number, theme: Theme): GradientStop[] {
  if (a.length === b.length) {
    return a.map((s, i) => ({ at: mix(s.at, b[i].at, t), color: mixColor(resolveColor(theme, s.color), resolveColor(theme, b[i].color), t) }));
  }
  const places = [...new Set([...a, ...b].map(s => s.at))].sort((x, y) => x - y);
  return places.map(at => ({ at, color: mixColor(colorAt(a, at, theme), colorAt(b, at, theme), t) }));
}

/** Kinds of paint that cannot be blended switch halfway. */
export function mixPaint(a: Paint, b: Paint, t: number, theme: Theme): Paint {
  const flat = (p: Paint): string | null => (p.type === 'none' ? 'transparent' : p.type === 'solid' ? resolveColor(theme, p.color) : null);
  const ca = flat(a), cb = flat(b);
  if (a.type === 'none' && b.type === 'none') return b;
  if (ca !== null && cb !== null) return { type: 'solid', color: mixColor(ca, cb, t) };
  if (isGradient(a) && cb !== null) return { ...a, stops: a.stops.map(s => ({ at: s.at, color: mixColor(resolveColor(theme, s.color), cb, t) })) };
  if (ca !== null && isGradient(b)) return { ...b, stops: b.stops.map(s => ({ at: s.at, color: mixColor(ca, resolveColor(theme, s.color), t) })) };
  if (a.type === 'linear' && b.type === 'linear') return { type: 'linear', angle: turn(a.angle, b.angle, t), stops: mixStops(a.stops, b.stops, t, theme) };
  if (a.type === 'radial' && b.type === 'radial') {
    return { type: 'radial', cx: mix(a.cx, b.cx, t), cy: mix(a.cy, b.cy, t), r: mix(a.r, b.r, t), stops: mixStops(a.stops, b.stops, t, theme) };
  }
  if (isGradient(a) && isGradient(b)) return { ...(t < 0.5 ? a : b), stops: mixStops(a.stops, b.stops, t, theme) };
  if (a.type === 'image' && b.type === 'image' && a.assetId === b.assetId) return { ...b, opacity: mix(a.opacity, b.opacity, t) };
  if (a.type === 'image' && b.type === 'none') return { ...a, opacity: a.opacity * (1 - t) };
  if (a.type === 'none' && b.type === 'image') return { ...b, opacity: b.opacity * t };
  return t < 0.5 ? a : b;
}

function mixStroke(a: Stroke | undefined, b: Stroke | undefined, t: number, theme: Theme): Stroke | undefined {
  if (!a && !b) return undefined;
  const style = b ?? a!, from = a ?? { ...style, width: 0 }, to = b ?? { ...style, width: 0 };
  return { ...(t < 0.5 ? from : to), width: Math.max(0, mix(from.width, to.width, t)), paint: mixPaint(from.paint, to.paint, t, theme) };
}

function mixNode(a: PathNode, b: PathNode, t: number): PathNode {
  const node: PathNode = { ...mixPt(a, b, t), smooth: b.smooth };
  if (a.hin || b.hin) node.hin = mixPt(a.hin ?? a, b.hin ?? b, t);
  if (a.hout || b.hout) node.hout = mixPt(a.hout ?? a, b.hout ?? b, t);
  return node;
}

const scaleNode = (n: PathNode, kx: number, ky: number): PathNode => ({
  ...n, x: n.x * kx, y: n.y * ky,
  hin: n.hin && { x: n.hin.x * kx, y: n.hin.y * ky }, hout: n.hout && { x: n.hout.x * kx, y: n.hout.y * ky },
});

/** A plain rectangle is a rounded one with square corners, so those two blend. */
const asRounded = (g: Geometry): Geometry => (g.kind === 'preset' && g.preset === 'rect' ? { ...g, preset: 'roundRect', adj: { r: 0 } } : g);

type Box = Pick<ElementBase, 'w' | 'h'>;
const sameNodes = (a: SubPath[], b: SubPath[]): boolean => a.length === b.length
  && a.every((s, i) => s.closed === b[i].closed && s.nodes.length === b[i].nodes.length);

function mixGeometry(a: Geometry, b: Geometry, t: number, boxA: Box, boxB: Box): Geometry {
  if (t <= 0 || t >= 1) return t <= 0 ? a : b;
  if (a.kind === 'preset' && b.kind === 'preset') {
    if (a.preset === 'rect' && b.preset === 'rect') return b;
    const p = asRounded(a), q = asRounded(b);
    if (p.kind === 'preset' && q.kind === 'preset' && p.preset === q.preset && Object.keys(p.adj).sort().join() === Object.keys(q.adj).sort().join()) {
      return { ...q, adj: Object.fromEntries(Object.keys(q.adj).map(key => [key, mix(p.adj[key], q.adj[key], t)])) };
    }
  }
  if (a.kind === 'path' && b.kind === 'path' && sameNodes(a.subpaths, b.subpaths)) {
    const kx = a.vw ? b.vw / a.vw : 1, ky = a.vh ? b.vh / a.vh : 1;
    const subpaths: SubPath[] = a.subpaths.map((s, i) => ({
      closed: s.closed, nodes: s.nodes.map((n, j) => mixNode(scaleNode(n, kx, ky), b.subpaths[i].nodes[j], t)),
    }));
    return { ...b, subpaths };
  }
  return blendOutlines(a, b, boxA, boxB, t) ?? (t < 0.5 ? a : b);
}

/** Room a shape keeps free around its text: top, right, bottom, left. */
function insetOf(geom: Geometry, box: Box): [number, number, number, number] {
  if (geom.kind !== 'preset') return [0, 0, 0, 0];
  const { t, r, b, l } = presetInset(geom.preset, box.w, box.h, geom.adj);
  return [t, r, b, l];
}

/* ------------------------------------------------------------------- text */

const content = (body: TextBody): string => body.paragraphs.map(p => p.runs.map(r => r.text).join('')).join('\n');

function mixStyle(a: TextStyle, b: TextStyle, t: number, theme: Theme): TextStyle {
  return {
    ...(t < 0.5 ? a : b),
    size: mix(a.size, b.size, t), letterSpacing: mix(a.letterSpacing, b.letterSpacing, t),
    color: mixColor(resolveColor(theme, a.color), resolveColor(theme, b.color), t),
  };
}

/** Cuts a paragraph's runs at the places where either side starts a new run, so both sides pair up. */
function pairRuns(a: Run[], b: Run[]): [Run, Run][] {
  const out: [Run, Run][] = [];
  let i = 0, j = 0, usedA = 0, usedB = 0;
  while (i < a.length && j < b.length) {
    const restA = a[i].text.length - usedA, restB = b[j].text.length - usedB, n = Math.min(restA, restB);
    if (n > 0 || (a[i].text === '' && b[j].text === '')) {
      const text = b[j].text.slice(usedB, usedB + n);
      out.push([{ ...a[i], text }, { ...b[j], text }]);
    }
    usedA += n; usedB += n;
    if (usedA >= a[i].text.length) { i++; usedA = 0; }
    if (usedB >= b[j].text.length) { j++; usedB = 0; }
  }
  return out;
}

const fadeColor = (color: Color, alpha: number, theme: Theme): string => {
  const literal = resolveColor(theme, color);
  return literal === 'transparent' ? literal : withAlpha(literal, alpha * (literal.length === 9 ? parseInt(literal.slice(7), 16) / 255 : 1));
};

const fadePaint = (paint: Paint, alpha: number, theme: Theme): Paint => {
  if (paint.type === 'solid') return { ...paint, color: fadeColor(paint.color, alpha, theme) };
  if (isGradient(paint)) return { ...paint, stops: paint.stops.map(s => ({ ...s, color: fadeColor(s.color, alpha, theme) })) };
  if (paint.type === 'image') return { ...paint, opacity: paint.opacity * alpha };
  return paint;
};

function fadeText(body: TextBody, alpha: number, theme: Theme): TextBody {
  if (alpha >= 1) return body;
  const fade = (c: Color): string => fadeColor(c, alpha, theme), { effects: fx } = body;
  return {
    ...body,
    style: { ...body.style, color: fade(body.style.color), ...(body.style.highlight ? { highlight: fade(body.style.highlight) } : {}) },
    paragraphs: body.paragraphs.map(p => ({
      ...p,
      runs: p.runs.map(r => (r.style?.color || r.style?.highlight ? {
        ...r,
        style: { ...r.style, ...(r.style.color ? { color: fade(r.style.color) } : {}), ...(r.style.highlight ? { highlight: fade(r.style.highlight) } : {}) },
      } : r)),
    })),
    effects: {
      ...fx,
      ...(fx.fill && { fill: fadePaint(fx.fill, alpha, theme) }),
      ...(fx.outline && { outline: { ...fx.outline, color: fade(fx.outline.color) } }),
      ...(fx.shadow && { shadow: { ...fx.shadow, color: fade(fx.shadow.color) } }),
      ...(fx.neon && { neon: { ...fx.neon, color: fade(fx.neon.color), intensity: fx.neon.intensity * alpha } }),
      ...(fx.glass && { glass: { ...fx.glass, opacity: fx.glass.opacity * alpha, shine: fx.glass.shine * alpha } }),
      ...(fx.echo && { echo: { ...fx.echo, color: fade(fx.echo.color) } }),
      ...(fx.extrude && { extrude: { ...fx.extrude, color: fade(fx.extrude.color) } }),
      ...(fx.glitch && { glitch: { ...fx.glitch, colorA: fade(fx.glitch.colorA), colorB: fade(fx.glitch.colorB) } }),
      ...(fx.background && { background: { ...fx.background, color: fade(fx.background.color) } }),
    },
  };
}

function mixText(a: TextBody | undefined, b: TextBody | undefined, t: number, theme: Theme): TextBody | undefined {
  if (!a && !b) return undefined;
  if (!a) return fadeText(b!, t, theme);
  if (!b) return fadeText(a, 1 - t, theme);
  // Different words cannot blend, so the old ones fade out before the new ones fade in.
  if (content(a) !== content(b) || a.paragraphs.length !== b.paragraphs.length) {
    return t < 0.5 ? fadeText(a, 1 - 2 * t, theme) : fadeText(b, 2 * t - 1, theme);
  }
  const near = t < 0.5 ? a : b;
  return {
    ...near,
    style: mixStyle(a.style, b.style, t, theme),
    padding: [0, 1, 2, 3].map(i => mix(a.padding[i], b.padding[i], t)) as TextBody['padding'],
    paragraphs: a.paragraphs.map((p, i) => {
      const q = b.paragraphs[i];
      return {
        ...(t < 0.5 ? p : q),
        lineHeight: mix(p.lineHeight, q.lineHeight, t), spaceBefore: mix(p.spaceBefore, q.spaceBefore, t), spaceAfter: mix(p.spaceAfter, q.spaceAfter, t),
        runs: pairRuns(p.runs, q.runs).map(([r, s]) => (r.style || s.style
          ? { text: s.text, style: mixStyle({ ...a.style, ...r.style }, { ...b.style, ...s.style }, t, theme) }
          : { text: s.text })),
      };
    }),
  };
}

/* --------------------------------------------------------------- elements */

function mixBase(a: ElementBase, b: ElementBase, t: number, theme: Theme): ElementBase {
  const c = clamp(t), out: ElementBase = {
    ...b,
    x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: Math.max(0, mix(a.w, b.w, t)), h: Math.max(0, mix(a.h, b.h, t)),
    rotation: turn(a.rotation, b.rotation, t), skewX: mix(a.skewX, b.skewX, t), skewY: mix(a.skewY, b.skewY, t),
    flipX: c < 0.5 ? a.flipX : b.flipX, flipY: c < 0.5 ? a.flipY : b.flipY,
    opacity: clamp(mix(a.opacity, b.opacity, t)), blend: c < 0.5 ? a.blend : b.blend,
  };
  if (a.shadow || b.shadow) {
    const p = a.shadow ?? { ...b.shadow!, color: 'transparent' }, q = b.shadow ?? { ...a.shadow!, color: 'transparent' };
    out.shadow = {
      dx: mix(p.dx, q.dx, t), dy: mix(p.dy, q.dy, t), blur: Math.max(0, mix(p.blur, q.blur, t)), spread: mix(p.spread, q.spread, t),
      color: mixColor(resolveColor(theme, p.color), resolveColor(theme, q.color), c),
    };
  }
  if (a.glass || b.glass) {
    const p = a.glass ?? { ...b.glass!, blur: 0, tint: 'transparent', saturation: 1, edge: 0 };
    const q = b.glass ?? { ...a.glass!, blur: 0, tint: 'transparent', saturation: 1, edge: 0 };
    out.glass = {
      blur: Math.max(0, mix(p.blur, q.blur, t)), saturation: Math.max(0, mix(p.saturation, q.saturation, t)), edge: clamp(mix(p.edge, q.edge, t)),
      tint: mixColor(resolveColor(theme, p.tint), resolveColor(theme, q.tint), c),
    };
  }
  if (a.blur || b.blur) out.blur = Math.max(0, mix(a.blur ?? 0, b.blur ?? 0, t));
  return out;
}

/** Control points of any line that is not an elbow, so straight lines bend into curves. */
function handles({ kind, a, b, c1, c2 }: LineElement): [Pt, Pt] {
  if (kind !== 'curve') return [mixPt(a, b, 1 / 3), mixPt(a, b, 2 / 3)];
  const x = (a.x + b.x) / 2; // a curve without control points is drawn as an S, see render/shapes
  return [c1 ?? { x, y: a.y }, c2 ?? { x, y: b.y }];
}

function mixLine(a: LineElement, b: LineElement, t: number, theme: Theme): Partial<LineElement> {
  const near = t < 0.5 ? a : b;
  const out: Partial<LineElement> = {
    kind: near.kind, a: mixPt(a.a, b.a, t), b: mixPt(a.b, b.b, t), c1: undefined, c2: undefined,
    stroke: mixStroke(a.stroke, b.stroke, t, theme)!, startHead: near.startHead, endHead: near.endHead,
  };
  if (a.kind === 'curve' || b.kind === 'curve') {
    const [a1, a2] = handles(a), [b1, b2] = handles(b);
    if (a.kind !== 'elbow' && b.kind !== 'elbow') out.kind = 'curve';
    if (out.kind === 'curve') { out.c1 = mixPt(a1, b1, t); out.c2 = mixPt(a2, b2, t); }
  }
  return out;
}

const mixRect = (a: ImageElement['crop'], b: ImageElement['crop'], t: number): ImageElement['crop'] =>
  ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) });

function mixChildren(a: GroupElement, b: GroupElement, t: number, theme: Theme): SlideElement[] {
  const { pairs, leaving, entering } = match(a.children, b.children);
  const partner = new Map(pairs.map(([p, q]) => [q, p])), fresh = new Set(entering);
  const items = b.children.map(e => {
    const from = partner.get(e);
    if (from) return morphElement(from, e, t, theme);
    return fresh.has(e) ? { ...e, opacity: e.opacity * clamp(2 * t - 1) } : e;
  });
  // What leaves keeps its place in the stack, as in planMorph.
  const placeOf = new Map(pairs.map(([p, q]) => [p, q.id])), gone = new Set(leaving);
  let below: string | undefined;
  for (const e of a.children) {
    if (!gone.has(e)) { below = placeOf.get(e) ?? below; continue; }
    const opacity = e.opacity * clamp(1 - 2 * t);
    if (opacity <= 0) continue;
    items.splice(below === undefined ? 0 : items.findIndex(i => i.id === below) + 1, 0, { ...e, opacity });
    below = e.id;
  }
  return items;
}

/**
 * The element to draw at p between its look on two slides. It carries the id of `b`. p is already eased and may overshoot
 * a little: positions follow it, colours and opacity stay in range.
 */
export function morphElement(a: SlideElement, b: SlideElement, p: number, theme: Theme): SlideElement {
  if (p <= 0 && p > -1e-9) return { ...a, id: b.id };
  if (p === 1) return b;
  const c = clamp(p), base = mixBase(a, b, p, theme);
  if (a.type === 'text' && b.type === 'text') {
    const out: TextElement = { ...b, ...base, text: mixText(a.text, b.text, c, theme)!, fill: mixPaint(a.fill, b.fill, c, theme) };
    out.stroke = mixStroke(a.stroke, b.stroke, c, theme);
    if (a.radius || b.radius) out.radius = Math.max(0, mix(a.radius ?? 0, b.radius ?? 0, p));
    return out;
  }
  if (a.type === 'shape' && b.type === 'shape') {
    const geom = mixGeometry(a.geom, b.geom, c, a, b);
    const out: ShapeElement = { ...b, ...base, geom, fill: mixPaint(a.fill, b.fill, c, theme) };
    out.stroke = mixStroke(a.stroke, b.stroke, c, theme);
    out.text = mixText(a.text, b.text, c, theme);
    if (out.text && geom.kind === 'path' && (a.geom.kind === 'preset' || b.geom.kind === 'preset')) {
      // A blended outline has no text area of its own, so the areas of both shapes are blended into the padding.
      const from = insetOf(a.geom, a), to = insetOf(b.geom, b);
      out.text = { ...out.text, padding: out.text.padding.map((v, i) => v + mix(from[i], to[i], c)) as TextBody['padding'] };
    }
    return out;
  }
  if (a.type === 'image' && b.type === 'image') {
    const f = a.filters, g = b.filters, near = c < 0.5 ? a : b;
    const out: ImageElement = {
      ...b, ...base, assetId: near.assetId, crop: a.assetId === b.assetId ? mixRect(a.crop, b.crop, c) : near.crop,
      mask: mixGeometry(a.mask, b.mask, c, a, b), stroke: mixStroke(a.stroke, b.stroke, c, theme),
      filters: {
        brightness: mix(f.brightness, g.brightness, c), contrast: mix(f.contrast, g.contrast, c), saturation: mix(f.saturation, g.saturation, c),
        hue: mix(f.hue, g.hue, c), blur: mix(f.blur, g.blur, c), grayscale: mix(f.grayscale, g.grayscale, c), sepia: mix(f.sepia, g.sepia, c),
      },
    };
    // Two different pictures: dip out and back in around the change.
    if (a.assetId !== b.assetId) out.opacity *= Math.abs(1 - 2 * c);
    return out;
  }
  if (a.type === 'line' && b.type === 'line') return { ...b, ...base, ...mixLine(a, b, c, theme) };
  if (a.type === 'group' && b.type === 'group') return { ...b, ...base, children: mixChildren(a, b, p, theme) };
  // Different kinds never pair up, but a caller may still ask: hand over halfway.
  return c < 0.5 ? { ...a, ...base, opacity: base.opacity * (1 - 2 * c) } : { ...b, ...base, opacity: base.opacity * (2 * c - 1) };
}
