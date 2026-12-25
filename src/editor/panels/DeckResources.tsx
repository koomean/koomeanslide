import { produce } from 'immer';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Deck, Theme } from '../../model/types';
import { DEFAULT_THEME } from '../../model/factory';
import { AssetProvider } from '../../render/assets';
import { useDeckAssets, useDeckFonts } from '../../render/useDeck';
import { DeckColors } from '../../ui';
import { deckColors } from '../actions';
import { fitGroups } from '../groupFrames';
import { inGesture, useEditor } from '../store';
import { fixTextHeights } from '../textHeights';

/**
 * Pictures, fonts and colours of the open deck for everything below. The page itself passes children through, so an edit
 * redraws only what reads these contexts.
 */
export function DeckResources({ children }: { children: ReactNode }) {
  const settled = useSettledDeck(180);
  // Pictures are looked up by id list, so a new one is loaded at once and other edits cost nothing.
  const assets = useEditor(s => s.deck?.assets);
  const holder = useMemo(() => (assets ? ({ assets } as Deck) : null), [assets]);
  const url = useDeckAssets(holder);
  const fonts = useDeckFonts(settled);
  useEffect(() => { if (fonts) remeasure(); }, [fonts]);
  return <AssetProvider value={url}><Colors deck={settled}>{children}</Colors></AssetProvider>;
}

/** The deck once edits pause. Fonts and the colour list need not follow every frame of a drag. */
function useSettledDeck(wait: number): Deck | null {
  const [deck, setDeck] = useState(() => useEditor.getState().deck);
  useEffect(() => {
    let timer = 0;
    const take = () => { if (inGesture()) { timer = window.setTimeout(take, wait); return; } setDeck(useEditor.getState().deck); };
    const off = useEditor.subscribe((s, old) => { if (s.deck !== old.deck) { clearTimeout(timer); timer = window.setTimeout(take, wait); } });
    return () => { off(); clearTimeout(timer); };
  }, [wait]);
  return deck;
}

function Colors({ deck, children }: { deck: Deck | null; children: ReactNode }) {
  const theme: Theme = useEditor(s => s.deck?.theme) ?? DEFAULT_THEME;
  const last = useRef<string[]>([]);
  const used = useMemo(() => {
    const next = deck ? deckColors(deck).slice(0, 40) : [];
    if (next.join() !== last.current.join()) last.current = next;
    return last.current;
  }, [deck]);
  const value = useMemo(() => ({ theme, used }), [theme, used]);
  return <DeckColors value={value}>{children}</DeckColors>;
}

/**
 * Text boxes that follow their text were measured with whatever font was there at the time. When the real font arrives
 * they are measured again. This is a correction, not an edit, so it does not enter the undo history.
 */
function remeasure(): void {
  const { deck, editingId } = useEditor.getState();
  if (!deck) return;
  if (editingId || inGesture()) { setTimeout(remeasure, 600); return; }
  const right = produce(deck, d => { fixTextHeights({ ...deck, theme: { ...deck.theme } }, deck, d); }), next = produce(right, d => { fitGroups(deck, deck, right, d); });
  if (next !== deck) useEditor.setState({ deck: next });
}
