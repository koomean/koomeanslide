import { createContext, useContext, useId, useSyncExternalStore } from 'react';
import { fontsVersion, onFontsChanged } from '../fonts';

/**
 * True on screen, where applyFrame recolours elements through CSS variables. False for files, which get plain colours
 * so that any SVG reader understands them.
 */
export const LiveContext = createContext(true);

/** Wraps a paint so an animation can replace it: 'fill', 'stroke' or 'text'. */
export function usePaintHook(): (kind: 'fill' | 'stroke' | 'text', value: string) => string {
  const live = useContext(LiveContext);
  return live ? (kind, value) => (value === 'none' ? value : `var(--ks-${kind}, ${value})`) : (_kind, value) => value;
}

/** An id for gradients and filters: unique to this instance and safe inside url(#...). */
export function useSafeId(): string {
  return `ks${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
}

/** Redraws the caller when fonts arrive, because every measured width changes with them. */
export function useFontsVersion(): number {
  return useSyncExternalStore(onFontsChanged, fontsVersion, fontsVersion);
}
