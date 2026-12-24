import type { Color, Paint, Theme, ThemeColorKey } from './types';

export const THEME_COLOR_KEYS: ThemeColorKey[] = [
  'bg', 'text', 'bg2', 'text2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6',
];

const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;
const REF = /^@(bg|text|bg2|text2|accent[1-6])$/;

/** True only for the forms the model allows, so a colour can never carry url() or other CSS. */
export function isColor(value: unknown): value is Color {
  return typeof value === 'string' && (value === 'transparent' || HEX.test(value) || REF.test(value));
}

/** Turns a model colour into a literal '#rrggbb', '#rrggbbaa' or 'transparent'. */
export function resolveColor(theme: Theme, color: Color | undefined, fallback = '#000000'): string {
  if (!color) return fallback;
  if (color === 'transparent' || HEX.test(color)) return color;
  const ref = REF.exec(color);
  if (ref) {
    const literal = theme.colors[ref[1] as ThemeColorKey];
    return HEX.test(literal) ? literal : fallback;
  }
  return fallback;
}

export interface Rgba { r: number; g: number; b: number; a: number }

export function parseHex(hex: string): Rgba {
  if (hex === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (!HEX.test(hex)) return { r: 0, g: 0, b: 0, a: 1 };
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return { r: n(1), g: n(3), b: n(5), a: hex.length === 9 ? n(7) / 255 : 1 };
}

export function toHex({ r, g, b, a }: Rgba): string {
  const h = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}${a >= 0.999 ? '' : h(a * 255)}`;
}

/** Linear mix in sRGB. t = 0 gives a. */
export function mixColor(a: string, b: string, t: number): string {
  const p = parseHex(a), q = parseHex(b);
  // Fading from or to transparent keeps the visible colour instead of passing through black.
  if (p.a === 0) Object.assign(p, { r: q.r, g: q.g, b: q.b });
  if (q.a === 0) Object.assign(q, { r: p.r, g: p.g, b: p.b });
  const m = (x: number, y: number) => x + (y - x) * t;
  return toHex({ r: m(p.r, q.r), g: m(p.g, q.g), b: m(p.b, q.b), a: m(p.a, q.a) });
}

export function withAlpha(hex: string, alpha: number): string {
  return toHex({ ...parseHex(hex), a: Math.min(1, Math.max(0, alpha)) });
}

/** WCAG relative luminance, 0 dark to 1 light. */
export function luminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function paintColor(theme: Theme, paint: Paint, fallback = '#ffffff'): string {
  if (paint.type === 'solid') return resolveColor(theme, paint.color, fallback);
  if (paint.type === 'linear' || paint.type === 'radial') return resolveColor(theme, paint.stops[0]?.color, fallback);
  return fallback;
}
