import { useCallback, useSyncExternalStore } from 'react';

export function useMedia(query: string): boolean {
  const subscribe = useCallback((cb: () => void) => {
    const m = matchMedia(query);
    m.addEventListener('change', cb);
    return () => m.removeEventListener('change', cb);
  }, [query]);
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}
/** Phones, including phones held sideways. Panels become bottom sheets. */
export const usePhone = (): boolean => useMedia('(max-width: 720px), (max-height: 480px)');
/** Tablets and small windows. The inspector overlays the canvas instead of taking space. */
export const useCompact = (): boolean => useMedia('(max-width: 1080px)');
export const useCoarse = (): boolean => useMedia('(pointer: coarse)');
