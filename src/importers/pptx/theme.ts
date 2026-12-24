import type { Theme } from '../../model/types';
import { DEFAULT_THEME } from '../../model/factory';
import { matchFont, type FontMatch } from '../fonts';
import type { Scheme } from './color';
import { attr, child, children, local, num, path } from './xml';

export interface FontFace { name: string; pitchFamily?: number }
export interface FontSet { latin?: FontFace; cs?: FontFace; thai?: FontFace }

/** What a theme part holds: colours, fonts, and the numbered styles that shapes refer to. */
export interface ThemeData {
  name: string;
  colors: Scheme;
  major: FontSet;
  minor: FontSet;
  fills: Element[];
  backgrounds: Element[];
  lines: Element[];
  effects: Element[];
}

const OFFICE: Scheme = {
  dk1: '#000000', lt1: '#ffffff', dk2: '#44546a', lt2: '#e7e6e6', accent1: '#4472c4', accent2: '#ed7d31', accent3: '#a5a5a5',
  accent4: '#ffc000', accent5: '#5b9bd5', accent6: '#70ad47', hlink: '#0563c1', folHlink: '#954f72',
};

export function face(el: Element | undefined): FontFace | undefined {
  const name = attr(el, 'typeface')?.trim();
  return name ? { name, pitchFamily: num(el, 'pitchFamily') } : undefined;
}

function fontSet(el: Element | undefined): FontSet {
  const thai = children(el, 'font').find(f => attr(f, 'script') === 'Thai');
  return { latin: face(child(el, 'latin')), cs: face(child(el, 'cs')), thai: face(thai) };
}

function literal(holder: Element): string | undefined {
  const c = children(holder)[0];
  if (!c) return undefined;
  const hex = local(c) === 'srgbClr' ? attr(c, 'val') : attr(c, 'lastClr') ?? (/window$/i.test(attr(c, 'val') ?? '') ? 'ffffff' : '000000');
  return hex && /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : undefined;
}

export function readTheme(root: Element | null): ThemeData {
  const parts = child(root, 'themeElements');
  const colors: Scheme = { ...OFFICE };
  for (const slot of children(child(parts, 'clrScheme'))) {
    const hex = literal(slot);
    if (hex) colors[local(slot)] = hex;
  }
  const fonts = child(parts, 'fontScheme'), styles = child(parts, 'fmtScheme');
  return {
    name: attr(root, 'name') || attr(child(parts, 'clrScheme'), 'name') || 'PowerPoint', colors,
    major: fontSet(child(fonts, 'majorFont')), minor: fontSet(child(fonts, 'minorFont')),
    fills: children(child(styles, 'fillStyleLst')), backgrounds: children(child(styles, 'bgFillStyleLst')),
    lines: children(child(styles, 'lnStyleLst')), effects: children(child(styles, 'effectStyleLst')).map(e => path(e, 'effectLst') ?? e),
  };
}

export const matchFace = (f: FontFace): FontMatch => matchFont(f.name, f.pitchFamily);

/** The deck theme, taken from the theme and colour map of the first slide's master. */
export function deckTheme(data: ThemeData, map: Record<string, string>): Theme {
  const c = (name: string) => data.colors[map[name] ?? name] ?? '#000000';
  const font = (set: FontSet, fallback: string) => (set.latin ? matchFace(set.latin).family : fallback);
  return {
    name: data.name,
    colors: {
      bg: c('bg1'), text: c('tx1'), bg2: c('bg2'), text2: c('tx2'),
      accent1: c('accent1'), accent2: c('accent2'), accent3: c('accent3'), accent4: c('accent4'), accent5: c('accent5'), accent6: c('accent6'),
    },
    fonts: { heading: font(data.major, DEFAULT_THEME.fonts.heading), body: font(data.minor, DEFAULT_THEME.fonts.body) },
  };
}
