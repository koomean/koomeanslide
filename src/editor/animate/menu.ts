import { ClipboardPaste, Copy, CopyPlus, Play, Trash2 } from 'lucide-react';
import type { Id } from '../../model/types';
import { t, type MenuItem } from '../../ui';
import { useEditor } from '../store';
import { copyAnims, duplicatePicked, pasteOnto, removePicked } from './commands';
import { editAnimations } from './facts';
import { setStartType } from './moves';
import { playAnimations } from './preview';
import { useAnimUi } from './ui';

/** What can be done with picked animations. The list and the time line share it. */
export function animMenu(ids: Id[]): MenuItem[] {
  const none = !ids.length, start = (on: 'click' | 'with' | 'after') => () => editAnimations(s => setStartType(s, ids, { on }));
  return [
    { label: t('Play', 'เล่น'), icon: Play, disabled: none, onSelect: () => playAnimations(ids) },
    { type: 'separator' },
    { label: t('Start on click', 'เริ่มเมื่อคลิก'), disabled: none, onSelect: start('click') },
    { label: t('Start with previous', 'เริ่มพร้อมกับอันก่อนหน้า'), disabled: none, onSelect: start('with') },
    { label: t('Start after previous', 'เริ่มต่อจากอันก่อนหน้า'), disabled: none, onSelect: start('after') },
    { type: 'separator' },
    { label: t('Duplicate', 'ทำสำเนา'), icon: CopyPlus, disabled: none, onSelect: duplicatePicked },
    { label: t('Copy', 'คัดลอก'), icon: Copy, disabled: none, onSelect: () => { copyAnims(); } },
    { label: t('Paste onto selected elements', 'วางบนวัตถุที่เลือก'), icon: ClipboardPaste, disabled: !useAnimUi.getState().clip, onSelect: () => pasteOnto(useEditor.getState().selection) },
    { type: 'separator' },
    { label: t('Delete', 'ลบ'), icon: Trash2, danger: true, disabled: none, onSelect: () => removePicked() },
  ];
}
