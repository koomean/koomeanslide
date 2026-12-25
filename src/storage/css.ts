import { AssetError } from './errors';

/* Reading style sheets inside SVG pictures. Nobody vouches for the text, so everything here takes one pass over it. It is cut
   into the same pieces as in a browser: where the two differ, a picture could hide something in what only looks like a comment. */

const GAP = '[ \\t\\n]', ESCAPE = `\\\\(?:[0-9a-f]{1,6}${GAP}?|[^\\n0-9a-f])`;
const STRING = '"(?:[^"\\\\\\n]+|\\\\[\\s\\S])*"?|\'(?:[^\'\\\\\\n]+|\\\\[\\s\\S])*\'?';
const letter = (code: string, c: string) => `(?:${c}|\\\\${c}|\\\\0{0,4}${code}${GAP}?)`;
/** A comment, an address, a string and a name with all that belongs to it. Each can hold what looks like another, so they are read together. */
const TOKEN = new RegExp([
  '/\\*[\\s\\S]*?(?:\\*/|$)', '<!--',
  `(?<url>${letter('[57]5', 'u')}${letter('[57]2', 'r')}${letter('[46]c', 'l')}\\()(?:${GAP}*(?=[^ \\t\\n"'])(?<plain>(?:[^)\\\\]+|\\\\[\\s\\S])*)\\)?|${GAP}*(?<quoted>${STRING})${GAP}*\\)?)?`,
  STRING, `[#@]?(?:[\\w\\u0080-\\u{10ffff}-]+|${ESCAPE})+`,
].join('|'), 'giu');

const lines = (css: string): string => css.replace(/\r\n?|\f/g, '\n');
const unescape = (css: string): string => css.replace(/\\([0-9a-f]{1,6})[ \t\n]?|\\([\s\S]?)/gi, (_, hex: string | undefined, char: string | undefined) => {
  const code = parseInt(hex ?? '', 16);
  return hex ? String.fromCodePoint(!code || code > 0x10ffff || (code >= 0xd800 && code < 0xe000) ? 0xfffd : code) : char === '\n' ? '' : char ?? '';
});
/** The text without escapes and with everything still in it, comments too, for a search that nothing can hide from. */
export const openCss = (css: string): string => unescape(lines(css));

/** Stands for an escaped character that is part of a name but means something else when it is written plainly. */
const ODD = '\ufffd';

/** `text` has no comments, empty strings, and url(0), url(1) and so on for the addresses in `urls`. */
export interface PlainCss { text: string; urls: string[] }

export function plainCss(css: string): PlainCss {
  const urls: string[] = [];
  const text = lines(css).replace(TOKEN, (token, ...rest) => {
    const { url, plain, quoted } = rest.at(-1) as Record<string, string | undefined>;
    if (url) return `url(${urls.push(unescape(plain ?? quoted?.replace(/^(["'])([\s\S]*?)\1?$/, '$2') ?? '')) - 1})`;
    if (token.startsWith('/*')) return '';
    if (token === '<!--') return ' ';
    if (/^["']/.test(token)) return '""';
    return token.includes('\\') ? token[0].replace(/[^#@]/, '') + unescape(token.replace(/^[#@]/, '')).replace(/[^\w\u0080-\u{10ffff}-]/gu, ODD) : token;
  });
  return { text, urls };
}

export interface CssRule { selectors: string[]; body: string }
const DEEPEST = 32, PAIRS: Record<string, string> = { ')': '(', ']': '[' };

/**
 * The rules of a sheet that plainCss made plain, without the at-rules around them. A rule whose reach is not clear from its
 * own selector, such as a nested one, a keyframe or one that sets a variable, gets '*'. That can only make a picture look
 * heavier than it is. Null when braces stand inside brackets, where it is not worth finding out what belongs to what.
 */
export function cssRules(text: string): CssRule[] | null {
  // A sheet may end before its last rules are closed.
  const css = text + '}'.repeat(DEEPEST), out: CssRule[] = [], open: { head: string; body: string }[] = [], brackets: string[] = [];
  let from = 0;
  for (const { index: at, 0: mark } of css.matchAll(/[{};()[\]]/g)) {
    if (mark === '(' || mark === '[') { brackets.push(mark); continue; }
    if (PAIRS[mark]) { if (brackets.at(-1) === PAIRS[mark]) brackets.pop(); continue; }
    if (brackets.length && mark !== ';') { if (at < text.length || open.length) return null; break; }
    const part = css.slice(from, at), top = open.at(-1);
    from = at + 1;
    if (mark === '{') {
      if (open.length === DEEPEST) throw new AssetError('too-complex');
      open.push({ head: part.trim(), body: '' });
      continue;
    }
    if (!top) continue;
    top.body += `${part};`;
    if (mark === ';') continue;
    open.pop();
    const { head, body } = top, holder = open.findLast(o => !o.head.startsWith('@'));
    if (head.startsWith('@')) {
      if (holder) holder.body += body;
      else if (/url\(/.test(body)) out.push({ selectors: ['*'], body });   // the first value of a variable, for one
      continue;
    }
    const unclear = head.includes('&') || body.includes('--') || open.some(o => /^@[\w-]*keyframes/i.test(o.head));
    out.push({ selectors: unclear ? ['*'] : head.split(','), body });
  }
  return out;
}

/** What browsers use of a style element: its own text, without that of elements inside it. */
export const sheetOf = (el: Element): string => [...el.childNodes].map(n => (n.nodeType === 3 || n.nodeType === 4 ? n.nodeValue : '')).join('');
