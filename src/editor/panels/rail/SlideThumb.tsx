import { memo, useDeferredValue, useEffect, useRef, useState } from 'react';
import type { Deck, Id, Slide } from '../../../model/types';
import { keySlide } from '../../../player/keySlide';
import { SlideView } from '../../../render/SlideView';
import { useEditor } from '../../store';

type ViewDeck = Pick<Deck, 'size' | 'theme' | 'assets' | 'settings' | 'slides'>;

/** A slide drawn small, as it looks at the end of its show. Give it a width; the height follows the slide's proportions. */
export const SlidePicture = memo(function SlidePicture({ slide, deck, width }: { slide: Slide; deck: ViewDeck; width: number }) {
  const k = width / deck.size.w;
  return (
    <span className="ed-pic" style={{ width, height: deck.size.h * k }} aria-hidden inert>
      <span style={{ transform: `scale(${k})` }}><SlideView slide={keySlide(deck, slide)} deck={deck} mode="static" /></span>
    </span>
  );
}, (a, b) => a.slide === b.slide && a.width === b.width && sameLook(a.deck, b.deck, a.slide.id));

/** The deck object changes with every edit. Only these parts of it show on a slide. */
function sameLook(a: ViewDeck, b: ViewDeck, id: Id): boolean {
  if (a === b) return true;
  if (a.size !== b.size || a.theme !== b.theme || a.assets !== b.assets || a.settings.showSlideNumbers !== b.settings.showSlideNumbers) return false;
  return !a.settings.showSlideNumbers || a.slides.findIndex(s => s.id === id) === b.slides.findIndex(s => s.id === id);
}

/** True while the element is on screen or close to it. */
export function useNear<T extends HTMLElement>(margin = '400px'): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(entries => setNear(entries[entries.length - 1].isIntersecting), { rootMargin: margin });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [margin]);
  return [ref, near];
}

/** Live picture of a slide in the open deck. It is drawn at low priority, so dragging on the canvas stays smooth. */
export const SlideThumb = memo(function SlideThumb({ id, index, width }: { id: Id; index: number; width: number }) {
  const slide = useDeferredValue(useEditor(s => (s.deck?.slides[index]?.id === id ? s.deck.slides[index] : s.deck?.slides.find(x => x.id === id))));
  const size = useEditor(s => s.deck?.size);
  // Subscribing to these makes the thumb redraw when they change; the deck itself is read once per render.
  useEditor(s => s.deck?.theme);
  useEditor(s => s.deck?.assets);
  useEditor(s => s.deck?.settings.showSlideNumbers);
  const deck = useEditor.getState().deck;
  const [ref, near] = useNear<HTMLSpanElement>();
  return (
    <span ref={ref} className="ed-thumb" style={{ width, height: size ? (width * size.h) / size.w : undefined }}>
      {near && slide && deck && <SlidePicture slide={slide} deck={deck} width={width} />}
    </span>
  );
});
