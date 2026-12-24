import type { Color, GradientStop, Paint, Shadow, Stroke } from '../../model/types';
import { mixColor, withAlpha } from '../../model/color';
import { note, px, type Ctx } from './context';
import { attr, child, children, local, num, path } from './xml';

const FILLS = new Set(['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill']);

/** The fill element of a shape's properties, or undefined when it says nothing and the style decides. */
export const fillElement = (props: Element | null | undefined): Element | undefined => children(props).find(c => FILLS.has(local(c)));

export interface PictureFill { part?: string; crop: { l: number; t: number; r: number; b: number }; tile: boolean; opacity: number; blip?: Element }

/** The picture a blipFill shows. An SVG version is preferred, as PowerPoint keeps only a small bitmap beside it. */
export function readBlip(ctx: Ctx, fill: Element | undefined): PictureFill {
  const blip = child(fill, 'blip');
  const svg = children(path(blip, 'extLst'), 'ext').map(e => child(e, 'svgBlip')).find(Boolean);
  const target = (id: string | undefined) => {
    const rel = ctx.job.pkg.rel(ctx.part, id);
    if (rel?.external) { note(ctx, 'picture-linked'); return undefined; }
    return rel?.target;
  };
  const embed = target(attr(blip, 'r:embed'));
  const vector = target(attr(svg, 'r:embed'));
  if (!embed && !vector && attr(blip, 'r:link')) note(ctx, 'picture-linked');
  const src = child(fill, 'srcRect');
  const f = (el: Element | undefined, k: string) => (num(el, k) ?? 0) / 100_000;
  const alpha = child(blip, 'alphaModFix');
  return {
    part: vector ?? embed, crop: { l: f(src, 'l'), t: f(src, 't'), r: f(src, 'r'), b: f(src, 'b') },
    tile: !!child(fill, 'tile'), opacity: alpha ? Math.min(1, Math.max(0, (num(alpha, 'amt') ?? 100_000) / 100_000)) : 1, blip,
  };
}

/** Stores the picture of a blipFill, falling back from an SVG to its bitmap. */
export async function storeBlip(ctx: Ctx, fill: Element | undefined): Promise<{ assetId: string; w: number; h: number; info: PictureFill } | null> {
  const info = readBlip(ctx, fill);
  if (!info.part) return null;
  let asset = await ctx.job.picture(info.part, ctx.slide);
  if (!asset) {
    const bitmap = ctx.job.pkg.rel(ctx.part, attr(info.blip, 'r:embed'));
    if (bitmap && !bitmap.external && bitmap.target !== info.part) asset = await ctx.job.picture(bitmap.target, ctx.slide);
  }
  return asset ? { assetId: asset.id, w: asset.w ?? 0, h: asset.h ?? 0, info } : null;
}

function readStops(ctx: Ctx, grad: Element, placeholder?: Color): GradientStop[] {
  return children(child(grad, 'gsLst'), 'gs')
    .map(gs => ({ at: Math.min(1, Math.max(0, (num(gs, 'pos') ?? 0) / 100_000)), color: ctx.colors.within(gs, placeholder) ?? '#000000' }))
    .sort((a, b) => a.at - b.at).slice(0, 64);
}

function gradient(ctx: Ctx, grad: Element, placeholder?: Color): Paint {
  const stops = readStops(ctx, grad, placeholder);
  if (!stops.length) return { type: 'none' };
  if (stops.length === 1) return { type: 'solid', color: stops[0].color };
  const around = child(grad, 'path');
  if (!around) return { type: 'linear', angle: ((num(child(grad, 'lin'), 'ang') ?? 0) / 60_000) % 360, stops };
  const to = child(around, 'fillToRect');
  const f = (k: string) => (num(to, k) ?? 0) / 100_000;
  const cx = (f('l') + 1 - f('r')) / 2, cy = (f('t') + 1 - f('b')) / 2;
  // PowerPoint's gradient reaches the farthest corner of the shape.
  const r = Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy));
  return { type: 'radial', cx, cy, r, stops };
}

/**
 * @param placeholder colour that stands for phClr when a theme style is applied
 */
export async function readFill(ctx: Ctx, el: Element | undefined, placeholder?: Color): Promise<Paint> {
  if (!el) return { type: 'none' };
  switch (local(el)) {
    case 'solidFill': {
      const color = ctx.colors.within(el, placeholder);
      return color ? { type: 'solid', color } : { type: 'none' };
    }
    case 'gradFill': return gradient(ctx, el, placeholder);
    case 'pattFill': {
      const fg = ctx.colors.within(child(el, 'fgClr'), placeholder) ?? '#000000', bg = ctx.colors.within(child(el, 'bgClr'), placeholder) ?? '#ffffff';
      note(ctx, 'pattern-fill', attr(el, 'prst'));
      const share = /^pct(\d+)$/.exec(attr(el, 'prst') ?? '');
      return { type: 'solid', color: mixColor(ctx.colors.literal(bg), ctx.colors.literal(fg), share ? Number(share[1]) / 100 : 0.35) };
    }
    case 'blipFill': {
      const stored = await storeBlip(ctx, el);
      return stored ? { type: 'image', assetId: stored.assetId, fit: stored.info.tile ? 'tile' : 'stretch', opacity: stored.info.opacity } : { type: 'none' };
    }
    case 'grpFill': return ctx.groupFill ? readFill(ctx, ctx.groupFill, placeholder) : { type: 'none' };
    default: return { type: 'none' };
  }
}

const DASHES: Record<string, Stroke['dash']> = {
  solid: 'solid', dot: 'dot', sysDot: 'dot', dash: 'dash', sysDash: 'dash', lgDash: 'longdash',
  dashDot: 'dashdot', sysDashDot: 'dashdot', lgDashDot: 'dashdot', lgDashDotDot: 'dashdot', sysDashDotDot: 'dashdot',
};

/** Merges a line's own properties over those of its theme style. undefined means no line. */
export async function readLine(ctx: Ctx, own: Element | undefined, style?: Element, placeholder?: Color): Promise<Stroke | undefined> {
  if (!own && !style) return undefined;
  const fill = fillElement(own) ?? fillElement(style);
  if (!fill || local(fill) === 'noFill') return undefined;
  const paint = await readFill(ctx, fill, placeholder);
  if (paint.type === 'none') return undefined;
  const pick = (name: string) => child(own, name) ?? child(style, name);
  const cap = attr(own, 'cap') ?? attr(style, 'cap');
  const compound = attr(own, 'cmpd') ?? attr(style, 'cmpd');
  if (compound && compound !== 'sng') note(ctx, 'line-style', compound);
  const preset = attr(pick('prstDash'), 'val');
  return {
    paint, width: Math.max(0.25, px(ctx, num(own, 'w') ?? num(style, 'w') ?? 9525)),
    dash: preset ? DASHES[preset] ?? 'dash' : pick('custDash') ? 'dash' : 'solid',
    cap: cap === 'rnd' ? 'round' : cap === 'sq' ? 'square' : 'butt',
    join: pick('bevel') ? 'bevel' : pick('miter') ? 'miter' : 'round',
  };
}

export interface Effects { shadow?: Shadow; blur?: number; glow?: { color: Color; size: number } }

/** Shadows and glows. What has no counterpart is noted. */
export function readEffects(ctx: Ctx, list: Element | undefined, placeholder?: Color): Effects {
  const out: Effects = {};
  if (!list) return out;
  const outer = child(list, 'outerShdw') ?? child(list, 'prstShdw');
  if (outer) {
    const angle = ((num(outer, 'dir') ?? 0) / 60_000) * (Math.PI / 180), distance = px(ctx, num(outer, 'dist') ?? 0);
    out.shadow = {
      dx: round(Math.cos(angle) * distance), dy: round(Math.sin(angle) * distance), blur: round(px(ctx, num(outer, 'blurRad') ?? 0)), spread: 0,
      color: ctx.colors.within(outer, placeholder) ?? '#00000066',
    };
  }
  const glow = child(list, 'glow');
  if (glow) {
    const color = ctx.colors.within(glow, placeholder) ?? '#ffffff', size = round(px(ctx, num(glow, 'rad') ?? 0));
    out.glow = { color, size };
    // One shadow per element: a glow is drawn as a shadow without an offset.
    if (!out.shadow) out.shadow = { dx: 0, dy: 0, blur: size, spread: round(size / 4), color };
    else note(ctx, 'effect-simplified', 'glow');
  }
  const blur = child(list, 'blur');
  if (blur) out.blur = round(px(ctx, num(blur, 'rad') ?? 0) / 2);
  for (const name of ['reflection', 'innerShdw', 'softEdge']) if (child(list, name)) note(ctx, 'effect-simplified', name);
  return out;
}

const round = (v: number) => Math.round(v * 100) / 100;

/** One colour that stands for a paint, for places that take only a colour. */
export function paintToColor(paint: Paint): Color | undefined {
  if (paint.type === 'solid') return paint.color;
  if (paint.type === 'linear' || paint.type === 'radial') return paint.stops[0]?.color;
  return paint.type === 'image' ? withAlpha('#808080', paint.opacity) : undefined;
}
