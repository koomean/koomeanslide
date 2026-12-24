import { num } from '../pathdata';
import { adj, clamp, ellipsePath, inset, onEllipse, poly, rectPath, roundPoly, sweepOf, type ShapeDef } from './build';

const min = Math.min;
const ELLIPSE_INSET = 0.1464; // (1 - 1 / sqrt 2) / 2

const start = (v: number) => adj('start', v, 0, 360, 1, 'Start angle', 'มุมเริ่ม');
const end = (v: number) => adj('end', v, 0, 360, 1, 'End angle', 'มุมสิ้นสุด');

export const BASIC: ShapeDef[] = [
  { id: 'rect', label: { en: 'Rectangle', th: 'สี่เหลี่ยมผืนผ้า' }, group: 'basic', adj: [], path: (w, h) => rectPath(0, 0, w, h) },
  {
    id: 'roundRect', label: { en: 'Rounded rectangle', th: 'สี่เหลี่ยมมุมมน' }, group: 'basic',
    adj: [adj('r', 0.16, 0, 0.5, 0.01, 'Corner radius', 'ความมนของมุม')],
    path: (w, h, a) => roundPoly([[0, 0], [w, 0], [w, h], [0, h]], a.r * min(w, h)),
    inset: (w, h, a) => inset(a.r * min(w, h) * 0.293),
  },
  {
    id: 'ellipse', label: { en: 'Ellipse', th: 'วงรี' }, group: 'basic', adj: [],
    path: (w, h) => ellipsePath(w / 2, h / 2, w / 2, h / 2), inset: (w, h) => inset(h * ELLIPSE_INSET, w * ELLIPSE_INSET),
  },
  {
    id: 'triangle', label: { en: 'Triangle', th: 'สามเหลี่ยม' }, group: 'basic', aspect: 1.15,
    adj: [adj('apex', 0.5, 0, 1, 0.01, 'Tip position', 'ตำแหน่งยอด')],
    path: (w, h, a) => poly([[w * a.apex, 0], [w, h], [0, h]]),
    inset: (w, h, a) => ({ t: h / 2, b: 0, l: (w * a.apex) / 2, r: (w * (1 - a.apex)) / 2 }),
  },
  {
    id: 'rightTriangle', label: { en: 'Right triangle', th: 'สามเหลี่ยมมุมฉาก' }, group: 'basic', adj: [],
    path: (w, h) => poly([[0, 0], [w, h], [0, h]]), inset: (w, h) => ({ t: h / 2, r: w / 2, b: 0, l: 0 }),
  },
  {
    id: 'diamond', label: { en: 'Diamond', th: 'ข้าวหลามตัด' }, group: 'basic', adj: [],
    path: (w, h) => poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]), inset: (w, h) => inset(h / 4, w / 4),
  },
  {
    id: 'parallelogram', label: { en: 'Parallelogram', th: 'สี่เหลี่ยมด้านขนาน' }, group: 'basic', aspect: 1.6,
    adj: [adj('slant', 0.25, 0, 0.9, 0.01, 'Slant', 'ความเอียง')],
    path: (w, h, a) => poly([[w * a.slant, 0], [w, 0], [w * (1 - a.slant), h], [0, h]]),
    inset: (w, _h, a) => inset(0, w * min(a.slant, 0.45) * 0.8),
  },
  {
    id: 'trapezoid', label: { en: 'Trapezoid', th: 'สี่เหลี่ยมคางหมู' }, group: 'basic', aspect: 1.5,
    adj: [adj('inset', 0.22, 0, 0.5, 0.01, 'Top width', 'ความกว้างด้านบน')],
    path: (w, h, a) => poly([[w * a.inset, 0], [w * (1 - a.inset), 0], [w, h], [0, h]]),
    inset: (w, h, a) => ({ t: h * a.inset * 0.5, b: 0, l: w * a.inset * 0.75, r: w * a.inset * 0.75 }),
  },
  {
    id: 'plus', label: { en: 'Plus', th: 'บวก' }, group: 'basic', aspect: 1,
    adj: [adj('thickness', 0.36, 0.05, 0.95, 0.01, 'Thickness', 'ความหนา')],
    path: (w, h, a) => {
      const t = a.thickness * min(w, h), x = (w - t) / 2, y = (h - t) / 2;
      return poly([[x, 0], [w - x, 0], [w - x, y], [w, y], [w, h - y], [w - x, h - y], [w - x, h], [x, h], [x, h - y], [0, h - y], [0, y], [x, y]]);
    },
    inset: (w, h, a) => inset((h - a.thickness * min(w, h)) / 2, 0),
  },
  {
    id: 'donut', label: { en: 'Donut', th: 'วงแหวน' }, group: 'basic', aspect: 1,
    adj: [adj('hole', 0.55, 0.05, 0.95, 0.01, 'Hole size', 'ขนาดรู')],
    path: (w, h, a) => {
      const band = ((1 - a.hole) / 2) * min(w, h);
      return ellipsePath(w / 2, h / 2, w / 2, h / 2) + ellipsePath(w / 2, h / 2, w / 2 - band, h / 2 - band, true);
    },
    inset: (w, h) => inset(h * ELLIPSE_INSET, w * ELLIPSE_INSET),
  },
  {
    id: 'frame', label: { en: 'Frame', th: 'กรอบ' }, group: 'basic',
    adj: [adj('thickness', 0.12, 0.01, 0.48, 0.01, 'Thickness', 'ความหนา')],
    path: (w, h, a) => { const t = a.thickness * min(w, h); return rectPath(0, 0, w, h) + rectPath(t, t, w - 2 * t, h - 2 * t, true); },
    inset: (w, h, a) => inset(a.thickness * min(w, h)),
  },
  {
    id: 'halfCircle', label: { en: 'Half circle', th: 'ครึ่งวงกลม' }, group: 'basic', aspect: 2, adj: [],
    path: (w, h) => `M0 ${num(h)}A${num(w / 2)} ${num(h)} 0 0 1 ${num(w)} ${num(h)}Z`,
    inset: (w, h) => ({ t: h * 0.293, r: w * ELLIPSE_INSET, b: 0, l: w * ELLIPSE_INSET }),
  },
  {
    id: 'pie', label: { en: 'Pie', th: 'พาย' }, group: 'basic', aspect: 1, adj: [start(0), end(270)],
    path: (w, h, a) => {
      const s = sweepOf(a.start, a.end);
      if (s >= 360) return ellipsePath(w / 2, h / 2, w / 2, h / 2);
      const p = onEllipse(w, h, a.start), q = onEllipse(w, h, a.end);
      return `M${num(w / 2)} ${num(h / 2)}L${num(p[0])} ${num(p[1])}A${num(w / 2)} ${num(h / 2)} 0 ${s > 180 ? 1 : 0} 1 ${num(q[0])} ${num(q[1])}Z`;
    },
    inset: (w, h) => inset(h * ELLIPSE_INSET, w * ELLIPSE_INSET),
  },
  {
    id: 'chord', label: { en: 'Chord', th: 'คอร์ด' }, group: 'basic', aspect: 1, adj: [start(45), end(270)],
    path: (w, h, a) => {
      const s = sweepOf(a.start, a.end);
      if (s >= 360) return ellipsePath(w / 2, h / 2, w / 2, h / 2);
      const p = onEllipse(w, h, a.start), q = onEllipse(w, h, a.end);
      return `M${num(p[0])} ${num(p[1])}A${num(w / 2)} ${num(h / 2)} 0 ${s > 180 ? 1 : 0} 1 ${num(q[0])} ${num(q[1])}Z`;
    },
    inset: (w, h) => inset(h * ELLIPSE_INSET, w * ELLIPSE_INSET),
  },
  {
    id: 'arcBand', label: { en: 'Arc band', th: 'แถบโค้ง' }, group: 'basic', aspect: 1,
    adj: [start(180), end(0), adj('thickness', 0.22, 0.01, 0.5, 0.01, 'Thickness', 'ความหนา')],
    path: (w, h, a) => {
      const t = Math.min(a.thickness * min(w, h), min(w, h) / 2 - 0.01), rx = w / 2 - t, ry = h / 2 - t, s = sweepOf(a.start, a.end);
      if (s >= 360) return ellipsePath(w / 2, h / 2, w / 2, h / 2) + ellipsePath(w / 2, h / 2, rx, ry, true);
      const p = onEllipse(w, h, a.start), q = onEllipse(w, h, a.end), r = onEllipse(w, h, a.end, rx, ry), u = onEllipse(w, h, a.start, rx, ry);
      const large = s > 180 ? 1 : 0;
      return `M${num(p[0])} ${num(p[1])}A${num(w / 2)} ${num(h / 2)} 0 ${large} 1 ${num(q[0])} ${num(q[1])}L${num(r[0])} ${num(r[1])}A${num(rx)} ${num(ry)} 0 ${large} 0 ${num(u[0])} ${num(u[1])}Z`;
    },
    inset: (w, h) => inset(h * ELLIPSE_INSET, w * ELLIPSE_INSET),
  },
  {
    id: 'lShape', label: { en: 'L shape', th: 'รูปตัวแอล' }, group: 'basic', aspect: 1,
    adj: [adj('x', 0.4, 0.02, 1, 0.01, 'Upright width', 'ความกว้างแนวตั้ง'), adj('y', 0.4, 0.02, 1, 0.01, 'Base height', 'ความสูงฐาน')],
    path: (w, h, a) => poly([[0, 0], [w * a.x, 0], [w * a.x, h * (1 - a.y)], [w, h * (1 - a.y)], [w, h], [0, h]]),
    inset: (_w, h, a) => ({ t: h * (1 - a.y), r: 0, b: 0, l: 0 }),
  },
  {
    id: 'diagStripe', label: { en: 'Diagonal stripe', th: 'แถบทแยง' }, group: 'basic', aspect: 1,
    adj: [adj('x', 0.5, 0, 0.98, 0.01, 'Stripe width', 'ความกว้างแถบ')],
    path: (w, h, a) => poly([[0, h * a.x], [w * a.x, 0], [w, 0], [0, h]]),
    inset: (w, h, a) => ({ t: 0, l: 0, r: w * (1 - a.x) * 0.5, b: h * (1 - a.x) * 0.5 }),
  },
  {
    id: 'snipRect', label: { en: 'Snipped rectangle', th: 'สี่เหลี่ยมตัดมุม' }, group: 'basic',
    adj: [adj('s', 0.18, 0, 0.5, 0.01, 'Corner cut', 'ขนาดมุมที่ตัด')],
    path: (w, h, a) => {
      const s = a.s * min(w, h);
      return poly([[s, 0], [w - s, 0], [w, s], [w, h - s], [w - s, h], [s, h], [0, h - s], [0, s]]);
    },
    inset: (w, h, a) => inset(a.s * min(w, h) * 0.5),
  },
  {
    id: 'roundTop', label: { en: 'Round top', th: 'มุมบนมน' }, group: 'basic',
    adj: [adj('r', 0.3, 0, 0.5, 0.01, 'Corner radius', 'ความมนของมุม')],
    path: (w, h, a) => { const r = a.r * min(w, h); return roundPoly([[0, 0], [w, 0], [w, h], [0, h]], [r, r, 0, 0]); },
    inset: (w, h, a) => { const v = a.r * min(w, h) * 0.293; return { t: v, r: v, b: 0, l: v }; },
  },
  {
    id: 'teardrop', label: { en: 'Teardrop', th: 'หยดปลายแหลม' }, group: 'basic', aspect: 1, adj: [],
    path: (w, h) => {
      const r = `A${num(w / 2)} ${num(h / 2)} 0 0 1`;
      return `M0 ${num(h / 2)}${r} ${num(w / 2)} 0Q${num(w * 0.76)} 0 ${num(w)} 0Q${num(w)} ${num(h * 0.24)} ${num(w)} ${num(h / 2)}${r} ${num(w / 2)} ${num(h)}${r} 0 ${num(h / 2)}Z`;
    },
    inset: (w, h) => inset(h * ELLIPSE_INSET, w * ELLIPSE_INSET),
  },
  {
    id: 'cube', label: { en: 'Cube', th: 'ลูกบาศก์' }, group: 'basic', aspect: 1,
    adj: [adj('depth', 0.25, 0, 0.9, 0.01, 'Depth', 'ความลึก')],
    path: (w, h, a) => { const d = a.depth * min(w, h); return poly([[0, d], [d, 0], [w, 0], [w, h - d], [w - d, h], [0, h]]); },
    details: (w, h, a) => {
      const d = a.depth * min(w, h);
      return [
        { d: poly([[0, d], [d, 0], [w, 0], [w - d, d]]), shade: 0.28, line: true },
        { d: poly([[w - d, d], [w, 0], [w, h - d], [w - d, h]]), shade: -0.22, line: true },
      ];
    },
    inset: (w, h, a) => { const d = a.depth * min(w, h); return { t: d, r: d, b: 0, l: 0 }; },
  },
  {
    id: 'can', label: { en: 'Cylinder', th: 'ทรงกระบอก' }, group: 'basic', aspect: 0.8,
    adj: [adj('depth', 0.25, 0.02, 0.9, 0.01, 'Depth', 'ความลึก')],
    path: (w, h, a) => {
      const r = clamp(a.depth * min(w, h), 0.5, h) / 2, arc = `A${num(w / 2)} ${num(r)} 0 0 1`;
      return `M0 ${num(r)}${arc} ${num(w)} ${num(r)}L${num(w)} ${num(h - r)}${arc} 0 ${num(h - r)}Z`;
    },
    details: (w, h, a) => {
      const r = clamp(a.depth * min(w, h), 0.5, h) / 2;
      return [{ d: ellipsePath(w / 2, r, w / 2, r), shade: 0.28, line: true }];
    },
    inset: (w, h, a) => { const d = min(a.depth * min(w, h), h); return { t: d, r: 0, b: d / 3, l: 0 }; },
  },
];
