import type { KeyboardEvent } from 'react';
import { useEditor } from '../store';
import { copyAnims, duplicatePicked, nudge, pasteOnto, pickAnims, removePicked } from './commands';
import { keyAtPlayhead, movePickedKeys, removePickedKeys } from './keyCommands';
import type { Board } from './board';
import type { Row } from './layout';
import { type Moment, playhead, seek, togglePreview } from './preview';
import { stopAll } from './record';
import { animUi, setAnimUi } from './ui';

export const FRAME = 1000 / 30;
/** Moves the playhead inside its step. */
export function stepBy(ms: number): void { const at = playhead(); seek(at.step, Math.max(0, Math.round((at.ms + ms) * 100) / 100)); }
const paused = (): Moment | undefined => (useEditor.getState().scrub?.playing === false ? playhead() : undefined);

/** Keys of the time line while it has the focus. Returns true when the key was used. */
function use(e: KeyboardEvent, board: Board, rows: readonly Row[]): boolean {
  const { selectedAnims: picked, selection } = useEditor.getState(), { keys } = animUi(), command = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (command) {
    if (k === 'c') return copyAnims();
    if (k === 'x') { if (!copyAnims()) return false; removePicked(); return true; }
    if (k === 'v') { if (!animUi().clip) return false; pasteOnto(selection.length ? selection : [...new Set(animUi().clip!.animations.map(a => a.target))], paused()); return true; }
    if (k === 'd') { duplicatePicked(); return true; }
    if (k === 'a') { pickAnims(board.timing.slots.map(s => s.anim.id)); return true; }
    return false;
  }
  if (e.altKey) return false;
  if (k === 'arrowleft' || k === 'arrowright') {
    const by = (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 10 : 100);
    if (keys.length) movePickedKeys(by, 'anim-key-nudge'); else if (picked.length) nudge(by); else stepBy(by);
    return true;
  }
  if (k === 'arrowup' || k === 'arrowdown') {
    const order = [...new Set(rows.flatMap(r => (r.kind === 'prop' || (r.kind === 'element' && r.open) ? [] : r.slots.map(s => s.anim.id))))];
    const at = picked.length ? order.indexOf(picked[picked.length - 1]) : -1, next = order[at < 0 ? 0 : Math.min(order.length - 1, Math.max(0, at + (k === 'arrowdown' ? 1 : -1)))];
    if (next) pickAnims(e.shiftKey ? [...picked.filter(id => id !== next), next] : [next]);
    return true;
  }
  switch (k) {
    case 'delete': case 'backspace': if (keys.length) removePickedKeys(); else removePicked(); return true;
    case ' ': togglePreview(); return true;
    case ',': stepBy(-FRAME); return true;
    case '.': stepBy(FRAME); return true;
    case 'home': seek(playhead().step, 0); return true;
    case 'end': { const at = playhead().step; seek(at, board.sections[at]?.duration ?? 0); return true; }
    case 'k': { const id = picked.at(-1), anim = id && board.timing.byId.get(id)?.anim; if (!anim || anim.cls !== 'keyframes') return false; keyAtPlayhead(anim.id, 'all'); return true; }
    case 'escape':
      if (keys.length) setAnimUi({ keys: [] });
      else if (useEditor.getState().scrub) stopAll();
      else if (picked.length) pickAnims([]);
      else return false;
      return true;
    default: return false;
  }
}
export function onBoardKey(e: KeyboardEvent, board: Board, rows: readonly Row[]): void {
  if ((e.target as Element).closest('input, textarea, [contenteditable]')) return;
  // Buttons keep Space and Enter for themselves.
  if (e.key === ' ' && (e.target as Element).closest('button')) return;
  if (use(e, board, rows)) { e.preventDefault(); e.stopPropagation(); }
}
