import { useState } from 'react';
import { LIMITS } from '../../../model/validate';
import { Button, Dialog, t } from '../../../ui';
import { useEditor } from '../../store';
import { keepAsTemplate } from '../topbar/deckCommands';

export default function TemplateDialog({ onClose }: { onClose(): void }) {
  const [name, setName] = useState(useEditor.getState().deck?.title ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); if (await keepAsTemplate(name.trim())) onClose(); else setBusy(false); };
  return (
    <Dialog open onClose={onClose} title={t('Save as a template', 'บันทึกเป็นเทมเพลต')} description={t('A template is a copy to start new decks from. It stays on this device.', 'เทมเพลตคือสำเนาไว้เริ่มงานใหม่ เก็บอยู่ในเครื่องนี้')} width={420}
      footer={<><Button onClick={onClose}>{t('Cancel', 'ยกเลิก')}</Button><Button variant="primary" disabled={!name.trim() || busy} onClick={() => { void save(); }}>{t('Save template', 'บันทึกเทมเพลต')}</Button></>}>
      <input className="ui-text" autoFocus aria-label={t('Template name', 'ชื่อเทมเพลต')} placeholder={t('Template name', 'ชื่อเทมเพลต')} value={name} maxLength={LIMITS.name}
        onChange={e => setName(e.target.value)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.nativeEvent.isComposing && name.trim()) void save(); }} />
    </Dialog>
  );
}
