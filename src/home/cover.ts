import { renderThumb } from '../exporters';
import { ensureFonts } from '../fonts';
import type { Deck } from '../model/types';

/** The picture for a deck's mount. */
export async function coverOf(deck: Deck): Promise<Blob | undefined> {
  try {
    // The fonts have to be there first, or lines would be measured with other letters.
    await ensureFonts({ ...deck, slides: deck.slides.slice(0, 1) });
    return await renderThumb(deck, 0, 480);
  } catch { return undefined; } // the mount stays empty; everything else works all the same
}
