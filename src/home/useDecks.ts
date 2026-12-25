import { useCallback, useEffect, useState } from 'react';
import type { DeckMeta, Id } from '../model/types';
import { withPrompts } from '../model/placeholder';
import { listDecks, onDecksChanged, peekDeck, setThumb } from '../storage/db';
import { gotStuck } from '../storage/drawing';
import { coverOf } from './cover';

export interface Shelf {
  decks: DeckMeta[];
  templates: DeckMeta[];
  bin: DeckMeta[];
}

/** Everything stored on this device, kept up to date with other tabs. `shelf` is null until the first read is done. */
export function useDecks(): { shelf: Shelf | null; error: unknown; retry(): void } {
  const [shelf, setShelf] = useState<Shelf | null>(null), [error, setError] = useState<unknown>(null);
  const read = useCallback(async () => {
    try {
      const [decks, templates, oldDecks, oldTemplates] = await Promise.all([listDecks('deck'), listDecks('template'), listDecks('deck', true), listDecks('template', true)]);
      const bin = [...oldDecks, ...oldTemplates].sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));
      setShelf({ decks, templates, bin });
      setError(null);
    } catch (e) { setError(e); }
  }, []);
  useEffect(() => {
    let timer = 0;
    void read();
    // Several changes often come together, for example when the bin is emptied.
    const off = onDecksChanged(() => { clearTimeout(timer); timer = window.setTimeout(() => { void read(); }, 60); });
    return () => { off(); clearTimeout(timer); };
  }, [read]);
  useMissingCovers(shelf);
  return { shelf, error, retry: () => { void read(); } };
}

const tried = new Set<Id>();
/** Decks that were never shown on screen, such as fresh copies of a template, get their picture here, one at a time. */
function useMissingCovers(shelf: Shelf | null): void {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const missing = shelf && [...shelf.decks, ...shelf.templates, ...shelf.bin].find(d => !d.thumb && !tried.has(d.id) && !gotStuck(d.id));
    if (!missing) return;
    const timer = window.setTimeout(async () => {
      tried.add(missing.id);
      try {
        const deck = await peekDeck(missing.id), cover = deck && await coverOf(shelf!.templates.includes(missing) ? withPrompts(deck) : deck);
        if (cover) await setThumb(missing.id, cover);
      } catch { /* storage says so itself wherever it matters */ }
      setTurn(turn + 1);   // a deck that got no picture must not keep the others waiting
    }, 250);
    return () => clearTimeout(timer);
  }, [shelf, turn]);
}
