import {
  Blend, Bold, BringToFront, Combine, CopyPlus, Crop, Droplets, FilePenLine, Group, Image, ImagePlus, ImageUp, LayoutTemplate, Link, Move, NotebookPen, PaintBucket, Palette, Pencil, PenTool, Shapes, SlidersHorizontal,
  Sparkles, SplinePointer, SquarePen, Timer, Trash2, Type, TypeOutline, Ungroup, WandSparkles, Waypoints, AArrowUp, SquareMousePointer,
} from 'lucide-react';
import type { SlideElement } from '../../../model/types';
import { t, type IconType } from '../../../ui';
import { deleteSelection, duplicateSelection, groupSelection, ungroupSelection } from '../../actions';
import { fillPictureBox } from '../../canvas';
import { hasArea } from '../../inspector/CombineSection';
import { hasWords, ofType } from '../../inspector/common';
import { enterGroup } from '../../inspector/Inspector';
import { replacePicture } from '../../inspector/PictureSection';
import { editText, setTool } from '../../store';
import { openInsert, openSheet, type SheetName } from '../uiStore';

export interface PhoneAction { id: string; label: string; icon: IconType; danger?: boolean; run(): void }
const sheet = (id: SheetName, label: string, icon: IconType): PhoneAction => ({ id, label, icon, run: () => openSheet(id) });

/** What the bottom bar offers while nothing is selected. */
export const slideActions = (): PhoneAction[] => [
  { id: 'elements', label: t('Elements', 'องค์ประกอบ'), icon: Shapes, run: () => openInsert('elements') },
  { id: 'text', label: t('Text', 'ข้อความ'), icon: Type, run: () => openInsert('text') },
  { id: 'upload', label: t('Pictures', 'รูปภาพ'), icon: Image, run: () => openInsert('pictures') },
  { id: 'draw', label: t('Draw', 'วาด'), icon: Pencil, run: () => setTool({ id: 'draw' }) },
  { id: 'pen', label: t('Pen', 'ปากกา'), icon: PenTool, run: () => setTool({ id: 'pen' }) },
  { id: 'background', label: t('Background', 'พื้นหลัง'), icon: PaintBucket, run: () => openInsert('background') },
  { id: 'theme', label: t('Theme', 'ธีม'), icon: Palette, run: () => openInsert('theme') },
  { id: 'templates', label: t('Templates', 'เทมเพลต'), icon: LayoutTemplate, run: () => openInsert('templates') },
  sheet('layouts', t('Add slide', 'เพิ่มสไลด์'), FilePenLine),
  sheet('animate', t('Animate', 'แอนิเมชัน'), Sparkles),
  sheet('timeline', t('Timeline', 'ไทม์ไลน์'), Timer),
  sheet('notes', t('Notes', 'โน้ต'), NotebookPen),
  sheet('slide', t('Slide', 'สไลด์'), SlidersHorizontal),
];

/** Actions for what is selected: the ones people need most for that kind come first. */
export function elementActions(elements: SlideElement[]): PhoneAction[] {
  const one = elements.length === 1 ? elements[0] : null, out: PhoneAction[] = [];
  const all = (type: SlideElement['type']) => elements.every(e => e.type === type);
  const words = elements.every(e => (e.type === 'text' || e.type === 'shape') && !!e.text && e.placeholder !== 'picture');
  if (one?.placeholder === 'picture') out.push({ id: 'choose', label: t('Choose a picture', 'เลือกรูปภาพ'), icon: ImagePlus, run: () => { openSheet(null); fillPictureBox(one.id); } });
  if (one && (one.type === 'text' || one.type === 'shape')) out.push({ id: 'edit', label: !hasWords(one) ? t('Add text', 'ใส่ข้อความ') : t('Edit text', 'แก้ข้อความ'), icon: SquarePen, run: () => { openSheet(null); editText(one.id); } });
  if (all('image')) {
    out.push({ id: 'replace', label: t('Replace', 'เปลี่ยนรูป'), icon: ImageUp, run: () => { void replacePicture(ofType(elements, 'image')); } });
    if (one) out.push({ id: 'crop', label: t('Crop', 'ครอบตัด'), icon: Crop, run: () => { openSheet(null); setTool({ id: 'crop', elementId: one.id }); } });
    out.push(sheet('looks', t('Look', 'โทนภาพ'), WandSparkles), sheet('picture', t('Shape', 'รูปทรง'), Shapes));
  }
  if (one?.type === 'group') {
    out.push({ id: 'enter', label: t('Edit inside', 'แก้ข้างใน'), icon: SquareMousePointer, run: () => enterGroup(one) });
    if (!one.locked) out.push({ id: 'ungroup', label: t('Ungroup', 'แยกกลุ่ม'), icon: Ungroup, run: ungroupSelection });
  }
  if (all('line')) out.push(sheet('line', t('Line', 'เส้น'), Waypoints));
  if (words) out.push(sheet('font', t('Font', 'ฟอนต์'), TypeOutline), sheet('text', t('Format', 'รูปแบบ'), Bold));
  if (elements.length > 1 && elements.filter(hasArea).length > 1) out.push(sheet('combine', t('Combine', 'รวมรูปทรง'), Combine));
  if (elements.length > 1) out.push({ id: 'group', label: t('Group', 'จัดกลุ่ม'), icon: Group, run: groupSelection });
  if (!all('line') && !all('group')) out.push(sheet('fill', all('image') ? t('Border', 'เส้นขอบ') : t('Colour', 'สี'), PaintBucket));
  if (words) out.push(sheet('textEffects', t('Text style', 'สไตล์ตัวอักษร'), Droplets), sheet('spacing', t('Spacing', 'ระยะห่าง'), AArrowUp));
  if (all('shape')) {
    out.push(sheet('shape', t('Shape', 'รูปทรง'), Shapes));
    if (one) out.push({ id: 'nodes', label: t('Edit points', 'แก้ไขจุด'), icon: SplinePointer, run: () => { openSheet(null); setTool({ id: 'nodes', elementId: one.id }); } });
  }
  out.push(
    sheet('effects', t('Effects', 'เอฟเฟกต์'), Blend), sheet('animate', t('Animate', 'แอนิเมชัน'), Sparkles), sheet('arrange', t('Arrange', 'จัดเรียง'), BringToFront), sheet('position', t('Position', 'ตำแหน่ง'), Move),
    { id: 'duplicate', label: t('Duplicate', 'ทำสำเนา'), icon: CopyPlus, run: () => duplicateSelection() }, sheet('link', t('Link', 'ลิงก์'), Link),
    { id: 'delete', label: t('Delete', 'ลบ'), icon: Trash2, danger: true, run: () => { openSheet(null); deleteSelection(); } },
  );
  return out;
}

