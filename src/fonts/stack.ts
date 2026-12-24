import type { Theme } from '../model/types';
import raw from './catalog.json';

export type FontCategory = 'sans' | 'serif' | 'display' | 'hand' | 'mono';
export type FontSubset = 'latin' | 'latin-ext' | 'thai';
export interface FontFile { weight: number; italic: boolean; subset: FontSubset; url: string }
export interface CatalogFont {
  family: string; category: FontCategory; thai: boolean; weights: number[]; italic: boolean;
  ranges: Partial<Record<FontSubset, string>>; files: FontFile[];
}

/** Written by scripts/fonts.mjs. */
export const CATALOG = raw as CatalogFont[];
const BY_NAME = new Map(CATALOG.map(f => [f.family.toLowerCase(), f]));
export const catalogFont = (family: string): CatalogFont | undefined => BY_NAME.get(family.toLowerCase());

const THAI_FALLBACK: Record<FontCategory, string> = {
  sans: 'IBM Plex Sans Thai', display: 'Kanit', serif: 'Trirong', hand: 'Itim', mono: 'IBM Plex Sans Thai',
};
const GENERIC: Record<FontCategory, string> = { sans: 'sans-serif', display: 'sans-serif', serif: 'serif', hand: 'cursive', mono: 'monospace' };

/** Quotes and control characters never reach CSS, whatever an imported file calls its font. */
export const safeFamily = (family: string): string => family.replace(/["'\\;{}()<>\u0000-\u001f]/g, '').trim().slice(0, 80);

/** The family a style names, with '@heading' and '@body' looked up in the theme. */
export function familyOf(font: string, theme: Theme): string {
  const name = font === '@heading' ? theme.fonts.heading : font === '@body' ? theme.fonts.body : font;
  return safeFamily(name) || CATALOG[0].family;
}

/** For fonts we do not ship, a guess from the name keeps the replacement in character. */
function categoryOf(family: string): FontCategory {
  const known = catalogFont(family);
  if (known) return known.category;
  if (/mono|courier|consol|code/i.test(family)) return 'mono';
  if (/sans/i.test(family)) return 'sans';
  if (/times|georgia|garamond|cambria|serif|palatino|bodoni|angsana|browallia|book antiqua/i.test(family)) return 'serif';
  if (/script|hand|comic|brush/i.test(family)) return 'hand';
  return 'sans';
}

/** Second family in the list, for characters the first one lacks. */
export function fallbackFamily(family: string): string | null {
  if (catalogFont(family)?.thai) return null;
  return THAI_FALLBACK[categoryOf(family)];
}

export function fontStack(family: string, theme: Theme): string {
  const name = familyOf(family, theme), fallback = fallbackFamily(name);
  return [`"${name}"`, ...(fallback ? [`"${fallback}"`] : []), GENERIC[categoryOf(name)]].join(', ');
}
