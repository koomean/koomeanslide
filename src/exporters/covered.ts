import type { Deck, Id, Rect, Slide, SlideElement } from '../model/types';
import { isUnseen } from '../model/placeholder';
import { apply, boundsOfPoints, elementMatrix, multiply, rectsTouch, walk, type Mat } from '../model/transform';
import { insideOutline, mapSubpaths, pathBounds } from '../geometry/cubic';
import { localOutline } from '../geometry/outline';
import { parsePathData } from '../render/pathdata';
import { paintSlide, type RenderCache } from './images';
import { FAINT, keepGlyphs, lineBounds, UNREADABLE, type Quad, type TextLine } from './textLayer';

/** Pixels are compared on a picture of about this size. */
const MAX_AREA = 4_000_000;
/** Each round draws the slide once more. Texts that would need more rounds count as covered. */
const MAX_ROUNDS = 16;
/** Of 255. A smaller difference is lost in the picture. */
const VISIBLE = 10;

export interface Pixels { data: Uint8ClampedArray; width: number; height: number; /** pixels per slide px */ scale: number }

/**
 * Leaves out the text that the picture of the slide does not show because something lies over it. A text counts as shown where
 * the picture changes when the text is taken away. That holds for see-through pictures, gradients and blends alike.
 * Slides where nothing lies over a text are not drawn again.
 */
export async function withoutCovered(deck: Deck, slide: Slide, lines: TextLine[], cache: RenderCache, signal?: AbortSignal): Promise<TextLine[]> {
  const under = textsUnder(slide, lines);
  if (!under.size) return lines;
  const draw = async (mute?: ReadonlySet<Id>): Promise<Pixels> => {
    signal?.throwIfAborted();
    const canvas = await paintSlide(deck, slide, Math.min(1, Math.sqrt(MAX_AREA / (deck.size.w * deck.size.h))), cache, mute), { width, height } = canvas;
    return { data: canvas.getContext('2d')!.getImageData(0, 0, width, height).data, width, height, scale: width / deck.size.w };
  };
  // Texts that lie on each other are taken away one after the other. Otherwise the upper one would speak for the lower one.
  const rounds: Map<Id, Rect[]>[] = [], roundOf = new Map<Id, Map<Id, Rect[]>>();
  for (const [id, rects] of under) {
    let round = rounds.find(r => ![...r.values()].some(others => touch(others, rects)));
    if (!round && rounds.length < MAX_ROUNDS) rounds.push(round = new Map());
    if (round) roundOf.set(id, round.set(id, rects));
  }
  const all = await draw(), without = new Map<Map<Id, Rect[]>, Pixels>(), panes = await frostedPanes(slide);
  for (const round of rounds) without.set(round, await draw(new Set(round.keys())));
  return lines.flatMap(line => {
    if (!line.id || !under.has(line.id)) return [line];
    const bare = without.get(roundOf.get(line.id)!), behind = panes(line);
    return bare ? keepGlyphs(line, box => differs(all, bare, box) && !behind(box)) : [];
  });
}

/** Behind frosted glass a text still changes the picture, but nobody can read it. */
async function frostedPanes(slide: Slide): Promise<(line: TextLine) => (box: Quad) => boolean> {
  const { glassRegions } = await import('../render/staticSvg'), topOf = new Map<Id, number>();
  slide.elements.forEach((top, i) => walk([top], el => { topOf.set(el.id, i); }));
  // What shows through beside the frost has to be as faint as anything else that counts as not visible.
  const panes = glassRegions(slide).filter(g => (1 - g.opacity) * 255 < VISIBLE)
    .map(g => ({ ...g, outline: mapSubpaths(parsePathData(g.d), p => apply(g.matrix, p)) }));
  return line => {
    const [a, b, c, d] = line.matrix, size = line.size * Math.sqrt(Math.abs(a * d - b * c));
    const over = panes.filter(g => g.index > topOf.get(line.id!)! && g.blur >= size * UNREADABLE);
    return ([p, , q]) => over.some(g => {
      const hits = g.outline.filter(sub => insideOutline(sub, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })).length;
      return g.evenOdd ? hits % 2 === 1 : hits > 0;
    });
  };
}

const touch = (a: Rect[], b: Rect[]): boolean => a.some(r => b.some(s => rectsTouch(r, s)));
const grow = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by });

/** Texts that something painted later reaches, with the places of their lines. */
export function textsUnder(slide: Slide, lines: TextLine[]): Map<Id, Rect[]> {
  const texts = new Map<Id, Rect[]>(), under = new Map<Id, Rect[]>(), before: [Id, Rect[]][] = [], shown = new Map<Id, number>();
  for (const l of lines) if (l.id) { const list = texts.get(l.id); if (list) list.push(lineBounds(l)); else texts.set(l.id, [lineBounds(l)]); }
  if (!texts.size) return under;
  walk(slide.elements, (el, parent, matrix) => {
    const opacity = isUnseen(el) ? 0 : (parent ? shown.get(parent.id) ?? 0 : 1) * el.opacity, own = texts.get(el.id);
    shown.set(el.id, opacity);
    if (opacity < FAINT) return;
    const area = paintedArea(el, multiply(matrix, elementMatrix(el)), own);
    for (const [id, rects] of before) if (!under.has(id) && touch(rects, area)) under.set(id, rects);
    if (own) before.push([el.id, own]);
  });
  return under;
}

function paintedArea(el: SlideElement, matrix: Mat, own: Rect[] = []): Rect[] {
  // A shadow can hide words as well. Its reach is taken generously, because the pictures decide in the end.
  const { shadow } = el, reach = shadow ? Math.max(Math.abs(shadow.dx), Math.abs(shadow.dy)) + Math.max(0, shadow.spread) + shadow.blur : 0;
  const plate = el.type === 'text' ? el.text.effects.background : undefined, out = own.map(r => grow(r, reach + (plate ? plate.padding + 2 : 0)));
  if (el.type === 'group') return el.glass || shadow ? [boundsOf(grow({ x: 0, y: 0, w: el.w, h: el.h }, reach), matrix)] : out;
  if (el.type === 'text' && !el.glass && !el.stroke && (!el.fill || el.fill.type === 'none')) return out;
  const bounds = pathBounds(localOutline(el).subpaths), stroke = el.stroke?.width ?? 0;
  return bounds ? [...out, boundsOf(grow(bounds, reach + stroke / 2 + (el.type === 'line' ? stroke * 3 : 0)), matrix)] : out;
}

const boundsOf = ({ x, y, w, h }: Rect, m: Mat): Rect => boundsOfPoints([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => apply(m, { x: px, y: py })));

/** Whether two pictures of the slide differ inside the box of a glyph by more than a neighbour's edge would. */
export function differs(a: Pixels, b: Pixels, box: Quad): boolean {
  const { scale, width, height } = a, [o, right, , down] = box.map(p => ({ x: p.x * scale, y: p.y * scale }));
  const ux = right.x - o.x, uy = right.y - o.y, vx = down.x - o.x, vy = down.y - o.y, det = ux * vy - uy * vx;
  const changed = (x: number, y: number) => { const i = (y * width + x) * 4; for (let c = 0; c < 3; c++) if (Math.abs(a.data[i + c] - b.data[i + c]) >= VISIBLE) return true; return false; };
  const cx = Math.floor(o.x + (ux + vx) / 2), cy = Math.floor(o.y + (uy + vy) / 2);
  if (Math.abs(det) < 4) return cx >= 0 && cy >= 0 && cx < width && cy < height && changed(cx, cy);
  const xs = [o.x, o.x + ux, o.x + vx, o.x + ux + vx], ys = [o.y, o.y + uy, o.y + vy, o.y + uy + vy];
  const x1 = Math.min(width, Math.ceil(Math.max(...xs))), y1 = Math.min(height, Math.ceil(Math.max(...ys))), needed = Math.max(1, Math.abs(det) * 0.01);
  let count = 0;
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < y1; y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < x1; x++) {
      const px = x + 0.5 - o.x, py = y + 0.5 - o.y, along = (px * vy - py * vx) / det, across = (ux * py - uy * px) / det;
      if (along > 0.1 && along < 0.9 && across > 0 && across < 1 && changed(x, y) && ++count >= needed) return true;
    }
  }
  return false;
}
