import { CopyPlus, Download, FileDown, FilePlus2, FolderOpen, History, Images, Keyboard, LayoutTemplate, Proportions, Sparkles } from 'lucide-react';
import { navigate } from 'wouter/use-browser-location';
import type { Id } from '../../../model/types';
import { settingsItems, t, type Appearance, type MenuItem } from '../../../ui';
import { openDialog } from '../uiStore';
import { copyDeck, downloadDeck, newDeck, openOther } from './deckCommands';

/** The File menu, also used inside the phone's "more" menu. */
export function fileItems(go: (id: Id) => void, appearance: Appearance, keyboard: boolean): MenuItem[] {
  return [
    { label: t('New deck', 'งานใหม่'), icon: FilePlus2, onSelect: () => { void newDeck(go); } },
    { label: t('Make with AI…', 'ให้ AI ทำสไลด์…'), icon: Sparkles, onSelect: () => navigate('/ai') },
    { label: t('Open a file…', 'เปิดไฟล์…'), icon: FolderOpen, onSelect: () => { void openOther(go); } },
    { label: t('Make a copy', 'ทำสำเนา'), icon: CopyPlus, onSelect: () => { void copyDeck(go); } },
    { label: t('Save as a template…', 'บันทึกเป็นเทมเพลต…'), icon: LayoutTemplate, onSelect: () => openDialog('template') },
    { type: 'separator' },
    { label: t('Download the file (.kslide)', 'ดาวน์โหลดไฟล์ (.kslide)'), icon: Download, onSelect: () => { void downloadDeck(); } },
    { label: t('Export pictures or PDF…', 'ส่งออกเป็นรูปหรือ PDF…'), icon: FileDown, onSelect: () => openDialog('export') },
    { label: t('Bring in slides from a file…', 'นำสไลด์เข้าจากไฟล์…'), icon: Images, onSelect: () => openDialog('import') },
    { type: 'separator' },
    { label: t('Slide size…', 'ขนาดสไลด์…'), icon: Proportions, onSelect: () => openDialog('size') },
    { label: t('Earlier versions…', 'เวอร์ชันก่อนหน้า…'), icon: History, onSelect: () => openDialog('versions') },
    { type: 'separator' },
    ...settingsItems(appearance),
    ...(keyboard ? [{ label: t('Keyboard shortcuts', 'คีย์ลัด'), icon: Keyboard, onSelect: () => openDialog('shortcuts') } satisfies MenuItem] : []),
  ];
}
