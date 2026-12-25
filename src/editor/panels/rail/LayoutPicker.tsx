import { useMemo } from 'react';
import type { Deck, Slide } from '../../../model/types';
import { withPrompts } from '../../../model/placeholder';
import { SLIDE_LAYOUTS } from '../../../home/layouts';
import { tl } from '../../../ui';
import { useEditor } from '../../store';
import { SlidePicture } from './SlideThumb';

/** Ready-made slides in this deck's theme and size. A new copy is built on every pick, so ids stay unique. */
export function LayoutPicker({ onPick, width = 116 }: { onPick(slide: Slide): void; width?: number }) {
  const theme = useEditor(s => s.deck?.theme), size = useEditor(s => s.deck?.size);
  const samples = useMemo(() => {
    if (!theme || !size) return [];
    return SLIDE_LAYOUTS.map(layout => {
      const deck: Pick<Deck, 'size' | 'theme' | 'assets' | 'settings' | 'slides'> = { size, theme, assets: {}, slides: [layout.build({ theme, size })], settings: { loop: false, overlapClicks: false, showSlideNumbers: false, guides: [], grid: 0 } };
      return { layout, deck: withPrompts(deck) };
    });
  }, [theme, size]);
  return (
    <div className="ed-layouts">
      {samples.map(({ layout, deck }) => (
        <button key={layout.id} type="button" onClick={() => onPick(layout.build(deck))}>
          <SlidePicture slide={deck.slides[0]} deck={deck} width={width} />
          <span>{tl(layout.label)}</span>
        </button>
      ))}
    </div>
  );
}
