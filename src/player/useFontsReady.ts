import { useEffect, useState } from 'react';
import { ensureFonts } from '../fonts';
import type { Deck } from '../model/types';

/** A show does not wait longer than this for fonts; text is laid out again when they arrive. */
const PATIENCE = 4000;

/** True once the deck's fonts can be drawn, or after a few seconds without them. */
export function useFontsReady(deck: Deck): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const done = () => { if (live) setReady(true); };
    const timer = setTimeout(done, PATIENCE);
    ensureFonts(deck).then(done, done);
    return () => { live = false; clearTimeout(timer); };
  }, [deck]);
  return ready;
}
