/** Pasted text keeps bold, italic, underline, strike, super and subscript, links' text, paragraphs and lists. Nothing else. */
import type { Bullet, Paragraph, Run } from '../../../model/types';
import { capText, LIMITS } from '../../../model/validate';
import { makeParagraph } from '../../../model/factory';
import { sameStyle, type RunStyle } from './schema';

const BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE|TABLE|TBODY|THEAD|TR|SECTION|ARTICLE|HEADER|FOOTER|MAIN|FIGURE|FIGCAPTION|DL|DT|DD|ADDRESS|HR)$/;
const SKIP = /^(SCRIPT|STYLE|TEMPLATE|HEAD|TITLE|META|LINK|NOSCRIPT|IFRAME|OBJECT|SVG|MATH|BUTTON|SELECT|TEXTAREA|INPUT)$/i;
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f\ufeff\ufffe\uffff]/g;
const MAX_PARAGRAPHS = Math.min(500, LIMITS.paragraphs);

function styleFrom(el: HTMLElement, from: RunStyle): RunStyle {
  const s: RunStyle = { ...from }, tag = el.tagName, css = el.style;
  if (tag === 'B' || tag === 'STRONG' || /^H[1-6]$/.test(tag) || tag === 'TH') s.weight = 700;
  if (tag === 'I' || tag === 'EM' || tag === 'CITE') s.italic = true;
  if (tag === 'U' || tag === 'INS') s.underline = true;
  if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') s.strike = true;
  if (tag === 'SUP') s.baseline = 'super';
  if (tag === 'SUB') s.baseline = 'sub';
  const weight = css.fontWeight === 'bold' ? 700 : css.fontWeight === 'normal' ? 400 : parseInt(css.fontWeight, 10);
  if (weight >= 600) s.weight = Math.min(900, weight); else if (weight) delete s.weight;
  if (/italic|oblique/.test(css.fontStyle)) s.italic = true; else if (css.fontStyle === 'normal') delete s.italic;
  const line = css.textDecorationLine || css.textDecoration || '';
  if (/underline/.test(line)) s.underline = true;
  if (/line-through/.test(line)) s.strike = true;
  if (css.verticalAlign === 'super' || css.verticalAlign === 'sub') s.baseline = css.verticalAlign;
  return s;
}

interface List { bullet: Bullet; level: number }

/** The document is only read, never put on the page. DOMParser does not run scripts or load pictures. */
export function htmlToParagraphs(html: string): Paragraph[] {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  const out: Paragraph[] = [];
  let runs: Run[] = [], item: List | null = null, first = true;
  const flush = (force = false) => {
    while (runs.length && !(runs[0].text = runs[0].text.replace(/^ +/, ''))) runs.shift();
    const tail = runs.at(-1);
    if (tail) tail.text = tail.text.replace(/(?<![ \v])[ \v]+$/, '');
    const kept = runs.filter(r => r.text);
    if (kept.length || force) out.push(makeParagraph('', { runs: kept.length ? kept : [{ text: '' }], ...(item ? { bullet: item.bullet, level: item.level } : {}) }));
    runs = [];
  };
  const add = (text: string, style: RunStyle) => {
    if (!text) return;
    const last = runs.at(-1);
    if (last && /[ \v]$/.test(last.text)) text = text.replace(/^ +/, '');
    if (!text) return;
    if (last && sameStyle(last.style, style)) last.text += text;
    else runs.push({ text, ...(Object.keys(style).length ? { style } : {}) });
  };
  const visit = (node: ChildNode, style: RunStyle, list: List | null, pre: boolean) => {
    if (out.length >= MAX_PARAGRAPHS) return;
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
      if (!pre) { add(text.replace(CONTROL, '').replace(/[ \t\n]+/g, ' '), style); return; }
      text.split('\n').forEach((part, i) => { if (i) flush(true); add(part.replace(CONTROL, '').replace(/\t/g, '  '), style); });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement, tag = el.tagName;
    if (SKIP.test(tag) || el.style.display === 'none') return;
    if (tag === 'BR') { if (runs.length) add('\v', style); return; }
    const block = BLOCK.test(tag), own = styleFrom(el, style);
    if (block) flush();
    let inner = list;
    if (tag === 'UL' || tag === 'OL') inner = { level: list ? Math.min(8, list.level + 1) : 0, bullet: tag === 'OL' ? { type: 'number', format: '1.' } : { type: 'char', char: '•' } };
    const outside: List | null = item;
    if (tag === 'LI') { item = list ?? { level: 0, bullet: { type: 'char', char: '•' } }; first = true; }
    const keep = pre || tag === 'PRE' || /^pre/.test(el.style.whiteSpace);
    for (const child of el.childNodes) visit(child, own, inner, keep);
    if (tag === 'TD' || tag === 'TH') add('  ', style);
    if (block) flush(tag === 'P' && !el.textContent && !first);
    first = false;
    if (tag === 'LI') item = outside;
  };
  for (const child of body.childNodes) visit(child, {}, null, false);
  flush();
  return cap(out);
}

export function textToParagraphs(text: string): Paragraph[] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/(?<!\n)\n+$/, '').split('\n').slice(0, MAX_PARAGRAPHS);
  return cap(lines.map(line => makeParagraph(line.replace(CONTROL, '').replace(/\t/g, '  '))));
}

function cap(list: Paragraph[]): Paragraph[] {
  for (const p of list) {
    // More changes of style than a file can hold: the rest of the paragraph is plain.
    if (p.runs.length > LIMITS.runs) p.runs.push({ text: p.runs.splice(LIMITS.runs - 1).map(r => r.text).join('') });
    for (const r of p.runs) r.text = capText(r.text, LIMITS.runText);
  }
  return list;
}
