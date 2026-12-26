import { grouped, Page } from '../home/templates/kit';
import { luminance, mixColor, resolveColor, withAlpha } from '../model/color';
import { makeText, makeTextElement, NONE, presetShape, solid } from '../model/factory';
import type { Color, Paint, Rect, Run, ShapeElement, SlideElement, TextBody, TextElement, TextStyle, Theme } from '../model/types';
import { textHeight, textWidth } from '../render/text/layout';
import { FONTS } from '../fonts';
import { findIcon, iconShape, type IconSet } from './icons';

export const W = 1280, H = 720, MX = 72, MY = 56;

export interface Say extends Partial<Omit<TextStyle, 'baseline'>> { align?: 'left' | 'center' | 'right'; lh?: number; v?: TextBody['vAlign']; gap?: number }

/** WCAG contrast of two opaque colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const BOLD = /\*\*([^*\n]+)\*\*|__([^_\n]+)__/g;
/** **Words** between stars are set bold, the way assistants write them. */
function runsOf(text: string, weight: number): Run[] {
  const out: Run[] = [];
  let from = 0;
  for (const m of text.matchAll(BOLD)) {
    if (m.index > from) out.push({ text: text.slice(from, m.index) });
    out.push({ text: m[1] ?? m[2], ...(weight < 600 && { style: { weight: 700 } }) });
    from = m.index + m[0].length;
  }
  if (from < text.length || !out.length) out.push({ text: text.slice(from) });
  return out;
}

export function bodyOf(words: string, { align, lh, v, gap, ...style }: Say, fixed: boolean): TextBody {
  const body = makeText(words, style, { align: align ?? 'left', lineHeight: lh ?? 1.45, spaceAfter: gap ?? 0 }, { padding: [0, 0, 0, 0], fit: fixed ? 'shrink' : 'height', vAlign: v ?? 'top' });
  for (const p of body.paragraphs) p.runs = runsOf(p.runs[0].text, style.weight ?? 400);
  return body;
}

/** A number stays with the word before it, as in "ครั้งที่ 1" or "ปี 2475". */
const numbered = (words: string): string => words.replace(/ (?=\d{1,4}(?:\s|$))/g, '\u00a0');
const phrasesOf = (words: string): string[] => words.split(/[ \t\n]+/).filter(Boolean);

/** One slide being drawn: the kit of the templates, with text that looks for its own size. */
export class Sheet extends Page {
  readonly colors: Theme;
  private readonly icons: IconSet;
  /** the heaviest cut the heading font has; anything above would be faked by the browser */
  private readonly heaviest: number;
  constructor(theme: Theme, icons: IconSet) {
    super(theme);
    this.colors = theme; this.icons = icons;
    this.heaviest = Math.max(400, ...FONTS.find(f => f.family === theme.fonts.heading)?.weights ?? [900]);
  }
  private body(words: string, type: Say, fixed: boolean): TextBody { return bodyOf(words, type.font === '@heading' && (type.weight ?? 400) > this.heaviest ? { ...type, weight: this.heaviest } : type, fixed); }

  hex(color: Color): string { return resolveColor(this.colors, color); }
  /** A colour of the theme mixed into another, as a plain colour. */
  mix(a: Color, b: Color, t: number): string { return mixColor(this.hex(a), this.hex(b), t); }
  see(color: Color, alpha: number): string { return withAlpha(this.hex(color), alpha); }
  /** The one that reads best on `back`. */
  on(back: Color): Color { const b = this.hex(back); return contrast(this.hex('@bg'), b) >= contrast(this.hex('@text'), b) ? '@bg' : '@text'; }
  /** `color` where it can be read on `back`, or the plain ink of that place. */
  legible(color: Color, back: Color, least = 3): Color { return contrast(this.hex(color), this.hex(back)) >= least ? color : this.on(back); }

  /** The largest size, from `max` down, at which every text fits its room. Texts of one kind on a slide share a size. */
  fit(texts: { words: string; w: number; h: number }[], type: Say, max: number, min: number): number {
    for (let size = max; size > min; size -= size > 40 ? 3 : 1) if (texts.every(t => !t.words || this.fits(t.words, t.w, t.h, { ...type, size }))) return size;
    return min;
  }
  private fits(words: string, w: number, h: number, type: Say): boolean {
    const body = this.body(words, type, false);
    if (textHeight(body, w, this.colors) > h) return false;
    // A word that is wider than its box would be cut in two. Thai and other scripts without spaces find their own breaks.
    const long = words.split(/\s+/).filter(x => x.length > 9 && /^[\p{Script=Latin}\d.,%()/&+-]+$/u.test(x)).sort((a, b) => b.length - a.length)[0];
    return !long || textWidth(this.body(long, type, false), this.colors) <= w;
  }
  /**
   * Breaks a title or a saying that needs several lines where its phrases end. Thai writes no space between words, so a space
   * there is a better place than the end of the line.
   */
  phrased(words: string, w: number, type: Say): string {
    if (!/[\u0e00-\u0e7f]/.test(words) || words.includes('\n') || !/\S\s+\S/.test(words)) return words;
    words = numbered(words);
    const line = this.height('กี่', w, type), natural = Math.round(this.height(words, w, type) / line);
    if (natural < 2 || natural > 5) return words;
    const pack = (room: number): string[] | null => {
      const out: string[] = [];
      for (const phrase of phrasesOf(words)) {
        const last = out.length - 1, longer = last >= 0 ? `${out[last]} ${phrase}` : phrase;
        if (last >= 0 && this.width(longer, type) <= room) out[last] = longer; else if (this.width(phrase, type) <= room) out.push(phrase); else return null;
      }
      return out.length <= natural ? out : null;
    };
    let best = pack(w);
    for (let room = w * 0.95; best && room > w * 0.4; room -= w * 0.05) { const next = pack(room); if (!next) break; best = next; }
    return best ? best.join('\n') : words;
  }
  /** A size a little below `size` at which no phrase of a Thai title is wider than the line, so none has to be broken inside. */
  whole(words: string, w: number, type: Say, size: number): number {
    const phrases = /[\u0e00-\u0e7f]/.test(words) ? phrasesOf(numbered(words)) : [];
    if (phrases.length < 2) return size;
    const widest = Math.max(...phrases.map(p => this.width(p, { ...type, size })));
    return widest <= w ? size : widest * 0.72 <= w ? Math.floor((size * w) / widest) - 1 : size;
  }
  /** The narrowest width that needs no more lines, so the last one is not left with a single word. */
  balance(words: string, w: number, type: Say): number {
    const h = this.height(words, w, type);
    let low = w * 0.5, high = w;
    if (h <= this.height('A', w, type) * 1.2) return w;
    while (high - low > 8) { const mid = (low + high) / 2; if (this.height(words, mid, type) <= h) high = mid; else low = mid; }
    return Math.ceil(high) + 2;
  }
  height(words: string, w: number, type: Say): number { return textHeight(this.body(words, type, false), w, this.colors); }
  width(words: string, type: Say): number { return textWidth(this.body(words, type, false), this.colors); }

  /** Text in a box of its own height, or in a fixed one when `h` is given. */
  say(words: string, x: number, y: number, w: number, type: Say, h?: number, key?: string): TextElement {
    const body = this.body(words, type, h !== undefined), el = makeTextElement(body, x, y, w, h ?? textHeight(body, w, this.colors));
    return this.add(el, key);
  }
  icon(name: string, x: number, y: number, size: number, color: Color, weight = 2): ShapeElement | null {
    const d = name ? findIcon(this.icons, name) : undefined;
    return d ? this.add(iconShape(d, x, y, size, color, weight)) : null;
  }
  has(name: string): boolean { return !!name && findIcon(this.icons, name) !== undefined; }
  /** A box for a picture that the person adds later. The audience never sees it, so what lies under it has to look finished. */
  wanted(box: Rect, words: string, back: Color): ShapeElement {
    const ink = this.on(back), el = presetShape('rect', box.x, box.y, box.w, box.h, { fill: solid(this.see(back, 0.86)), placeholder: 'picture', text: makeText(words, { size: 20, color: ink }, { align: 'center' }, { vAlign: 'middle', fit: 'shrink', padding: [24, 28, 24, 28] }) });
    return this.add(el);
  }
  together(els: SlideElement[]): SlideElement {
    const gone = new Set(els), keep = this.elements.filter(e => !gone.has(e));
    this.elements.splice(0, this.elements.length, ...keep);
    return this.add(grouped(els));
  }
}

export const fillOf = (p: Paint | Color | undefined): Paint => (p === undefined ? NONE : typeof p === 'string' ? solid(p) : p);
/** n equal cells side by side, with a gap. */
export const across = (box: Rect, n: number, gap: number): Rect[] => { const w = (box.w - gap * (n - 1)) / n; return Array.from({ length: n }, (_, i) => ({ ...box, x: box.x + i * (w + gap), w })); };
export const down = (box: Rect, n: number, gap: number): Rect[] => { const h = (box.h - gap * (n - 1)) / n; return Array.from({ length: n }, (_, i) => ({ ...box, y: box.y + i * (h + gap), h })); };
export const inset = (b: Rect, x: number, y = x): Rect => ({ x: b.x + x, y: b.y + y, w: b.w - 2 * x, h: b.h - 2 * y });
