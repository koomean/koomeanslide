import { create } from 'zustand';
import type { Id, SlideElement } from '../../model/types';
import { inGesture, mutateElements, selectedElements, useEditor } from '../store';
import type { Draft } from 'immer';

/** While something is dragged on the canvas the inspector follows at a calmer pace, so the drag keeps its frame rate. */
const CALM = 100;
const useShown = create<{ elements: SlideElement[] }>(() => ({ elements: [] }));
let timer: ReturnType<typeof setTimeout> | undefined;

function publish(): void {
  timer = undefined;
  const next = selectedElements(), now = useShown.getState().elements;
  if (next.length !== now.length || next.some((e, i) => e !== now[i])) useShown.setState({ elements: next });
}
useEditor.subscribe((s, old) => {
  if (s.deck === old.deck && s.selection === old.selection && s.slideId === old.slideId && s.groupId === old.groupId) return;
  if (inGesture() && s.selection === old.selection) { timer ??= setTimeout(publish, CALM); return; }
  clearTimeout(timer);
  publish();
});

/** The selected elements, back to front. */
export const useSelected = (): SlideElement[] => useShown(s => s.elements);

export const idsOf = (elements: SlideElement[]): Id[] => elements.map(e => e.id);

/** Changes the elements as one undo step per control, however many small changes a slider sends. */
export function edit<T extends SlideElement>(elements: T[], key: string, recipe: (el: Draft<T>) => void): void {
  mutateElements(idsOf(elements), el => recipe(el as Draft<T>), { key: `${key}:${idsOf(elements).join()}` });
}
