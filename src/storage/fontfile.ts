import { unzlibSync } from 'fflate';
import { capText, isFontName } from '../model/validate';
import { AssetError } from './errors';

export interface FontInfo { mime: 'font/woff2' | 'font/woff' | 'font/ttf' | 'font/otf'; family: string; weight: number; italic: boolean }

const SIGNATURES: Record<string, FontInfo['mime']> = { wOF2: 'font/woff2', wOFF: 'font/woff', OTTO: 'font/otf', true: 'font/ttf', '\0\u0001\0\0': 'font/ttf' };
const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/i, 100], [/(extra|ultra)[ _-]?light/i, 200], [/light/i, 300], [/medium/i, 500], [/(semi|demi)[ _-]?bold/i, 600],
  [/(extra|ultra)[ _-]?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700],
];
const STYLE_WORD = /[ _-]*(?:thin|hairline|(?:extra|ultra)[ _-]?light|light|regular|normal|book|medium|(?:semi|demi|extra|ultra)?[ _-]?bold|black|heavy|italic|oblique|variablefont.*|\[[^[\]]*\]|\d{3})$/i;
/** One word at a time and never on more than a real name can have, because a crafted font may carry a name that takes for ever to match. */
function withoutStyle(name: string): string {
  let text = name.slice(0, 200);
  for (let left = 6; left && STYLE_WORD.test(text); left--) text = text.replace(STYLE_WORD, '');
  return text;
}

const tag = (view: DataView, at: number): string => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

function tables(bytes: Uint8Array, mime: FontInfo['mime']): (name: string) => DataView | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), woff = mime === 'font/woff';
  const count = view.getUint16(woff ? 12 : 4), first = woff ? 44 : 12, step = woff ? 20 : 16;
  return name => {
    for (let i = 0; i < Math.min(count, 256); i++) {
      const at = first + i * step;
      if (tag(view, at) !== name) continue;
      const offset = view.getUint32(at + (woff ? 4 : 8)), size = view.getUint32(at + (woff ? 8 : 12)), full = woff ? view.getUint32(at + 12) : size;
      if (offset + size > bytes.length || full > 4 * 1024 * 1024) return undefined;
      const part = bytes.subarray(offset, offset + size), data = size < full ? unzlibSync(part, { out: new Uint8Array(full) }) : part;
      return new DataView(data.buffer, data.byteOffset, data.length);
    }
    return undefined;
  };
}

/** Family name from the name table: the typographic family when there is one, in English when there is a choice. */
function familyName(table: DataView): string | undefined {
  const count = table.getUint16(2), strings = table.getUint16(4);
  let best: { rank: number; text: string } | undefined;
  for (let i = 0; i < Math.min(count, 1000); i++) {
    const at = 6 + i * 12, platform = table.getUint16(at), language = table.getUint16(at + 4), id = table.getUint16(at + 6);
    if ((id !== 1 && id !== 16) || (platform !== 0 && platform !== 1 && platform !== 3)) continue;
    const size = table.getUint16(at + 8), from = strings + table.getUint16(at + 10);
    const bytes = new Uint8Array(table.buffer, table.byteOffset + from, size);
    const text = new TextDecoder(platform === 1 ? 'latin1' : 'utf-16be').decode(bytes).trim();
    const rank = (id === 16 ? 4 : 0) + (language === 0x409 || (platform === 1 && language === 0) ? 2 : 0) + (platform === 3 ? 1 : 0);
    if (text && (!best || rank > best.rank)) best = { rank, text };
  }
  if (!best || best.rank >= 4) return best?.text;
  // Older names carry the weight, as in "Prompt Medium". The weight is kept apart, so the family is just "Prompt".
  return withoutStyle(best.text) || best.text;
}

const cleanFamily = (name: string): string | undefined => {
  const text = capText(name.replace(/[^\p{L}\p{M}\p{N} ._+-]+/gu, ' ').replace(/\s+/g, ' ').trim(), 80);
  return isFontName(text) ? text : undefined;
};

/** Reads family, weight and slant. WOFF2 hides them behind Brotli, so there the file name decides. */
export function readFont(bytes: Uint8Array, fileName: string): FontInfo {
  const mime = SIGNATURES[String.fromCharCode(...bytes.subarray(0, 4))];
  if (!mime) throw new AssetError('unsupported-type');
  const stem = fileName.replace(/\.[a-z0-9]+$/i, '');
  const guess = cleanFamily(withoutStyle(stem).replace(/[_-]+/g, ' ').replace(/([\p{Ll}])(\p{Lu})/gu, '$1 $2')) ?? cleanFamily(stem) ?? 'Uploaded font';
  const info: FontInfo = { mime, family: guess, weight: WEIGHTS.find(([re]) => re.test(stem))?.[1] ?? 400, italic: /italic|oblique/i.test(stem) };
  if (mime === 'font/woff2') return info;
  try {
    const find = tables(bytes, mime), names = find('name'), os2 = find('OS/2');
    const family = names && cleanFamily(familyName(names) ?? '');
    if (family) info.family = family;
    if (os2) {
      const weight = os2.getUint16(4);
      if (weight >= 1 && weight <= 1000) info.weight = weight;
      info.italic = (os2.getUint16(62) & 1) === 1;
    }
  } catch (cause) { throw new AssetError('damaged', { cause }); }
  return info;
}
