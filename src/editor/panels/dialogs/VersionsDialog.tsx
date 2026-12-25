import { useEffect, useState } from 'react';
import type { Deck } from '../../../model/types';
import { listVersions, restoreVersion, type DeckVersion } from '../../../storage/db';
import { Button, confirm, Dialog, EmptyState, getLang, Spinner, t, toast } from '../../../ui';
import { useEditor } from '../../store';
import { whenSaved } from '../topbar/deckCommands';
import './dialogs.css';

function moment(at: number): string {
  const locale = getLang() === 'th' ? 'th-TH' : 'en-GB', today = new Date().toDateString() === new Date(at).toDateString();
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(at);
  return today ? t('Today {time}', 'วันนี้ {time}', { time }) : `${new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(at)} ${time}`;
}

export default function VersionsDialog({ onClose, onRestored }: { onClose(): void; onRestored(deck: Deck): void }) {
  const id = useEditor.getState().deck!.id;
  const [versions, setVersions] = useState<DeckVersion[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    listVersions(id).then(v => { if (live) setVersions(v); }, () => { if (live) setVersions([]); });
    return () => { live = false; };
  }, [id]);
  const restore = async (v: DeckVersion) => {
    if (!(await confirm({ title: t('Go back to this version?', 'กลับไปเวอร์ชันนี้ไหม'), body: t('What you have now is kept as a version, so you can return to it.', 'งานตอนนี้จะเก็บเป็นอีกเวอร์ชัน กลับมาใช้ได้ภายหลัง'), action: t('Go back', 'กลับไปเวอร์ชันนี้') }))) return;
    setBusy(true);
    try {
      // The latest edits have to be written first. Otherwise they would be saved over the restored version.
      if (!(await whenSaved())) throw new Error('not saved');
      const deck = await restoreVersion(id, v.id);
      onClose();
      onRestored(deck);
      toast(t('This is the version from {when}.', 'นี่คือเวอร์ชันของ {when}', { when: moment(v.at) }));
    } catch {
      setBusy(false);
      toast(t('The version could not be opened. Your slides have not changed. Try again.', 'เปิดเวอร์ชันนี้ไม่ได้ งานของคุณไม่เปลี่ยนแปลง ลองอีกครั้ง'), { tone: 'error' });
    }
  };
  return (
    <Dialog open onClose={onClose} title={t('Earlier versions', 'เวอร์ชันก่อนหน้า')} description={t('While you work, a version is kept about every 10 minutes. The newest 20 stay on this device.', 'ระหว่างทำงาน ระบบเก็บเวอร์ชันไว้ราวทุก 10 นาที และเก็บ 20 เวอร์ชันล่าสุดในเครื่องนี้')}>
      {!versions ? <Spinner label={t('Looking for versions', 'กำลังค้นหาเวอร์ชัน')} />
        : !versions.length ? <EmptyState title={t('No earlier versions yet', 'ยังไม่มีเวอร์ชันก่อนหน้า')}>{t('The first one appears after you have worked on this deck for a while.', 'เวอร์ชันแรกจะปรากฏหลังจากทำงานนี้ไปสักพัก')}</EmptyState>
          : <ul className="ed-versions">{versions.map(v => (
            <li key={v.id}>
              <span><b>{moment(v.at)}</b><small>{v.title || t('Untitled deck', 'งานไม่มีชื่อ')} · {t('{n} slides', '{n} สไลด์', { n: v.slideCount })}</small></span>
              <Button size="s" disabled={busy} onClick={() => { void restore(v); }}>{t('Go back to this', 'กลับไปเวอร์ชันนี้')}</Button>
            </li>))}
          </ul>}
    </Dialog>
  );
}
