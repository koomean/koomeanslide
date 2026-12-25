import { Check, Copy, ExternalLink, QrCode, RefreshCw, Share } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ShareInfo } from '../../model/types';
import { Button, IconButton, Switch, t } from '../../ui';
import { qrCode, qrPath } from './qr';

export async function copyText(text: string, field?: HTMLInputElement | null): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    // Clipboard access can be refused, for example inside another page. The old way still works after a click.
    field?.select();
    return document.execCommand('copy');
  }
}

export const whatIsUploaded = (allowCopy: boolean): string => (allowCopy
  ? t('Your speaker notes and hidden slides are uploaded too, because they are part of the copy.', 'โน้ตผู้พูดและสไลด์ที่ซ่อนจะถูกอัปโหลดด้วย เพราะเป็นส่วนหนึ่งของสำเนา')
  : t('Your speaker notes and hidden slides are not uploaded. Only hidden slides that a link leads to are, without their notes.', 'โน้ตผู้พูดและสไลด์ที่ซ่อนจะไม่ถูกอัปโหลด ยกเว้นสไลด์ที่ซ่อนซึ่งมีลิงก์พาไปถึง โดยไม่มีโน้ตติดไปด้วย'));

export function ShareLink({ share, title, changed, busy, onUpdate, onAllow, onStop }: {
  share: ShareInfo; title: string; changed: boolean; busy: boolean; onUpdate(): void; onAllow(v: boolean): void; onStop(): void;
}) {
  const field = useRef<HTMLInputElement>(null), [copied, setCopied] = useState(false), [qr, setQr] = useState(false);
  useEffect(() => { if (!copied) return; const id = setTimeout(() => setCopied(false), 2500); return () => clearTimeout(id); }, [copied]);
  const code = useMemo(() => (qr ? qrCode(share.url) : null), [qr, share.url]);
  const native = typeof navigator.share === 'function';
  return (
    <div className="sh-link">
      <div className="sh-url">
        <input ref={field} className="ui-text" readOnly aria-label={t('Link', 'ลิงก์')} value={share.url} onFocus={e => e.currentTarget.select()} />
        <Button variant="primary" icon={copied ? Check : Copy} onClick={() => { void copyText(share.url, field.current).then(setCopied); }}>{copied ? t('Copied', 'คัดลอกแล้ว') : t('Copy link', 'คัดลอกลิงก์')}</Button>
      </div>
      <div className="sh-tools">
        {native && <Button icon={Share} onClick={() => { void navigator.share({ title, url: share.url }).catch(() => undefined); }}>{t('Send', 'ส่งต่อ')}</Button>}
        <Button icon={QrCode} aria-expanded={qr} onClick={() => setQr(!qr)}>{t('QR code', 'คิวอาร์โค้ด')}</Button>
        <a className="ui-btn ui-btn-secondary ui-btn-m sh-open" href={share.url} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden />{t('Open', 'เปิดดู')}</a>
        <span className="visually-hidden" role="status">{copied ? t('Link copied', 'คัดลอกลิงก์แล้ว') : ''}</span>
      </div>
      {code && <svg className="sh-qr" role="img" aria-label={t('QR code for the link', 'คิวอาร์โค้ดของลิงก์')} viewBox={`-4 -4 ${code.length + 8} ${code.length + 8}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width="100%" height="100%" fill="#fff" /><path d={qrPath(code)} fill="#16233a" /></svg>}
      <div className={`sh-state${changed ? ' is-old' : ''}`}>
        <p>{changed ? t('The link still shows the deck as it was when you shared it.', 'ลิงก์ยังแสดงงานตามที่เป็นตอนแชร์') : t('The link shows the latest version.', 'ลิงก์แสดงเวอร์ชันล่าสุดแล้ว')}</p>
        {changed && <Button icon={RefreshCw} disabled={busy} onClick={onUpdate}>{t('Update the link', 'อัปเดตลิงก์')}</Button>}
      </div>
      <Switch label={t('Let people save a copy', 'ให้ผู้อื่นบันทึกสำเนาได้')} hint={t('They can open it in their own editor. Your deck does not change.', 'เปิดแก้ไขเป็นของตัวเองได้ งานของคุณไม่เปลี่ยน')} checked={share.allowCopy} disabled={busy} onChange={onAllow} />
      <p className="ui-hint">{whatIsUploaded(share.allowCopy)}</p>
      <button type="button" className="sh-stop" disabled={busy} onClick={onStop}>{t('Stop sharing', 'หยุดแชร์')}</button>
    </div>
  );
}

export const CopyButton = ({ url }: { url: string }) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const id = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(id); }, [copied]);
  return <IconButton icon={copied ? Check : Copy} label={copied ? t('Copied', 'คัดลอกแล้ว') : t('Copy link', 'คัดลอกลิงก์')} onClick={() => { void copyText(url).then(setCopied); }} />;
};
