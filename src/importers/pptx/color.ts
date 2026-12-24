import type { Color, Theme, ThemeColorKey } from '../../model/types';
import { parseHex, toHex, type Rgba } from '../../model/color';
import { attr, children, local, num } from './xml';

/** Theme slots by their OOXML names: dk1, lt1, dk2, lt2, accent1..6, hlink, folHlink. */
export type Scheme = Record<string, string>;

const NAMED: Record<string, string> = Object.fromEntries((
  'aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 '
  + 'blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 '
  + 'chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b '
  + 'darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkkhaki:bdb76b darkmagenta:8b008b '
  + 'darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f '
  + 'darkslateblue:483d8b darkslategray:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff '
  + 'dimgray:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc '
  + 'ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f honeydew:f0fff0 '
  + 'hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 '
  + 'lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgreen:90ee90 '
  + 'lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 '
  + 'lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 '
  + 'mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370d8 mediumseagreen:3cb371 '
  + 'mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 '
  + 'mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 '
  + 'olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 '
  + 'paleturquoise:afeeee papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 '
  + 'purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 '
  + 'sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd '
  + 'slategray:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 '
  + 'turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32 '
  + 'lightgoldenrodyellow:fafad2 '
).trim().split(' ').map(pair => pair.split(':') as [string, string]));

const KEYS: Record<string, ThemeColorKey> = {
  bg1: 'bg', tx1: 'text', bg2: 'bg2', tx2: 'text2',
  accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6',
};
const DEFAULT_MAP: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const toLinear = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const toGamma = (v: number) => { const c = clamp01(v); return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); };

interface Hsl { h: number; s: number; l: number }

export function rgbToHsl({ r, g, b }: Rgba): Hsl {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z), min = Math.min(x, y, z), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (l > 0.5 ? 2 - max - min : max + min);
  const h = max === x ? (y - z) / d + (y < z ? 6 : 0) : max === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h / 6, s, l };
}

export function hslToRgb({ h, s, l }: Hsl, a = 1): Rgba {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    const u = ((t % 1) + 1) % 1;
    return 255 * (u < 1 / 6 ? p + (q - p) * 6 * u : u < 0.5 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p);
  };
  return { r: f(h + 1 / 3), g: f(h), b: f(h - 1 / 3), a };
}

/** Applies the colour's modifiers in the order they are written, as PowerPoint does. */
function transform(start: Rgba, el: Element): Rgba {
  let c = { ...start };
  const hsl = (change: (v: Hsl) => void) => {
    const v = rgbToHsl(c);
    change(v);
    c = hslToRgb({ h: v.h, s: clamp01(v.s), l: clamp01(v.l) }, c.a);
  };
  const linear = (f: (v: number) => number) => { c = { r: toGamma(f(toLinear(c.r))), g: toGamma(f(toLinear(c.g))), b: toGamma(f(toLinear(c.b))), a: c.a }; };
  for (const t of children(el)) {
    const raw = num(t, 'val');
    const v = (raw ?? 100_000) / 100_000;
    switch (local(t)) {
      case 'alpha': c.a = clamp01(v); break;
      case 'alphaMod': c.a = clamp01(c.a * v); break;
      case 'alphaOff': c.a = clamp01(c.a + v); break;
      case 'lumMod': hsl(x => { x.l *= v; }); break;
      case 'lumOff': hsl(x => { x.l += v; }); break;
      case 'lum': hsl(x => { x.l = v; }); break;
      case 'satMod': hsl(x => { x.s *= v; }); break;
      case 'satOff': hsl(x => { x.s += v; }); break;
      case 'sat': hsl(x => { x.s = v; }); break;
      case 'hueMod': hsl(x => { x.h *= v; }); break;
      case 'hueOff': hsl(x => { x.h += (raw ?? 0) / 21_600_000; }); break;
      case 'hue': hsl(x => { x.h = (raw ?? 0) / 21_600_000; }); break;
      case 'tint': linear(x => x * v + (1 - v)); break;
      case 'shade': linear(x => x * v); break;
      case 'comp': hsl(x => { x.h += 0.5; }); break;
      case 'inv': c = { r: 255 - c.r, g: 255 - c.g, b: 255 - c.b, a: c.a }; break;
      case 'gray': { const y = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b; c = { r: y, g: y, b: y, a: c.a }; break; }
    }
  }
  return c;
}

const COLOR_NAMES = new Set(['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'hslClr', 'scrgbClr']);

/** Reads colours of one slide: its theme, its colour map, and the deck theme it may refer to. */
export class ColorReader {
  readonly scheme: Scheme;
  readonly map: Record<string, string>;
  private refs: Theme['colors'] | null;

  constructor(scheme: Scheme, map: Record<string, string> | null, refs: Theme['colors'] | null) {
    this.scheme = scheme;
    this.map = map ?? DEFAULT_MAP;
    this.refs = refs;
  }

  /** Literal colour of a scheme name such as tx1, dk2 or accent3. */
  slot(name: string): string | undefined { return this.scheme[this.map[name] ?? name]; }

  /** '@accent1' while the deck theme has the same colour there, so changing the theme later recolours it. */
  private named(name: string): Color | undefined {
    const literal = this.slot(name);
    if (!literal) return undefined;
    const key = KEYS[name] ?? Object.entries(KEYS).find(([n]) => (this.map[n] ?? n) === name)?.[1];
    return key && this.refs?.[key] === literal ? `@${key}` : literal;
  }

  /** The colour element inside `holder`, for example inside solidFill. */
  within(holder: Element | null | undefined, placeholder?: Color): Color | undefined {
    const el = children(holder).find(c => COLOR_NAMES.has(local(c)));
    return el && this.read(el, placeholder);
  }

  read(el: Element, placeholder?: Color): Color | undefined {
    const val = attr(el, 'val') ?? '';
    let base: Color | undefined;
    switch (local(el)) {
      case 'srgbClr': base = /^[0-9a-f]{6}$/i.test(val) ? `#${val.toLowerCase()}` : undefined; break;
      case 'schemeClr': base = val === 'phClr' ? placeholder : this.named(val); break;
      case 'sysClr': {
        const last = attr(el, 'lastClr') ?? '';
        base = /^[0-9a-f]{6}$/i.test(last) ? `#${last.toLowerCase()}` : /window$|face$/i.test(val) ? '#ffffff' : '#000000';
        break;
      }
      case 'prstClr': {
        const name = val.toLowerCase().replace(/^dk/, 'dark').replace(/^lt/, 'light').replace(/^med(?!ium)/, 'medium').replace('grey', 'gray');
        base = NAMED[name] ? `#${NAMED[name]}` : undefined;
        break;
      }
      case 'hslClr':
        base = toHex(hslToRgb({ h: (num(el, 'hue') ?? 0) / 21_600_000, s: (num(el, 'sat') ?? 0) / 100_000, l: (num(el, 'lum') ?? 0) / 100_000 }));
        break;
      case 'scrgbClr': {
        const f = (k: string) => toGamma((num(el, k) ?? 0) / 100_000);
        base = toHex({ r: f('r'), g: f('g'), b: f('b'), a: 1 });
        break;
      }
    }
    if (!base) return undefined;
    if (!children(el).length) return base;
    return toHex(transform(parseHex(this.literal(base)), el));
  }

  /** Theme references turned into plain colours. */
  literal(color: Color): string {
    return color.startsWith('@') ? this.refs?.[color.slice(1) as ThemeColorKey] ?? '#000000' : color;
  }
}

/** Colour map of a master, or an override of a layout or slide. */
export function readColorMap(el: Element | null | undefined): Record<string, string> | null {
  if (!el) return null;
  const out: Record<string, string> = { ...DEFAULT_MAP };
  for (const key of ['bg1', 'tx1', 'bg2', 'tx2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink']) {
    const v = attr(el, key);
    if (v) out[key] = v;
  }
  return out;
}
