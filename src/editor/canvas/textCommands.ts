/**
 * Text formatting for the inspector, menus and keys. With an open text editor the commands act on what is selected in
 * it, also while another control has the focus. Otherwise they act on every selected element that holds text.
 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { EditorState as TextState } from '@tiptap/pm/state';
import type { Paragraph, Slide, SlideElement, TextBody, TextStyle } from '../../model/types';
import { currentSlide, mutate, selectedElements, useEditor } from '../store';
import { locate } from './tree';
import { eachParagraph, setParagraphs, styleAt } from './text/plugins';
import { mergeStyle, paragraphFrom, runMark, schema, styleOf, type RunStyle } from './text/schema';
import { canHoldText, followWidth, IN_DECK, shapeText, textSession, useSessionVersion } from './text/session';
import { addBreaks, toStretched } from './text/stretch';

type ParaPatch = Partial<Omit<Paragraph, 'runs'>>;
type TextHolder = Extract<SlideElement, { type: 'text' | 'shape' }>;

const words = new Intl.Segmenter('th', { granularity: 'word' });

/* ------------------------------------------------------ on a selection */

/** The word around a caret, when the caret is inside it and not at its edge. */
function wordAround(state: TextState): { from: number; to: number } | null {
  const { $from, empty } = state.selection;
  if (!empty) return null;
  const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, '\n'), at = $from.parentOffset, seg = at < text.length ? words.segment(text).containing(at) : undefined;
  return seg?.isWordLike && seg.index < at ? { from: $from.start() + seg.index, to: $from.start() + seg.index + seg.segment.length } : null;
}

function editingBody(): TextBody | null {
  const id = textSession()?.id, slide = currentSlide(), at = id && slide ? locate(slide, id) : null;
  return at && canHoldText(at.el) ? at.el.text ?? null : null;
}

function styleInEditor(change: (s: RunStyle) => RunStyle): void {
  const { view } = textSession()!, { state } = view, base = editingBody()?.style;
  if (!base) return;
  const { tr } = state, sel = state.selection, range = sel.empty ? wordAround(state) : { from: sel.from, to: sel.to };
  if (range) {
    state.doc.nodesBetween(range.from, range.to, (node, pos) => {
      if (!node.isInline) return;
      const from = Math.max(pos, range.from), to = Math.min(pos + node.nodeSize, range.to), old = styleOf(node.marks);
      tr.addMark(from, to, runMark(mergeStyle(old, change(old), base)));
    });
    eachParagraph(state, (node, pos) => {
      if (!node.content.size) { const old: RunStyle = node.attrs.rest ?? {}; tr.setNodeMarkup(pos, null, { ...node.attrs, rest: mergeStyle(old, change(old), base) }); }
    });
  }
  if (sel.empty) { const old = styleAt(state); tr.setStoredMarks([runMark(mergeStyle(old, change(old), base))]); }
  view.dispatch(tr);
  returnFocus();
}

/** After a plain button typing goes on. Fields, sliders and open popovers keep the focus. Safari focuses the panel around a clicked button. */
export function returnFocus(): void {
  const s = textSession(), at = document.activeElement;
  if (!s || s.view.hasFocus()) return;
  if (!at || at === document.body || at.getAttribute('role') === 'tabpanel' || (at instanceof HTMLButtonElement && !at.closest('[role=dialog], [role=menu], [role=listbox], .ui-popover') && at.getAttribute('aria-expanded') !== 'true')) s.view.focus();
}

/* -------------------------------------------------- on whole elements */

/** Text boxes and shapes among the elements, also inside groups. Locked ones are included: formatting does not move them. */
function holders(list: SlideElement[], bare = true): TextHolder[] {
  return list.flatMap((el): TextHolder[] => (el.type === 'group' ? holders(el.children, false) : canHoldText(el) && (bare || el.text) ? [el] : []));
}

function onElements(recipe: (body: TextBody, el: TextHolder) => void, key: string): void {
  const slide = currentSlide(), { deck } = useEditor.getState(), targets = holders(selectedElements());
  if (!slide || !deck || !targets.length) return;
  mutate(d => {
    const s = d.slides.find(x => x.id === slide.id) as Slide | undefined;
    for (const t of targets) {
      const el = s && locate(s, t.id)?.el;
      if (!el || !canHoldText(el)) continue;
      if (!el.text) el.text = shapeText(t as Extract<SlideElement, { type: 'shape' }>, deck.theme);
      recipe(el.text!, el);
      if (el.type === 'text') followWidth(el, deck.theme);
    }
  }, { key: `${key}-${targets.map(t => t.id).join()}` });
}

function patchBody(body: TextBody, change: (s: RunStyle) => RunStyle): void {
  const old = { ...body.style }, patch = change(old);
  Object.assign(body.style, patch);
  if ('highlight' in patch && patch.highlight === undefined) delete body.style.highlight;
  for (const p of body.paragraphs) {
    for (const run of p.runs) {
      if (!run.style) continue;
      for (const key of Object.keys(patch) as (keyof TextStyle)[]) delete run.style[key];
      if (!Object.keys(run.style).length) delete run.style;
    }
  }
}

/* ----------------------------------------------------------- commands */

export function applyTextStyle(patch: Partial<TextStyle>): void {
  if (textSession()) styleInEditor(() => patch);
  else onElements(body => patchBody(body, () => patch), `text-${Object.keys(patch).join()}`);
}

export function applyParagraph(patch: ParaPatch): void {
  const s = textSession();
  if (s) { setParagraphs(() => patch)(s.view.state, s.view.dispatch); returnFocus(); return; }
  onElements(body => { for (const p of body.paragraphs) Object.assign(p, structuredClone(patch)); }, `para-${Object.keys(patch).join()}`);
}

/** Sizes offered by the size keys, in points. */
const STEPS = [6, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96, 115, 138, 166, 200, 240, 287, 344, 413];
export function nextSize(px: number, dir: 1 | -1): number {
  const pt = px * 0.75, next = dir > 0 ? STEPS.find(v => v > pt + 0.05) : [...STEPS].reverse().find(v => v < pt - 0.05);
  return (next ?? pt) / 0.75;
}
/** One step larger or smaller. Different sizes stay different. */
export function stepTextSize(dir: 1 | -1): void {
  const base = editingBody()?.style.size ?? 24;
  if (textSession()) { styleInEditor(s => ({ size: nextSize(s.size ?? base, dir) })); return; }
  onElements(body => {
    body.style.size = nextSize(body.style.size, dir);
    for (const p of body.paragraphs) for (const r of p.runs) if (r.style?.size) r.style.size = nextSize(r.style.size, dir);
  }, 'text-step');
}

export type StyleToggle = 'bold' | 'italic' | 'underline' | 'strike' | 'super' | 'sub';
export function toggleTextStyle(kind: StyleToggle): void {
  const now = readFormat()?.style;
  if (!now) return;
  if (kind === 'bold') applyTextStyle({ weight: (now.weight ?? 400) >= 600 ? 400 : 700 });
  else if (kind === 'super' || kind === 'sub') applyTextStyle({ baseline: now.baseline === kind ? 'normal' : kind });
  else applyTextStyle({ [kind]: !now[kind] });
}

/** Lets the letters stretch with the box, or makes the box follow the text again. Used where the fit is chosen from a list. */
export function setTextFit(fit: TextBody['fit']): void {
  const { deck } = useEditor.getState();
  if (!deck) return;
  const originals = new Map(holders(selectedElements()).map(el => [el.id, el]));
  onElements((body, el) => {
    const from = originals.get(el.id);
    if (fit === 'stretch' && el.type === 'text' && from?.type === 'text' && body.fit !== 'stretch') Object.assign(el, structuredClone(toStretched(from, deck.theme)));
    else { body.fit = fit; delete body.minHeight; }
  }, 'text-fit');
  const view = textSession()?.view, open = editingBody();
  if (view && open) view.dispatch(addBreaks(view.state, open.paragraphs).setMeta(IN_DECK, true));
  returnFocus();
}
/** The switch beside the alignment. Off gives the box back the way it usually holds text. */
export function setTextStretch(on: boolean): void {
  if (on) setTextFit('stretch');
  else onElements((body, el) => { if (body.fit === 'stretch') body.fit = body.curve ? 'none' : el.type === 'shape' ? 'shrink' : 'height'; }, 'text-fit');
  returnFocus();
}

/* ------------------------------------------------------------- reading */

export interface TextFormat { style: Partial<TextStyle>; para: ParaPatch }

/** Keeps a value only while every item agrees. */
function common<T extends object>(items: T[]): Partial<T> {
  const out: Partial<T> = {};
  if (!items.length) return out;
  for (const key of new Set(items.flatMap(i => Object.keys(i))) as Set<keyof T & string>) {
    const [first, ...rest] = items.map(i => i[key]), text = typeof first === 'object' ? JSON.stringify(first) : null;
    if (rest.every(v => (text === null ? v === first : JSON.stringify(v) === text))) out[key] = first;
  }
  return out;
}

const paraOf = ({ runs: _runs, ...rest }: Paragraph): ParaPatch => rest;

function editorFormat(): TextFormat | null {
  const s = textSession(), base = editingBody()?.style;
  if (!s || !base) return null;
  const { state } = s.view, { from, to, empty } = state.selection, styles: TextStyle[] = [], paras: ParaPatch[] = [];
  eachParagraph(state, node => { paras.push(paraOf(paragraphFrom(node))); });
  if (!empty) state.doc.nodesBetween(from, to, n => { if (n.type === schema.nodes.text) styles.push({ ...base, ...styleOf(n.marks) }); });
  if (!styles.length) styles.push({ ...base, ...styleAt(state) });
  return { style: common(styles), para: common(paras) };
}

function elementFormat(els: SlideElement[]): TextFormat | null {
  const { deck } = useEditor.getState(), list = holders(els);
  if (!deck || !list.length) return null;
  const bodies = list.map(el => el.text ?? shapeText(el as Extract<SlideElement, { type: 'shape' }>, deck.theme));
  return {
    style: common(bodies.flatMap(b => {
      const runs = b.paragraphs.flatMap(p => p.runs).filter(r => r.text);
      return runs.length ? runs.map(r => ({ ...b.style, ...r.style })) : [b.style];
    })),
    para: common(bodies.flatMap(b => b.paragraphs.map(paraOf))),
  };
}

export const readFormat = (): TextFormat | null => (textSession() ? editorFormat() : elementFormat(selectedElements()));

/** Formatting of the selected text or elements; null when nothing selected can hold text. A missing key means mixed values. */
export function useTextFormat(): TextFormat | null {
  const version = useSessionVersion(), els = useEditor(useShallow(selectedElements)), editing = useEditor(s => s.editingId);
  // version stands for the selection inside the text editor, which is not React state.
  return useMemo(() => (editing && textSession() ? editorFormat() : elementFormat(els)), [version, els, editing]);
}
