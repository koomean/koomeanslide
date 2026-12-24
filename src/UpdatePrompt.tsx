import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t, toast } from './ui';

/** Offers a new version instead of reloading under someone who is presenting. */
export function UpdatePrompt() {
  const { needRefresh: [ready], updateServiceWorker } = useRegisterSW();
  useEffect(() => {
    if (ready && !/^\/(play|console|s)\//.test(location.pathname)) {
      toast(t('A new version is ready.', 'มีเวอร์ชันใหม่'), { duration: 0, action: { label: t('Update', 'อัปเดต'), onClick: () => { void updateServiceWorker(true); } } });
    }
  }, [ready, updateServiceWorker]);
  return null;
}
