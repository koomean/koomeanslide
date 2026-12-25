import type { Deck, Id, Pt, Rect, Slide, TextBody, Theme } from '../model/types';
import { parseHex } from '../model/color';
import { isUnseen } from '../model/placeholder';
import { boundsOfPoints, apply, elementMatrix, IDENTITY, multiply, walk, type Mat } from '../model/transform';
import { fontStack } from '../fonts/stack';
import { geometryInset } from '../render/shapes';
import { getMeasurer } from '../render/text/measure';
import { buildScene, type Piece } from '../render/text/scene';
import { clustersOf } from '../render/text/segment';
import { advance } from '../render/text/style';

/** Where a glyph is drawn on the slide: top left, top right, bottom right and bottom left of its own box. */
export type Quad = [Pt, Pt, Pt, Pt];
export interface TextGlyph {
  /** one grapheme cluster */
  text: string;
  /** natural width */
  em: number;
  /** Spaces have none. */
  box?: Quad;
}
/** One line of a slide's text, for files that carry the words under or over a picture of the slide. */
export interface TextLine {
  /** The element it belongs to. The slide number has none. */
  id?: Id;
  /** From the line to the slide. The line starts at 0, 0 and runs to the right along its baseline; down is positive. */
  matrix: Mat;
  size: number;
  /** Stretches of text, one after the other without a gap. `width` is how wide each was drawn. */
  spans: { glyphs: TextGlyph[]; width: number }[];
}

/** As in keySlide: fainter than this is not there. */
export const FAINT = 0.02;
/** Blurred by more than this part of its size, text cannot be read any more. */
export const UNREADABLE = 0.15;

/** `space` takes the scene to the slide. */
function glyphsOf(p: Piece, space: Mat): TextGlyph[] {
  const m = p.matrix ? multiply(space, p.matrix) : space, { size, ascent, descent } = p.style;
  const glyphs = clustersOf(p.text).map((c): TextGlyph => ({ text: /^\s+$/.test(c) ? ' ' : c, em: Math.max(0, advance(c, 0, p.style) / size) }));
  const natural = glyphs.reduce((n, g) => n + g.em, 0), top = p.y - Math.min(ascent, size), bottom = p.y + Math.min(descent, size * 0.3);
  let x = p.x;
  for (const g of glyphs) {
    const left = x, right = x += natural > 0 ? (g.em / natural) * p.width : 0;
    if (g.text !== ' ') g.box = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }].map(c => apply(m, c)) as Quad;
  }
  return glyphs;
}

const hasEffects = (body: TextBody): boolean => Object.values(body.effects).some(Boolean);

/**
 * The text of a slide, in the order of its elements, back to front. `slide` comes from keySlide. What is hidden, clear, blurred
 * beyond reading or beside the slide is left out. What lies under something else is still there, see withoutCovered.
 */
export function textLines(deck: Pick<Deck, 'size' | 'theme' | 'settings' | 'slides'>, slide: Slide): TextLine[] {
  const { w, h } = deck.size, lines: TextLine[] = [], shown = new Map<Id, number>(), blurs = new Map<Id, number>();
  walk(slide.elements, (el, parent, matrix) => {
    const opacity = isUnseen(el) ? 0 : (parent ? shown.get(parent.id) ?? 0 : 1) * el.opacity;
    const blur = Math.max(el.blur ?? 0, parent ? blurs.get(parent.id) ?? 0 : 0);
    shown.set(el.id, opacity);
    blurs.set(el.id, blur);
    if (opacity < FAINT || (el.type !== 'text' && el.type !== 'shape') || !el.text) return;
    const inset = el.type === 'shape' ? geometryInset(el.geom, el.w, el.h) : { l: 0, t: 0, r: 0, b: 0 };
    const place = multiply(multiply(matrix, elementMatrix(el)), [1, 0, 0, 1, inset.l, inset.t]);
    for (const line of bodyLines(el.text, Math.max(1, el.w - inset.l - inset.r), Math.max(1, el.h - inset.t - inset.b), deck.theme, place)) {
      if (blur < line.size * UNREADABLE) lines.push({ id: el.id, ...line });
    }
  });
  const number = deck.settings.showSlideNumbers ? deck.slides.findIndex(s => s.id === slide.id) + 1 : 0;
  if (number) {
    // The same place as SlideNumberArt
    const text = String(number), size = h * 0.025, width = getMeasurer().width(text, { family: fontStack('@body', deck.theme), weight: 400, italic: false, size }, false);
    lines.push({ matrix: [1, 0, 0, 1, w - h * 0.045 - width, h - h * 0.045], size, spans: [{ glyphs: [...text].map(c => ({ text: c, em: 0.55 })), width }] });
  }
  return lines.flatMap(l => keepGlyphs(l, ([a, , c]) => a.x + c.x > 0 && a.x + c.x < 2 * w && a.y + c.y > 0 && a.y + c.y < 2 * h));
}

/** The line with only those glyphs, each where it was. Nothing when none is left. */
export function keepGlyphs(line: TextLine, shows: (box: Quad) => boolean): TextLine[] {
  const seen = line.spans.flatMap(s => s.glyphs.map(g => (g.box ? shows(g.box) : null)));
  if (!seen.includes(false)) return [line];
  if (!seen.includes(true)) return [];
  // A space stays between two glyphs that stay.
  const near = (i: number, step: number) => { do i += step; while (seen[i] === null); return seen[i] ?? false; };
  const keep = seen.map((s, i) => s ?? (near(i, -1) && near(i, 1))), spans: TextLine['spans'] = [];
  let at = 0, gap = 0, lead = 0;
  for (const { glyphs, width } of line.spans) {
    const natural = glyphs.reduce((n, g) => n + g.em, 0), widthOf = (g: TextGlyph) => (natural > 0 ? (g.em / natural) * width : width / glyphs.length);
    let run: TextLine['spans'][number] | null = null;
    for (const g of glyphs) {
      if (!keep[at++]) { gap += widthOf(g); run = null; continue; }
      if (gap && spans.length) spans.push({ glyphs: [{ text: ' ', em: 0.25 }], width: gap });
      else lead += gap;
      gap = 0;
      if (!run) spans.push(run = { glyphs: [], width: 0 });
      run.glyphs.push(g);
      run.width += widthOf(g);
    }
  }
  return [{ ...line, matrix: multiply(line.matrix, [1, 0, 0, 1, lead, 0]), spans }];
}

export const lineWidth = (l: TextLine): number => l.spans.reduce((n, s) => n + s.width, 0);

/** Around all glyphs as drawn. */
export const lineBounds = (l: TextLine): Rect => boundsOfPoints(l.spans.flatMap(s => s.glyphs.flatMap(g => g.box ?? [])));

function bodyLines(body: TextBody, w: number, h: number, theme: Theme, place: Mat): TextLine[] {
  const scene = buildScene(body, w, h, theme), { block } = scene, rows: Piece[][] = [];
  const space = multiply(place, multiply([scene.scaleX, 0, 0, scene.scaleY, 0, 0], scene.shear ?? IDENTITY));
  const clear = (p: Piece) => parseHex(p.style.color).a < FAINT && !hasEffects(body);
  for (const piece of scene.groups.flatMap(g => g.pieces)) if (!clear(piece)) (rows[piece.line] ??= []).push(piece);
  return rows.filter(Boolean).map((pieces, i, all): TextLine => {
    const size = Math.max(...pieces.map(p => p.style.lineSize)), [first] = pieces, spans: TextLine['spans'] = [];
    if (first.matrix) {
      // Text on a curve lies straight across the middle of its block. Readers cannot follow letters that each turn their own way.
      const full = pieces.reduce((n, p) => n + p.width, 0), width = Math.min(full, block.w);
      const x = block.x + (block.w - width) / 2, y = block.y + (block.h * (i + 0.5)) / all.length + size * 0.35;
      return { matrix: multiply(space, [1, 0, 0, 1, x, y]), size, spans: [{ glyphs: pieces.flatMap(p => glyphsOf(p, space)), width }] };
    }
    let end = first.x;
    for (const p of pieces) {
      // Between a bullet and its text
      if (p.x - end > size * 0.05) { spans.push({ glyphs: [{ text: ' ', em: 0.25 }], width: p.x - end }); end = p.x; }
      spans.push({ glyphs: glyphsOf(p, space), width: p.width });
      end += p.width;
    }
    return { matrix: multiply(space, [1, 0, 0, 1, first.x, first.y - first.style.shift]), size, spans };
  });
}
