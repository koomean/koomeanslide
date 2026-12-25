import { AssetError } from './errors';

/* Reading style sheets inside SVG pictures. Nobody vouches for the text, so everything here takes one pass over it. */

const letter = (code: string, c: string) => `(?:${c}|\\\\0{0,4}${code}\\s?)`;
/** An address without quotes, a comment, a string, an escaped character. Each can hold what looks like another, so they are read together. */
const TOKEN = new RegExp([
  `${letter('[57]5', 'u')}${letter('[57]2', 'r')}${letter('[46]c', 'l')}\\((?:\\s*(?=[^\\s"'])(?:[^)\\\\]+|\\\\[\\s\\S])*\\)?)?`,
  '/\\*[\\s\\S]*?(?:\\*/|$)', '"(?:[^"\\\\\\n]+|\\\\[\\s\\S])*"?', "'(?:[^'\\\\\\n]+|\\\\[\\s\\S])*'?", '\\\\(?:[0-9a-f]{1,6}\\s?|[\\s\\S])?',
].join('|'), 'gi');

const unescape = (css: string): string => css.replace(/\\([0-9a-f]{1,6})\s?|\\([\s\S]?)/gi,
  (_, hex: string | undefined, char: string | undefined) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char ?? ''));

/** Stands for an escaped character that is part of a name but means something else when it is written plainly. */
const ODD = '\ufffd';

/** The sheet without comments, with \75rl( written as url(, and with nothing in strings and addresses that looks like the end of a rule. */
export function plainCss(css: string): string {
  return css.replace(TOKEN, token => {
    if (token.startsWith('/*')) return '';
    const plain = unescape(token);
    if (/^url\(/i.test(plain)) return plain.replace(/["'{}]/g, '');
    if (token.startsWith('\\')) return plain.replace(/[^\w\u0080-\u{10ffff}-]/gu, ODD);
    return `"${plain.replace(/["'{}]/g, '')}"`;
  });
}

export interface CssRule { selectors: string[]; body: string }
const DEEPEST = 32;

/**
 * The rules of a sheet that plainCss made plain, without the at-rules around them. A rule whose reach is not clear from its
 * own selector, such as a nested one, a keyframe or one that sets a variable, gets '*'. That can only make a picture look
 * heavier than it is.
 */
export function cssRules(plain: string): CssRule[] {
  // A sheet may end before its last rules are closed.
  const css = plain + '}'.repeat(DEEPEST), out: CssRule[] = [], open: { head: string; body: string }[] = [];
  let from = 0;
  for (const { index: at, 0: mark } of css.matchAll(/[{};]/g)) {
    const text = css.slice(from, at), top = open.at(-1);
    from = at + 1;
    if (mark === '{') {
      if (open.length === DEEPEST) throw new AssetError('too-complex');
      open.push({ head: text.trim(), body: '' });
      continue;
    }
    if (!top) continue;
    top.body += `${text};`;
    if (mark === ';') continue;
    open.pop();
    const { head, body } = top, holder = open.findLast(o => !o.head.startsWith('@'));
    if (head.startsWith('@')) { if (holder) holder.body += body; continue; }
    const unclear = head.includes('&') || body.includes('--') || open.some(o => /^@[\w-]*keyframes/i.test(o.head));
    out.push({ selectors: unclear ? ['*'] : head.split(','), body });
  }
  return out;
}
