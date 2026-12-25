/** Keys, list shortcuts and upkeep of the text editor. */
import { baseKeymap, chainCommands, splitBlockAs } from '@tiptap/pm/commands';
import { history } from '@tiptap/pm/history';
import { InputRule, inputRules, undoInputRule } from '@tiptap/pm/inputrules';
import { keymap } from '@tiptap/pm/keymap';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection, type Command, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Bullet } from '../../../model/types';
import { paragraphLooks, type TextLook } from './css';
import { attrsOf, paragraphsFrom, runMark, sameStyle, schema, styleOf, type ParaAttrs, type RunStyle } from './schema';

/* ------------------------------------------------------------- commands */

/** Style that typing would use at the start of the selection. */
export function styleAt(state: EditorState): RunStyle {
  const { $from, from, to } = state.selection;
  if (state.storedMarks) return styleOf(state.storedMarks);
  if (!$from.parent.content.size) return attrsOf($from.parent).rest ?? {};
  let first: RunStyle | null = null;
  if (to > from) state.doc.nodesBetween(from, to, n => { if (n.isInline && !first) first = styleOf(n.marks); });
  return first ?? styleOf($from.marks());
}

/** Calls back for every paragraph the selection touches. */
export function eachParagraph(state: EditorState, visit: (node: Node, pos: number) => void): void {
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node, pos) => { if (node.type === schema.nodes.paragraph) { visit(node, pos); return false; } return true; });
}

export const setParagraphs = (patch: (a: ParaAttrs) => Partial<ParaAttrs> | null): Command => (state, dispatch) => {
  const { tr } = state;
  eachParagraph(state, (node, pos) => { const p = patch(attrsOf(node)); if (p) tr.setNodeMarkup(pos, null, { ...node.attrs, ...p }); });
  if (!tr.docChanged) return false;
  // Changing a paragraph drops the pending style of the caret, which must survive.
  dispatch?.(tr.setStoredMarks(state.storedMarks));
  return true;
};

const NONE: Bullet = { type: 'none' };
export const indent = (by: 1 | -1): Command => (state, dispatch) => {
  // Always handled, so Tab never leaves the text by accident.
  setParagraphs(a => { const level = Math.max(0, Math.min(8, a.level + by)); return level === a.level ? null : { level }; })(state, dispatch);
  return true;
};

/** At the start of a list item, Backspace first takes the bullet away, then the indent. */
const stepOut: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset) return false;
  const { bullet, level } = attrsOf($from.parent);
  if (bullet.type !== 'none') return setParagraphs(() => ({ bullet: NONE }))(state, dispatch);
  return level > 0 && setParagraphs(a => ({ level: a.level - 1 }))(state, dispatch);
};

const enter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection, { bullet, level } = attrsOf($from.parent);
  // Enter on an empty list item leaves the list one level at a time.
  if (empty && !$from.parent.content.size && bullet.type !== 'none') return setParagraphs(() => (level > 0 ? { level: level - 1 } : { bullet: NONE }))(state, dispatch);
  const marks = [runMark(styleAt(state))];
  return splitBlockAs(node => ({ type: node.type, attrs: node.attrs }))(state, dispatch && (tr => dispatch(tr.setStoredMarks(marks).scrollIntoView())));
};

const softBreak: Command = (state, dispatch) => {
  const marks = [runMark(styleAt(state))];
  dispatch?.(state.tr.replaceSelectionWith(schema.nodes.br.create(null, null, marks), false).setStoredMarks(marks).scrollIntoView());
  return true;
};

export const selectAllText: Command = (state, dispatch) => {
  dispatch?.(state.tr.setSelection(TextSelection.between(state.doc.resolve(0), state.doc.resolve(state.doc.content.size))));
  return true;
};

/* ---------------------------------------------------------- list typing */

const toList = (pattern: RegExp, bullet: (m: RegExpMatchArray) => Bullet) => new InputRule(pattern, (state, match, start, end) => {
  const $at = state.doc.resolve(start);
  if (attrsOf($at.parent).bullet.type !== 'none') return null;
  return state.tr.delete(start, end).setNodeMarkup($at.before(), null, { ...$at.parent.attrs, bullet: bullet(match) }).setStoredMarks([runMark(styleAt(state))]);
});

const lists = inputRules({
  rules: [
    toList(/^[-*•] $/, () => ({ type: 'char', char: '•' })),
    toList(/^1([.)]) $/, m => ({ type: 'number', format: m[1] === ')' ? '1)' : '1.' })),
    toList(/^([aAiI])\. $/, m => ({ type: 'number', format: `${m[1]}.` as '1.' })),
  ],
});

/* --------------------------------------------------------------- upkeep */

const same = (a: RunStyle | null, b: RunStyle | null) => (!a || !b ? a === b : sameStyle(a, b));

/** Remembers how an empty paragraph is styled, and gives any text that came in without a mark its mark. */
function upkeep(trs: readonly Transaction[], old: EditorState, state: EditorState): Transaction | null {
  const { tr } = state, { $from, empty } = state.selection, p = $from.parent;
  let touched = false;
  if (trs.some(t => t.docChanged)) {
    state.doc.descendants((n, pos) => {
      if (n.isInline && !n.marks.some(m => m.type === schema.marks.run)) { tr.addMark(pos, pos + n.nodeSize, runMark(styleAt(old))); touched = true; }
    });
  }
  if (empty && p.type === schema.nodes.paragraph && !p.content.size) {
    const { rest } = attrsOf(p), emptied = old.doc !== state.doc && old.selection.$from.parent.content.size > 0;
    const want = state.storedMarks ? styleOf(state.storedMarks) : rest && !(emptied && !Object.keys(rest).length) ? rest : styleAt(old);
    if (!same(rest, want)) { tr.setNodeMarkup($from.before(), null, { ...p.attrs, rest: want }); touched = true; }
    if (touched || !state.storedMarks) { tr.setStoredMarks([runMark(want)]); touched = true; }
  }
  return touched ? tr.setMeta('addToHistory', false) : null;
}

/* ---------------------------------------------------------- decorations */

export const lookKey = new PluginKey<{ focused: boolean }>('look');

/** Paragraph layout and, while another control has the focus, the selection the next command will act on. */
const looks = (look: () => TextLook) => new Plugin<{ focused: boolean }>({
  key: lookKey,
  state: { init: () => ({ focused: true }), apply: (tr, v) => (tr.getMeta(lookKey) as { focused: boolean } | undefined) ?? v },
  props: {
    decorations(state) {
      const all = paragraphLooks(paragraphsFrom(state.doc), look()), out: Decoration[] = [];
      state.doc.forEach((node, pos, i) => {
        const { style, bullet, faint } = all[i];
        out.push(Decoration.node(pos, pos + node.nodeSize, { style, ...(bullet ? { 'data-bullet': bullet, class: faint ? 'cv-bullet is-faint' : 'cv-bullet' } : {}) }));
      });
      const { from, to } = state.selection;
      if (!lookKey.getState(state)?.focused && to > from) out.push(Decoration.inline(from, to, { class: 'cv-held' }));
      return DecorationSet.create(state.doc, out);
    },
    handleDOMEvents: {
      focus: view => { view.dispatch(view.state.tr.setMeta(lookKey, { focused: true })); return false; },
      blur: view => { if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(lookKey, { focused: false })); return false; },
    },
  },
});

/** Commands that depend on the rest of the editor are passed in, so this file stays free of the store. */
export function textPlugins(look: () => TextLook, keys: Record<string, Command>): Plugin[] {
  return [
    lists,
    keymap(keys),
    keymap({
      Enter: enter, 'Shift-Enter': softBreak, Tab: indent(1), 'Shift-Tab': indent(-1),
      Backspace: chainCommands(undoInputRule, stepOut), 'Mod-a': selectAllText,
    }),
    keymap(baseKeymap),
    history({ newGroupDelay: 600 }),
    new Plugin({ appendTransaction: upkeep }),
    looks(look),
  ];
}
