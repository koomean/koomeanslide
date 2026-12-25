import type { CatalogFont, FontFile, FontSubset } from './stack';

/** CSS Fonts 4 weight matching, so an embedded copy picks the same file as the screen did. */
export function nearestWeight(wanted: number, available: number[]): number {
  const up = available.filter(w => w >= wanted).sort((a, b) => a - b), down = available.filter(w => w < wanted).sort((a, b) => b - a);
  if (available.includes(wanted)) return wanted;
  if (wanted >= 400 && wanted <= 500) return up.find(w => w <= 500) ?? down[0] ?? up[0] ?? wanted;
  return (wanted < 400 ? down[0] ?? up[0] : up[0] ?? down[0]) ?? wanted;
}

type Range = [number, number];
const parsed = new Map<string, Range[]>();

/** Reads a unicode-range value such as 'U+0000-00FF,U+0131'. */
export function parseRange(value: string): Range[] {
  let out = parsed.get(value);
  if (!out) {
    out = value.split(',').flatMap((part): Range[] => {
      const m = /^\s*U\+([0-9A-F]{1,6})(?:-([0-9A-F]{1,6}))?\s*$/i.exec(part);
      return m ? [[parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)]] : [];
    });
    parsed.set(value, out);
  }
  return out;
}

/** A unicode-range with everything these ranges leave out. */
export function outside(ranges: string[]): string {
  const out: string[] = [], span = (from: number, to: number) => { if (from <= to) out.push(`U+${from.toString(16)}-${to.toString(16)}`); };
  let next = 0;
  for (const [from, to] of ranges.flatMap(parseRange).sort((a, b) => a[0] - b[0])) { span(next, from - 1); next = Math.max(next, to + 1); }
  span(next, 0x10ffff);
  return out.join(',');
}

export const inRange = (value: string | undefined, ch: string): boolean => {
  const code = ch.codePointAt(0) ?? 0;
  return !!value && parseRange(value).some(([a, b]) => code >= a && code <= b);
};

export const coversChar = (font: CatalogFont, ch: string): boolean => Object.values(font.ranges).some(r => inRange(r, ch));

/** The files of one style that hold at least one of the characters. */
export function filesFor(font: CatalogFont, weight: number, italic: boolean, chars: Iterable<string>): FontFile[] {
  const slanted = italic && font.italic;
  const pool = font.files.filter(f => f.italic === slanted);
  const pick = nearestWeight(weight, [...new Set(pool.map(f => f.weight))]);
  const needed = new Set<FontSubset>();
  const list = [...chars];
  for (const subset of Object.keys(font.ranges) as FontSubset[]) if (list.some(ch => inRange(font.ranges[subset], ch))) needed.add(subset);
  return pool.filter(f => f.weight === pick && needed.has(f.subset));
}
