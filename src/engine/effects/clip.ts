import type { Pt } from '../../model/types';
import { shuffle } from '../random';
import type { EffectCtx } from './types';

/**
 * Clip shapes for wipes and reveals. Coordinates are fractions 0..1 of a padded box, so a reveal also covers
 * outlines, shadows and rotated corners that reach outside the element's own box.
 */
export interface Pad { x: number; y: number; unit: 'px' | '%' }

export const NO_PAD: Pad = { x: 0, y: 0, unit: 'px' };
/** Text parts know only their own glyph box, so their room is relative to it. */
const PART_PAD: Pad = { x: 25, y: 15, unit: '%' };

export const padOf = (ctx: EffectCtx): Pad => {
  if (ctx.count > 1) return PART_PAD;
  const pad: Pt | undefined = ctx.pad;
  return pad ? { x: pad.x, y: pad.y, unit: 'px' } : NO_PAD;
};

const round = (v: number): number => Math.round(v * 100) / 100;

function length(f: number, room: number, unit: Pad['unit']): string {
  if (!room) return `${round(f * 100)}%`;
  if (unit === '%') return `${round(f * (100 + 2 * room) - room)}%`;
  const px = round((2 * f - 1) * room);
  return px === 0 ? `${round(f * 100)}%` : `calc(${round(f * 100)}% ${px < 0 ? '-' : '+'} ${Math.abs(px)}px)`;
}

/** Shows nothing. */
export const HIDDEN = 'inset(50%)';

/** Keeps what is left after cutting a fraction off each side. */
export const insetClip = (top: number, right: number, bottom: number, left: number, pad: Pad): string =>
  `inset(${length(top, pad.y, pad.unit)} ${length(right, pad.x, pad.unit)} ${length(bottom, pad.y, pad.unit)} ${length(left, pad.x, pad.unit)})`;

/** points is a flat list x, y, x, y... */
export function polygonClip(points: number[], pad: Pad, evenOdd = false): string {
  let out = evenOdd ? 'polygon(evenodd, ' : 'polygon(';
  for (let i = 0; i < points.length; i += 2) {
    if (i) out += ', ';
    out += `${length(points[i], pad.x, pad.unit)} ${length(points[i + 1], pad.y, pad.unit)}`;
  }
  return `${out})`;
}

export type Box = readonly [x0: number, y0: number, x1: number, y1: number];

/** Several boxes in one polygon. The path returns to the corner between boxes along lines that enclose no area. */
export function boxesClip(boxes: Box[], pad: Pad): string {
  const points: number[] = [];
  for (const [x0, y0, x1, y1] of boxes) {
    if (x1 - x0 < 1e-5 || y1 - y0 < 1e-5) continue;
    points.push(0, 0, x0, y0, x1, y0, x1, y1, x0, y1, x0, y0);
  }
  return points.length ? polygonClip(points, pad) : HIDDEN;
}

const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** side is where the reveal starts. */
export function wipeClip(p: number, side: string, pad: Pad): string {
  const rest = clamp(1 - p);
  if (side === 'right') return insetClip(0, 0, 0, rest, pad);
  if (side === 'up') return insetClip(0, 0, rest, 0, pad);
  if (side === 'down') return insetClip(rest, 0, 0, 0, pad);
  return insetClip(0, rest, 0, 0, pad);
}

export function splitClip(p: number, mode: string, pad: Pad): string {
  const half = clamp(p) / 2;
  switch (mode) {
    case 'verticalIn': return boxesClip([[0, 0, half, 1], [1 - half, 0, 1, 1]], pad);
    case 'horizontalIn': return boxesClip([[0, 0, 1, half], [0, 1 - half, 1, 1]], pad);
    case 'horizontalOut': return insetClip(0.5 - half, 0, 0.5 - half, 0, pad);
    default: return insetClip(0, 0.5 - half, 0, 0.5 - half, pad);
  }
}

/** Points around the centre. reach 1 touches every corner of the box. aspect is its width over its height, to keep circles round. */
function outline(shape: string, reach: number, aspect: number): number[] {
  if (shape === 'box') { const a = 0.5 - reach / 2, b = 0.5 + reach / 2; return [a, a, b, a, b, b, a, b]; }
  if (shape === 'diamond') return [0.5, 0.5 - reach, 0.5 + reach, 0.5, 0.5, 0.5 + reach, 0.5 - reach, 0.5];
  const points: number[] = [], sides = 48;
  // The polygon lies slightly inside its circle, so it is drawn slightly larger.
  const radius = (Math.hypot(aspect, 1) / 2) * reach / Math.cos(Math.PI / sides);
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    points.push(0.5 + (Math.cos(a) * radius) / aspect, 0.5 + Math.sin(a) * radius);
  }
  return points;
}

/** out: the shape grows from the centre. in: a hole of that shape closes. */
export function irisClip(p: number, shape: string, way: string, pad: Pad, aspect = 1): string {
  const reach = clamp(p), ratio = Math.min(50, Math.max(0.02, aspect || 1));
  if (way !== 'in') return polygonClip(outline(shape, reach, ratio), pad);
  const hole = outline(shape, 1 - reach, ratio);
  return polygonClip([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, ...hole, hole[0], hole[1], 0, 0], pad, true);
}

/** Hands sweep round the centre, starting at twelve o'clock. */
export function clockClip(p: number, way: string, hands: number, pad: Pad): string {
  const sign = way === 'counterclockwise' ? -1 : 1, count = Math.min(12, Math.max(1, Math.round(hands)));
  const sector = (Math.PI * 2) / count, sweep = sector * clamp(p), arcs = Math.max(1, Math.ceil(sweep / (Math.PI / 4)));
  const points: number[] = [];
  for (let k = 0; k < count; k++) {
    points.push(0.5, 0.5);
    for (let i = 0; i <= arcs; i++) {
      const a = sign * (k * sector + (sweep * i) / arcs);
      points.push(0.5 + Math.sin(a) * 1.2, 0.5 - Math.cos(a) * 1.2);
    }
  }
  return polygonClip(points, pad);
}

/** Slats that open side by side. */
export function blindsClip(p: number, axis: string, count: number, pad: Pad): string {
  const n = Math.min(40, Math.max(2, Math.round(count))), open = clamp(p) / n;
  const boxes: Box[] = [];
  for (let i = 0; i < n; i++) boxes.push(axis === 'vertical' ? [i / n, 0, i / n + open, 1] : [0, i / n, 1, i / n + open]);
  return boxesClip(boxes, pad);
}

/** Chessboard squares: one colour opens first, the other follows and finishes with it. */
export function checkerClip(p: number, side: string, pad: Pad): string {
  const cols = 8, rows = 6, boxes: Box[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const open = clamp(p * 1.6 - ((r + c) % 2 ? 0.6 : 0));
      if (!open) continue;
      const x = c / cols, y = r / rows, w = 1 / cols, h = 1 / rows;
      if (side === 'right') boxes.push([x + w * (1 - open), y, x + w, y + h]);
      else if (side === 'up') boxes.push([x, y, x + w, y + h * open]);
      else if (side === 'down') boxes.push([x, y + h * (1 - open), x + w, y + h]);
      else boxes.push([x, y, x + w * open, y + h]);
    }
  }
  return boxesClip(boxes, pad);
}

/** A staircase that starts in one corner. */
export function stripsClip(p: number, corner: string, pad: Pad): string {
  const rows = 12, lag = 1, points: number[] = [];
  const fromRight = corner === 'upRight' || corner === 'downRight', fromBottom = corner === 'downLeft' || corner === 'downRight';
  const edge = fromRight ? 1 : 0;
  points.push(edge, 0);
  for (let r = 0; r < rows; r++) {
    const wait = (fromBottom ? rows - 1 - r : r) / (rows - 1);
    const w = clamp(clamp(p) * (1 + lag) - wait * lag), x = fromRight ? 1 - w : w;
    points.push(x, r / rows, x, (r + 1) / rows);
  }
  points.push(edge, 1);
  return polygonClip(points, pad);
}

const grids = new Map<string, Uint16Array>();
/** A fixed shuffled order for a grid of cells, so every frame and every device shows the same pattern. */
function scatter(cols: number, rows: number): Uint16Array {
  const key = `${cols}x${rows}`;
  let ranks = grids.get(key);
  if (!ranks) grids.set(key, ranks = shuffle(Uint16Array.from({ length: cols * rows }, (_, i) => i), key));
  return ranks;
}

/** Small tiles appear in a scattered order. Neighbours in a row are merged to keep the polygon short. */
export function tilesClip(p: number, cols: number, rows: number, pad: Pad): string {
  const ranks = scatter(cols, rows), shown = Math.round(clamp(p) * cols * rows), boxes: Box[] = [];
  for (let r = 0; r < rows; r++) {
    let start = -1;
    for (let c = 0; c <= cols; c++) {
      const on = c < cols && ranks[r * cols + c] < shown;
      if (on && start < 0) start = c;
      if (!on && start >= 0) { boxes.push([start / cols, r / rows, c / cols, (r + 1) / rows]); start = -1; }
    }
  }
  return boxesClip(boxes, pad);
}
