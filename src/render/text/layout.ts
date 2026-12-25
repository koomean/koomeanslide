import type { TextBody, Theme } from '../../model/types';
import { curveBounds, isCurved } from './curve';
import { flowText, type Flow, type GlyphRun } from './flow';
import { onMeasurementsReset } from './measure';
import { clustersOf, partMap, type PartBy } from './segment';
import { clusterLefts, INDENT_EM, type ResolvedStyle } from './style';

export type { GlyphRun, ResolvedStyle, PartBy };
export { INDENT_EM, SCRIPT } from './style';

export interface Line {
  /** baseline */
  y: number;
  /** left edge of the text, after indent and alignment */
  x: number;
  width: number;
  /** line box above and below the baseline; y - ascent is the top of the line */
  ascent: number;
  descent: number;
  runs: GlyphRun[];
  bullet?: GlyphRun;
  paragraph: number;
}

/**
 * Lines are in the space of the element's box, padding included. To draw them, scale about the box's top-left corner by
 * scaleX, scaleY, which are 1 except for fit 'stretch'.
 */
export interface TextLayout {
  lines: Line[];
  /** Size of the text itself, without padding and before scaleX, scaleY. */
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  /** font size factor chosen by fit 'shrink' */
  fontScale: number;
  /** grapheme clusters in the body, spaces and soft breaks included */
  clusters: number;
}

interface Entry { w: number; h: number; theme: Theme; layout: TextLayout }
let cache = new WeakMap<TextBody, Entry[]>();
let heights = new WeakMap<TextBody, { w: number; theme: Theme; height: number }[]>();
onMeasurementsReset(() => { cache = new WeakMap(); heights = new WeakMap(); });
const KEEP = 6;

const MIN_SCALE = 0.1;

/** Largest font scale at which the text fits. Words are only cut when even a small size cannot keep them whole. */
function shrink(body: TextBody, theme: Theme, w: number, h: number): { flow: Flow; scale: number } {
  const wrapAt = body.wrap ? w : Infinity;
  const run = (scale: number, whole: boolean): Flow | null => {
    const flow = flowText(body, theme, wrapAt, scale);
    return flow.height <= h + 0.5 && (body.wrap || flow.width <= w + 0.5) && !(whole && flow.broken) ? flow : null;
  };
  const search = (floor: number, whole: boolean): { flow: Flow; scale: number } | null => {
    const full = run(1, whole);
    if (full) return { flow: full, scale: 1 };
    let best = run(floor, whole);
    if (!best) return null;
    let lo = floor, hi = 1;
    while (hi - lo > 0.002) {
      const mid = (lo + hi) / 2, flow = run(mid, whole);
      if (flow) { lo = mid; best = flow; } else hi = mid;
    }
    return { flow: best, scale: lo };
  };
  return search(0.4, true) ?? search(MIN_SCALE, false) ?? { flow: flowText(body, theme, wrapAt, MIN_SCALE), scale: MIN_SCALE };
}

const bulletGap = 0.35;

/** Puts a flow into a column at `left`, `top`. Text wider than the column overflows on the side away from its alignment. */
function place(flow: Flow, body: TextBody, left: number, top: number, column: number, trailing = true): Line[] {
  return flow.lines.map((l): Line => {
    const { align } = body.paragraphs[l.paragraph], room = column - l.indent;
    // Spaces typed at the end of a line count until they reach the edge, as in the HTML editor on top of this text.
    const free = room - Math.max(l.width, Math.min(room, l.width + (trailing ? l.trail : 0)));
    const x = left + l.indent + (align === 'center' ? free / 2 : align === 'right' ? free : 0), y = top + l.top + l.ascent;
    const line: Line = { x, y, width: l.width, ascent: l.ascent, descent: l.descent, paragraph: l.paragraph, runs: l.runs.map(r => ({ ...r, x: r.x + x })) };
    if (l.bullet) {
      // The bullet starts its hanging space, or slides left when a long number needs more room.
      const { size } = l.bullet.style, hang = Math.min(l.indent, INDENT_EM * size);
      line.bullet = { ...l.bullet, x: x - Math.max(hang, l.bullet.width + bulletGap * size), cluster: l.runs[0]?.cluster ?? 0 };
    }
    return line;
  });
}

function compute(body: TextBody, w: number, h: number, theme: Theme): TextLayout {
  const [pt, pr, pb, pl] = body.padding, innerW = Math.max(1, w - pl - pr), innerH = Math.max(1, h - pt - pb);
  const curved = isCurved(body);
  const done = (flow: Flow, lines: Line[], over: Partial<TextLayout> = {}): TextLayout =>
    ({ lines, width: flow.width, height: flow.height, scaleX: 1, scaleY: 1, fontScale: 1, clusters: flow.clusters, ...over });

  if (body.fit === 'stretch' && !curved) {
    const flow = flowText(body, theme, Infinity, 1);
    const scaleX = flow.width > 0 ? innerW / flow.width : 1, scaleY = flow.height > 0 ? innerH / flow.height : 1;
    return done(flow, place(flow, body, pl / scaleX, pt / scaleY, flow.width, false), { scaleX, scaleY });
  }
  const shrunk = body.fit === 'shrink' && !curved ? shrink(body, theme, innerW, innerH) : null;
  const flow = shrunk?.flow ?? flowText(body, theme, body.wrap && !curved ? innerW : Infinity, 1);
  const free = innerH - flow.height, vAlign = curved ? 'middle' : body.vAlign;
  const top = pt + (vAlign === 'middle' ? free / 2 : vAlign === 'bottom' ? free : 0);
  return done(flow, place(flow, body, pl, top, innerW), { fontScale: shrunk?.scale ?? 1 });
}

/** Lays out a text body in a box of w x h. Curved text comes back as its straight lines; see layoutCurve for the bend. */
export function layoutText(body: TextBody, w: number, h: number, theme: Theme): TextLayout {
  // Top-aligned text that does not fit itself to the box ignores the height, so dragging the bottom edge costs nothing.
  if (body.vAlign === 'top' && (body.fit === 'none' || body.fit === 'height') && !isCurved(body)) h = 0;
  let list = cache.get(body);
  if (!list) cache.set(body, list = []);
  const hit = list.find(e => e.w === w && e.h === h && e.theme === theme);
  if (hit) return hit.layout;
  const layout = compute(body, w, h, theme);
  list.unshift({ w, h, theme, layout });
  if (list.length > KEEP) list.pop();
  return layout;
}

/** Height of a box of width w that holds the text at its set size, padding included, or its least height when that is more. For fit 'height'. */
export function textHeight(body: TextBody, w: number, theme: Theme): number {
  let list = heights.get(body);
  if (!list) heights.set(body, list = []);
  const hit = list.find(e => e.w === w && e.theme === theme);
  if (hit) return hit.height;
  const [pt, pr, pb, pl] = body.padding, innerW = Math.max(1, w - pl - pr);
  let height: number;
  if (isCurved(body)) height = curveBounds(body, theme).h;
  else {
    const flow = flowText(body, theme, body.wrap ? innerW : Infinity, 1);
    height = flow.height + (body.curve?.type === 'rise' ? Math.abs(Math.tan((body.curve.angle * Math.PI) / 180)) * flow.width : 0);
  }
  height = Math.max(height + pt + pb, (body.fit === 'height' && body.minHeight) || 0);
  list.unshift({ w, theme, height });
  if (list.length > KEEP) list.pop();
  return height;
}

/** Width of a box that holds every line without wrapping, padding included. */
export function textWidth(body: TextBody, theme: Theme): number {
  const inner = isCurved(body) ? curveBounds(body, theme).w : flowText(body, theme, Infinity, 1).width;
  return inner + body.padding[1] + body.padding[3];
}

/** Number of parts a split text animation moves. Blank paragraphs and spaces are not parts. */
export function countParts(body: TextBody, by: PartBy): number {
  return partMap(body, by).count;
}

/** Left edge of every cluster of a run in the box's space, plus its right edge: n + 1 values, kerning included. */
export function clusterEdges(run: Pick<GlyphRun, 'text' | 'x' | 'width' | 'style'>): number[] {
  return [...clusterLefts(clustersOf(run.text), run.style).map(v => run.x + v), run.x + run.width];
}
