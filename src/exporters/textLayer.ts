import type { Deck, Id, Slide, TextBody, Theme } from '../model/types';
import { boundsOfPoints, apply, elementMatrix, IDENTITY, multiply, rectsTouch, walk, type Mat } from '../model/transform';
import { fontStack } from '../fonts/stack';
import { geometryInset } from '../render/shapes';
import { getMeasurer } from '../render/text/measure';
import { buildScene, type Piece } from '../render/text/scene';
import { clustersOf } from '../render/text/segment';
import { advance } from '../render/text/style';

export interface TextGlyph { text: string /* one grapheme cluster */; em: number /* natural width */ }
/** One line of a slide's text, for files that carry the words under or over a picture of the slide. */
export interface TextLine {
  /** From the line to the slide. The line starts at 0, 0 and runs to the right along its baseline; down is positive. */
  matrix: Mat;
  size: number;
  /** Stretches of text, one after the other without a gap. `width` is how wide each was drawn. */
  spans: { glyphs: TextGlyph[]; width: number }[];
}

/** As in keySlide: fainter than this is not there. */
const FAINT = 0.02;

const glyphsOf = (p: Pick<Piece, 'text' | 'style'>): TextGlyph[] =>
  clustersOf(p.text).map(c => ({ text: /^\s+$/.test(c) ? ' ' : c, em: Math.max(0, advance(c, 0, p.style) / p.style.size) }));

/** The text a picture of the slide shows, in the order of its elements, back to front. `slide` comes from keySlide. */
export function textLines(deck: Pick<Deck, 'size' | 'theme' | 'settings' | 'slides'>, slide: Slide): TextLine[] {
  const { w, h } = deck.size, lines: TextLine[] = [], shown = new Map<Id, number>();
  walk(slide.elements, (el, parent, matrix) => {
    const opacity = el.hidden ? 0 : (parent ? shown.get(parent.id) ?? 0 : 1) * el.opacity;
    shown.set(el.id, opacity);
    if (opacity < FAINT || (el.type !== 'text' && el.type !== 'shape') || !el.text) return;
    const inset = el.type === 'shape' ? geometryInset(el.geom, el.w, el.h) : { l: 0, t: 0, r: 0, b: 0 };
    const place = multiply(multiply(matrix, elementMatrix(el)), [1, 0, 0, 1, inset.l, inset.t]);
    lines.push(...bodyLines(el.text, Math.max(1, el.w - inset.l - inset.r), Math.max(1, el.h - inset.t - inset.b), deck.theme, place));
  });
  const number = deck.settings.showSlideNumbers ? deck.slides.findIndex(s => s.id === slide.id) + 1 : 0;
  if (number) {
    // The same place as SlideNumberArt
    const text = String(number), size = h * 0.025, width = getMeasurer().width(text, { family: fontStack('@body', deck.theme), weight: 400, italic: false, size }, false);
    lines.push({ matrix: [1, 0, 0, 1, w - h * 0.045 - width, h - h * 0.045], size, spans: [{ glyphs: [...text].map(c => ({ text: c, em: 0.55 })), width }] });
  }
  return lines.filter(l => rectsTouch(boundsOf(l), { x: 0, y: 0, w, h }));
}

export const lineWidth = (l: TextLine): number => l.spans.reduce((n, s) => n + s.width, 0);

function boundsOf(l: TextLine) {
  return boundsOfPoints([0, lineWidth(l)].flatMap(x => [apply(l.matrix, { x, y: -l.size }), apply(l.matrix, { x, y: l.size * 0.3 })]));
}

function bodyLines(body: TextBody, w: number, h: number, theme: Theme, place: Mat): TextLine[] {
  const scene = buildScene(body, w, h, theme), { block } = scene, rows: Piece[][] = [];
  const space = multiply(place, multiply([scene.scaleX, 0, 0, scene.scaleY, 0, 0], scene.shear ?? IDENTITY));
  for (const piece of scene.groups.flatMap(g => g.pieces)) (rows[piece.line] ??= []).push(piece);
  return rows.filter(Boolean).map((pieces, i, all): TextLine => {
    const size = Math.max(...pieces.map(p => p.style.lineSize)), [first] = pieces, spans: TextLine['spans'] = [];
    if (first.matrix) {
      // Text on a curve lies straight across the middle of its block. Readers cannot follow letters that each turn their own way.
      const full = pieces.reduce((n, p) => n + p.width, 0), width = Math.min(full, block.w);
      const x = block.x + (block.w - width) / 2, y = block.y + (block.h * (i + 0.5)) / all.length + size * 0.35;
      return { matrix: multiply(space, [1, 0, 0, 1, x, y]), size, spans: [{ glyphs: pieces.flatMap(glyphsOf), width }] };
    }
    let end = first.x;
    for (const p of pieces) {
      // Between a bullet and its text
      if (p.x - end > size * 0.05) { spans.push({ glyphs: [{ text: ' ', em: 0.25 }], width: p.x - end }); end = p.x; }
      spans.push({ glyphs: glyphsOf(p), width: p.width });
      end += p.width;
    }
    return { matrix: multiply(space, [1, 0, 0, 1, first.x, first.y - first.style.shift]), size, spans };
  });
}
