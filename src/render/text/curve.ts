import type { Pt, Rect, TextBody, Theme } from '../../model/types';
import { apply, boundsOfPoints, IDENTITY, multiply, type Mat } from '../../model/transform';
import { flowText, type Flow } from './flow';
import { onMeasurementsReset } from './measure';
import { clustersOf } from './segment';
import { advance, clusterLefts, type ResolvedStyle } from './style';

/** One cluster on the curve. The matrix maps glyph space (origin at the left end of its baseline) into the box. */
export interface CurveGlyph { text: string; cluster: number; width: number; style: ResolvedStyle; matrix: Mat; line: number }
export interface CurveLayout {
  glyphs: CurveGlyph[];
  /** Everything is drawn scaled about the box's top-left corner by these, as with TextLayout. */
  scaleX: number;
  scaleY: number;
  bounds: Rect;
  /** Middle of each line's band and its thickness, for the background effect. */
  bands: { points: Pt[]; closed: boolean; thickness: number }[];
}

/** Arc and wave place every cluster; rise is a plain shear of straight text and is handled by the view. */
export function isCurved(body: TextBody): boolean {
  const c = body.curve;
  return !!c && ((c.type === 'arc' && Math.abs(c.amount) >= 0.5) || (c.type === 'wave' && Math.abs(c.amplitude) >= 0.01 && c.cycles > 0));
}

interface Track { /** position and direction at arc length s, measured from the middle of the line */ at(s: number): Pt & { angle: number }; closed: boolean }

/** Arc for one line. `offset` is how far its baseline sits below the reference line. */
function arcTrack(amount: number, length: number, offset: number, em: number): Track {
  const turn = (Math.min(100, Math.abs(amount)) / 100) * 2 * Math.PI, up = amount > 0;
  // Letters are spaced a little above the baseline: on a downward bend their tops lean together and would collide.
  const lift = em * (up ? 0.1 : -0.34), radius = Math.max(em * 0.4, length / turn - lift), r = Math.max(em * 0.2, up ? radius - offset : radius + offset);
  const pitch = Math.max(em * 0.2, r + lift);
  return {
    closed: turn > 6.2,
    at(s) {
      const a = s / pitch;
      return up
        ? { x: r * Math.sin(a), y: radius - r * Math.cos(a), angle: a }
        : { x: r * Math.sin(a), y: -radius + r * Math.cos(a), angle: -a };
    },
  };
}

/** Sine wave walked by arc length, so letters keep their spacing on the steep parts. */
function waveTrack(amplitude: number, cycles: number, length: number, offset: number): Track {
  const N = Math.min(4000, Math.max(200, Math.ceil(cycles * 80)));
  const build = (span: number) => {
    const pts: Pt[] = [], at = [0];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      pts.push({ x: (u - 0.5) * span, y: -amplitude * Math.sin(2 * Math.PI * cycles * u) });
      if (i) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    return { pts, at };
  };
  // The span shrinks until the length of the curve equals the length of the text.
  let lo = 0, hi = Math.max(1, length);
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (build(mid).at[N] > length) hi = mid; else lo = mid; }
  const { pts, at } = build((lo + hi) / 2), total = at[N];
  return {
    closed: false,
    at(s) {
      const want = s + total / 2;
      let a = 0, b = N;
      while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= want) a = m; else b = m; }
      const p = pts[a], q = pts[b], t = (want - at[a]) / (at[b] - at[a] || 1);
      // Before and after the ends the line runs on straight.
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t + offset, angle: Math.atan2(q.y - p.y, q.x - p.x) };
    },
  };
}

interface Raw { glyphs: CurveGlyph[]; bounds: Rect; bands: CurveLayout['bands'] }

function bend(body: TextBody, theme: Theme): Raw {
  const flow: Flow = flowText(body, theme, Infinity, 1), curve = body.curve!;
  if (!flow.lines.length) return { glyphs: [], bands: [], bounds: { x: 0, y: 0, w: 0, h: 0 } };
  const em = Math.max(...flow.lines.flatMap(l => l.runs.map(r => r.style.lineSize)), 1);
  const widest = flow.lines.reduce((a, l) => (l.width > a.width ? l : a), flow.lines[0]);
  const glyphs: CurveGlyph[] = [], bands: CurveLayout['bands'] = [], corners: Pt[] = [];
  const reference = widest.top + widest.ascent;
  // A little air, so the two ends of a full circle do not run into one word.
  const length = widest.width + (curve.type === 'arc' ? 0.3 * em * Math.min(1, Math.abs(curve.amount) / 100) : 0);
  flow.lines.forEach((line, index) => {
    if (!line.runs.length) return;
    const offset = line.top + line.ascent - reference;
    const track = curve.type === 'arc' ? arcTrack(curve.amount, Math.max(1, length), offset, em)
      : waveTrack(curve.type === 'wave' ? curve.amplitude * em : 0, curve.type === 'wave' ? curve.cycles : 1, Math.max(1, line.width), offset);
    const { align } = body.paragraphs[line.paragraph], free = widest.width - line.width;
    const start = align === 'left' || align === 'justify' ? -widest.width / 2 : align === 'right' ? -widest.width / 2 + free : -line.width / 2;
    // On an arc every line is centred on the same axis; sliding them apart would only look like a mistake.
    const from = curve.type === 'arc' ? -line.width / 2 : start;
    let above = 0, below = 0;
    for (const run of line.runs) {
      const clusters = clustersOf(run.text), lefts = clusterLefts(clusters, run.style);
      clusters.forEach((text, i) => {
        const width = advance(text, 1, run.style), middle = track.at(from + run.x + lefts[i] + (width - run.style.letterSpacing) / 2);
        const cos = Math.cos(middle.angle), sin = Math.sin(middle.angle);
        const matrix: Mat = multiply([cos, sin, -sin, cos, middle.x, middle.y], [1, 0, 0, 1, -(width - run.style.letterSpacing) / 2, 0]);
        glyphs.push({ text, cluster: run.cluster + i, width, style: run.style, matrix, line: index });
        for (const x of [0, width]) for (const y of [-run.style.ascent * 0.9, run.style.descent * 0.9]) corners.push(apply(matrix, { x, y }));
      });
      above = Math.max(above, run.style.ascent * 0.92);
      below = Math.max(below, run.style.descent * 0.92);
    }
    const lift = (above - below) / 2, steps = Math.max(24, Math.ceil(line.width / (em * 0.2)));
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const p = track.at(from + (line.width * i) / steps);
      return { x: p.x + Math.sin(p.angle) * lift, y: p.y - Math.cos(p.angle) * lift };
    });
    bands.push({ points, closed: track.closed && line === widest, thickness: above + below });
  });
  return { glyphs, bands, bounds: boundsOfPoints(corners) };
}

let raws = new WeakMap<TextBody, { theme: Theme; raw: Raw }>();
let layouts = new WeakMap<TextBody, { theme: Theme; w: number; h: number; layout: CurveLayout }>();
onMeasurementsReset(() => { raws = new WeakMap(); layouts = new WeakMap(); });

function rawOf(body: TextBody, theme: Theme): Raw {
  const hit = raws.get(body);
  if (hit?.theme === theme) return hit.raw;
  const raw = bend(body, theme);
  raws.set(body, { theme, raw });
  return raw;
}

/** Size of the curved text at its set font size. */
export const curveBounds = (body: TextBody, theme: Theme): Rect => rawOf(body, theme).bounds;

/** Places the curved text so its bounds sit in the middle of the padded box. shrink and stretch scale it to the box. */
export function layoutCurve(body: TextBody, w: number, h: number, theme: Theme): CurveLayout {
  const hit = layouts.get(body);
  if (hit && hit.theme === theme && hit.w === w && hit.h === h) return hit.layout;
  const { glyphs, bounds: b, bands } = rawOf(body, theme), [pt, pr, pb, pl] = body.padding;
  const innerW = Math.max(1, w - pl - pr), innerH = Math.max(1, h - pt - pb);
  const kx = b.w ? innerW / b.w : 1, ky = b.h ? innerH / b.h : 1, down = Math.min(1, kx, ky);
  const scaleX = body.fit === 'stretch' ? kx : body.fit === 'shrink' ? down : 1, scaleY = body.fit === 'stretch' ? ky : body.fit === 'shrink' ? down : 1;
  const move: Mat = [...IDENTITY];
  move[4] = (pl + innerW / 2) / scaleX - (b.x + b.w / 2);
  move[5] = (pt + innerH / 2) / scaleY - (b.y + b.h / 2);
  const layout: CurveLayout = {
    glyphs: glyphs.map(g => ({ ...g, matrix: multiply(move, g.matrix) })), scaleX, scaleY,
    bounds: { x: b.x + move[4], y: b.y + move[5], w: b.w, h: b.h },
    bands: bands.map(band => ({ ...band, points: band.points.map(p => apply(move, p)) })),
  };
  layouts.set(body, { theme, w, h, layout });
  return layout;
}
