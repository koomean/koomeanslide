/** Every shortcut of the editor, for the help dialog and the menus. */
import type { Label } from '../../ui/i18n';

export interface Shortcut { keys: string; mac: string; label: Label; group: Label }

const GROUPS = {
  edit: { en: 'Edit', th: 'แก้ไข' }, arrange: { en: 'Arrange', th: 'จัดเรียง' }, text: { en: 'Text', th: 'ข้อความ' },
  tools: { en: 'Tools', th: 'เครื่องมือ' }, view: { en: 'View', th: 'มุมมอง' }, mouse: { en: 'While dragging', th: 'ขณะลาก' }, slides: { en: 'Slides', th: 'สไลด์' },
} satisfies Record<string, Label>;

const key = (group: keyof typeof GROUPS, keys: string, mac: string, en: string, th: string): Shortcut => ({ keys, mac, label: { en, th }, group: GROUPS[group] });

export const SHORTCUTS: Shortcut[] = [
  key('edit', 'Ctrl+C', '⌘C', 'Copy', 'คัดลอก'),
  key('edit', 'Ctrl+X', '⌘X', 'Cut', 'ตัด'),
  key('edit', 'Ctrl+V', '⌘V', 'Paste', 'วาง'),
  key('edit', 'Ctrl+Shift+V', '⇧⌘V', 'Paste in the same place', 'วางที่ตำแหน่งเดิม'),
  key('edit', 'Ctrl+D', '⌘D', 'Duplicate', 'ทำสำเนา'),
  key('edit', 'Delete', '⌫', 'Delete', 'ลบ'),
  key('edit', 'Ctrl+Z', '⌘Z', 'Undo', 'เลิกทำ'),
  key('edit', 'Ctrl+Y', '⇧⌘Z', 'Redo', 'ทำอีกครั้ง'),
  key('edit', 'Ctrl+A', '⌘A', 'Select everything', 'เลือกทั้งหมด'),
  key('edit', 'Tab', '⇥', 'Select the next element', 'เลือกวัตถุถัดไป'),
  key('edit', 'Enter', '↩', 'Edit text, or go into a group', 'แก้ข้อความ หรือเข้าไปในกลุ่ม'),
  key('edit', 'Esc', 'Esc', 'Step back, then deselect', 'ถอยออก แล้วยกเลิกการเลือก'),
  key('arrange', '↑ ↓ ← →', '↑ ↓ ← →', 'Move by 1 px', 'ขยับทีละ 1 พิกเซล'),
  key('arrange', 'Shift+↑ ↓ ← →', '⇧↑ ↓ ← →', 'Move by 10 px', 'ขยับทีละ 10 พิกเซล'),
  key('arrange', 'Ctrl+G', '⌘G', 'Group', 'จัดกลุ่ม'),
  key('arrange', 'Ctrl+Shift+G', '⇧⌘G', 'Ungroup', 'แยกกลุ่ม'),
  key('arrange', 'Ctrl+]', '⌘]', 'Bring forward', 'เลื่อนขึ้นหน้าหนึ่งชั้น'),
  key('arrange', 'Ctrl+[', '⌘[', 'Send backward', 'เลื่อนลงหลังหนึ่งชั้น'),
  key('arrange', 'Ctrl+Shift+]', '⇧⌘]', 'Bring to front', 'ย้ายไปหน้าสุด'),
  key('arrange', 'Ctrl+Shift+[', '⇧⌘[', 'Send to back', 'ย้ายไปหลังสุด'),
  key('arrange', 'Ctrl+Shift+K', '⇧⌘K', 'Lock or unlock', 'ล็อกหรือปลดล็อก'),
  key('text', 'Ctrl+B', '⌘B', 'Bold', 'ตัวหนา'),
  key('text', 'Ctrl+I', '⌘I', 'Italic', 'ตัวเอียง'),
  key('text', 'Ctrl+U', '⌘U', 'Underline', 'ขีดเส้นใต้'),
  key('text', 'Ctrl+Shift+>', '⇧⌘>', 'Larger text', 'เพิ่มขนาดตัวอักษร'),
  key('text', 'Ctrl+Shift+<', '⇧⌘<', 'Smaller text', 'ลดขนาดตัวอักษร'),
  key('text', 'Tab', '⇥', 'Indent the paragraph', 'เพิ่มระดับย่อหน้า'),
  key('text', 'Shift+Enter', '⇧↩', 'New line in the same paragraph', 'ขึ้นบรรทัดใหม่ในย่อหน้าเดิม'),
  key('text', '-  1.  a.', '-  1.  a.', 'Followed by a space: start a list', 'ตามด้วยเว้นวรรค: เริ่มรายการ'),
  key('tools', 'V', 'V', 'Select', 'เลือก'),
  key('tools', 'H', 'H', 'Move the page', 'เลื่อนหน้า'),
  key('tools', 'T', 'T', 'Text', 'ข้อความ'),
  key('tools', 'R', 'R', 'Rectangle', 'สี่เหลี่ยม'),
  key('tools', 'O', 'O', 'Ellipse', 'วงรี'),
  key('tools', 'L', 'L', 'Line', 'เส้น'),
  key('tools', 'P', 'P', 'Pen', 'ปากกา'),
  key('mouse', 'Shift', '⇧', 'Straight, in proportion, or in steps of 15°', 'ตรง ตามสัดส่วน หรือทีละ 15°'),
  key('mouse', 'Alt', '⌥', 'Move a copy, or resize about the middle', 'ลากสำเนา หรือปรับขนาดจากกึ่งกลาง'),
  key('mouse', 'Ctrl', '⌘', 'Without snapping', 'ไม่ดูดเข้าแนว'),
  key('mouse', 'Ctrl', '⌘', 'Handles of a text box: stretch the letters freely', 'จุดดึงของกล่องข้อความ: ยืดตัวอักษรได้อิสระ'),
  key('mouse', 'Ctrl', '⌘', 'Side handles of a shape or picture: slant it', 'จุดดึงด้านข้างของรูปทรงหรือรูปภาพ: เอียง'),
  key('view', 'Ctrl++', '⌘+', 'Zoom in', 'ขยาย'),
  key('view', 'Ctrl+-', '⌘-', 'Zoom out', 'ย่อ'),
  key('view', 'Ctrl+0', '⌘0', 'Fit the slide', 'พอดีหน้าจอ'),
  key('view', 'Ctrl+1', '⌘1', 'Actual size', 'ขนาดจริง'),
  key('view', 'Space', 'Space', 'Hold and drag to move the page', 'กดค้างแล้วลากเพื่อเลื่อนหน้า'),
  key('slides', 'Page Up', 'Page Up', 'Previous slide', 'สไลด์ก่อนหน้า'),
  key('slides', 'Page Down', 'Page Down', 'Next slide', 'สไลด์ถัดไป'),
  key('slides', 'Ctrl+M', '⌃M', 'New slide', 'สไลด์ใหม่'),
  key('slides', 'F5', 'F5', 'Present from the start', 'นำเสนอตั้งแต่ต้น'),
  key('slides', 'Shift+F5', '⇧F5', 'Present from this slide', 'นำเสนอจากสไลด์นี้'),
];

export const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(navigator.platform);
/** The first shortcut with this English name, written for this computer. */
export const shortcutOf = (en: string): string | undefined => { const s = SHORTCUTS.find(x => x.label.en === en); return s && (isMac ? s.mac : s.keys); };
