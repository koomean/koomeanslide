import type { Paint, Pt, SlideElement, TextBody } from '../model/types';

const pt = (p: Pt, k: number): Pt => ({ x: p.x * k, y: p.y * k });

function scaleText(body: TextBody, k: number): TextBody {
  const fx = structuredClone(body.effects);
  for (const part of [fx.shadow, fx.echo]) if (part) { part.dx *= k; part.dy *= k; }
  if (fx.shadow) fx.shadow.blur *= k;
  if (fx.outline) fx.outline.width *= k;
  if (fx.extrude) fx.extrude.depth *= k;
  if (fx.glitch) fx.glitch.offset *= k;
  if (fx.background) { fx.background.padding *= k; fx.background.radius *= k; }
  return {
    ...body, effects: fx, style: { ...body.style, size: body.style.size * k },
    padding: body.padding.map(p => p * k) as TextBody['padding'],
    ...(body.minHeight ? { minHeight: body.minHeight * k } : {}),
    paragraphs: body.paragraphs.map(p => ({
      ...p, spaceBefore: p.spaceBefore * k, spaceAfter: p.spaceAfter * k,
      runs: p.runs.map(r => (r.style?.size ? { ...r, style: { ...r.style, size: r.style.size * k } } : r)),
    })),
  };
}

/** A copy that is k times as large in every respect: outlines, text, shadows. Its corner is scaled about the parent's. */
export function scaledCopy<T extends SlideElement>(el: T, k: number): T {
  const out: SlideElement = { ...(el as SlideElement), x: el.x * k, y: el.y * k, w: el.w * k, h: el.h * k };
  if (out.shadow) out.shadow = { ...out.shadow, dx: out.shadow.dx * k, dy: out.shadow.dy * k, blur: out.shadow.blur * k, spread: out.shadow.spread * k };
  if (out.glass) out.glass = { ...out.glass, blur: out.glass.blur * k };
  if (out.blur) out.blur *= k;
  if (out.type === 'group') { out.children = out.children.map(c => scaledCopy(c, k)); return out as T; }
  if (out.stroke) out.stroke = { ...out.stroke, width: out.stroke.width * k };
  if (out.type === 'line') {
    out.a = pt(out.a, k); out.b = pt(out.b, k);
    if (out.c1) out.c1 = pt(out.c1, k);
    if (out.c2) out.c2 = pt(out.c2, k);
  } else if (out.type === 'text') {
    out.text = scaleText(out.text, k);
    if (out.radius) out.radius *= k;
  } else if (out.type === 'shape' && out.text) out.text = scaleText(out.text, k);
  return out as T;
}

/** Fields that say where an element is or what it is called, not what it looks like. */
const PLACE = new Set(['id', 'name', 'morphKey', 'link', 'alt', 'locked', 'x', 'y', 'rotation', 'opacity']);
const NAMES = new Set(['id', 'name', 'morphKey', 'link', 'alt', 'locked']);

function alike(a: unknown, b: unknown, skip: Set<string>, slack: number): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= slack;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => alike(v, b[i], NAMES, slack));
  const p = a as Record<string, unknown>, q = b as Record<string, unknown>;
  for (const key of new Set([...Object.keys(p), ...Object.keys(q)])) if (!skip.has(key) && !alike(p[key], q[key], NAMES, slack)) return false;
  return true;
}

/**
 * How many times larger b is than a when they look the same otherwise, wherever they are and however they are turned.
 * Null when they differ, so one cannot stand in for the other.
 */
export function sameLook(a: SlideElement, b: SlideElement): number | null {
  if (a.type !== b.type) return null;
  const k = a.w >= a.h ? b.w / a.w : b.h / a.h;
  if (!Number.isFinite(k) || k <= 0) return null;
  return alike(Math.abs(k - 1) < 1e-6 ? a : scaledCopy(a, k), b, PLACE, 0.02 * Math.max(1, k)) ? k : null;
}

/** Opacity of a colour paint, for elements recoloured by an animation. */
export const solidPaint = (color: string): Paint => ({ type: 'solid', color });
