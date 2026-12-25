/** What each key does. Returns true when the key was used. */
import type { SlideElement } from '../../model/types';
import { redo as redoText, undo as undoText } from '@tiptap/pm/history';
import { addSlide, deleteSelection, duplicateSelection, groupSelection, reorder, setLocked, ungroupSelection } from '../actions';
import { hasWords } from '../inspector/common';
import { currentSlide, redo, select, selectedElements, selectSlide, setScrub, setTool, undo, useEditor, type Tool } from '../store';
import { useCanvas } from './canvasStore';
import { nudge } from './gestures/move';
import { cancelSession, inSession } from './gestures/session';
import { fillPictureBox } from './insertPictures';
import { selectAll } from './menu/items';
import { isMac } from './shortcutList';
import { stageRoot } from './onScreen';
import { canHoldText, closeText, openText, textSession } from './text/session';
import { stepTextSize, toggleTextStyle } from './textCommands';
import { applyCrop, cancelCrop } from './tools/crop';
import { cycleNode, deletePicked, nudgePicked, pickNodes, useNodes } from './tools/nodes';
import { dropLastPoint, finishPen, penBusy } from './tools/pen';
import { locate } from './tree';
import { fitView, zoomStep, zoomTo } from './view';

/** The Latin letter on the key, also while the keyboard is set to Thai or another script. */
export function letterOf(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
  return /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key([A-Z])$/.exec(e.code)?.[1].toLowerCase() ?? '';
}

/* ---------------------------------------------------------- undo, redo */

/** Inside open text the last typing goes first; after that the text closes and the deck steps back. */
export function undoAny(): void {
  const s = textSession();
  if (s && undoText(s.view.state, s.view.dispatch)) return;
  if (penBusy()) { dropLastPoint(); return; }
  const { past } = useEditor.getState();
  // Closing may already take back a box that was only just made.
  if (closeText() && useEditor.getState().past !== past) return;
  undo();
}
export function redoAny(): void {
  const s = textSession();
  if (s) { redoText(s.view.state, s.view.dispatch); return; }
  redo();
}

/* ------------------------------------------------------------ Esc, Enter */

export function escape(): boolean {
  const { tool, editingId, scrub, groupId, selection } = useEditor.getState();
  if (cancelSession()) return true;
  if (tool.id === 'crop') { cancelCrop(); return true; }
  if (tool.id === 'pen' && penBusy()) { finishPen(); return true; }
  if (tool.id === 'nodes' && useNodes.getState().picked.length) { pickNodes([]); return true; }
  if (tool.id !== 'select') { setTool({ id: 'select' }); return true; }
  if (editingId) { closeText(); stageRoot()?.focus({ preventScroll: true }); return true; }
  if (scrub) { setScrub(null); return true; }
  if (groupId) { leaveGroup(); return true; }
  if (selection.length) { select([]); return true; }
  // With nothing left to step out of, the canvas lets go of the focus, so Tab can reach the rest of the page.
  if (document.activeElement === stageRoot()) stageRoot()?.blur();
  return false;
}

/** One group outwards, with the group itself selected. */
function leaveGroup(): void {
  const { groupId } = useEditor.getState(), slide = currentSlide(), at = groupId && slide ? locate(slide, groupId) : null;
  if (!slide || !at) { select([], null); return; }
  let outer: SlideElement | null = null, list = slide.elements;
  for (const i of at.path.slice(0, -1)) { outer = list[i]; list = outer.type === 'group' ? outer.children : []; }
  select([at.id], outer?.id ?? null);
}

function enter(): boolean {
  const { tool } = useEditor.getState();
  if (tool.id === 'crop') { applyCrop(); return true; }
  if (tool.id === 'pen') { finishPen(); return true; }
  if (tool.id === 'nodes') { setTool({ id: 'select' }); return true; }
  const [el, more] = selectedElements();
  if (!el || more || el.locked || tool.id !== 'select') return false;
  if (el.type === 'group') { select(el.children.length ? [el.children.at(-1)!.id] : [], el.id); return true; }
  if (el.placeholder === 'picture') { fillPictureBox(el.id); return true; }
  return canHoldText(el) && openText(el.id, { caret: 'all' });
}

/* ------------------------------------------------------------ selection */

export function cycle(dir: 1 | -1): boolean {
  const { tool, groupId, selection } = useEditor.getState(), slide = currentSlide();
  if (tool.id === 'nodes') { cycleNode(dir); return true; }
  if (!slide || tool.id !== 'select') return false;
  const group = groupId ? locate(slide, groupId)?.el : null, list = (group?.type === 'group' ? group.children : slide.elements).filter(e => !e.locked && !e.hidden);
  if (!list.length) return false;
  const at = list.findIndex(e => selection.includes(e.id));
  select([list[(at < 0 ? (dir > 0 ? 0 : list.length - 1) : at + dir + list.length) % list.length].id]);
  return true;
}

function goSlide(to: (index: number, last: number) => number): boolean {
  const { deck, slideId } = useEditor.getState();
  if (!deck) return false;
  const last = deck.slides.length - 1, next = Math.max(0, Math.min(last, to(deck.slides.findIndex(s => s.id === slideId), last)));
  closeText();
  selectSlide(deck.slides[next].id);
  return true;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TOOLS: Record<string, Tool> = {
  v: { id: 'select' }, h: { id: 'hand' }, t: { id: 'text' }, r: { id: 'shape', preset: 'rect' }, o: { id: 'shape', preset: 'ellipse' }, l: { id: 'line', kind: 'straight' }, p: { id: 'pen' },
};

/** Keys with Ctrl or Cmd. */
function withMod(e: KeyboardEvent): boolean {
  const letter = letterOf(e), { shiftKey: shift } = e, some = useEditor.getState().selection.length > 0;
  if (letter === 'z') { if (shift) redoAny(); else undoAny(); return true; }
  if (letter === 'y' && !shift) { redoAny(); return true; }
  if (inSession()) return false;
  if (e.code === 'BracketRight' || e.code === 'BracketLeft') {
    if (!some || textSession()) return false;
    const up = e.code === 'BracketRight';
    reorder(up ? (shift ? 'front' : 'forward') : shift ? 'back' : 'backward');
    return true;
  }
  if (shift && (e.code === 'Period' || e.code === 'Comma')) { stepTextSize(e.code === 'Period' ? 1 : -1); return true; }
  if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { zoomStep(1); return true; }
  if (e.key === '-' || e.code === 'NumpadSubtract') { zoomStep(-1); return true; }
  if (e.code === 'Digit0' || e.code === 'Numpad0') { fitView(); return true; }
  if (e.code === 'Digit1' || e.code === 'Numpad1') { zoomTo(1); return true; }
  // Cmd+M belongs to macOS, which hides the window with it.
  if (letter === 'm' && !shift && (!isMac || e.ctrlKey)) { closeText(); addSlide(); return true; }
  switch (`${shift ? '+' : ''}${letter}`) {
    case 'a': if (textSession()) return false; if (useEditor.getState().tool.id !== 'select') setTool({ id: 'select' }); selectAll(); return true;
    case 'd': duplicateSelection(); return true;   // also without a selection: the browser would add a bookmark
    case 'g': groupSelection(); return true;
    case '+g': ungroupSelection(); return true;
    case '+k': if (some) setLocked(!selectedElements().every(el => el.locked)); return some;
    case 'b': toggleTextStyle('bold'); return true;
    case 'i': toggleTextStyle('italic'); return true;
    case 'u': toggleTextStyle('underline'); return true;
    default: return false;
  }
}

/** onStage: the canvas has the focus, or nothing has it. Buttons keep Enter, Space and Tab for themselves. */
export function runKey(e: KeyboardEvent, onStage: boolean): boolean {
  if (e.ctrlKey || e.metaKey) return !e.altKey && withMod(e);
  if (e.key === 'Escape') return escape();
  if (inSession()) return false;
  if (e.key === 'PageUp') return goSlide(i => i - 1);
  if (e.key === 'PageDown') return goSlide(i => i + 1);
  if (e.altKey) return false;
  const { tool, selection } = useEditor.getState(), arrow = ARROWS[e.key];
  if (arrow) {
    const k = e.shiftKey ? 10 : 1;
    if (tool.id === 'nodes') return nudgePicked(arrow[0] * k, arrow[1] * k);
    if (tool.id !== 'select' || !selection.length) return false;
    nudge(arrow[0] * k, arrow[1] * k);
    return true;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (tool.id === 'pen' && penBusy()) dropLastPoint();
    else if (tool.id === 'nodes') deletePicked();
    else if (tool.id === 'select' && selection.length) deleteSelection();
    else return false;
    return true;
  }
  if (e.key === 'Tab') return onStage && cycle(e.shiftKey ? -1 : 1);
  if (e.key === 'Enter') return onStage && enter();
  if (e.key === ' ') { if (onStage && !useCanvas.getState().space) useCanvas.setState({ space: true }); return onStage; }
  if (e.key === 'Home' && !selection.length) return onStage && goSlide(() => 0);
  if (e.key === 'End' && !selection.length) return onStage && goSlide((_, last) => last);
  const next = !e.shiftKey && !e.repeat ? TOOLS[letterOf(e)] : undefined;
  if (!(next && emptyShapeSelected()) && startsTyping(e)) return false;   // the letter goes on into the text that has just opened
  if (next && !textSession()) setTool(next);
  return !!next;
}

/** Right after drawing a shape the next tool is wanted more often than words in the shape. */
function emptyShapeSelected(): boolean {
  const [el, more] = selectedElements();
  return !more && el?.type === 'shape' && !hasWords(el);
}

/** A letter typed while one box or shape is selected goes into its text, in place of the words a layout left there. */
function startsTyping(e: KeyboardEvent): boolean {
  if (useEditor.getState().tool.id !== 'select' || useEditor.getState().editingId || (e.key.length !== 1 && e.key !== 'Process')) return false;
  const [el, more] = selectedElements();
  return !more && canHoldText(el) && !el.locked && openText(el.id, { caret: el.placeholder ? 'all' : 'end' });
}
