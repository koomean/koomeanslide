import type { Deck, Id, Theme } from '../../../model/types';
import { LIMITS } from '../../../model/validate';
import { t, toast } from '../../../ui';
import { mutate, selectSlide, useEditor } from '../../store';
import { takeSlides } from '../slideTransfer';

/** Puts copies of slides from another deck after the open slide, as one undo step. */
export function insertSlides(source: Deck, ids: Id[], options: { keepLook?: boolean; adoptTheme?: Theme } = {}): boolean {
  const { deck, slideId } = useEditor.getState();
  if (!deck || !ids.length) return false;
  if (deck.slides.length + ids.length > LIMITS.slides) {
    toast(t('A deck can hold {n} slides. Choose fewer slides.', 'หนึ่งงานมีได้ไม่เกิน {n} สไลด์ เลือกให้น้อยลง', { n: LIMITS.slides }), { tone: 'error' });
    return false;
  }
  const { slides, assets } = takeSlides(source, ids, deck.size, !!options.keepLook);
  // A deck that is still one untouched slide is replaced, not added to.
  const blank = deck.slides.length === 1 && !deck.slides[0].elements.length && !deck.slides[0].notes && deck.slides[0].background.type === 'solid' && deck.slides[0].background.color === '@bg';
  mutate(d => {
    Object.assign(d.assets, assets);
    const at = blank ? 0 : d.slides.findIndex(s => s.id === slideId) + 1;
    d.slides.splice(at, blank ? 1 : 0, ...slides);
    if (options.adoptTheme) d.theme = structuredClone(options.adoptTheme);
  });
  selectSlide(slides[0].id);
  return true;
}
