/**
 * The text editor's document, one to one with the model: a paragraph node per Paragraph and one `run` mark that carries
 * the same overrides as Run.style. A single mark keeps every letter in exactly one span, which is what makes the HTML
 * text line up with the drawn text. Every piece of text always has the mark, even when it overrides nothing.
 */
import { Mark, Node, Schema } from '@tiptap/pm/model';
import type { Bullet, Paragraph, Run, TextStyle } from '../../../model/types';
import { makeParagraph } from '../../../model/factory';

export type RunStyle = Partial<TextStyle>;
export type ParaAttrs = Omit<Paragraph, 'runs'> & { /** style of a paragraph without text */ rest: RunStyle | null };

const P = makeParagraph();
const none: Bullet = { type: 'none' };

export const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: {
      content: 'inline*', marks: '_',
      attrs: {
        align: { default: P.align }, lineHeight: { default: P.lineHeight }, spaceBefore: { default: 0 }, spaceAfter: { default: 0 },
        level: { default: 0 }, bullet: { default: none }, rest: { default: null },
      },
      toDOM: () => ['p', 0],
    },
    text: { group: 'inline' },
    /** '\v' in the model */
    br: { group: 'inline', inline: true, selectable: false, leafText: () => '\n', toDOM: () => ['br'] },
  },
  marks: {
    run: { attrs: { style: { default: {} } }, toDOM: mark => ['span', { style: plainCss(mark.attrs.style as RunStyle) }, 0] },
  },
});

/** Formatting other programs understand, for text copied out of the editor. Sizes are given in points. */
function plainCss(s: RunStyle): string {
  const out: string[] = [];
  if (s.weight) out.push(`font-weight:${s.weight}`);
  if (s.italic !== undefined) out.push(`font-style:${s.italic ? 'italic' : 'normal'}`);
  if (s.underline || s.strike) out.push(`text-decoration:${[s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ')}`);
  if (s.baseline && s.baseline !== 'normal') out.push(`vertical-align:${s.baseline}`);
  if (s.color?.startsWith('#')) out.push(`color:${s.color}`);
  if (s.size) out.push(`font-size:${Math.round(s.size * 7.5) / 10}pt`);
  return out.join(';');
}

export const runMark = (style: RunStyle = {}): Mark => schema.marks.run.create({ style });
export const styleOf = (marks: readonly Mark[] | null | undefined): RunStyle => (marks?.find(m => m.type === schema.marks.run)?.attrs.style as RunStyle | undefined) ?? {};
export const attrsOf = (node: Node): ParaAttrs => node.attrs as ParaAttrs;

/* -------------------------------------------------------------- styles */

const KEYS: (keyof TextStyle)[] = ['font', 'size', 'weight', 'italic', 'underline', 'strike', 'color', 'letterSpacing', 'baseline', 'highlight'];

export const sameStyle = (a: RunStyle | undefined, b: RunStyle | undefined): boolean => KEYS.every(k => a?.[k] === b?.[k]);

/** Adds a patch and drops everything the box already says, so runs hold real differences only. */
export function mergeStyle(style: RunStyle, patch: RunStyle, base: TextStyle): RunStyle {
  const out: RunStyle = {};
  for (const key of KEYS) {
    const value = key in patch ? patch[key] : style[key];
    if (value !== undefined && value !== base[key]) Object.assign(out, { [key]: value });
    // Taking a highlight away inside a highlighted box has to be said out loud.
    else if (key === 'highlight' && key in patch && value === undefined && base.highlight) out.highlight = 'transparent';
  }
  return out;
}

/* ---------------------------------------------------------- conversion */

export function paragraphNode(p: Paragraph): Node {
  const { runs, ...attrs } = p, inline: Node[] = [];
  for (const r of runs) {
    const marks = [runMark(r.style)];
    r.text.split(/(\v)/).forEach(part => { if (part === '\v') inline.push(schema.nodes.br.create(null, null, marks)); else if (part) inline.push(schema.text(part, marks)); });
  }
  return schema.nodes.paragraph.create({ ...attrs, rest: inline.length ? null : runs[0]?.style ?? {} }, inline);
}

export const docFrom = (paragraphs: Paragraph[]): Node =>
  schema.nodes.doc.create(null, (paragraphs.length ? paragraphs : [makeParagraph()]).map(paragraphNode));

export function paragraphFrom(node: Node): Paragraph {
  const { rest, ...attrs } = attrsOf(node), runs: Run[] = [];
  node.forEach(child => {
    const text = child.isText ? child.text ?? '' : '\v', style = styleOf(child.marks), last = runs.at(-1);
    if (last && sameStyle(last.style, style)) last.text += text;
    else runs.push({ text, ...(Object.keys(style).length ? { style } : {}) });
  });
  if (!runs.length) runs.push({ text: '', ...(rest && Object.keys(rest).length ? { style: rest } : {}) });
  return { runs, ...attrs };
}

export function paragraphsFrom(doc: Node): Paragraph[] {
  const out: Paragraph[] = [];
  doc.forEach(p => { out.push(paragraphFrom(p)); });
  return out;
}

export const isBlank = (paragraphs: Paragraph[]): boolean => paragraphs.every(p => p.runs.every(r => !r.text));
