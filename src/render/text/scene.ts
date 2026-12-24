import type { Pt, Rect, TextBody, Theme } from '../../model/types';
import { apply, boundsOfPoints, type Mat } from '../../model/transform';
import { num } from '../pathdata';
import { roundPoly, type XY } from '../shapes/build';
import { isCurved, layoutCurve } from './curve';
import { clusterEdges, layoutText } from './layout';
import { clustersOf, partMap, type PartBy } from './segment';
import type { ResolvedStyle } from './style';

/** A stretch of text drawn by one <text> element. */
export interface Piece {
  text: string;
  /** left end of the baseline, script shift included; relative to the matrix when there is one */
  x: number;
  y: number;
  width: number;
  style: ResolvedStyle;
  line: number;
  matrix?: Mat;
}

/** Everything TextView draws, grouped into animation parts. Without a split there is one group. */
export interface TextScene {
  groups: { index: number; pieces: Piece[]; bounds: Rect }[];
  scaleX: number;
  scaleY: number;
  /** shear of the 'rise' curve */
  shear?: Mat;
  /** the text block, for gradients that run across all lines */
  block: Rect;
  /** largest font size, the unit of glow and glass */
  em: number;
  /** line boxes for the background effect, or curved bands */
  rects: { l: number; t: number; r: number; b: number; paragraph: number; line: number }[];
  bands: { d: string; thickness: number }[];
}

const cornersOf = (p: Piece): Pt[] => {
  const box = [p.x, p.x + p.width].flatMap(x => [{ x, y: p.y - p.style.ascent }, { x, y: p.y + p.style.descent }]);
  return p.matrix ? box.map(c => apply(p.matrix!, c)) : box;
};
const boundsOf = (pieces: Piece[]) => boundsOfPoints(pieces.flatMap(cornersOf));

function group(pieces: Piece[], parts: number[] | null): TextScene['groups'] {
  if (!parts) return pieces.length ? [{ index: 0, pieces, bounds: boundsOf(pieces) }] : [];
  const map = new Map<number, Piece[]>();
  pieces.forEach((p, i) => { const list = map.get(parts[i]); if (list) list.push(p); else map.set(parts[i], [p]); });
  return [...map].sort((a, b) => a[0] - b[0]).map(([index, list]) => ({ index, pieces: list, bounds: boundsOf(list) }));
}

export function buildScene(body: TextBody, w: number, h: number, theme: Theme, split?: PartBy): TextScene {
  const of = split ? partMap(body, split).of : null;
  const pieces: Piece[] = [], parts: number[] = [];
  const add = (p: Piece, cluster: number) => { pieces.push(p); parts.push(Math.max(0, of?.[cluster] ?? 0)); };

  if (isCurved(body)) {
    const c = layoutCurve(body, w, h, theme);
    for (const g of c.glyphs) add({ text: g.text, x: 0, y: g.style.shift, width: g.width, style: g.style, line: g.line, matrix: g.matrix }, g.cluster);
    return {
      groups: group(pieces, of && parts), scaleX: c.scaleX, scaleY: c.scaleY, block: c.bounds, rects: [],
      em: Math.max(1, ...c.glyphs.map(g => g.style.lineSize)),
      bands: c.bands.map(b => ({ d: `M${b.points.map(p => `${num(p.x)} ${num(p.y)}`).join('L')}${b.closed ? 'Z' : ''}`, thickness: b.thickness })),
    };
  }

  const layout = layoutText(body, w, h, theme), rects: TextScene['rects'] = [];
  layout.lines.forEach((l, line) => {
    if (l.bullet) add({ text: l.bullet.text, x: l.bullet.x, y: l.y, width: l.bullet.width, style: l.bullet.style, line }, l.bullet.cluster);
    for (const run of l.runs) {
      const base = { style: run.style, y: l.y + run.style.shift, line };
      if (!of) { add({ ...base, text: run.text, x: run.x, width: run.width }, run.cluster); continue; }
      const clusters = clustersOf(run.text), edges = clusterEdges(run);
      for (let i = 0; i < clusters.length;) {
        let j = i + 1;
        while (j < clusters.length && of[run.cluster + j] === of[run.cluster + i]) j++;
        add({ ...base, text: clusters.slice(i, j).join(''), x: edges[i], width: edges[j] - edges[i] }, run.cluster + i);
        i = j;
      }
    }
    if (l.runs.length) rects.push({ l: l.x, r: l.x + l.width, t: l.y - l.ascent, b: l.y + l.descent, paragraph: l.paragraph, line });
  });
  const block = boundsOfPoints(rects.flatMap(r => [{ x: r.l, y: r.t }, { x: r.r, y: r.b }]));
  const rise = body.curve?.type === 'rise' ? body.curve.angle : 0;
  const tan = -Math.tan((Math.max(-80, Math.min(80, rise)) * Math.PI) / 180), cx = block.x + block.w / 2;
  return {
    groups: group(pieces, of && parts), scaleX: layout.scaleX, scaleY: layout.scaleY, block, rects, bands: [],
    em: Math.max(1, ...pieces.map(p => p.style.lineSize)),
    // Sheared about the block's middle, so the text climbs while its letters stay upright.
    ...(rise ? { shear: [1, tan, 0, 1, 0, -tan * cx] as Mat } : {}),
  };
}

/**
 * One rounded outline around lines of different widths. Neighbouring lines whose edges nearly agree share one edge, and
 * the inner corners between a wide and a narrow line are rounded as well.
 */
export function hugPath(lines: { l: number; t: number; r: number; b: number }[], padX: number, padY: number, radius: number): string {
  const groups: (typeof lines)[] = [];
  for (const line of lines) {
    const last = groups[groups.length - 1], prev = last?.[last.length - 1];
    if (prev && line.t - prev.b < 0.5 + padY * 2 && line.l < prev.r + padX && prev.l < line.r + padX) last.push(line);
    else groups.push([line]);
  }
  return groups.map(g => {
    const rows = g.map(r => ({ l: r.l - padX, r: r.r + padX, t: r.t, b: r.b }));
    for (let i = 0; i < rows.length - 1; i++) rows[i].b = rows[i + 1].t = (rows[i].b + rows[i + 1].t) / 2;
    rows[0].t -= padY; rows[rows.length - 1].b += padY;
    for (let pass = 0; pass < rows.length; pass++) {
      for (let i = 0; i < rows.length - 1; i++) {
        const a = rows[i], b = rows[i + 1];
        if (a.r !== b.r && Math.abs(a.r - b.r) < radius * 2) a.r = b.r = Math.max(a.r, b.r);
        if (a.l !== b.l && Math.abs(a.l - b.l) < radius * 2) a.l = b.l = Math.min(a.l, b.l);
      }
    }
    const right: XY[] = [], left: XY[] = [];
    rows.forEach((r, i) => {
      if (i === 0 || rows[i - 1].r !== r.r) { if (i) right.push([rows[i - 1].r, r.t]); right.push([r.r, r.t]); }
      if (i === 0 || rows[i - 1].l !== r.l) { if (i) left.push([rows[i - 1].l, r.t]); left.push([r.l, r.t]); }
    });
    const end = rows[rows.length - 1];
    return roundPoly([...right, [end.r, end.b], [end.l, end.b], ...left.reverse()], radius);
  }).join('');
}
