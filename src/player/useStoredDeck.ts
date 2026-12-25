import { useEffect, useState } from 'react';
import type { Deck, Id } from '../model/types';
import { onDecksChanged, peekDeck } from '../storage/db';

export type StoredDeck = { status: 'loading' } | { status: 'missing' } | { status: 'failed' } | { status: 'ready'; deck: Deck };

/** The saved deck, kept up to date while the show runs: an edit in another tab appears at its next save. */
export function useStoredDeck(id: Id): StoredDeck {
  const [state, setState] = useState<StoredDeck>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    const load = () => {
      peekDeck(id).then(deck => {
        if (!live) return;
        setState(old => {
          if (!deck) return old.status === 'ready' ? old : { status: 'missing' };
          return old.status === 'ready' && old.deck.updatedAt === deck.updatedAt ? old : { status: 'ready', deck };
        });
      }, () => { if (live) setState(old => (old.status === 'ready' ? old : { status: 'failed' })); });
    };
    load();
    const off = onDecksChanged(change => { if (change.id === id && change.type === 'saved') load(); });
    return () => { live = false; off(); };
  }, [id]);
  return state;
}
