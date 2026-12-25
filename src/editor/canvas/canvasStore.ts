/** Canvas state that is not part of the deck: what a drag shows, the tool lock and the size of the canvas on screen. */
import { create } from 'zustand';
import type { Id, Pt, Rect } from '../../model/types';
import { setTool, useEditor, type Tool } from '../store';
import type { Guide } from './snap';

export type Busy = 'pan' | 'move' | 'resize' | 'rotate' | 'skew' | 'marquee' | 'draw' | 'adjust' | 'line';

export interface CanvasState {
  /** size of the canvas in screen px, and how much of its right side a panel covers */
  size: { w: number; h: number; cover?: number };
  /** the drag that is running */
  busy: Busy | null;
  guides: Guide[];
  /** small label beside the pointer; client position */
  readout: { text: string; x: number; y: number } | null;
  /** in slide coordinates */
  marquee: Rect | null;
  hover: Id | null;
  /** corners of the frame of several elements while they turn together, in slide coordinates */
  frame: Pt[] | null;
  /** Space is held, so any drag moves the view */
  space: boolean;
  /** the last press came from a finger */
  touch: boolean;
  /** element whose link is being edited in the dialog */
  linkId: Id | null;
}

export const useCanvas = create<CanvasState>(() => ({
  size: { w: 0, h: 0 }, busy: null, guides: [], readout: null, marquee: null, hover: null, frame: null, space: false, touch: false, linkId: null,
}));

const NO_GUIDES: Guide[] = [];
/** Shows what a drag is doing. Called on every move, so unchanged values keep their identity. */
export function showDrag(patch: Partial<Pick<CanvasState, 'busy' | 'guides' | 'readout' | 'marquee' | 'frame'>>): void {
  if (patch.guides && !patch.guides.length) patch.guides = NO_GUIDES;
  useCanvas.setState(patch);
}
export const clearDrag = (): void => useCanvas.setState({ busy: null, guides: NO_GUIDES, readout: null, marquee: null, frame: null });

/* -------------------------------------------------------------- tool lock */

/** The drawing tool that stays after use, chosen with a double click on its button. */
let kept: Tool['id'] | null = null;
const canKeep = (tool: Tool) => !('elementId' in tool) && tool.id !== 'select' && tool.id !== 'hand';

/** Keeps the current drawing tool. Tool buttons may call it on double click; two quick setTool calls do the same. */
export function keepTool(): void {
  const { tool } = useEditor.getState();
  kept = canKeep(tool) ? tool.id : null;
}
export const isToolKept = (): boolean => kept !== null;
export function releaseTool(): void { kept = null; }

/** After something was drawn: back to select, unless the tool is locked. */
export function toolUsed(tool: Tool): void {
  // A text box that has just opened stays open; choosing the tool anew would close it.
  if (kept === tool.id) { if (useEditor.getState().editingId) useEditor.setState({ tool }); else setTool(tool); }
  else if (useEditor.getState().tool.id !== 'select') useEditor.setState({ tool: { id: 'select' } });
}

let picked = { id: '' as Tool['id'] | '', at: 0 };
useEditor.subscribe((s, before) => {
  if (s.tool === before.tool) return;
  if (canKeep(s.tool)) {
    if (picked.id === s.tool.id && before.tool.id === s.tool.id && Date.now() - picked.at < 450) kept = s.tool.id;
    picked = { id: s.tool.id, at: Date.now() };
  }
  // Adding an element passes through the select tool for a moment, so the lock is only checked once that is over.
  queueMicrotask(() => { if (kept && useEditor.getState().tool.id !== kept) kept = null; });
});
