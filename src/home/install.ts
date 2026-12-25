import { useSyncExternalStore } from 'react';

/** Chromium's own offer to install the app. Other browsers have no such event, so nothing is shown there. */
interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const set = (next: InstallPrompt | null) => { offer = next; listeners.forEach(cb => cb()); };
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); set(e as InstallPrompt); });
  window.addEventListener('appinstalled', () => set(null));
}

/** Starts the browser's install dialog, or null while there is nothing to offer. */
export function useInstall(): (() => void) | null {
  const now = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => offer);
  return now && (() => {
    void now.prompt().catch(() => undefined);
    // The event can be used once, whatever the answer is.
    now.userChoice.then(() => set(null), () => set(null));
  });
}
