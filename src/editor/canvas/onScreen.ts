/** The canvas on screen, for code outside React: position conversion and the nodes of the elements. */
import type { Id, Pt } from '../../model/types';
import { useEditor } from '../store';
import { useCanvas } from './canvasStore';
import { originOf } from './view';

let root: HTMLElement | null = null;
const nodes = new Map<Id, HTMLElement>();

export const setStageRoot = (el: HTMLElement | null): void => { root = el; };
export const stageRoot = (): HTMLElement | null => root;
export const stageRect = (): DOMRect => root?.getBoundingClientRect() ?? new DOMRect();

export const registerNode = (id: Id, node: HTMLElement | null): void => { if (node) nodes.set(id, node); else nodes.delete(id); };
export const nodeOf = (id: Id): HTMLElement | null => nodes.get(id) ?? null;

export const slideSize = (): { w: number; h: number } => useEditor.getState().deck?.size ?? { w: 1280, h: 720 };
export const slideOrigin = (): Pt => originOf(useEditor.getState().view, useCanvas.getState().size, slideSize());

/** Client position to canvas px. */
export function toStage(p: { clientX: number; clientY: number }): Pt {
  const r = stageRect();
  return { x: p.clientX - r.left, y: p.clientY - r.top };
}
/** Client position to slide coordinates. */
export function toSlide(p: { clientX: number; clientY: number }): Pt {
  const at = toStage(p), o = slideOrigin(), { zoom } = useEditor.getState().view;
  return { x: (at.x - o.x) / zoom, y: (at.y - o.y) / zoom };
}
/** Slide coordinates to client position. */
export function toClient(p: Pt): Pt {
  const r = stageRect(), o = slideOrigin(), { zoom } = useEditor.getState().view;
  return { x: r.left + o.x + p.x * zoom, y: r.top + o.y + p.y * zoom };
}
