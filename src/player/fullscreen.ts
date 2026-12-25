import { useEffect, useSyncExternalStore } from 'react';

/** Safari on iPad and older Macs still uses its own names. */
interface WebkitDocument extends Document { webkitFullscreenElement?: Element | null; webkitExitFullscreen?(): void }
interface WebkitElement extends HTMLElement { webkitRequestFullscreen?(): void }

const doc = (): WebkitDocument => document;
const root = (): WebkitElement => document.documentElement;

/** False on iPhone, where a page can only fill the browser window. */
export const canFullscreen = (): boolean => !!(root().requestFullscreen ?? root().webkitRequestFullscreen);
export const isFullscreen = (): boolean => !!(doc().fullscreenElement ?? doc().webkitFullscreenElement);

async function request(): Promise<boolean> {
  try {
    if (root().requestFullscreen) await root().requestFullscreen({ navigationUI: 'hide' });
    else root().webkitRequestFullscreen?.();
  } catch { return isFullscreen(); }
  return true;
}
let entering: Promise<boolean> | null = null;
/** Needs a click or key press. Resolves to whether the page fills the screen now. */
export function enterFullscreen(): Promise<boolean> {
  const mine = entering = request().finally(() => { if (entering === mine) entering = null; });
  return mine;
}
/** The request the browser is still working on. A show can be on the page before the screen is filled. */
export const enteringFullscreen = (): Promise<boolean> | null => entering;
export async function leaveFullscreen(): Promise<void> {
  if (!isFullscreen()) return;
  try { if (document.exitFullscreen) await document.exitFullscreen(); else doc().webkitExitFullscreen?.(); } catch { /* already gone */ }
}

function subscribe(cb: () => void): () => void {
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
  return () => { document.removeEventListener('fullscreenchange', cb); document.removeEventListener('webkitfullscreenchange', cb); };
}
export const useFullscreen = (): boolean => useSyncExternalStore(subscribe, isFullscreen, () => false);

/** Keeps the screen on while mounted. Browsers drop the lock when the page is hidden, so it is taken again. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, live = true;
    const take = async () => {
      if (!live || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (!live) void lock.release();
      } catch { /* low battery, or not allowed here */ }
    };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => { live = false; document.removeEventListener('visibilitychange', take); void lock?.release().catch(() => undefined); };
  }, []);
}
