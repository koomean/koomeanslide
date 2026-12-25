import { useEffect, useRef, useState } from 'react';
import { setFontAssetResolver } from '../fonts';
import type { Deck, Id } from '../model/types';
import { ApiError, downloadShare, getPublicShare, type PublicShare } from '../share/client';
import { AssetUrls, getAssetBlob } from '../storage/assets';
import { DeckError, unpackDeck } from '../storage/file';

/** Why a shared presentation cannot be shown. */
export type SharedProblem = 'gone' | 'offline' | 'busy' | 'newer' | 'damaged' | 'failed';
export interface SharedShow { deck: Deck; assets: (id: Id) => string | undefined; file: Blob }
export type SharedState =
  | { status: 'loading'; info: PublicShare | null; part: number }
  | { status: 'failed'; info: PublicShare | null; problem: SharedProblem }
  | { status: 'ready'; info: PublicShare; show: SharedShow };

export function problemOf(error: unknown): SharedProblem {
  if (error instanceof DeckError) return error.code === 'newer-version' ? 'newer' : 'damaged';
  if (!(error instanceof ApiError)) return 'failed';
  if (error.code === 'not-found' || error.status === 404 || error.status === 410) return 'gone';
  if (error.code === 'offline') return 'offline';
  return error.code === 'too-many-requests' ? 'busy' : 'failed';
}

/** Downloads a shared deck and holds it in memory. Nothing of it is stored on this device. */
export function useSharedDeck(id: string): SharedState & { retry(): void } {
  const [state, setState] = useState<SharedState>({ status: 'loading', info: null, part: 0 }), [attempt, setAttempt] = useState(0);
  const urls = useRef<AssetUrls | null>(null);
  useEffect(() => {
    const stop = new AbortController(), { signal } = stop;
    let info: PublicShare | null = null;
    setState({ status: 'loading', info: null, part: 0 });
    void (async () => {
      try {
        info = await getPublicShare(id, signal);
        const known = info;
        setState({ status: 'loading', info: known, part: 0 });
        const file = await downloadShare(id, { signal, onProgress: part => { if (!signal.aborted) setState({ status: 'loading', info: known, part }); } });
        const { deck, blobs } = await unpackDeck(file);
        const getBlob = (asset: Id) => Promise.resolve(blobs.get(asset));
        const made = new AssetUrls({ getBlob });
        await made.preload(Object.values(deck.assets).filter(a => a.kind === 'image').map(a => a.id));
        if (signal.aborted) { made.dispose(); return; }
        urls.current = made;
        // Fonts inside the file come from memory too, until this page is left.
        setFontAssetResolver(getBlob);
        setState({ status: 'ready', info: known, show: { deck, assets: asset => made.url(asset), file } });
      } catch (e) {
        if (!signal.aborted) setState({ status: 'failed', info, problem: problemOf(e) });
      }
    })();
    return () => {
      stop.abort();
      setFontAssetResolver(getAssetBlob);
      urls.current?.dispose();
      urls.current = null;
    };
  }, [id, attempt]);
  return { ...state, retry: () => setAttempt(n => n + 1) };
}
