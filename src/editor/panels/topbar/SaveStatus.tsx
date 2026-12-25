import { CloudAlert } from 'lucide-react';
import { Button, Popover, t } from '../../../ui';
import { useEditor } from '../../store';
import { downloadDeck, retrySave } from './deckCommands';

/** Says in words whether the work is safe. Only problems get a colour. */
export function SaveStatus() {
  const state = useEditor(s => s.saveState);
  if (state === 'saved') return <span className="ed-save" title={t('Saved on this device', 'บันทึกไว้ในเครื่องนี้')}>{t('Saved', 'บันทึกแล้ว')}</span>;
  if (state === 'dirty' || state === 'saving') return <span className="ed-save">{t('Saving…', 'กำลังบันทึก…')}</span>;
  if (state === 'conflict') return <span className="ed-save is-problem">{t('Changed in another tab', 'ถูกแก้ในแท็บอื่น')}</span>;
  const full = state === 'full';
  return (
    <Popover trigger={<button type="button" className="ed-save is-problem"><CloudAlert size={15} aria-hidden />{t('Not saved', 'ยังไม่ได้บันทึก')}</button>}>
      <div className="ui-stack" role="alert">
        <strong>{full ? t('There is no room left on this device', 'พื้นที่ในเครื่องเต็ม') : t('This device could not save your changes', 'เครื่องนี้บันทึกการแก้ไขไม่ได้')}</strong>
        <p className="ui-hint">{full
          ? t('Delete decks you no longer need from the home page, or free some space, then try again. Download the file to keep a copy now.', 'ลบงานที่ไม่ใช้แล้วจากหน้าแรก หรือเพิ่มพื้นที่ว่าง แล้วลองอีกครั้ง ดาวน์โหลดไฟล์เก็บไว้ก่อนได้')
          : t('Keep this tab open and try again. Download the file to keep a copy now.', 'อย่าเพิ่งปิดแท็บนี้ แล้วลองอีกครั้ง ดาวน์โหลดไฟล์เก็บไว้ก่อนได้')}</p>
        <div className="ed-buttons">
          <Button variant="primary" onClick={retrySave}>{t('Try again', 'ลองอีกครั้ง')}</Button>
          <Button onClick={() => { void downloadDeck(); }}>{t('Download the file', 'ดาวน์โหลดไฟล์')}</Button>
        </div>
      </div>
    </Popover>
  );
}
