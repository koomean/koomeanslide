import type { Theme } from '../../../model/types';
import { dice, ink, makeTheme, Page, t, through } from '../kit';

export const theme: Theme = makeTheme('Austerlitz', {
  colors: ['#e9ece7', '#1f2b36', '#ffffff', '#56636d', '#1d4fa8', '#c0392b', '#e0a92e', '#8fbdd2', '#7d8f82', '#8c97a0'], heading: 'Trirong', body: 'Anuphan',
});
export const FRENCH = '@accent1', ALLIED = '@accent2';

/** A closed soft outline through points. */
const blob = (points: [number, number][]): string => {
  const ring = [...points, ...points.slice(0, 3)], d = through(ring);
  // Keep the middle part, whose tangents know both neighbours, and close it.
  const parts = d.slice(1).split('C');
  return `M${points[1].join(' ')}C${parts.slice(2, points.length + 2).join('C')}Z`;
};

const HEIGHTS: [string, [number, number][]][] = [
  ['#dfe1d8', [[560, 226], [640, 196], [736, 214], [806, 268], [822, 348], [796, 436], [742, 520], [672, 558], [604, 524], [556, 452], [532, 372], [530, 290]]],
  ['#d3d4c7', [[598, 256], [662, 232], [728, 254], [772, 306], [772, 376], [738, 452], [682, 500], [622, 478], [590, 420], [574, 352], [572, 296]]],
  ['#c5c6b4', [[636, 272], [682, 262], [718, 292], [716, 330], [676, 346], [636, 326]]],
  ['#c5c6b4', [[616, 392], [656, 380], [692, 404], [686, 446], [646, 462], [614, 434]]],
];
const WEST: [string, [number, number][]][] = [
  ['#dfe1d8', [[160, 196], [236, 170], [300, 200], [316, 262], [276, 316], [204, 322], [150, 270]]], ['#d3d4c7', [[190, 212], [238, 198], [270, 226], [258, 266], [212, 272], [184, 246]]],
  ['#dfe1d8', [[268, 74], [326, 60], [362, 90], [346, 128], [292, 134], [262, 106]]], ['#d3d4c7', [[290, 86], [324, 78], [340, 98], [322, 116], [292, 112]]],
  ['#dfe1d8', [[846, 60], [960, 34], [1050, 66], [1030, 130], [930, 150], [856, 116]]], ['#dfe1d8', [[1130, 390], [1230, 372], [1300, 430], [1290, 520], [1180, 500], [1120, 450]]],
];

const VILLAGES: { en: string; th: string; x: number; y: number; side: 'left' | 'right' | 'above' | 'below'; n?: number }[] = [
  { en: 'Girzikowitz', th: 'กีร์ซิโควิทซ์', x: 432, y: 226, side: 'above' }, { en: 'Puntowitz', th: 'พุนโทวิทซ์', x: 462, y: 318, side: 'below' }, { en: 'Kobelnitz', th: 'โคเบลนิทซ์', x: 398, y: 400, side: 'left' },
  { en: 'Sokolnitz', th: 'โซโคลนิทซ์', x: 412, y: 492, side: 'left', n: 9 }, { en: 'Telnitz', th: 'เทลนิทซ์', x: 424, y: 586, side: 'left', n: 9 }, { en: 'Pratzen', th: 'พราทเซิน', x: 556, y: 346, side: 'above' },
  { en: 'Blasowitz', th: 'บลาโซวิทซ์', x: 636, y: 172, side: 'below' }, { en: 'Aujezd', th: 'เอาเยสต์', x: 716, y: 598, side: 'right' }, { en: 'Austerlitz', th: 'เอาสเทอร์ลิทซ์', x: 1112, y: 316, side: 'below', n: 16 },
];

/** House roofs, a few to a village, as one outline. */
function houses(x: number, y: number, n: number, seed: number): string {
  const roll = dice(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.4, r = 5 + Math.sqrt(i) * 6.2, hx = x + Math.cos(a) * r, hy = y + Math.sin(a) * r * 0.85, w = roll(5, 9), h = roll(4, 6);
    return `M${hx - w / 2} ${hy - h / 2}h${w}v${h}h${-w}Z`;
  }).join('');
}

const GOLDBACH: [number, number][] = [[506, -10], [470, 70], [452, 150], [446, 226], [448, 306], [420, 352], [412, 400], [428, 460], [430, 520], [440, 586], [476, 630], [520, 656]];
const LITTAWA: [number, number][] = [[1290, 176], [1196, 226], [1092, 282], [990, 372], [884, 448], [806, 548], [736, 632], [668, 664]];
const PONDS = {
  satschan: [[506, 648], [556, 634], [612, 646], [640, 676], [604, 700], [548, 704], [506, 684]] as [number, number][],
  menitz: [[664, 672], [716, 656], [778, 668], [800, 692], [760, 716], [694, 712]] as [number, number][],
};

/** The ground, in map units: 1280 x 720, north up, about 39 units to a kilometre. */
export function terrain(p: Page): void {
  p.rect(-60, -60, 1400, 840, '@bg');
  for (const [color, points] of [...WEST, ...HEIGHTS]) p.draw(blob(points), color);
  // furrows, so the open ground does not look empty
  const roll = dice(12);
  let furrows = '';
  for (let i = 0; i < 26; i++) {
    const x = roll(20, 1230), y = roll(30, 690), a = roll(-0.5, 0.5), c = Math.cos(a), s = Math.sin(a);
    if ((x > 380 && x < 840) || (x > 930 && y > 400)) continue;
    for (let j = 0; j < 4; j++) furrows += `M${x - s * j * 7} ${y + c * j * 7}l${c * 38} ${s * 38}`;
  }
  p.draw(furrows, undefined, { stroke: ink('#d3d8d2', 1.4) });
  const water = ink('#8fbdd2', 4.5);
  p.draw(through(GOLDBACH), undefined, { stroke: water }); p.draw(through(LITTAWA), undefined, { stroke: { ...water, width: 6 } });
  p.draw(blob(PONDS.satschan), '#d6e9f2', { stroke: ink('#8fbdd2', 2.5) }); p.draw(blob(PONDS.menitz), '#d6e9f2', { stroke: ink('#8fbdd2', 2.5) });
  const road = through([[-20, 176], [180, 148], [400, 150], [640, 128], [860, 128], [1060, 78], [1300, 24]]);
  p.draw(road, undefined, { stroke: ink('#a9b1ad', 7) }); p.draw(road, undefined, { stroke: ink('#f8f9f6', 4.2) });
  p.draw(through([[1110, 330], [960, 300], [840, 170], [760, 128]]), undefined, { stroke: ink('#b9c0bb', 2.4) }); p.draw(through([[1110, 330], [900, 440], [716, 598], [600, 616], [440, 590]]), undefined, { stroke: ink('#b9c0bb', 2.4) });
  // woods west of Sokolnitz and the walled pheasantry north of it
  const tree = dice(4);
  let trees = '';
  for (let i = 0; i < 34; i++) { const x = 226 + tree(0, 72), y = 420 + tree(0, 84), r = tree(4, 7.5); trees += `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; }
  for (let i = 0; i < 9; i++) { const x = 442 + tree(0, 18), y = 436 + tree(0, 26), r = tree(3.5, 5.5); trees += `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`; }
  p.draw(trees, '#b4c2b3');
  p.draw(VILLAGES.map((v, i) => houses(v.x, v.y, v.n ?? 6, i + 3)).join(''), '#5f6c75');
}

/** Names on the map. Kept apart from the ground so they stay above the moving units. */
export function names(p: Page): void {
  const halo = { outline: { width: 3, color: '#eef0ecd0', hollow: false } };
  for (const v of VILLAGES) {
    const w = 150, town = v.n === 16, align = v.side === 'left' ? 'right' : v.side === 'right' ? 'left' : 'center';
    const x = v.side === 'left' ? v.x - w - 20 : v.side === 'right' ? v.x + 22 : v.x - w / 2, y = v.side === 'above' ? v.y - 40 : v.side === 'below' ? v.y + (town ? 30 : 14) : v.y - 13;
    p.text(t(v.en, v.th), x, y, w, { size: town ? 21 : 16, weight: town ? 600 : 400, align, color: '#3f4c56', lh: 1.4, fx: halo });
  }
  const soft = { font: '@heading', italic: true, lh: 1.35, fx: halo } as const;
  p.text(t('Pratzen heights', 'ที่ราบสูงพราทเซิน'), 594, 350, 220, { ...soft, size: 20, color: '#5d5f49' });
  p.text(t('Zuran', 'เนินซูราน'), 178, 268, 110, { ...soft, size: 17, color: '#5d5f49', align: 'center' }); p.text(t('Santon', 'เนินซันตอน'), 280, 38, 110, { ...soft, size: 17, color: '#5d5f49', align: 'center' });
  p.text(t('Satschan pond', 'บึงซัตชาน'), 494, 664, 160, { ...soft, size: 16, color: '#4b7c94', align: 'center' }); p.text(t('to Olmütz', 'ไปโอลมุทซ์'), 1130, 66, 120, { ...soft, size: 16, color: '#6b767d', align: 'right' });
  p.text(t('to Brünn', 'ไปบรึนน์'), 18, 128, 110, { ...soft, size: 16, color: '#6b767d' });
}
