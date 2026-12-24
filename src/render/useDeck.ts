import { useCallback, useEffect, useRef, useState } from 'react';
import type { Deck, Id } from '../model/types';
import { ensureFonts, onFontsChanged, setFontAssetResolver } from '../fonts';
import { AssetUrls, getAssetBlob } from '../storage/assets';

setFontAssetResolver(getAssetBlob);

/** Object URLs for the deck's pictures. Returns a new function when more pictures have loaded, so consumers redraw. */
export function useDeckAssets(deck: Deck | null): (id: Id) => string | undefined {
  const urls = useRef<AssetUrls | null>(null);
  const [version, setVersion] = useState(0);
  const ids = deck ? Object.keys(deck.assets).filter(id => deck.assets[id].kind === 'image').join() : '';
  useEffect(() => {
    let live = true;
    // Created here rather than at mount, so it survives React re-running effects.
    urls.current ??= new AssetUrls();
    if (ids) urls.current.preload(ids.split(',')).then(() => { if (live) setVersion(v => v + 1); }).catch(() => undefined);
    return () => { live = false; };
  }, [ids]);
  useEffect(() => () => { urls.current?.dispose(); urls.current = null; }, []);
  return useCallback((id: Id) => urls.current?.url(id), [version]);
}

/** Loads the fonts a deck uses. The number changes when more fonts are ready and text must be laid out again. */
export function useDeckFonts(deck: Deck | null): number {
  const [version, setVersion] = useState(0);
  useEffect(() => onFontsChanged(() => setVersion(v => v + 1)), []);
  useEffect(() => { if (deck) ensureFonts(deck).catch(() => undefined); }, [deck]);
  return version;
}
