import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, t, toast } from '../ui';
import { type AudienceStatus, canPlaceWindows, fillAudienceScreen, moveAudience } from './audienceWindow';

/** One line that says what to do about the audience window, for as long as there is something to do. */
export function AudienceBar({ status, filled, onOpen }: { status: AudienceStatus; filled: boolean; onOpen(): void }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => { if (status !== 'open') setHidden(false); }, [status]);
  if (status === 'blocked') {
    return (
      <div className="pl-c-notice is-alert" role="alert">
        <p>{t('The browser blocked the audience window.', 'เบราว์เซอร์บล็อกหน้าต่างผู้ชม')}</p>
        <Button size="s" variant="primary" onClick={onOpen}>{t('Open it now', 'เปิดเลย')}</Button>
      </div>
    );
  }
  if (status !== 'open' || filled || hidden) return null;
  const move = async () => {
    if (await moveAudience()) { fillAudienceScreen(); return; }
    toast(t('No second display was found. Connect one, or drag the window yourself.', 'ไม่พบจอที่สอง ต่อจอแล้วลองใหม่ หรือลากหน้าต่างเอง'));
  };
  return (
    <div className="pl-c-notice" role="status">
      <p>{t('Drag the audience window to the other display, then click it or press F there.', 'ลากหน้าต่างผู้ชมไปที่อีกจอ แล้วคลิกที่หน้าต่างนั้นหรือกด F')}</p>
      {canPlaceWindows() && <Button size="s" onClick={() => void move()}>{t('Move it for me', 'ย้ายให้')}</Button>}
      {'getScreenDetails' in window && <Button size="s" onClick={fillAudienceScreen}>{t('Fill its screen', 'แสดงเต็มจอ')}</Button>}
      <button type="button" className="pl-btn" aria-label={t('Hide this tip', 'ซ่อนคำแนะนำ')} onClick={() => setHidden(true)}><X size={17} /></button>
    </div>
  );
}
