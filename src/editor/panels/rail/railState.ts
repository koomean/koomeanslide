import { create } from 'zustand';
import type { Id, TransitionType } from '../../../model/types';
import { createTransition } from '../../../engine/transition';
import { deleteSlides, duplicateSlides } from '../../actions';
import { mutate, select, selectSlide, useEditor } from '../../store';
import { t, toast } from '../../../ui';
import { clickSelection, shiftOrder } from '../slideOrder';

/** Slides picked in the rail. The slide on the canvas is always one of them. */
interface RailState { picked: Id[]; anchor: Id }
export const useRail = create<RailState>(() => ({ picked: [], anchor: '' }));

const slideIds = (): Id[] => useEditor.getState().deck?.slides.map(s => s.id) ?? [];

/** The picked slides that still exist, or the open slide when the pick is out of date. */
export function pickedSlides(): Id[] {
  const { slideId } = useEditor.getState(), { picked } = useRail.getState(), ids = slideIds();
  const kept = ids.filter(id => picked.includes(id));
  return kept.includes(slideId) ? kept : [slideId];
}

export function pickSlide(id: Id, how: 'plain' | 'toggle' | 'range' = 'plain'): void {
  const { anchor } = useRail.getState(), before = pickedSlides();
  const picked = clickSelection(slideIds(), before, anchor && before.length ? anchor : useEditor.getState().slideId, id, how);
  useRail.setState({ picked, anchor: how === 'range' ? anchor || useEditor.getState().slideId : id });
  selectSlide(picked.includes(id) ? id : picked[0]);
  select([], null);
}

export function setOrder(order: Id[]): void {
  mutate(deck => {
    const byId = new Map(deck.slides.map(s => [s.id, s]));
    if (order.length === deck.slides.length && order.some((id, i) => deck.slides[i].id !== id)) deck.slides = order.map(id => byId.get(id)!);
  });
}
export const shiftPicked = (to: 'up' | 'down' | 'first' | 'last'): void => setOrder(shiftOrder(slideIds(), pickedSlides(), to));

export function hidePicked(hidden: boolean): void {
  const ids = pickedSlides();
  mutate(deck => { for (const s of deck.slides) if (ids.includes(s.id)) s.hidden = hidden; });
}

export function setTransitionOnPicked(type: TransitionType): void {
  const ids = pickedSlides();
  mutate(deck => { for (const s of deck.slides) if (ids.includes(s.id)) s.transition = createTransition(type, s.transition.autoAdvance); });
}

export function duplicatePicked(): void {
  const count = pickedSlides().length;
  duplicateSlides(pickedSlides());
  // The copies stand together and the first of them is open now.
  const { slideId } = useEditor.getState(), ids = slideIds(), at = ids.indexOf(slideId);
  useRail.setState({ picked: ids.slice(at, at + count), anchor: slideId });
}

export function deletePicked(): void {
  const ids = pickedSlides();
  deleteSlides(ids);
  useRail.setState({ picked: [useEditor.getState().slideId], anchor: useEditor.getState().slideId });
  if (ids.length > 1) toast(t('{n} slides deleted. Undo brings them back.', 'ลบ {n} สไลด์แล้ว กดเลิกทำเพื่อเอากลับมา', { n: ids.length }));
}
