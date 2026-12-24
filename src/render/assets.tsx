import { createContext, useContext, type ReactNode } from 'react';
import type { AssetMeta, Id } from '../model/types';

type AssetUrl = (id: Id) => string | undefined;

const UrlContext = createContext<AssetUrl>(() => undefined);
const MetaContext = createContext<Record<Id, AssetMeta>>({});

/** Gives pictures below it their URLs. Pass a new function when more pictures become available. */
export function AssetProvider({ value, children }: { value: AssetUrl; children?: ReactNode }) {
  return <UrlContext value={value}>{children}</UrlContext>;
}
export const useAssetUrl = (id: Id): string | undefined => useContext(UrlContext)(id);

/** Picture sizes, which tiled fills need. SlideView provides them from the deck. */
export function AssetMetaProvider({ value, children }: { value: Record<Id, AssetMeta>; children?: ReactNode }) {
  return <MetaContext value={value}>{children}</MetaContext>;
}
export const useAssetMeta = (id: Id): AssetMeta | undefined => useContext(MetaContext)[id];
