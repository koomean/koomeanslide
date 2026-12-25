import { makeSlide } from '../model/factory';
import { isUnseen } from '../model/placeholder';
import { walk } from '../model/transform';
import type { Deck, Id, Slide } from '../model/types';

/**
 * What people who only watch need: no speaker notes, and of the hidden slides only those that a link leads to.
 * When every slide is hidden the first one stays, because that is what a shared link then shows.
 */
export function forViewers(deck: Deck): Deck {
  const byId = new Map(deck.slides.map(s => [s.id, s])), kept = new Set<Slide>(deck.slides.filter(s => !s.hidden));
  if (!kept.size && deck.slides[0]) kept.add(deck.slides[0]);
  // A set hands out what is added while it is read, so links of linked slides are followed too.
  for (const slide of kept) {
    const unseen = new Set<Id>();
    walk(slide.elements, (el, parent) => {
      // Nobody can click what is not shown.
      if (isUnseen(el) || (parent && unseen.has(parent.id))) { unseen.add(el.id); return; }
      const to = el.link?.type === 'slide' ? byId.get(el.link.slideId) : undefined;
      if (to) kept.add(to);
    });
  }
  // With numbers printed on the slides, a blank one keeps the place of each hidden slide, so everybody sees the same numbers.
  const blank = (s: Slide): Slide => makeSlide({ id: s.id, hidden: true });
  return { ...deck, slides: deck.slides.flatMap(s => (kept.has(s) ? [{ ...s, notes: '' }] : deck.settings.showSlideNumbers ? [blank(s)] : [])) };
}
