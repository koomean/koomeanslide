/** Elements of a slide by id, and the number of their text parts. */
import { countParts } from '../../render/text/layout';
import { walk, type Mat } from '../../model/transform';
import type { GroupElement, Id, Slide, SlideElement, TextSplit } from '../../model/types';

export interface Placed { el: SlideElement; parent: GroupElement | null; matrix: Mat }
const places = new WeakMap<SlideElement[], Map<Id, Placed>>();

export function placedOf(slide: Pick<Slide, 'elements'>): Map<Id, Placed> {
  let map = places.get(slide.elements);
  if (!map) {
    const found = map = new Map<Id, Placed>();
    walk(slide.elements, (el, parent, matrix) => { found.set(el.id, { el, parent, matrix }); });
    places.set(slide.elements, map);
  }
  return map;
}

export const textOf = (el: SlideElement | undefined) => (el && (el.type === 'text' || el.type === 'shape') ? el.text : undefined);

/** Counts parts with the real layout, so the time line and the canvas agree. */
export const partCounter = (slide: Pick<Slide, 'elements'>) => (id: Id, by: TextSplit['by']): number => {
  const body = textOf(placedOf(slide).get(id)?.el);
  return body ? countParts(body, by) : 0;
};
