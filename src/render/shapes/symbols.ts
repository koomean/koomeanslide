import { num } from '../pathdata';
import { adj, clamp, ellipsePath, fitPath, inset, poly, roundPoly, type Adj, type ShapeDef, type XY } from './build';

const min = Math.min;
const at = (a: number, r: number): XY => [r * Math.cos(a), r * Math.sin(a)];
const pt = (p: XY) => `${num(p[0] * 100)} ${num(p[1] * 100)}`;

const HEART = 'M50 20C44 7 35 0 25 0C10 0 0 12 0 28C0 53 24 70 50 97C76 70 100 53 100 28C100 12 90 0 75 0C65 0 56 7 50 20Z';
const CLOUD = 'M24 78A19 19 0 0 1 20.5 40.5A15 15 0 0 1 36 25A23 23 0 0 1 77.5 34A22.2 22.2 0 0 1 78 78Z';
const DROP = 'M50 0C57 17 86 42 86 66A36 36 0 0 1 14 66C14 42 43 17 50 0Z';
const BOLT = 'M58 0L12 57L43 57L31 100L88 38L55 38L78 0Z';

/** Two circles through the same pair of horns. phase is the thickness of the lit part: 0.5 is a half moon. */
function moonUnit(phase: number): string {
  const horn = 0.9, hx = Math.cos(horn), hy = Math.sin(horn), mid = -1 + 2 * phase * 0.94;
  const flat = Math.abs(hx - mid) < 0.01;
  const r = flat ? 0 : Math.abs(((hx - mid) ** 2 + hy * hy) / (2 * (hx - mid)));
  const inner = flat ? `L${pt([hx, -hy])}` : `A${num(r * 100)} ${num(r * 100)} 0 0 ${hx > mid ? 1 : 0} ${pt([hx, -hy])}`;
  return `M${pt([hx, -hy])}A100 100 0 1 0 ${pt([hx, hy])}${inner}Z`;
}

function sunUnit(rays: number): string {
  const pitch = (2 * Math.PI) / rays, base = 0.66, half = min(pitch * 0.34, 0.2);
  let d = ellipsePath(0, 0, 54, 54);
  for (let i = 0; i < rays; i++) {
    const a = -Math.PI / 2 + i * pitch;
    d += `M${pt(at(a - half, base))}L${pt(at(a, 1))}L${pt(at(a + half, base))}A66 66 0 0 0 ${pt(at(a - half, base))}Z`;
  }
  return d;
}

/** Flat-topped teeth with sloping sides, joined by arcs along the root circle. */
function gearUnit(teeth: number): string {
  const pitch = (2 * Math.PI) / teeth, root = 1 - clamp(1.9 / teeth, 0.12, 0.26), foot = pitch * 0.31, top = pitch * 0.19;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const a = -Math.PI / 2 + i * pitch, R = num(root * 100);
    d += `${i ? `A${R} ${R} 0 0 1 ` : 'M'}${pt(at(a - foot, root))}L${pt(at(a - top, 1))}A100 100 0 0 1 ${pt(at(a + top, 1))}L${pt(at(a + foot, root))}`;
  }
  const R = num(root * 100);
  return `${d}A${R} ${R} 0 0 1 ${pt(at(-Math.PI / 2 - foot, root))}Z${ellipsePath(0, 0, 36, 36, true)}`;
}

function waveEdges(w: number, h: number, a: Adj): string {
  const d = a.depth * h, k = (10 / 3) * d;
  return `M0 ${num(d)}C${num(w / 3)} ${num(d - k)} ${num((2 * w) / 3)} ${num(d + k)} ${num(w)} ${num(d)}L${num(w)} ${num(h - d)}`
    + `C${num((2 * w) / 3)} ${num(h - d + k)} ${num(w / 3)} ${num(h - d - k)} 0 ${num(h - d)}Z`;
}

function flagPath(w: number, h: number): string {
  const p = min(w * 0.08, h * 0.06), top = h * 0.07, tall = h * 0.52, a = h * 0.055, k = (10 / 3) * a;
  const x = (f: number) => num(p + (w - p) * f);
  return roundPoly([[0, 0], [p, 0], [p, h], [0, h]], p / 2)
    + `M${x(0)} ${num(top)}C${x(1 / 3)} ${num(top - k)} ${x(2 / 3)} ${num(top + k)} ${x(1)} ${num(top)}L${x(1)} ${num(top + tall)}`
    + `C${x(2 / 3)} ${num(top + tall + k)} ${x(1 / 3)} ${num(top + tall - k)} ${x(0)} ${num(top + tall)}Z`;
}

function smilePath(w: number, h: number): string {
  const ex = w * 0.055, ey = h * 0.085;
  const mouth = `M${num(w * 0.26)} ${num(h * 0.6)}Q${num(w * 0.5)} ${num(h * 0.98)} ${num(w * 0.74)} ${num(h * 0.6)}Q${num(w * 0.76)} ${num(h * 0.55)} ${num(w * 0.7)} ${num(h * 0.56)}`
    + `Q${num(w * 0.5)} ${num(h * 0.76)} ${num(w * 0.3)} ${num(h * 0.56)}Q${num(w * 0.24)} ${num(h * 0.55)} ${num(w * 0.26)} ${num(h * 0.6)}Z`;
  return ellipsePath(w / 2, h / 2, w / 2, h / 2) + ellipsePath(w * 0.35, h * 0.37, ex, ey, true) + ellipsePath(w * 0.65, h * 0.37, ex, ey, true) + mouth;
}

function bracket(w: number, h: number, right: boolean): string {
  const t = min(w * 0.42, h * 0.12), r = min(w * 0.45, h * 0.12);
  const left: XY[] = [[0, 0], [w, 0], [w, t], [t, t], [t, h - t], [w, h - t], [w, h], [0, h]];
  const radius = [r, 0, 0, Math.max(0, r - t), Math.max(0, r - t), 0, 0, r];
  return right ? roundPoly(left.map(([x, y]): XY => [w - x, y]).reverse(), [...radius].reverse()) : roundPoly(left, radius);
}

function brace(w: number, h: number, right: boolean): string {
  const t = min(w * 0.3, h * 0.09), xl = w / 2 - t / 2, xr = xl + t, r = min(h * 0.22, w * 0.8), m = h / 2;
  const x = (v: number) => num(right ? w - v : v), y = (v: number) => num(v);
  const top = (f: (v: number) => string) =>
    `C${x(w * 0.66)} ${f(0)} ${x(xl)} ${f(r * 0.18)} ${x(xl)} ${f(r)}L${x(xl)} ${f(m - r)}C${x(xl)} ${f(m - r * 0.4)} ${x(w * 0.22)} ${f(m - t * 0.1)} ${x(0)} ${f(m)}`;
  const flip = (v: number) => y(h - v);
  return `M${x(w)} 0${top(y)}C${x(w * 0.22)} ${flip(m - t * 0.1)} ${x(xl)} ${flip(m - r * 0.4)} ${x(xl)} ${flip(m - r)}L${x(xl)} ${flip(r)}C${x(xl)} ${flip(r * 0.18)} ${x(w * 0.66)} ${flip(0)} ${x(w)} ${flip(0)}`
    + `L${x(w)} ${flip(t * 0.8)}C${x(w * 0.78)} ${flip(t * 0.8)} ${x(xr)} ${flip(t + r * 0.16)} ${x(xr)} ${flip(r)}L${x(xr)} ${flip(m - r)}C${x(xr)} ${flip(m - r * 0.4)} ${x(xl + t * 0.5)} ${flip(m - t * 0.5)} ${x(xl - t * 0.2)} ${y(m)}`
    + `C${x(xl + t * 0.5)} ${y(m - t * 0.5)} ${x(xr)} ${y(m - r * 0.4)} ${x(xr)} ${y(m - r)}L${x(xr)} ${y(r)}C${x(xr)} ${y(t + r * 0.16)} ${x(w * 0.78)} ${y(t * 0.8)} ${x(w)} ${y(t * 0.8)}Z`;
}

const teeth = (v: number) => Math.round(clamp(v, 5, 32));

export const SYMBOLS: ShapeDef[] = [
  { id: 'heart', label: { en: 'Heart', th: 'หัวใจ' }, group: 'symbol', aspect: 1.08, adj: [], path: (w, h) => fitPath(HEART, w, h), inset: (w, h) => ({ t: h * 0.2, r: w * 0.17, b: h * 0.34, l: w * 0.17 }) },
  { id: 'cloud', label: { en: 'Cloud', th: 'เมฆ' }, group: 'symbol', aspect: 1.5, adj: [], path: (w, h) => fitPath(CLOUD, w, h), inset: (w, h) => ({ t: h * 0.34, r: w * 0.13, b: h * 0.06, l: w * 0.13 }) },
  { id: 'lightning', label: { en: 'Lightning', th: 'สายฟ้า' }, group: 'symbol', aspect: 0.75, adj: [], path: (w, h) => fitPath(BOLT, w, h), inset: (w, h) => inset(h * 0.36, w * 0.25) },
  {
    id: 'moon', label: { en: 'Moon', th: 'พระจันทร์' }, group: 'symbol', aspect: 0.8, adj: [adj('phase', 0.35, 0.05, 0.95, 0.01, 'Phase', 'เสี้ยว')],
    path: (w, h, a) => fitPath(moonUnit(a.phase), w, h), inset: (w, h, a) => ({ t: h * 0.2, r: w * (1 - a.phase) * 0.7, b: h * 0.2, l: w * 0.1 }),
  },
  {
    id: 'sun', label: { en: 'Sun', th: 'พระอาทิตย์' }, group: 'symbol', aspect: 1, adj: [adj('rays', 10, 4, 32, 1, 'Rays', 'จำนวนแฉก')],
    path: (w, h, a) => fitPath(sunUnit(Math.round(clamp(a.rays, 4, 32))), w, h), inset: (w, h) => inset(h * 0.31, w * 0.31),
  },
  {
    id: 'gear', label: { en: 'Gear', th: 'เฟือง' }, group: 'symbol', aspect: 1, adj: [adj('teeth', 9, 5, 32, 1, 'Teeth', 'จำนวนฟัน')],
    path: (w, h, a) => fitPath(gearUnit(teeth(a.teeth)), w, h), inset: (w, h) => inset(h * 0.36, w * 0.36),
  },
  { id: 'drop', label: { en: 'Water drop', th: 'หยดน้ำ' }, group: 'symbol', aspect: 0.72, adj: [], path: (w, h) => fitPath(DROP, w, h), inset: (w, h) => ({ t: h * 0.42, r: w * 0.16, b: h * 0.12, l: w * 0.16 }) },
  {
    id: 'ribbon', label: { en: 'Ribbon', th: 'ริบบิ้น' }, group: 'symbol', aspect: 3.4, adj: [],
    path: (w, h) => {
      const f = min(w * 0.13, h * 0.7), e = min(w * 0.07, h * 0.4), n = e * 0.8, y = h * 0.22;
      return poly([[f, 0], [w - f, 0], [w - f, y], [w, y], [w - n, (h + y) / 2], [w, h], [w - f - e, h], [w - f - e, h - y], [f + e, h - y], [f + e, h], [0, h], [n, (h + y) / 2], [0, y], [f, y]]);
    },
    details: (w, h) => {
      const f = min(w * 0.13, h * 0.7), e = min(w * 0.07, h * 0.4), n = e * 0.8, y = h * 0.22;
      const tail: XY[] = [[0, y], [f, y], [f, h - y], [f + e, h], [0, h], [n, (h + y) / 2]], fold: XY[] = [[f, h - y], [f + e, h - y], [f + e, h]];
      const mirror = (p: XY[]): XY[] => p.map(([x, v]) => [w - x, v]);
      return [
        { d: poly(tail) + poly(mirror(tail).reverse()), shade: -0.18, line: true },
        { d: poly(fold) + poly(mirror(fold).reverse()), shade: -0.45, line: true },
      ];
    },
    inset: (w, h) => ({ t: 0, r: min(w * 0.13, h * 0.7), b: h * 0.22, l: min(w * 0.13, h * 0.7) }),
  },
  {
    id: 'wave', label: { en: 'Wave', th: 'คลื่น' }, group: 'symbol', aspect: 1.8, adj: [adj('depth', 0.12, 0, 0.2, 0.01, 'Wave height', 'ความสูงคลื่น')],
    path: waveEdges, inset: (_w, h, a) => inset(a.depth * h * 2, 0),
  },
  { id: 'flag', label: { en: 'Flag', th: 'ธง' }, group: 'symbol', aspect: 1, adj: [], path: flagPath, inset: (w, h) => ({ t: h * 0.13, r: 0, b: h * 0.47, l: min(w * 0.08, h * 0.06) }) },
  { id: 'check', label: { en: 'Check mark', th: 'เครื่องหมายถูก' }, group: 'symbol', aspect: 1.25, adj: [], path: (w, h) => fitPath(roundPoly([[0, 56], [15, 41], [37, 63], [85, 12], [100, 26], [38, 92]], 3), w, h) },
  {
    id: 'cross', label: { en: 'Cross', th: 'กากบาท' }, group: 'symbol', aspect: 1, adj: [adj('thickness', 0.24, 0.04, 0.9, 0.01, 'Thickness', 'ความหนา')],
    path: (w, h, a) => {
      const k = a.thickness * 0.7071;
      const unit: XY[] = [[k, 0], [0.5, 0.5 - k], [1 - k, 0], [1, k], [0.5 + k, 0.5], [1, 1 - k], [1 - k, 1], [0.5, 0.5 + k], [k, 1], [0, 1 - k], [0.5 - k, 0.5], [0, k]];
      return a.thickness > 0.7 ? poly([[0, 0], [w, 0], [w, h], [0, h]]) : poly(unit.map(([x, y]): XY => [x * w, y * h]));
    },
  },
  { id: 'smile', label: { en: 'Smiley', th: 'หน้ายิ้ม' }, group: 'symbol', aspect: 1, adj: [], path: smilePath, inset: (w, h) => inset(h * 0.1464, w * 0.1464) },
  { id: 'bracketLeft', label: { en: 'Left bracket', th: 'วงเล็บเหลี่ยมซ้าย' }, group: 'symbol', aspect: 0.18, adj: [], path: (w, h) => bracket(w, h, false) },
  { id: 'bracketRight', label: { en: 'Right bracket', th: 'วงเล็บเหลี่ยมขวา' }, group: 'symbol', aspect: 0.18, adj: [], path: (w, h) => bracket(w, h, true) },
  { id: 'braceLeft', label: { en: 'Left brace', th: 'วงเล็บปีกกาซ้าย' }, group: 'symbol', aspect: 0.26, adj: [], path: (w, h) => brace(w, h, false) },
  { id: 'braceRight', label: { en: 'Right brace', th: 'วงเล็บปีกกาขวา' }, group: 'symbol', aspect: 0.26, adj: [], path: (w, h) => brace(w, h, true) },
];
