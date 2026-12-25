/** Copy and paste inside the text editor. */
import { DOMSerializer, Fragment, Slice } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { Paragraph } from '../../../model/types';
import { makeDeck, makeSlide, makeText, makeTextElement } from '../../../model/factory';
import { validateDeck } from '../../../model/validate';
import { useEditor } from '../../store';
import { htmlToParagraphs, textToParagraphs } from './paste';
import { locate } from '../tree';
import { styleAt } from './plugins';
import { attrsOf, mergeStyle, paragraphNode, paragraphsFrom, schema } from './schema';
import { canHoldText } from './session';

const MARK = 'data-kslide-text';
const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export const plainText = (paragraphs: Paragraph[]): string => paragraphs.map(p => p.runs.map(r => r.text).join('').replace(/\v/g, '\n')).join('\n');

/** Formatted text from the clipboard is as untrusted as a file, so it takes the same way in. */
export function cleanParagraphs(raw: unknown): Paragraph[] {
  const text = { ...makeText(''), paragraphs: raw as Paragraph[] };
  const deck = validateDeck(makeDeck({ slides: [makeSlide({ elements: [makeTextElement(text, 0, 0, 100, 40)] })] })), el = deck.slides[0].elements[0];
  return el?.type === 'text' ? el.text.paragraphs : [];
}

/** Puts the selected text on the clipboard, for this editor and for other programs. */
export function copyText(view: EditorView, e: ClipboardEvent, cut: boolean): boolean {
  const { selection } = view.state;
  if (selection.empty || !e.clipboardData) return true;
  const slice = selection.content(), paragraphs = paragraphsFrom(schema.nodes.doc.create(null, slice.content)), holder = document.createElement('div');
  holder.append(DOMSerializer.fromSchema(schema).serializeFragment(slice.content));
  e.clipboardData.setData('text/plain', plainText(paragraphs));
  e.clipboardData.setData('text/html', `<div ${MARK}="${escapeAttr(JSON.stringify(paragraphs))}">${holder.innerHTML}</div>`);
  e.preventDefault();
  if (cut) view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
  return true;
}

function readOwn(html: string): Paragraph[] | null {
  if (!html.includes(MARK)) return null;
  const raw = new DOMParser().parseFromString(html, 'text/html').querySelector(`[${MARK}]`)?.getAttribute(MARK);
  try { return raw ? cleanParagraphs(JSON.parse(raw)) : null; } catch { return null; }
}

/** Reads text from the clipboard. own: it comes from this editor and keeps every detail. */
export function readText(data: DataTransfer): { paragraphs: Paragraph[]; own: boolean } | null {
  const html = data.getData('text/html'), text = data.getData('text/plain'), own = html ? readOwn(html) : null;
  if (own?.length) return { paragraphs: own, own: true };
  // Code editors and terminals offer HTML full of colours; their plain text says the same.
  let paragraphs = html && !/<meta[^<>]+vscode|data-vscode/i.test(html) ? htmlToParagraphs(html) : [];
  if (!paragraphs.length && text) paragraphs = textToParagraphs(text);
  return paragraphs.length ? { paragraphs, own: false } : null;
}

export function insertParagraphs(view: EditorView, paragraphs: Paragraph[], own: boolean): void {
  const { state } = view, here = styleAt(state), { $from, $to } = state.selection, at = attrsOf($from.parent);
  const base = baseStyle();
  const nodes = paragraphs.map((p, i) => {
    const runs = p.runs.map(r => ({ text: r.text, style: base ? mergeStyle(own ? {} : here, r.style ?? {}, base) : r.style })), list = p.bullet.type !== 'none';
    // Text from elsewhere takes the look of the place it lands in; only lists bring their own bullets.
    const attrs = own && i ? p : { ...p, align: at.align, lineHeight: at.lineHeight, spaceBefore: at.spaceBefore, spaceAfter: at.spaceAfter, ...(list ? {} : { bullet: at.bullet, level: at.level }) };
    return paragraphNode({ ...attrs, runs });
  });
  const { tr } = state, whole = $from.sameParent($to) && $from.parent.content.size === $to.parentOffset - $from.parentOffset;
  // Into an empty paragraph the pasted ones go as they are, so a list stays a list from its first line.
  if (whole) {
    tr.replaceWith($from.before(), $from.after(), nodes);
    tr.setSelection(TextSelection.create(tr.doc, $from.before() + nodes.reduce((n, x) => n + x.nodeSize, 0) - 1));
  }
  else tr.replaceSelection(new Slice(Fragment.from(nodes), 1, 1));
  view.dispatch(tr.scrollIntoView());
}

function baseStyle() {
  const { deck, slideId, editingId } = useEditor.getState(), slide = deck?.slides.find(s => s.id === slideId), at = slide && editingId ? locate(slide, editingId) : null;
  return at && canHoldText(at.el) ? at.el.text?.style : undefined;
}
