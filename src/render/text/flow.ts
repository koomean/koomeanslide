import type { Paragraph, TextBody, Theme } from '../../model/types';
import { analyse, SOFT_BREAK, SPACE, type ParaText } from './segment';
import { advance, bulletLabels, indentEm, resolveStyle, type ResolvedStyle } from './style';

export interface GlyphRun {
  text: string;
  /** left edge in the box's space */
  x: number;
  width: number;
  style: ResolvedStyle;
  /** Index of the first grapheme cluster, counted through the whole body with spaces and soft breaks included. */
  cluster: number;
}

/** A line before alignment: run positions start at 0. */
export interface FlowLine {
  paragraph: number;
  runs: GlyphRun[];
  bullet?: { text: string; width: number; style: ResolvedStyle };
  width: number;
  /** Width of the spaces after the text where a line ends by itself. Browsers count them when they align the line. */
  trail: number;
  indent: number;
  /** px between the top of the flow and the top of this line box */
  top: number;
  ascent: number;
  descent: number;
  /** false on the last line of a paragraph and before a soft break */
  wrapped: boolean;
}
export interface Flow { lines: FlowLine[]; width: number; height: number; clusters: number; /** a word had to be cut */ broken: boolean }

/** Lets a box that was sized to its text hold that text again after rounding. */
const SLACK = 0.05;

class ParagraphFlow {
  readonly text: ParaText;
  readonly styles: ResolvedStyle[];
  constructor(readonly p: Paragraph, body: TextBody, theme: Theme, readonly scale: number, readonly base: number) {
    this.text = analyse(p);
    this.styles = p.runs.length ? p.runs.map(r => resolveStyle(body, r.style, theme, scale)) : [resolveStyle(body, undefined, theme, scale)];
  }

  styleAt(i: number): ResolvedStyle {
    const { run } = this.text;
    return this.styles[run.length ? run[Math.min(i, run.length - 1)] : 0];
  }

  /** Clusters [from, to) as one piece per run. */
  pieces(from: number, to: number): { from: number; to: number; text: string; style: ResolvedStyle; width: number }[] {
    const { run, clusters } = this.text, out = [];
    for (let i = from; i < to;) {
      let j = i + 1;
      while (j < to && run[j] === run[i]) j++;
      const text = clusters.slice(i, j).join(''), style = this.styles[run[i]];
      out.push({ from: i, to: j, text, style, width: advance(text, j - i, style) });
      i = j;
    }
    return out;
  }

  width(from: number, to: number): number {
    return this.pieces(from, to).reduce((n, p) => n + p.width, 0);
  }

  /** End of the visible text in [from, to): trailing spaces hang past the edge. */
  trim(from: number, to: number): number {
    while (to > from && this.text.kind[to - 1] === SPACE) to--;
    return to;
  }

  /** End of the spaces that start at `from`. */
  lineEnd(from: number): number {
    while (from < this.text.kind.length && this.text.kind[from] === SPACE) from++;
    return from;
  }

  /** Splits into lines of at most `max` px. Each entry is [from, visible end, next, wrapped]. */
  split(max: number): { ranges: [from: number, end: number, next: number, wrapped: boolean][]; broken: boolean } {
    const { kind, breaks } = this.text, n = kind.length;
    const ranges: [number, number, number, boolean][] = [];
    let broken = false, pos = 0;
    for (;;) {
      let hard = pos;
      while (hard < n && kind[hard] !== SOFT_BREAK) hard++;
      while (pos < hard) {
        const next = this.fit(pos, hard, max);
        const cut = next < hard && breaks[next] === 0;
        if (cut) broken = true;
        if (next >= hard) break;
        ranges.push([pos, this.trim(pos, next), next, true]);
        pos = next;
      }
      ranges.push([pos, this.trim(pos, hard), Math.min(n, hard + 1), false]);
      if (hard >= n) return { ranges, broken };
      pos = hard + 1;
    }
  }

  /** Where the line starting at `from` ends: the last break that fits, or inside the word when not even one word does. */
  private fit(from: number, hard: number, max: number): number {
    if (!Number.isFinite(max)) return hard;
    // Measuring the whole rest first is quick for short text and wasteful for long text.
    if (hard - from < 300 && this.width(from, this.trim(from, hard)) <= max + SLACK) return hard;
    const { breaks } = this.text;
    let best = -1;
    for (let k = from + 1; k <= hard; k++) {
      if (k < hard && !breaks[k]) continue;
      if (this.width(from, this.trim(from, k)) > max + SLACK) break;
      best = k;
    }
    if (best > from) return best;
    let k = from + 1;
    while (k < hard && this.width(from, k + 1) <= max + SLACK) k++;
    return k;
  }
}

/** Line box of the styles on it. Matches CSS, including the whole-pixel half leading browsers use. */
function lineBox(styles: ResolvedStyle[], lineHeight: number): { ascent: number; descent: number } {
  let ascent = 0, descent = 0;
  for (const s of new Set(styles)) {
    const box = lineHeight * s.lineSize;
    const above = s.lineAscent + Math.floor((box - s.lineAscent - s.lineDescent) / 2);
    ascent = Math.max(ascent, above);
    descent = Math.max(descent, box - above);
  }
  return { ascent, descent };
}

/** Breaks the body into lines no wider than `max` (Infinity for no wrapping), with every font size times `scale`. */
export function flowText(body: TextBody, theme: Theme, max: number, scale: number): Flow {
  const labels = bulletLabels(body.paragraphs), lines: FlowLine[] = [];
  let y = 0, width = 0, clusters = 0, broken = false;
  body.paragraphs.forEach((p, paragraph) => {
    const flow = new ParagraphFlow(p, body, theme, scale, clusters), first = flow.styleAt(0);
    const em = first.lineSize, indent = indentEm(p) * em, room = Math.max(1, max - indent);
    const { ranges, broken: cut } = flow.split(room);
    broken ||= cut;
    y += p.spaceBefore * scale;
    ranges.forEach(([from, end, next, wrapped], index) => {
      let w = 0;
      let runs = flow.pieces(from, end).map((piece): GlyphRun => {
        const x = w;
        w += piece.width;
        return { text: piece.text, x, width: piece.width, style: piece.style, cluster: clusters + piece.from };
      });
      if (p.align === 'justify' && wrapped && Number.isFinite(max)) {
        const spread = justify(flow, from, end, room - w, clusters);
        if (spread) { runs = spread; w = room; }
      }
      // The spaces that hang and the soft break itself still count for the height, as they do in a browser.
      const seen = next > from ? flow.pieces(from, next).map(piece => piece.style) : [flow.styleAt(from)];
      const box = lineBox(seen, p.lineHeight);
      const label = index === 0 ? labels[paragraph] : null;
      const style = label ? { ...first, underline: false, strike: false, highlight: undefined, shift: 0 } : null;
      lines.push({
        paragraph, runs, width: w, trail: wrapped ? 0 : flow.width(end, flow.lineEnd(end)), indent, top: y, ...box, wrapped,
        ...(label && style ? { bullet: { text: label, width: advance(label, [...label].length, style), style } } : {}),
      });
      y += box.ascent + box.descent;
      width = Math.max(width, indent + w);
    });
    y += p.spaceAfter * scale;
    clusters += flow.text.clusters.length;
  });
  return { lines, width, height: y, clusters, broken };
}

/** Spreads the free width over the spaces between words. Returns null when the line has none, such as plain Thai. */
function justify(flow: ParagraphFlow, from: number, end: number, free: number, base: number): GlyphRun[] | null {
  const { kind } = flow.text;
  let start = from;
  while (start < end && kind[start] === SPACE) start++;
  let gaps = 0;
  for (let i = start; i < end; i++) if (kind[i] === SPACE) gaps++;
  if (!gaps || free <= 0) return null;
  const extra = free / gaps, out: GlyphRun[] = [];
  let x = 0;
  for (let i = from; i < end;) {
    let j = i + 1;
    while (j < end && kind[j] === kind[i]) j++;
    for (const piece of flow.pieces(i, j)) {
      const wide = kind[i] === SPACE && i >= start;
      const width = piece.width + (wide ? extra * (piece.to - piece.from) : 0);
      // Spaces stay as runs of their own and carry the extra width as letter spacing, so underlines are unbroken.
      const style = wide ? { ...piece.style, letterSpacing: piece.style.letterSpacing + extra } : piece.style;
      out.push({ text: piece.text, x, width, style, cluster: base + piece.from });
      x += width;
    }
    i = j;
  }
  return out;
}
