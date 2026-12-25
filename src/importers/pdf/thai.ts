/* Text as it comes out of a PDF is a list of glyphs. For Thai these are often shaped glyphs from private code points, and
   marks in the order they were drawn. This turns them back into text that can be edited and searched. */

/** Shifted Thai glyphs that Windows fonts keep at private code points, from U+F700. */
const SHIFTED = 'ฐ ิ ี ึ ื ่ ้ ๊ ๋ ์ ่ ้ ๊ ๋ ์ ญ ั ํ ็ ่ ้ ๊ ๋ ์ ุ ู ฺ'.split(' ');

const LIGATURES: Record<string, string> = { 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st' };

const MARK = '\u0E31\u0E34-\u0E3A\u0E47-\u0E4E';
const TONE = '\u0E48-\u0E4C';
/** Vowels above or below, which are typed before a tone mark. */
const VOWEL = '\u0E31\u0E34-\u0E3A';

export function cleanText(raw: string): string {
  let s = raw.replace(/[\uF700-\uF71A]/g, c => SHIFTED[c.charCodeAt(0) - 0xf700]).replace(/[\uFB00-\uFB06]/g, c => LIGATURES[c])
    .replace(/[\u00AD\u200B\uFEFF]/g, '').replace(/[\u0000-\u0008\u000E-\u001F\u007F]/g, '').replace(/[\t\n\r\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ');
  if (/[\u0E00-\u0E7F]/.test(s)) {
    s = s
      // A mark never follows a space; the gap comes from how the glyphs were placed.
      .replace(new RegExp(`([\\u0E01-\\u0E2E${MARK}]) +(?=[${MARK}])`, 'g'), '$1')
      .replace(new RegExp(`([\\u0E01-\\u0E2E][${MARK}]*) +(?=\\u0E33)`, 'g'), '$1')
      // Sara am is drawn as a ring and a tail, with the tone mark before or after the ring.
      .replace(new RegExp(`\\u0E4D([${TONE}]?) ?\\u0E32`, 'g'), '$1\u0E33').replace(new RegExp(`([${TONE}])\\u0E4D ?\\u0E32`, 'g'), '$1\u0E33')
      .replace(new RegExp(`\\u0E33([${TONE}])`, 'g'), '$1\u0E33')
      .replace(new RegExp(`(?<![${TONE}])([${TONE}]+)([${VOWEL}]+)`, 'g'), '$2$1')
      // Two short e in a row are one long ae.
      .replace(/\u0E40\u0E40/g, '\u0E41')
      // Bold text is sometimes the same mark drawn twice.
      .replace(new RegExp(`([${MARK}])\\1+`, 'g'), '$1');
  }
  return s.normalize('NFC');
}

const ONLY_MARK = new RegExp(`^[\\p{M}${MARK}\\uF701-\\uF70E\\uF710-\\uF71A]`, 'u');
/** True when text begins with a mark that belongs to the letter before it. */
export const startsWithMark = (text: string): boolean => ONLY_MARK.test(text);

/** Share of characters with no meaning: private code points and replacement characters. */
export function unreadable(text: string): number {
  const chars = [...text.replace(/\s/g, '')];
  return chars.length ? chars.filter(c => /[\uE000-\uF6FF\uF71B-\uF8FF\uFFFD\u0000-\u001F]/.test(c)).length / chars.length : 0;
}
