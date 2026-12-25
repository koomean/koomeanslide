import { renderThumb } from '../exporters';
import { ensureFonts } from '../fonts';
import type { Deck } from '../model/types';
import { beginDrawing, gotStuck } from '../storage/drawing';

/** The picture for a deck's mount. */
export async function coverOf(deck: Deck): Promise<Blob | undefined> {
  if (gotStuck(deck.id)) return undefined;
  const done = beginDrawing(deck.id);
  try {
    // The fonts have to be there first, or lines would be measured with other letters.
    await ensureFonts({ ...deck, slides: deck.slides.slice(0, 1) });
    return await renderThumb(deck, 0, 480);
  } catch { return undefined; } finally { done(); } // the mount stays empty; everything else works all the same
}
