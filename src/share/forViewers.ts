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
  const follow = (id: Id) => { const slide = byId.get(id); if (slide) kept.add(slide); };
  for (const slide of kept) walk(slide.elements, el => { if (el.link?.type === 'slide') follow(el.link.slideId); });
  return { ...deck, slides: deck.slides.filter(s => kept.has(s)).map(s => ({ ...s, notes: '' })) };
}
