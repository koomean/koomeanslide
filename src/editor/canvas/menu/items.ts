/** Entries of the canvas menu, built from what is selected at the moment it opens. */
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround,
  ArrowDown, ArrowUp, BringToFront, ClipboardPaste, Copy, CopyPlus, Crop, Grid3x3, Group, ImagePlus, ImageUp, Layers, Link, Lock, LockOpen, PencilLine, Ruler, Scissors, SendToBack, Sparkles, SplinePointer, SquareDashedMousePointer, Trash2, Ungroup,
} from 'lucide-react';
import type { SlideElement } from '../../../model/types';
import { t, type MenuItem } from '../../../ui';
import { align, deleteSelection, distribute, duplicateSelection, groupSelection, reorder, setLocked, ungroupSelection } from '../../actions';
import { hasWords } from '../../inspector/common';
import { replacePicture } from '../../inspector/PictureSection';
import { showInspector } from '../../panels/uiStore';
import { currentSlide, mutate, select, selectedElements, setTool, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { canCut, copyFromMenu, pasteFromMenu } from '../clipboard';
import { fillPictureBox } from '../insertPictures';
import { shortcutOf } from '../shortcutList';
import { slideSize } from '../onScreen';
import { openText } from '../text/session';

/** Keys are left out on touch screens, where there are none to press. */
const keysOf = (en: string) => (useCanvas.getState().touch ? undefined : shortcutOf(en));

const enterKey = () => keysOf('Edit text, or go into a group');

const line: MenuItem = { type: 'separator' };

export function selectAll(): void {
  const slide = currentSlide(), { groupId } = useEditor.getState();
  if (!slide) return;
  const group = groupId ? selectedGroup(slide.elements, groupId) : null;
  select((group?.children ?? slide.elements).filter(e => !e.locked && !e.hidden).map(e => e.id), group ? groupId : null);
}
function selectedGroup(list: SlideElement[], id: string): Extract<SlideElement, { type: 'group' }> | null {
  for (const el of list) if (el.type === 'group') { if (el.id === id) return el; const deep = selectedGroup(el.children, id); if (deep) return deep; }
  return null;
}

export function orderItems(): MenuItem[] {
  return [
    { label: t('Bring to front', 'ย้ายไปหน้าสุด'), icon: BringToFront, shortcut: keysOf('Bring to front'), onSelect: () => reorder('front') },
    { label: t('Bring forward', 'เลื่อนขึ้นหน้าหนึ่งชั้น'), icon: ArrowUp, shortcut: keysOf('Bring forward'), onSelect: () => reorder('forward') },
    { label: t('Send backward', 'เลื่อนลงหลังหนึ่งชั้น'), icon: ArrowDown, shortcut: keysOf('Send backward'), onSelect: () => reorder('backward') },
    { label: t('Send to back', 'ย้ายไปหลังสุด'), icon: SendToBack, shortcut: keysOf('Send to back'), onSelect: () => reorder('back') },
  ];
}

export function alignItems(count: number): MenuItem[] {
  return [
    ...(count === 1 ? [{ type: 'label' as const, label: useEditor.getState().groupId ? t('To the group', 'เทียบกับกลุ่ม') : t('To the slide', 'เทียบกับสไลด์') }] : []),
    { label: t('Left', 'ชิดซ้าย'), icon: AlignStartVertical, onSelect: () => align('left') },
    { label: t('Centre', 'กึ่งกลางแนวนอน'), icon: AlignCenterVertical, onSelect: () => align('centerX') },
    { label: t('Right', 'ชิดขวา'), icon: AlignEndVertical, onSelect: () => align('right') },
    line,
    { label: t('Top', 'ชิดบน'), icon: AlignStartHorizontal, onSelect: () => align('top') },
    { label: t('Middle', 'กึ่งกลางแนวตั้ง'), icon: AlignCenterHorizontal, onSelect: () => align('centerY') },
    { label: t('Bottom', 'ชิดล่าง'), icon: AlignEndHorizontal, onSelect: () => align('bottom') },
    ...(count > 2 ? [line,
      { label: t('Space evenly across', 'เว้นระยะแนวนอนเท่ากัน'), icon: AlignHorizontalSpaceAround, onSelect: () => distribute('x') },
      { label: t('Space evenly down', 'เว้นระยะแนวตั้งเท่ากัน'), icon: AlignVerticalSpaceAround, onSelect: () => distribute('y') }] : []),
  ];
}

const clipItems = (): MenuItem[] => [
  { label: t('Cut', 'ตัด'), icon: Scissors, shortcut: keysOf('Cut'), disabled: !canCut(), onSelect: () => copyFromMenu(true) },
  { label: t('Copy', 'คัดลอก'), icon: Copy, shortcut: keysOf('Copy'), onSelect: () => copyFromMenu() },
  pasteItem(),
];
const pasteItem = (): MenuItem => ({ label: t('Paste', 'วาง'), icon: ClipboardPaste, shortcut: keysOf('Paste'), onSelect: () => { void pasteFromMenu(); } });

/** What can be done with one element beyond the things all elements share. */
function ownItems(el: SlideElement): MenuItem[] {
  if (el.locked) return [];
  switch (el.type) {
    case 'text': return [{ label: t('Edit text', 'แก้ข้อความ'), icon: PencilLine, shortcut: enterKey(), onSelect: () => { setTimeout(() => openText(el.id, { caret: 'all' })); } }];
    case 'shape': return [
      ...(el.placeholder === 'picture' ? [{ label: t('Choose a picture', 'เลือกรูปภาพ'), icon: ImagePlus, shortcut: enterKey(), onSelect: () => fillPictureBox(el.id) }] : []),
      { label: hasWords(el) ? t('Edit text', 'แก้ข้อความ') : t('Add text', 'ใส่ข้อความ'), icon: PencilLine, shortcut: el.placeholder === 'picture' ? undefined : enterKey(), onSelect: () => { setTimeout(() => openText(el.id, { caret: 'all' })); } },
      { label: t('Edit points', 'แก้ไขจุด'), icon: SplinePointer, onSelect: () => setTool({ id: 'nodes', elementId: el.id }) },
    ];
    case 'image': return [
      { label: t('Crop', 'ครอบตัด'), icon: Crop, onSelect: () => setTool({ id: 'crop', elementId: el.id }) },
      { label: t('Replace picture…', 'เปลี่ยนรูป…'), icon: ImageUp, onSelect: () => { void replacePicture([el]); } },
      { label: t('Edit outline points', 'แก้ไขจุดของกรอบรูป'), icon: SplinePointer, onSelect: () => setTool({ id: 'nodes', elementId: el.id }) },
    ];
    case 'group': return [{ label: t('Edit inside the group', 'แก้ข้างในกลุ่ม'), icon: SquareDashedMousePointer, onSelect: () => select([], el.id) }];
    case 'line': return [];
  }
}

export function elementItems(els: SlideElement[]): MenuItem[] {
  const one = els.length === 1 ? els[0] : null, locked = els.every(e => e.locked), own = one ? ownItems(one) : [];
  const groups = els.some(e => e.type === 'group' && !e.locked);
  return [
    ...clipItems(),
    { label: t('Duplicate', 'ทำสำเนา'), icon: CopyPlus, shortcut: keysOf('Duplicate'), onSelect: () => duplicateSelection() },
    line, ...own, ...(own.length ? [line] : []),
    { type: 'sub', label: t('Order', 'ลำดับชั้น'), icon: Layers, items: orderItems() },
    { type: 'sub', label: t('Align', 'จัดแนว'), icon: AlignCenterVertical, disabled: locked, items: alignItems(els.length) },
    ...(els.length > 1 ? [{ label: t('Group', 'จัดกลุ่ม'), icon: Group, shortcut: keysOf('Group'), onSelect: groupSelection }] : []),
    ...(groups ? [{ label: t('Ungroup', 'แยกกลุ่ม'), icon: Ungroup, shortcut: keysOf('Ungroup'), onSelect: ungroupSelection }] : []),
    line,
    { label: t('Link…', 'ลิงก์…'), icon: Link, onSelect: () => useCanvas.setState({ linkId: els[0].id }) },
    { label: t('Animate', 'แอนิเมชัน'), icon: Sparkles, onSelect: () => showInspector('animate') },
    { label: locked ? t('Unlock', 'ปลดล็อก') : t('Lock', 'ล็อก'), icon: locked ? LockOpen : Lock, shortcut: keysOf('Lock or unlock'), onSelect: () => setLocked(!locked) },
    line,
    { label: t('Delete', 'ลบ'), icon: Trash2, shortcut: keysOf('Delete'), danger: true, disabled: locked, onSelect: deleteSelection },
  ];
}

const GRID = 20;
function canvasItems(): MenuItem[] {
  const { deck } = useEditor.getState(), grid = deck?.settings.grid ?? 0, guides = deck?.settings.guides.length ?? 0, { w, h } = slideSize();
  const addGuide = (axis: 'x' | 'y') => mutate(d => { d.settings.guides.push({ axis, at: (axis === 'x' ? w : h) / 2 }); });
  return [
    pasteItem(),
    { label: t('Paste in the same place', 'วางที่ตำแหน่งเดิม'), shortcut: keysOf('Paste in the same place'), onSelect: () => { void pasteFromMenu(true); } },
    { label: t('Select everything', 'เลือกทั้งหมด'), icon: SquareDashedMousePointer, shortcut: keysOf('Select everything'), disabled: !currentSlide()?.elements.length, onSelect: selectAll },
    line,
    { type: 'sub', label: t('Guides', 'เส้นไกด์'), icon: Ruler, items: [
      { label: t('Add a vertical guide', 'เพิ่มเส้นแนวตั้ง'), onSelect: () => addGuide('x') },
      { label: t('Add a horizontal guide', 'เพิ่มเส้นแนวนอน'), onSelect: () => addGuide('y') },
      line,
      { label: t('Remove all guides', 'ลบเส้นไกด์ทั้งหมด'), disabled: !guides, onSelect: () => mutate(d => { d.settings.guides = []; }) },
    ] },
    { label: t('Grid', 'เส้นตาราง'), icon: Grid3x3, checked: grid > 0, onSelect: () => mutate(d => { d.settings.grid = grid > 0 ? 0 : GRID; }) },
  ];
}

export const menuItems = (): MenuItem[] => { const els = selectedElements(); return els.length ? elementItems(els) : canvasItems(); };
