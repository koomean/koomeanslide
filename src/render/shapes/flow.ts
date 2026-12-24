import { num } from '../pathdata';
import { inset, poly, rectPath, roundPoly, type ShapeDef } from './build';

const min = Math.min;

export const FLOW: ShapeDef[] = [
  {
    id: 'flowTerminator', label: { en: 'Start or end', th: 'เริ่มหรือจบ' }, group: 'flow', aspect: 2.4, adj: [],
    path: (w, h) => roundPoly([[0, 0], [w, 0], [w, h], [0, h]], min(w, h) / 2), inset: (w, h) => inset(min(w, h) * 0.12, min(w, h) * 0.2),
  },
  {
    id: 'flowDocument', label: { en: 'Document', th: 'เอกสาร' }, group: 'flow', aspect: 1.4, adj: [],
    path: (w, h) => `M0 0L${num(w)} 0L${num(w)} ${num(h * 0.812)}C${num(w / 2)} ${num(h * 0.812)} ${num(w / 2)} ${num(h * 1.121)} 0 ${num(h * 0.946)}Z`,
    inset: (_w, h) => ({ t: 0, r: 0, b: h * 0.19, l: 0 }),
  },
  {
    id: 'flowManualInput', label: { en: 'Manual input', th: 'ป้อนข้อมูลเอง' }, group: 'flow', aspect: 1.5, adj: [],
    path: (w, h) => poly([[0, h * 0.2], [w, 0], [w, h], [0, h]]), inset: (_w, h) => ({ t: h * 0.2, r: 0, b: 0, l: 0 }),
  },
  {
    id: 'flowPredefined', label: { en: 'Predefined process', th: 'กระบวนการสำเร็จรูป' }, group: 'flow', aspect: 1.6, adj: [],
    path: (w, h) => rectPath(0, 0, w, h),
    details: (w, h) => {
      const x = min(w * 0.125, h * 0.3);
      return [{ d: rectPath(0, 0, x, h), shade: -0.16, line: true }, { d: rectPath(w - x, 0, x, h), shade: -0.16, line: true }];
    },
    inset: (w, h) => inset(0, min(w * 0.125, h * 0.3)),
  },
  {
    id: 'flowDelay', label: { en: 'Delay', th: 'หน่วงเวลา' }, group: 'flow', aspect: 1.3, adj: [],
    path: (w, h) => {
      const r = min(w, h / 2);
      return `M0 0L${num(w - r)} 0A${num(r)} ${num(h / 2)} 0 0 1 ${num(w - r)} ${num(h)}L0 ${num(h)}Z`;
    },
    inset: (w, h) => ({ t: h * 0.08, r: min(w, h / 2) * 0.4, b: h * 0.08, l: 0 }),
  },
  {
    id: 'flowDisplay', label: { en: 'Display', th: 'แสดงผล' }, group: 'flow', aspect: 1.5, adj: [],
    path: (w, h) => {
      const l = min(w * 0.2, h * 0.4), r = min(w * 0.18, h / 2);
      return `M0 ${num(h / 2)}Q${num(l * 0.42)} ${num(h * 0.1)} ${num(l)} 0L${num(w - r)} 0A${num(r)} ${num(h / 2)} 0 0 1 ${num(w - r)} ${num(h)}L${num(l)} ${num(h)}Q${num(l * 0.42)} ${num(h * 0.9)} 0 ${num(h / 2)}Z`;
    },
    inset: (w, h) => ({ t: 0, r: min(w * 0.18, h / 2) * 0.6, b: 0, l: min(w * 0.2, h * 0.4) }),
  },
];
