import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Copy, Eye, EyeOff, Plus, Sparkles, Trash2 } from 'lucide-react';
import { TRANSITIONS } from '../../../engine/transition';
import { t, tl, type MenuItem } from '../../../ui';
import { addSlide } from '../../actions';
import { useEditor } from '../../store';
import { deletePicked, duplicatePicked, hidePicked, pickedSlides, setTransitionOnPicked, shiftPicked } from './railState';

/** Commands for the picked slides, for the context menu and the phone's slide sheet. */
export function slideItems(): MenuItem[] {
  const ids = pickedSlides(), slides = useEditor.getState().deck?.slides ?? [];
  const picked = slides.filter(s => ids.includes(s.id)), hidden = picked.length > 0 && picked.every(s => s.hidden);
  const type = picked.every(s => s.transition.type === picked[0]?.transition.type) ? picked[0]?.transition.type : undefined;
  const last = picked.at(-1)?.id;
  const top = slides[0]?.id === picked[0]?.id, bottom = slides.at(-1)?.id === last, many = ids.length > 1;
  return [
    { label: t('New slide', 'สไลด์ใหม่'), icon: Plus, onSelect: () => { addSlide(undefined, last); } },
    { label: many ? t('Duplicate {n} slides', 'ทำสำเนา {n} สไลด์', { n: ids.length }) : t('Duplicate', 'ทำสำเนา'), icon: Copy, shortcut: undefined, onSelect: duplicatePicked },
    hidden
      ? { label: t('Show when presenting', 'แสดงตอนนำเสนอ'), icon: Eye, onSelect: () => hidePicked(false) }
      : { label: t('Hide when presenting', 'ซ่อนตอนนำเสนอ'), icon: EyeOff, onSelect: () => hidePicked(true) },
    { type: 'separator' },
    { label: t('Move up', 'เลื่อนขึ้น'), icon: ArrowUp, disabled: top && !many, onSelect: () => shiftPicked('up') },
    { label: t('Move down', 'เลื่อนลง'), icon: ArrowDown, disabled: bottom && !many, onSelect: () => shiftPicked('down') },
    { label: t('Move to the start', 'ย้ายไปแรกสุด'), icon: ArrowUpToLine, disabled: top && !many, onSelect: () => shiftPicked('first') },
    { label: t('Move to the end', 'ย้ายไปท้ายสุด'), icon: ArrowDownToLine, disabled: bottom && !many, onSelect: () => shiftPicked('last') },
    { type: 'separator' },
    { type: 'sub', label: t('Transition', 'การเปลี่ยนสไลด์'), icon: Sparkles, items: TRANSITIONS.map(tr => ({ label: tl(tr.label), checked: tr.type === type, onSelect: () => setTransitionOnPicked(tr.type) })) },
    { type: 'separator' },
    { label: many ? t('Delete {n} slides', 'ลบ {n} สไลด์', { n: ids.length }) : t('Delete', 'ลบ'), icon: Trash2, danger: true, onSelect: deletePicked },
  ];
}
