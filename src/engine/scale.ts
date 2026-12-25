/**
 * Even scaling of what is on a slide. This is the only place that knows which fields are measured in px, so a new field of
 * that kind has to be added here. Resizing one element is something else: that keeps outlines and shadows, see resizeElement.
 */
import type { Animation, Pt, SlideElement, TextBody, TextEffects } from '../model/types';
import { pixelsOf } from './effects/options';
import { effectOf } from './presets';

const pt = (p: Pt, k: number): Pt => ({ x: p.x * k, y: p.y * k });

function scaleEffects(fx: TextEffects, k: number): TextEffects {
  const out = { ...fx };
  if (out.outline) out.outline = { ...out.outline, width: out.outline.width * k };
  if (out.shadow) out.shadow = { ...out.shadow, dx: out.shadow.dx * k, dy: out.shadow.dy * k, blur: out.shadow.blur * k };
  if (out.echo) out.echo = { ...out.echo, dx: out.echo.dx * k, dy: out.echo.dy * k };
  if (out.extrude) out.extrude = { ...out.extrude, depth: out.extrude.depth * k };
  if (out.glitch) out.glitch = { ...out.glitch, offset: out.glitch.offset * k };
  if (out.background) out.background = { ...out.background, padding: out.background.padding * k, radius: out.background.radius * k };
  return out;
}

const scaleText = (body: TextBody, k: number): TextBody => ({
  ...body, effects: scaleEffects(body.effects, k), style: { ...body.style, size: body.style.size * k },
  padding: body.padding.map(p => p * k) as TextBody['padding'],
  ...(body.minHeight ? { minHeight: body.minHeight * k } : {}),
  paragraphs: body.paragraphs.map(p => ({
    ...p, spaceBefore: p.spaceBefore * k, spaceAfter: p.spaceAfter * k,
    runs: p.runs.map(r => (r.style?.size ? { ...r, style: { ...r.style, size: r.style.size * k } } : r)),
  })),
});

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
  } else if (out.type === 'image') {
    if (out.filters.blur) out.filters = { ...out.filters, blur: out.filters.blur * k };
  } else if (out.type === 'text') {
    out.text = scaleText(out.text, k);
    if (out.radius) out.radius *= k;
  } else if (out.text) out.text = scaleText(out.text, k);
  return out as T;
}

/** The same in place, also for an Immer draft. */
export const scaleElement = (el: SlideElement, k: number): void => { Object.assign(el, scaledCopy(el, k)); };

/** Movement and blur of an animation, for an element that was scaled by k. Mutates. */
export function scaleAnimation(a: Animation, k: number): void {
  for (const n of a.path?.nodes ?? []) for (const p of [n, n.hin, n.hout]) if (p) { p.x *= k; p.y *= k; }
  for (const { prop, keys } of a.tracks ?? []) {
    if (prop === 'x' || prop === 'y' || prop === 'blur') for (const key of keys) if (typeof key.value === 'number') key.value *= k;
  }
  // Written even where the default was meant, because the default itself does not scale.
  for (const [key, value] of pixelsOf(effectOf(a)?.options ?? [], a)) a.options[key] = value * k;
}
