/**
 * Reads JSON the way chat assistants really write it: inside prose or a code fence, with comments, commas too many or too few,
 * line breaks inside text, curly quotes, or cut off in the middle. Takes linear time, because the text comes from outside.
 */

/** Deeper nesting than any real answer has. */
const MAX_DEPTH = 40;
export const MAX_AI_TEXT = 48_000_000;

export interface Loose {
  /** every object that stands by itself in the text, in order */
  values: Record<string, unknown>[];
  /** the text ended before the last object did */
  cut: boolean;
}

const SPACE = /\s|\ufeff|\u200b|\u2060/;
const CLOSERS: Record<string, string> = { '"': '"', "'": "'", '\u201c': '\u201d', '\u201d': '\u201d', '\u2018': '\u2019', '\u2019': '\u2019', '`': '`' };
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\n', b: '', f: '', v: '\v', '\n': '' };
/** Marks around a block of code. What stands between the end of one block and the next, or the end of all, are words such as "Here is the rest". */
const FENCES = /(?:^|\n)[ \t]*```(?:[ \t\r]*\n[^`{}[\]]*(?:```(?=\w)|$))?[\w.:+-]*[ \t\r]*(?=\n|$)/g;
const WORDS: Record<string, unknown> = { true: true, false: false, null: null, True: true, False: false, None: null, undefined: undefined, NaN: null };

class Reader {
  at = 0;
  cut = false;
  private readonly s: string;
  constructor(s: string) { this.s = s; }

  private skip(): void {
    const { s } = this;
    for (;;) {
      while (this.at < s.length && SPACE.test(s[this.at])) this.at++;
      if (s.startsWith('```', this.at)) { this.at += 3; while (/\w/.test(s[this.at] ?? '')) this.at++; continue; }
      if (s[this.at] !== '/') return;
      const end = s[this.at + 1] === '/' ? s.indexOf('\n', this.at) : s[this.at + 1] === '*' ? s.indexOf('*/', this.at + 2) : -2;
      if (end === -2) return;
      this.at = end < 0 ? s.length : end + (s[end] === '*' ? 2 : 1);
    }
  }

  object(depth: number): Record<string, unknown> {
    const { s } = this, out: Record<string, unknown> = {};
    this.at++;
    for (;;) {
      this.skip();
      const c = s[this.at];
      if (c === undefined) { this.cut = true; return out; }
      if (c === '}') { this.at++; return out; }
      if (c === ']') return out; // a brace was forgotten; the list around it goes on
      if (c === ',' || c === ';' || c === '/') { this.at++; continue; }
      const key = CLOSERS[c] ? this.text(':') : this.bare();
      this.skip();
      if (s[this.at] !== ':' && s[this.at] !== '=') {
        if (this.at >= s.length) { this.cut = true; return out; }
        if (!key) this.at++;
        continue;
      }
      this.at++;
      const value = this.value(depth + 1);
      if (value !== undefined && key !== '__proto__') out[key] = value;
    }
  }

  private array(depth: number): unknown[] {
    const { s } = this, out: unknown[] = [];
    this.at++;
    for (;;) {
      this.skip();
      const c = s[this.at];
      if (c === undefined) { this.cut = true; return out; }
      if (c === ']') { this.at++; return out; }
      if (c === '}') return out;
      if (c === ',' || c === ';' || c === ':' || c === '/') { this.at++; continue; }
      const from = this.at, value = this.value(depth + 1);
      if (value !== undefined) out.push(value);
      if (this.at === from) this.at++;
    }
  }

  private value(depth: number): unknown {
    this.skip();
    const c = this.s[this.at];
    if (c === undefined) { this.cut = true; return undefined; }
    if (c === '{' || c === '[') {
      if (depth > MAX_DEPTH) throw new RangeError('nested too deeply');
      return c === '{' ? this.object(depth) : this.array(depth);
    }
    if (CLOSERS[c]) return this.text();
    const word = this.bare();
    if (Object.hasOwn(WORDS, word)) return WORDS[word];
    if (/^[+-]?(\d[\d_,]*)?(\.\d+)?(e[+-]?\d+)?$/i.test(word) && /\d/.test(word)) return Number(word.replace(/[_,]/g, ''));
    return word || undefined;
  }

  private bare(): string {
    const from = this.at, { s } = this;
    while (this.at < s.length && !/[,:{}[\]"\n=]/.test(s[this.at])) this.at++;
    return s.slice(from, this.at).trim();
  }

  /**
   * A quoted text. A quotation mark ends it only when what follows can stand after a text, so "say "hi" to them" stays whole.
   * `after` narrows that to one character, for the names of fields.
   */
  private text(after?: string): string {
    const { s } = this, open = s[this.at], close = CLOSERS[open], parts: string[] = [];
    let from = ++this.at;
    for (;;) {
      const c = s[this.at];
      if (c === undefined) { this.cut = true; parts.push(s.slice(from)); return parts.join(''); }
      if (c === '\\') {
        parts.push(s.slice(from, this.at));
        const e = s[this.at + 1] ?? '';
        const hex = e === 'u' ? /^[0-9a-f]{4}/i.exec(s.slice(this.at + 2, this.at + 6)) : null;
        parts.push(hex ? String.fromCharCode(parseInt(hex[0], 16)) : ESCAPES[e] ?? e);
        this.at += hex ? 6 : 2;
        from = this.at;
        continue;
      }
      if ((c === close || (close === '\u201d' && c === '"')) && this.ends(this.at + 1, after)) {
        parts.push(s.slice(from, this.at++));
        return parts.join('');
      }
      this.at++;
    }
  }

  private ends(i: number, after?: string): boolean {
    const { s } = this;
    // Looks a few characters ahead at most, so text full of quotation marks stays cheap.
    const stop = Math.min(s.length, i + 400);
    while (i < stop && SPACE.test(s[i])) i++;
    const c = s[i];
    if (c === undefined || c === '}' || c === ']' || c === ':') return true;
    if (after) return c === after;
    if (c === ',') {
      // "Yes", he said: the comma belongs to the text unless a new field, a new item or the end comes after it.
      do i++; while (i < stop && SPACE.test(s[i]));
      return s[i] === undefined || /["'\u201c\u2018{}[\]\d/+-]/.test(s[i]) || /^(true|false|null|[A-Za-z_]\w*\s*:)/.test(s.slice(i, i + 60));
    }
    // A forgotten comma: the next text is on a line of its own, or it is the name of a field.
    return c === '/' || (CLOSERS[c] !== undefined && (s[i - 1] === '\n' || /^.[A-Za-z_]\w{0,30}["'\u201d\u2019]\s*:/.test(s.slice(i, i + 50))));
  }
}

/** Takes off the strokes that a text gets when it is put into another text. */
export const unescaped = (text: string): string => text.replace(/\\(?:u([\da-f]{4})|([\s\S]))/gi, (_, hex: string | undefined, c: string) => (hex ? String.fromCharCode(parseInt(hex, 16)) : ESCAPES[c] ?? c));

/** Finds the objects in an answer. Words around them are skipped. */
export function readLoose(text: string): Loose {
  const s = (text.length > MAX_AI_TEXT ? text.slice(0, MAX_AI_TEXT) : text).replace(FENCES, ''), values: Record<string, unknown>[] = [];
  // An object starts with a field name. A brace in a sentence does not.
  const start = /\{\s*(?:["'\u201c\u201d\u2018\u2019]|\/[/*]|[A-Za-z_]\w{0,40}\s*:)/g, reader = new Reader(s);
  let cut = false;
  for (let found = start.exec(s); found; found = start.exec(s)) {
    reader.at = found.index;
    reader.cut = false;
    const value = reader.object(0);
    if (Object.keys(value).length) { values.push(value); cut = reader.cut; }
    start.lastIndex = Math.max(reader.at, found.index + 1);
  }
  return { values, cut };
}
