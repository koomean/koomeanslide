/** A few commands beside the selection on touch screens, where there is no right click at hand. */
import { Copy, CopyPlus, Ellipsis, ImagePlus, LockOpen, PencilLine, SplinePointer, Trash2, Ungroup, Crop } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { SlideElement } from '../../../model/types';
import { elementBounds, unionRects } from '../../../model/transform';
import { IconButton, Menu, t, type IconType } from '../../../ui';
import { deleteSelection, duplicateSelection, setLocked, ungroupSelection } from '../../actions';
import { currentSlide, selectedElements, setTool, useEditor } from '../../store';
import { useCanvas } from '../canvasStore';
import { copyFromMenu } from '../clipboard';
import { fillPictureBox } from '../insertPictures';
import { openText } from '../text/session';
import { activeMatrix } from '../tree';
import { useViewBox } from '../overlay/useViewBox';
import { menuItems } from './items';

export function TouchBar() {
  const on = useEditor(s => s.selection.length > 0 && s.tool.id === 'select' && !s.editingId && !s.scrub), touch = useCanvas(s => s.touch), busy = useCanvas(s => s.busy !== null);
  return on && touch && !busy ? <Bar /> : null;
}

const HEIGHT = 48;
function firstAction(el: SlideElement): { icon: IconType; label: string; run(): void } | null {
  if (el.placeholder === 'picture') return { icon: ImagePlus, label: t('Choose a picture', 'เลือกรูปภาพ'), run: () => fillPictureBox(el.id) };
  if (el.type === 'text' || el.type === 'shape') return { icon: PencilLine, label: t('Edit text', 'แก้ข้อความ'), run: () => openText(el.id, { caret: 'all' }) };
  if (el.type === 'image') return { icon: Crop, label: t('Crop', 'ครอบตัด'), run: () => setTool({ id: 'crop', elementId: el.id }) };
  return el.type === 'group' ? { icon: Ungroup, label: t('Ungroup', 'แยกกลุ่ม'), run: ungroupSelection } : null;
}

function Bar() {
  const els = useEditor(useShallow(selectedElements)), slide = useEditor(currentSlide), groupId = useEditor(s => s.groupId), view = useViewBox();
  if (!slide || !els.length) return null;
  const parent = activeMatrix(slide, groupId), r = unionRects(els.map(e => elementBounds(e, parent))), a = view.at(r), b = view.at({ x: r.x + r.w, y: r.y + r.h });
  const one = els.length === 1 ? els[0] : null, locked = els.every(e => e.locked), first = one && !locked ? firstAction(one) : null;
  const count = locked ? 3 : 4 + (first ? 1 : 0) + (one?.type === 'shape' ? 1 : 0), width = count * 42 + 10;
  // Above the selection, clear of the handles. The rotate handle hangs below, so underneath there has to be more room.
  const above = a.y - HEIGHT - 20, below = b.y + 72, top = above > 6 ? above : below + HEIGHT < view.canvas.h - 6 ? below : Math.max(6, Math.min(view.canvas.h - HEIGHT - 6, a.y + 14));
  const left = Math.max(6, Math.min(view.canvas.w - (view.canvas.cover ?? 0) - width - 6, (a.x + b.x) / 2 - width / 2));
  return (
    <div className="cv-touchbar ui-motion" style={{ left, top }} role="toolbar" aria-label={t('Selection', 'สิ่งที่เลือก')}>
      {first && <IconButton icon={first.icon} label={first.label} onClick={first.run} />}
      {one?.type === 'shape' && !locked && <IconButton icon={SplinePointer} label={t('Edit points', 'แก้ไขจุด')} onClick={() => setTool({ id: 'nodes', elementId: one.id })} />}
      <IconButton icon={Copy} label={t('Copy', 'คัดลอก')} onClick={() => copyFromMenu()} />
      {locked ? <IconButton icon={LockOpen} label={t('Unlock', 'ปลดล็อก')} onClick={() => setLocked(false)} /> : <>
        <IconButton icon={CopyPlus} label={t('Duplicate', 'ทำสำเนา')} onClick={() => duplicateSelection()} />
        <IconButton icon={Trash2} label={t('Delete', 'ลบ')} onClick={deleteSelection} />
      </>}
      <Menu align="end" trigger={<IconButton icon={Ellipsis} label={t('More', 'เพิ่มเติม')} />} items={menuItems()} />
    </div>
  );
}
