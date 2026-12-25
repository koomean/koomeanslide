import type { SlideElement } from '../../model/types';
import { t } from '../../ui';

const NAMES: Record<SlideElement['type'], () => string> = {
  text: () => t('Text', 'ข้อความ'), shape: () => t('Shape', 'รูปทรง'), image: () => t('Picture', 'รูปภาพ'), line: () => t('Line', 'เส้น'), group: () => t('Group', 'กลุ่ม'),
};
/** "Shape", "3 pictures" or "5 items", for headings. */
export function selectionName(elements: SlideElement[]): string {
  if (elements.length === 1) return NAMES[elements[0].type]();
  const n = elements.length, type = elements.every(e => e.type === elements[0].type) ? elements[0].type : null;
  switch (type) {
    case 'text': return t('{n} text boxes', 'ข้อความ {n} กล่อง', { n });
    case 'shape': return t('{n} shapes', 'รูปทรง {n} รูป', { n });
    case 'image': return t('{n} pictures', 'รูปภาพ {n} รูป', { n });
    case 'line': return t('{n} lines', 'เส้น {n} เส้น', { n });
    case 'group': return t('{n} groups', '{n} กลุ่ม', { n });
    default: return t('{n} items', '{n} ชิ้น', { n });
  }
}
