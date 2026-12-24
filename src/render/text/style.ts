import type { Bullet, Paragraph, TextBody, TextStyle, Theme } from '../../model/types';
import { resolveColor } from '../../model/color';
import { fontStack } from '../../fonts/stack';
import { getMeasurer, type FontSpec } from './measure';

/** A run's style with every value ready to draw. */
export interface ResolvedStyle {
  /** CSS font-family list */
  family: string;
  /** px as drawn, after shrink-to-fit and super/subscript */
  size: number;
  weight: number;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** literal hex */
  color: string;
  highlight?: string;
  /** px added after every cluster */
  letterSpacing: number;
  /** px from the line's baseline, down is positive */
  shift: number;
  /** font box above and below the text's own baseline, px */
  ascent: number;
  descent: number;
  /** The full-size font behind super/subscript text. It sets the line box, so scripts never push lines apart. */
  lineSize: number;
  lineAscent: number;
  lineDescent: number;
  /** size before shrink-to-fit; widths are measured at this size and scaled */
  unit: number;
}

/** Super and subscript as fractions of the run's font size. An HTML editor can copy these. */
export const SCRIPT = { size: 0.62, superShift: -0.36, subShift: 0.14 } as const;
/** Width of one indent step and of a bullet's hanging space, in em of the paragraph's first run. */
export const INDENT_EM = 1.2;

export function resolveStyle(body: TextBody, over: Partial<TextStyle> | undefined, theme: Theme, scale: number): ResolvedStyle {
  const s = { ...body.style, ...over }, script = s.baseline !== 'normal';
  const unit = Math.max(0.1, s.size) * (script ? SCRIPT.size : 1), size = unit * scale;
  const family = fontStack(s.font, theme);
  const boxOf = (px: number) => getMeasurer().metrics({ family, weight: s.weight, italic: s.italic, size: px });
  const lineSize = Math.max(0.1, s.size) * scale, box = boxOf(size), full = script ? boxOf(lineSize) : box;
  return {
    family, size, unit, weight: s.weight, italic: s.italic, underline: s.underline, strike: s.strike,
    color: resolveColor(theme, s.color), ...(s.highlight ? { highlight: resolveColor(theme, s.highlight, 'transparent') } : {}),
    letterSpacing: s.letterSpacing * size, lineSize, lineAscent: full.ascent, lineDescent: full.descent,
    shift: s.baseline === 'super' ? SCRIPT.superShift * s.size * scale : s.baseline === 'sub' ? SCRIPT.subShift * s.size * scale : 0,
    ascent: box.ascent, descent: box.descent,
  };
}

const specOf = (s: ResolvedStyle): FontSpec => ({ family: s.family, weight: s.weight, italic: s.italic, size: s.unit });

/** Advance width of `text`, whose cluster count the caller already knows. */
export function advance(text: string, clusters: number, s: ResolvedStyle): number {
  const spaced = s.letterSpacing !== 0;
  return getMeasurer().width(text, specOf(s), spaced) * (s.size / s.unit) + clusters * s.letterSpacing;
}

/**
 * Left edge of each cluster when the text is drawn piece by piece. Kerning between two letters only shows once both are
 * measured, so an edge is the width up to and including the cluster, less the cluster on its own.
 */
export function clusterLefts(clusters: string[], s: ResolvedStyle): number[] {
  let prefix = '';
  return clusters.map((c, i) => {
    prefix += c;
    return i ? advance(prefix, i + 1, s) - advance(c, 1, s) : 0;
  });
}

/* ------------------------------------------------------------------ lists */

const ROMAN: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
function roman(n: number): string {
  let out = '';
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
}
/** 1 -> a, 26 -> z, 27 -> aa */
function letters(n: number): string {
  let out = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
  return out;
}

export function numberLabel(n: number, format: Extract<Bullet, { type: 'number' }>['format']): string {
  const end = format.slice(1);
  switch (format[0]) {
    case 'a': return letters(n) + end;
    case 'A': return letters(n).toUpperCase() + end;
    case 'i': return roman(n) + end;
    case 'I': return roman(n).toUpperCase() + end;
    default: return n + end;
  }
}

const isBlank = (p: Paragraph) => p.runs.every(r => !r.text);

/** Bullet text of every paragraph. Blank paragraphs show none and do not count, as in PowerPoint. */
export function bulletLabels(paragraphs: Paragraph[]): (string | null)[] {
  const counts: { n: number; format: string }[] = [];
  return paragraphs.map(p => {
    if (isBlank(p)) return null;
    // Returning to a level starts anything nested below it afresh.
    counts.length = Math.min(counts.length, p.level + 1);
    if (p.bullet.type !== 'number') {
      if (counts[p.level]) counts[p.level] = { n: 0, format: '' };
      return p.bullet.type === 'char' ? p.bullet.char || null : null;
    }
    const { format } = p.bullet, prev = counts[p.level];
    const n = prev && prev.format === format ? prev.n + 1 : 1;
    counts[p.level] = { n, format };
    return numberLabel(n, format);
  });
}

/** Left indent of a paragraph's text in em of its first run. The bullet sits in the last INDENT_EM of it. */
export const indentEm = (p: Paragraph): number => (p.level + (p.bullet.type === 'none' ? 0 : 1)) * INDENT_EM;
