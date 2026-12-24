import { num } from '../pathdata';
import { adj, inset, poly, type Adj, type Inset, type ShapeDef, type XY } from './build';

const min = Math.min;
const head = (v: number, max = 1) => adj('head', v, 0.05, max, 0.01, 'Head size', 'ขนาดหัวลูกศร');
const shaft = (v: number, max = 1) => adj('shaft', v, 0.05, max, 0.01, 'Shaft width', 'ความหนาก้าน');

/** Points of a right-pointing arrow in a box of l (along) x c (across). */
function single(l: number, c: number, a: Adj): XY[] {
  const x = l - min(a.head * min(l, c), l), y = (c * (1 - a.shaft)) / 2;
  return [[0, y], [x, y], [x, 0], [l, c / 2], [x, c], [x, c - y], [0, c - y]];
}
function double(l: number, c: number, a: Adj): XY[] {
  const x = min(a.head * min(l, c), l / 2), y = (c * (1 - a.shaft)) / 2;
  return [[0, c / 2], [x, 0], [x, y], [l - x, y], [l - x, 0], [l, c / 2], [l - x, c], [l - x, c - y], [x, c - y], [x, c]];
}
const flipX = (p: XY[], w: number): XY[] => p.map(([x, y]) => [w - x, y]);
const turnDown = (p: XY[]): XY[] => p.map(([x, y]) => [y, x]);
const turnUp = (p: XY[], h: number): XY[] => p.map(([x, y]) => [y, h - x]);

/** The text of an arrow uses the shaft plus the part of the head that is as thick as the shaft. */
function along(l: number, c: number, a: Adj): { side: number; tip: number } {
  return { side: (c * (1 - a.shaft)) / 2, tip: min(a.head * min(l, c), l) * (1 - a.shaft) };
}
const both = (l: number, c: number, a: Adj) => ({ side: (c * (1 - a.shaft)) / 2, tip: min(a.head * min(l, c), l / 2) * (1 - a.shaft) });

export const ARROWS: ShapeDef[] = [
  {
    id: 'arrowRight', label: { en: 'Right arrow', th: 'ลูกศรขวา' }, group: 'arrow', aspect: 1.7, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => poly(single(w, h, a)), inset: (w, h, a): Inset => { const i = along(w, h, a); return { t: i.side, r: i.tip, b: i.side, l: 0 }; },
  },
  {
    id: 'arrowLeft', label: { en: 'Left arrow', th: 'ลูกศรซ้าย' }, group: 'arrow', aspect: 1.7, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => poly(flipX(single(w, h, a), w)), inset: (w, h, a) => { const i = along(w, h, a); return { t: i.side, r: 0, b: i.side, l: i.tip }; },
  },
  {
    id: 'arrowUp', label: { en: 'Up arrow', th: 'ลูกศรขึ้น' }, group: 'arrow', aspect: 0.6, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => poly(turnUp(single(h, w, a), h)), inset: (w, h, a) => { const i = along(h, w, a); return { t: i.tip, r: i.side, b: 0, l: i.side }; },
  },
  {
    id: 'arrowDown', label: { en: 'Down arrow', th: 'ลูกศรลง' }, group: 'arrow', aspect: 0.6, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => poly(turnDown(single(h, w, a))), inset: (w, h, a) => { const i = along(h, w, a); return { t: 0, r: i.side, b: i.tip, l: i.side }; },
  },
  {
    id: 'arrowLeftRight', label: { en: 'Left-right arrow', th: 'ลูกศรซ้ายขวา' }, group: 'arrow', aspect: 2, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => poly(double(w, h, a)), inset: (w, h, a) => { const i = both(w, h, a); return inset(i.side, i.tip); },
  },
  {
    id: 'arrowUpDown', label: { en: 'Up-down arrow', th: 'ลูกศรขึ้นลง' }, group: 'arrow', aspect: 0.5, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => poly(turnDown(double(h, w, a))), inset: (w, h, a) => { const i = both(h, w, a); return inset(i.tip, i.side); },
  },
  {
    id: 'arrowQuad', label: { en: 'Four-way arrow', th: 'ลูกศรสี่ทิศ' }, group: 'arrow', aspect: 1, adj: [head(0.24, 0.48), shaft(0.2, 0.9)],
    path: (w, h, a) => {
      const s = min(w, h), l = min(a.head, 0.48) * s, t = (a.shaft * s) / 2, k = Math.max(l * 0.78, min(t * 1.35, s / 2 - l)), x = w / 2, y = h / 2;
      return poly([
        [x, 0], [x + k, l], [x + t, l], [x + t, y - t], [w - l, y - t], [w - l, y - k], [w, y], [w - l, y + k], [w - l, y + t], [x + t, y + t],
        [x + t, h - l], [x + k, h - l], [x, h], [x - k, h - l], [x - t, h - l], [x - t, y + t], [l, y + t], [l, y + k], [0, y], [l, y - k], [l, y - t],
        [x - t, y - t], [x - t, l], [x - k, l],
      ]);
    },
    inset: (w, h, a) => { const s = min(w, h); return inset((h - a.shaft * s) / 2, a.head * s * 0.6); },
  },
  {
    id: 'arrowNotched', label: { en: 'Notched arrow', th: 'ลูกศรมีรอยบาก' }, group: 'arrow', aspect: 1.7, adj: [head(0.5), shaft(0.5)],
    path: (w, h, a) => {
      const p = single(w, h, a), x = min(a.head * min(w, h), w) * a.shaft;
      return poly([...p, [min(x, p[1][0]), h / 2]]);
    },
    inset: (w, h, a) => { const i = along(w, h, a); return { t: i.side, r: i.tip, b: i.side, l: min(a.head * min(w, h), w) * a.shaft }; },
  },
  {
    id: 'arrowBent', label: { en: 'Bent arrow', th: 'ลูกศรหักมุม' }, group: 'arrow', aspect: 1.1, adj: [head(0.34, 0.5), shaft(0.24, 0.5)],
    path: (w, h, a) => {
      const s = min(w, h), l = min(a.head * s, w * 0.9), t = a.shaft * s, k = Math.max(a.head * s * 0.9, t * 0.75), y = k, top = y - t / 2;
      const ro = Math.max(0, min(0.5 * s, w - l, h - top)), ri = Math.max(0, ro - t);
      return `M0 ${num(h)}L0 ${num(top + ro)}A${num(ro)} ${num(ro)} 0 0 1 ${num(ro)} ${num(top)}L${num(w - l)} ${num(top)}L${num(w - l)} ${num(y - k)}`
        + `L${num(w)} ${num(y)}L${num(w - l)} ${num(y + k)}L${num(w - l)} ${num(top + t)}L${num(t + ri)} ${num(top + t)}`
        + `A${num(ri)} ${num(ri)} 0 0 0 ${num(t)} ${num(top + t + ri)}L${num(t)} ${num(h)}Z`;
    },
  },
  {
    id: 'arrowUTurn', label: { en: 'U-turn arrow', th: 'ลูกศรกลับทิศ' }, group: 'arrow', aspect: 1, adj: [head(0.34, 0.5), shaft(0.22, 0.4)],
    path: (w, h, a) => {
      const s = min(w, h), l = min(a.head * s, h * 0.8), t = min(a.shaft * s, w * 0.4), k = min(Math.max(a.head * s * 0.85, t * 0.75), w * 0.45);
      const xr = w - k, xo = xr + t / 2, ro = Math.max(0, min(xo / 2, h - l)), ri = Math.max(0, min(ro - t, xo / 2 - t));
      return `M0 ${num(h)}L0 ${num(ro)}A${num(ro)} ${num(ro)} 0 0 1 ${num(ro)} 0L${num(xo - ro)} 0A${num(ro)} ${num(ro)} 0 0 1 ${num(xo)} ${num(ro)}`
        + `L${num(xo)} ${num(h - l)}L${num(xr + k)} ${num(h - l)}L${num(xr)} ${num(h)}L${num(xr - k)} ${num(h - l)}L${num(xo - t)} ${num(h - l)}`
        + `L${num(xo - t)} ${num(t + ri)}A${num(ri)} ${num(ri)} 0 0 0 ${num(xo - t - ri)} ${num(t)}L${num(t + ri)} ${num(t)}`
        + `A${num(ri)} ${num(ri)} 0 0 0 ${num(t)} ${num(t + ri)}L${num(t)} ${num(h)}Z`;
    },
  },
  {
    id: 'arrowCurved', label: { en: 'Curved arrow', th: 'ลูกศรโค้ง' }, group: 'arrow', aspect: 1.5, adj: [head(0.42, 0.7), shaft(0.26, 0.6)],
    // A swoosh: the tail starts as a point at the lower left and thickens towards a head that points down at the right.
    path: (w, h, a) => {
      const s = min(w, h), l = min(a.head * s, h * 0.7), t = min(a.shaft * s, w * 0.4), k = min(Math.max(a.head * s * 0.8, t * 0.7), w * 0.4);
      const xr = w - k, xo = xr + t / 2, xi = xr - t / 2, y = h - l;
      return `M0 ${num(h * 0.96)}C${num(xo * 0.03)} ${num(h * 0.36)} ${num(xo * 0.26)} 0 ${num(xo * 0.55)} 0C${num(xo * 0.82)} 0 ${num(xo)} ${num(y * 0.42)} ${num(xo)} ${num(y)}`
        + `L${num(xr + k)} ${num(y)}L${num(xr)} ${num(h)}L${num(xr - k)} ${num(y)}L${num(xi)} ${num(y)}`
        + `C${num(xi)} ${num(t + (y - t) * 0.45)} ${num(xi * 0.86)} ${num(t)} ${num(xi * 0.6)} ${num(t)}C${num(xi * 0.3)} ${num(t)} ${num(xi * 0.1)} ${num(h * 0.5)} 0 ${num(h * 0.96)}Z`;
    },
  },
  {
    id: 'chevron', label: { en: 'Chevron', th: 'เชฟรอน' }, group: 'arrow', aspect: 1.2, adj: [adj('point', 0.4, 0.05, 1, 0.01, 'Point length', 'ความแหลม')],
    path: (w, h, a) => { const p = min(a.point * min(w, h), w); return poly([[0, 0], [w - p, 0], [w, h / 2], [w - p, h], [0, h], [p, h / 2]]); },
    inset: (w, h, a) => inset(0, min(a.point * min(w, h), w * 0.4)),
  },
  {
    id: 'pentagonArrow', label: { en: 'Pentagon arrow', th: 'ลูกศรห้าเหลี่ยม' }, group: 'arrow', aspect: 1.7, adj: [adj('point', 0.4, 0.05, 1, 0.01, 'Point length', 'ความแหลม')],
    path: (w, h, a) => { const p = min(a.point * min(w, h), w); return poly([[0, 0], [w - p, 0], [w, h / 2], [w - p, h], [0, h]]); },
    inset: (w, h, a) => ({ t: 0, r: min(a.point * min(w, h), w) / 2, b: 0, l: 0 }),
  },
];
