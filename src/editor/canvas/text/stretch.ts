/** Turning a text box that follows its text into one whose letters stretch with the box, without a visible jump. */
import type { EditorState, Transaction } from '@tiptap/pm/state';
import type { Paragraph, Run, TextBody, TextElement, Theme } from '../../../model/types';
import { apply, elementMatrix } from '../../../model/transform';
import { layoutText } from '../../../render/text/layout';
import { analyse } from '../../../render/text/segment';
import { pin } from '../boxMath';
import { schema } from './schema';

/** Stretched text does not wrap, so the places where it wrapped become line breaks. */
export function breakWhereWrapped(body: TextBody, w: number, h: number, theme: Theme): Paragraph[] {
  if (!body.wrap || body.curve) return body.paragraphs;
  const { lines } = layoutText(body, w, h, theme);
  let base = 0;
  return body.paragraphs.map((p, index) => {
    const { clusters, run } = analyse(p), first = base;
    base += clusters.length;
    const starts = new Set(lines.filter(l => l.paragraph === index && l.runs.length).slice(1).map(l => l.runs[0].cluster - first)
      .filter(i => i > 0 && clusters[i - 1] !== '\v'));
    if (!starts.size) return p;
    const runs: Run[] = p.runs.map(r => ({ ...r, text: '' }));
    clusters.forEach((c, i) => {
      if (starts.has(i)) {
        const before = runs[run[i - 1]];
        before.text = `${before.text.replace(/ +$/, '')}\v`;
      }
      runs[run[i]].text += c;
    });
    return { ...p, runs: runs.filter(r => r.text) };
  });
}

/** Adds the line breaks that `paragraphs` has and the open text, with the same words, has not. The caret stays at its letter. */
export function addBreaks(state: EditorState, paragraphs: Paragraph[]): Transaction {
  const { tr, doc } = state;
  doc.forEach((node, offset, index) => {
    const now = node.textBetween(0, node.content.size, undefined, '\v'), wanted = paragraphs[index]?.runs.map(r => r.text).join('') ?? '';
    let at = 0;
    for (let i = 0; i < wanted.length; i++) {
      if (wanted[i] !== '\v' || now[at] === '\v') { at++; continue; }
      const from = offset + 1 + at;
      while (now[at] === ' ') at++;
      tr.replaceWith(tr.mapping.map(from), tr.mapping.map(offset + 1 + at), schema.nodes.br.create(null, null, doc.resolve(from).marks()));
    }
  });
  return tr;
}

/** The same picture with fit 'stretch': the box closes around the text, so its scale starts at 1. */
export function toStretched(el: TextElement, theme: Theme): TextElement {
  if (el.text.fit === 'stretch') return el;
  const { minHeight: _, ...text } = el.text, [pt, pr, pb, pl] = text.padding;
  if (text.curve || !text.paragraphs.some(p => p.runs.some(r => r.text.trim()))) return { ...el, text: { ...text, fit: 'stretch' } };
  const plain = layoutText(el.text, el.w, el.h, theme), scale = plain.fontScale, body: TextBody = { ...text, paragraphs: breakWhereWrapped(el.text, el.w, el.h, theme), fit: 'stretch' };
  const flow = layoutText(body, el.w, el.h, theme), w = Math.max(1, flow.width * scale), h = Math.max(1, flow.height * scale);
  const { align } = text.paragraphs[0], free = el.w - pl - pr - w;
  const left = align === 'center' ? free / 2 : align === 'right' ? free : 0, top = plain.lines[0].y - plain.lines[0].ascent - pt;
  return pin({ ...el, text: body, w: w + pl + pr, h: h + pt + pb }, 0, 0, apply(elementMatrix(el), { x: left, y: top }));
}
