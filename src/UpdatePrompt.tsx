import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t, toast } from './ui';

const isShowing = (): boolean => /^\/(play|console|s)\//.test(location.pathname);

/** Offers a new version instead of reloading under someone who is presenting, also when the update was pressed in another tab. */
export function UpdatePrompt() {
  const { needRefresh: [ready], updateServiceWorker } = useRegisterSW({ onNeedReload: () => { if (!isShowing()) location.reload(); } });
  useEffect(() => {
    if (!ready || isShowing()) return;
    const update = async () => {
      // On the very first visit the page runs without the service worker, and nothing would tell it to load again.
      const alone = !navigator.serviceWorker?.controller;
      await updateServiceWorker(true);
      if (alone) location.reload();
    };
    toast(t('A new version is ready.', 'มีเวอร์ชันใหม่'), { duration: 0, action: { label: t('Update', 'อัปเดต'), onClick: () => { void update(); } } });
  }, [ready, updateServiceWorker]);
  return null;
}
