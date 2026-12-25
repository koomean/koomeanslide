import { renderThumb } from '../exporters';
import { ensureFonts } from '../fonts';
import type { Deck, Id } from '../model/types';
import { setThumb } from '../storage/db';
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

let turn = 0;
const written = new Map<Id, number>();
/** Draws the cover of a deck that is already stored and puts it beside the slides. Do not wait for it: it takes as long as the fonts do. */
export async function drawCover(deck: Deck, id: Id = deck.id): Promise<void> {
  const mine = ++turn, thumb = await coverOf(deck);
  // A picture that took long must not replace a newer one.
  if (!thumb || mine < (written.get(id) ?? 0)) return;
  written.set(id, mine);
  await setThumb(id, thumb).catch(() => undefined);
}
