import { adj, fitPath, inset, poly, type ShapeDef, type XY } from './build';

const count = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));
const at = (deg: number, r: number): XY => { const a = (deg * Math.PI) / 180; return [r * Math.cos(a), r * Math.sin(a)]; };

/** Even-sided polygons rest on a flat side, odd ones stand with a corner on top. */
const regular = (sides: number) => poly(Array.from({ length: sides }, (_, i) => at(-90 + (sides % 2 ? 0 : 180 / sides) + (i * 360) / sides, 1)));

const starUnit = (points: number, inner: number) =>
  poly(Array.from({ length: points * 2 }, (_, i) => at(-90 + (i * 180) / points, i % 2 ? inner : 1)));

/** A stable value in 0..1, so a burst keeps its uneven spikes every time it is drawn. */
const jitter = (i: number) => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const burstUnit = (points: number, inner: number) => poly(Array.from({ length: points * 2 }, (_, i) => {
  const wobble = (jitter(i) - 0.5) * (120 / points) * 0.5;
  return at(-90 + (i * 180) / points + wobble, i % 2 ? inner * (0.88 + 0.12 * jitter(i + 7)) : 0.78 + 0.22 * jitter(i * 3 + 2));
}));

export const STARS: ShapeDef[] = [
  {
    id: 'polygon', label: { en: 'Polygon', th: 'รูปหลายเหลี่ยม' }, group: 'polygon', aspect: 1,
    adj: [adj('sides', 6, 3, 24, 1, 'Sides', 'จำนวนด้าน')],
    path: (w, h, a) => fitPath(regular(count(a.sides, 3, 24)), w, h),
    inset: (w, h, a) => {
      const n = count(a.sides, 3, 24);
      return n === 3 ? { t: h / 2, r: w / 4, b: 0, l: w / 4 } : n === 4 ? inset(0) : inset(h * 0.15, w * 0.15);
    },
  },
  {
    id: 'star', label: { en: 'Star', th: 'ดาว' }, group: 'star', aspect: 1,
    adj: [adj('points', 5, 3, 40, 1, 'Points', 'จำนวนแฉก'), adj('inner', 0.42, 0.05, 0.95, 0.01, 'Inner size', 'ขนาดด้านใน')],
    path: (w, h, a) => fitPath(starUnit(count(a.points, 3, 40), a.inner), w, h),
    inset: (w, h, a) => { const k = 0.5 - a.inner * 0.354; return inset(h * k, w * k); },
  },
  {
    id: 'burst', label: { en: 'Burst', th: 'ประกายระเบิด' }, group: 'star', aspect: 1.2,
    adj: [adj('points', 14, 5, 40, 1, 'Points', 'จำนวนแฉก'), adj('inner', 0.62, 0.05, 0.95, 0.01, 'Inner size', 'ขนาดด้านใน')],
    path: (w, h, a) => fitPath(burstUnit(count(a.points, 5, 40), a.inner), w, h),
    inset: (w, h, a) => { const k = 0.5 - a.inner * 0.34; return inset(h * k, w * k); },
  },
];
