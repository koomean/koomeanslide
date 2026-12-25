/** The open text editor. One at a time; textCommands and the canvas talk to it here. */
import { current, isDraft } from 'immer';
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { EditorView } from '@tiptap/pm/view';
import type { Id, Paragraph, Slide, SlideElement, TextBody, TextElement, Theme } from '../../../model/types';
import { luminance, parseHex, paintColor } from '../../../model/color';
import { makeText } from '../../../model/factory';
import { keepPlaceholder } from '../../../model/placeholder';
import { apply, elementMatrix } from '../../../model/transform';
import { textHeight, textWidth } from '../../../render/text/layout';
import { currentSlide, editText, mutate, useEditor, type EditorState } from '../../store';
import { boxOf, pin } from '../boxMath';
import { elementAt, locate } from '../tree';

export interface TextSession { id: Id; view: EditorView }

let session: TextSession | null = null;
let version = 0;
const listeners = new Set<() => void>();

export const textSession = (): TextSession | null => session;
export function setSession(next: TextSession | null): void { session = next; sessionChanged(); }
/** Tells useTextFormat that the text selection or its formatting changed. */
export function sessionChanged(): void { version++; listeners.forEach(cb => cb()); }
export const useSessionVersion = (): number =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => version, () => version);

/** Marks a change of the open text that brings it in line with the deck, so it is not written there again. */
export const IN_DECK = 'in-deck';

/* -------------------------------------------------------------- opening */

export interface OpenOptions {
  /** where the caret goes: a client position, the end, or everything selected */
  caret?: { left: number; top: number } | 'end' | 'all';
  /** the box was made for this edit: it disappears again when nothing is typed */
  fresh?: boolean;
  /** newest history entry before the edit began; everything later becomes one undo step */
  since?: HistoryEntry | null;
}
export type HistoryEntry = EditorState['past'][number];

let pending: OpenOptions = {};
export const takeOptions = (): OpenOptions => { const o = pending; pending = {}; return o; };
export const lastEntry = (): HistoryEntry | null => useEditor.getState().past.at(-1) ?? null;

export const canHoldText = (el: SlideElement | undefined | null): el is Extract<SlideElement, { type: 'text' | 'shape' }> => el?.type === 'text' || el?.type === 'shape';

/** Text for a shape that has none yet: centred, and light on a dark fill. */
export function shapeText(el: Extract<SlideElement, { type: 'shape' }>, theme: Theme): TextBody {
  const fill = el.fill.type === 'none' || el.fill.type === 'image' ? null : paintColor(theme, el.fill, '#ffffff');
  const dark = !!fill && parseHex(fill).a > 0.5 && luminance(fill) < 0.4;
  const light = luminance(theme.colors.bg) > luminance(theme.colors.text);
  return makeText('', { size: 24, color: dark === light ? '@bg' : '@text' }, { align: 'center', lineHeight: 1.3 }, { vAlign: 'middle', fit: 'shrink', padding: [6, 10, 6, 10] });
}

/** Opens the text of an element right away, so a key that is already on its way lands in it. */
export function openText(id: Id, options: OpenOptions = {}): boolean {
  const slide = currentSlide(), at = slide ? locate(slide, id) : null;
  if (!at || !canHoldText(at.el) || at.el.locked) return false;
  pending = { since: lastEntry(), ...options };
  if (!at.el.text) {
    const el = at.el, { deck } = useEditor.getState();
    mutate(d => { const s = d.slides.find(x => x.id === slide!.id); const to = s && elementAt(s as Slide, at.path); if (to?.type === 'shape') to.text = shapeText(el as Extract<SlideElement, { type: 'shape' }>, deck!.theme); }, { key: typingKey(id) });
  }
  flushSync(() => editText(id));
  return true;
}

/** Ends typing. What was typed is already in the deck; the editor tidies up when it leaves the page. */
export function closeText(): boolean {
  if (!useEditor.getState().editingId) return false;
  flushSync(() => editText(null));
  return true;
}

/* -------------------------------------------------------------- writing */

export const typingKey = (id: Id): string => `typing-${id}`;

/** What an element held when its text was opened. */
export type Opened = Pick<TextBody, 'paragraphs'> & Pick<SlideElement, 'placeholder'>;

/** Puts new paragraphs into a box. A box that does not wrap follows the width of its text. Mutates. */
export function writeParagraphs(el: SlideElement, paragraphs: Paragraph[], theme: Theme, was: Opened, room?: number): void {
  if (!canHoldText(el) || !el.text) return;
  el.text.paragraphs = paragraphs;
  keepPlaceholder(el, was);
  if (el.type === 'text') followWidth(el, theme, room);
}

/**
 * New boxes start without wrapping and get wider while typing. At `room` they begin to wrap.
 * The side the text is aligned to stays in place.
 */
export function followWidth(el: TextElement, theme: Theme, room = Infinity): void {
  if (el.text.wrap || el.text.fit !== 'height' || el.text.curve) return;
  const text: TextBody = isDraft(el.text) ? current(el.text) : el.text;
  const least = el.text.style.size * 0.5 + el.text.padding[1] + el.text.padding[3], natural = Math.max(least, Math.ceil(textWidth(text, theme) + 0.5));
  const wrap = natural > room, w = wrap ? room : natural;
  if (wrap) el.text.wrap = true;
  if (Math.abs(w - el.w) < 0.01 && !wrap) return;
  const { align } = el.text.paragraphs[0], ax = align === 'center' ? 0.5 : align === 'right' ? 1 : 0;
  const h = textHeight({ ...text, wrap: el.text.wrap }, w, theme);
  Object.assign(el, pin({ ...boxOf(el), w, h }, ax, 0, apply(elementMatrix(el), { x: ax * el.w, y: 0 })));
}

/** Joins everything after `since` that `mine` accepts into one undo step. Steps from elsewhere in between stay apart. */
export function collapseHistory(since: HistoryEntry | null, mine: (e: HistoryEntry) => boolean): void {
  const { past } = useEditor.getState(), from = since ? past.lastIndexOf(since) + 1 : 0;
  if (from >= past.length) return;
  const out = past.slice(0, from);
  let open = false;
  for (const e of past.slice(from)) {
    const last = out.at(-1), own = mine(e);
    if (own && open && last) out[out.length - 1] = { ...last, patches: [...last.patches, ...e.patches], inverse: [...e.inverse, ...last.inverse], at: e.at, after: e.after };
    else out.push(own ? { ...e, key: undefined } : e);
    open = own;
  }
  useEditor.setState({ past: out });
}

/** Forgets the steps after `since` when together they changed nothing. */
export function dropHistory(since: HistoryEntry | null, mine: (e: HistoryEntry) => boolean): boolean {
  const { past } = useEditor.getState(), from = since ? past.lastIndexOf(since) + 1 : 0;
  if (!past.slice(from).every(mine)) return false;
  useEditor.setState({ past: past.slice(0, from) });
  return true;
}
