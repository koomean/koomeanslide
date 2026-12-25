import type { Deck, GroupElement } from '../../model/types';
import { deckOf, dice, ink, lin, LOOP, makeTheme, MORPH, Page, rad, t } from './kit';

const theme = makeTheme('Album', {
  colors: ['#22304a', '#f4f1ea', '#2e3f5e', '#a9b8cf', '#f3b562', '#7fc4c9', '#e47a6b', '#8fb573', '#c9a3d9', '#ffffff'], heading: 'Charm', body: 'Sriracha',
});
type Draw = (p: Page, x: number, y: number, s: number) => void;

/** Where the last slide has no words, so stars may be there. */
const quiet = (x: number, y: number) => y > 14 && (y > 250 || x < 230 || x > 1050);

/** Six small drawn views, 300 x 200 at s = 1. They stand in for photos until real ones are put over them. */
const VIEWS: Draw[] = [
  (p, x, y, s) => { // sea at noon
    p.rect(x, y, 300 * s, 200 * s, lin(90, '#8fd6ea', '#dff4f2')); p.rect(x, y + 104 * s, 300 * s, 96 * s, lin(90, '#2f9bb3', '#59c3c2')); p.dot(x + 222 * s, y + 46 * s, 20 * s, '#fff7d8');
    p.draw(`M${x} ${y + 200 * s}V${y + 172 * s}C${x + 90 * s} ${y + 150 * s} ${x + 180 * s} ${y + 186 * s} ${x + 300 * s} ${y + 160 * s}V${y + 200 * s}Z`, '#f2d9a4'); p.draw(`M${x + 84 * s} ${y + 116 * s}h70l-14 18h-44zM${x + 116 * s} ${y + 112 * s}v-58l36 50z`.replace(/([hlvz])(-?[\d.]+)?( -?[\d.]+)?/g, (all, c: string, a?: string, b?: string) => (a === undefined ? all : `${c}${Number(a) * s}${b === undefined ? '' : ` ${Number(b) * s}`}`)), '#ffffff');
  },
  (p, x, y, s) => { // night market
    p.rect(x, y, 300 * s, 200 * s, lin(90, '#2a1f4a', '#6b3a63')); for (let i = 0; i < 7; i++) { const cx = x + (24 + i * 42) * s, cy = y + (42 + Math.sin(i * 1.1) * 9) * s; p.dot(cx, cy, 26 * s, rad(0.5, 0.5, 0.5, '#ffcf7a99', '#ffcf7a00')); p.dot(cx, cy, 8 * s, '#ffe3a3'); }
    ['#e4572e', '#f3b562', '#2f9bb3'].forEach((c, i) => { p.shape('trapezoid', x + (12 + i * 96) * s, y + 92 * s, 84 * s, 28 * s, c, {}, { inset: 0.14 }); p.rect(x + (20 + i * 96) * s, y + 120 * s, 68 * s, 80 * s, '#1b1433'); p.rect(x + (28 + i * 96) * s, y + 128 * s, 52 * s, 26 * s, '#ffd98a'); });
  },
  (p, x, y, s) => { // hill in fog
    p.rect(x, y, 300 * s, 200 * s, lin(90, '#f7c9a5', '#fdeacb')); p.dot(x + 86 * s, y + 70 * s, 26 * s, '#fffaf0');
    [['#a8b9c4', 96], ['#6f8fa0', 124], ['#3f6474', 152]].forEach(([c, h], i) => p.draw(`M${x} ${y + 200 * s}V${y + Number(h) * s}C${x + 70 * s} ${y + (Number(h) - 60 + i * 34) * s} ${x + 130 * s} ${y + (Number(h) + 26) * s} ${x + 190 * s} ${y + (Number(h) - 22) * s}S${x + 270 * s} ${y + (Number(h) - 40) * s} ${x + 300 * s} ${y + Number(h) * s}V${y + 200 * s}Z`, String(c)));
  },
  (p, x, y, s) => { // window of the train
    p.rect(x, y, 300 * s, 200 * s, '#8a5b43'); p.round(x + 30 * s, y + 22 * s, 240 * s, 130 * s, 22 * s, lin(90, '#bfe3f1', '#eaf6e4')); p.draw(`M${x + 30 * s} ${y + 116 * s}C${x + 110 * s} ${y + 84 * s} ${x + 180 * s} ${y + 126 * s} ${x + 270 * s} ${y + 96 * s}V${y + 130 * s}C${x + 270 * s} ${y + 146 * s} ${x + 262 * s} ${y + 152 * s} ${x + 248 * s} ${y + 152 * s}H${x + 52 * s}C${x + 38 * s} ${y + 152 * s} ${x + 30 * s} ${y + 146 * s} ${x + 30 * s} ${y + 130 * s}Z`, '#8fb573');
    p.rect(x + 146 * s, y + 22 * s, 8 * s, 130 * s, '#6d4531'); p.rect(x, y + 168 * s, 300 * s, 32 * s, '#6d4531');
  },
  (p, x, y, s) => { // noodles
    p.rect(x, y, 300 * s, 200 * s, '#e47a6b'); p.dot(x + 150 * s, y + 108 * s, 78 * s, '#fff8ec'); p.dot(x + 150 * s, y + 108 * s, 62 * s, '#e9a84c');
    for (let i = 0; i < 4; i++) p.draw(`M${x + (102 + i * 8) * s} ${y + (92 + i * 12) * s}C${x + 130 * s} ${y + (70 + i * 12) * s} ${x + 166 * s} ${y + (118 + i * 10) * s} ${x + (200 - i * 6) * s} ${y + (94 + i * 12) * s}`, undefined, { stroke: ink('#fff3d2', 6 * s) });
    p.dot(x + 178 * s, y + 88 * s, 17 * s, '#ffffff'); p.dot(x + 178 * s, y + 88 * s, 8 * s, '#f3a01f'); p.line(x + 216 * s, y + 22 * s, x + 176 * s, y + 150 * s, ink('#6d2f28', 6 * s)); p.line(x + 234 * s, y + 28 * s, x + 188 * s, y + 154 * s, ink('#6d2f28', 6 * s));
  },
  (p, x, y, s) => { // stars above the tent
    p.rect(x, y, 300 * s, 200 * s, lin(90, '#0d1836', '#33507d')); const roll = dice(9), clear = s > 3;
    for (let i = 0; i < 26; i++) { const sx = x + roll(6, 294) * s, sy = y + roll(6, 120) * s, r = roll(0.8, 2.2) * (clear ? 1.6 : s); if (!clear || quiet(sx, sy)) p.dot(sx, sy, r, '#ffffff'); }
    p.draw(`M${x} ${y + 200 * s}V${y + 160 * s}C${x + 100 * s} ${y + 144 * s} ${x + 200 * s} ${y + 168 * s} ${x + 300 * s} ${y + 150 * s}V${y + 200 * s}Z`, '#0b1226'); p.draw(`M${x + 88 * s} ${y + 164 * s}L${x + 150 * s} ${y + 92 * s}L${x + 212 * s} ${y + 164 * s}Z`, '#f3b562'); p.draw(`M${x + 134 * s} ${y + 164 * s}L${x + 150 * s} ${y + 92 * s}L${x + 166 * s} ${y + 164 * s}Z`, '#7a4a1c');
  },
];

/** A print with a white edge. The same key on the next slide lets morph carry it there and make it larger. */
const print = (p: Page, n: number, x: number, y: number, s: number, turn = 0): GroupElement =>
  p.group(q => { const e = 9 * Math.sqrt(s); q.rect(x - e, y - e, 300 * s + 2 * e, 200 * s + 2 * e, '#fbfaf6'); VIEWS[n](q, x, y, s); }, `print${n}`, { rotation: turn, shadow: { dx: 0, dy: 6, blur: 18, spread: -4, color: '#0a1020a0' } });

function cover(): Page {
  const p = new Page(theme);
  const pile = ([[2, 660, 300, 1.35, -9], [4, 830, 96, 1.2, 7], [0, 742, 212, 1.5, -2]] as const).map(([n, x, y, s, r]) => print(p, n, x, y, s, r));
  p.text(t('The long way\nround', 'อ้อมหน่อย\nแต่สวย'), 72, 132, 600, { font: '@heading', weight: 700, size: 112, lh: 1.2 });
  p.text(t('Photo album, October', 'อัลบั้มภาพ เดือนตุลาคม'), 78, 470, 500, { size: 34, color: '@accent1' });
  pile.forEach((el, i) => p.enter(el, 'zoomIn', { at: 200 + i * 320, ms: 650, options: { from: 1.7 }, ease: 'cubicOut' }));
  return p;
}

function sheet(): Page {
  const p = new Page(theme), names = [t('Koh Mak', 'เกาะหมาก'), t('Night market', 'ตลาดกลางคืน'), t('Fog at six', 'หมอกหกโมง'), t('Train 85', 'รถไฟขบวน 85'), t('Breakfast', 'มื้อเช้า'), t('The last night', 'คืนสุดท้าย')];
  names.forEach((name, i) => { const x = 78 + (i % 3) * 392, y = 62 + Math.floor(i / 3) * 316; print(p, i, x, y, 1.12); p.text(name, x, y + 238, 336, { size: 27, align: 'center' }); });
  return p;
}

function large(n: number, title: string, text: string, side: 'left' | 'right'): Page {
  const p = new Page(theme), s = 2.72, px = side === 'left' ? 48 : 1280 - 48 - 300 * s, tx = side === 'left' ? 918 : 52;
  print(p, n, px, 88, s);
  const a = p.text(title, tx, 190, 316, { font: '@heading', weight: 700, size: 64, lh: 1.24 }), b = p.text(text, tx, a.y + a.h + 18, 312, { size: 28, lh: 1.6, color: '@text2' });
  p.enter(a, 'fade', { ms: 700 }); p.enter(b, 'fade', { delay: 350, ms: 700 });
  return p;
}

function closing(): Page {
  const p = new Page(theme);
  VIEWS[5](p, 0, -70, 4.27);
  const roll = dice(31);
  for (let i = 0; i < 26; i++) { const sx = roll(40, 1240), sy = roll(24, 420); if (!quiet(sx, sy) || Math.abs(sx - 640) < (sy - 200) * 1.1) continue; const star = p.dot(sx, sy, roll(3, 5), '#ffffff'); p.keys(star, { opacity: [[0, 1], [0.5, 0.15, 'sineInOut'], [1, 1, 'sineInOut']], scale: [[0, 1], [0.5, 0.6], [1, 1]] }, { ms: roll(1800, 3600), at: roll(0, 1500), repeat: LOOP }); }
  const line = p.text(t('Same time next year?', 'ปีหน้าไปอีกไหม'), 72, 92, 1136, { font: '@heading', weight: 700, size: 104, align: 'center' });
  p.enter(line, 'blurIn', { ms: 1400, at: 400 });
  return p;
}

export function album(): Deck {
  const zoom = MORPH(1100);
  return deckOf(t('The long way round', 'อ้อมหน่อยแต่สวย'), theme, [
    cover().slide({ notes: t('Replace the drawings: put a photo over each print, or drop one on the slide.', 'ใส่รูปจริงทับภาพวาดได้เลย หรือลากรูปมาวางบนสไลด์') }),
    sheet().slide({ transition: zoom }),
    large(0, t('Koh Mak', 'เกาะหมาก'), t('One road, two bicycles, no signal until dinner.', 'ถนนเส้นเดียว จักรยานสองคัน ไม่มีสัญญาณจนถึงมื้อเย็น'), 'left').slide({ transition: zoom }),
    large(1, t('Night market', 'ตลาดกลางคืน'), t('We came for one skewer and left with eleven.', 'ตั้งใจมากินไม้เดียว กลับออกมาสิบเอ็ดไม้'), 'right').slide({ transition: zoom }),
    large(2, t('Fog at six', 'หมอกหกโมง'), t('Nobody spoke for ten minutes. A record.', 'ไม่มีใครพูดอะไรเลยสิบนาที เป็นสถิติใหม่'), 'left').slide({ transition: zoom }),
    closing().slide({ transition: { type: 'fade', duration: 1400, easing: 'sineInOut' } }),
  ]);
}
