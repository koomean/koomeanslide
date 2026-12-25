import type { Deck, GroupElement } from '../../model/types';
import { deckOf, dice, ink, LOOP, makeTheme, Page, t } from './kit';

const theme = makeTheme('Party', {
  colors: ['#ffd9e8', '#25205c', '#ffffff', '#6a5f95', '#ff4b33', '#2b4bff', '#ffc928', '#ff7eb6', '#19b58a', '#8a4fff'], heading: 'Mitr', body: 'Itim',
});
const BRIGHT = ['@accent1', '@accent2', '@accent3', '@accent5', '@accent6'];

function balloon(p: Page, cx: number, cy: number, k: number, color: string): GroupElement {
  return p.group(q => {
    q.draw(`M${cx} ${cy + 78 * k}C${cx - 26 * k} ${cy + 130 * k} ${cx + 26 * k} ${cy + 190 * k} ${cx} ${cy + 250 * k}`, undefined, { stroke: ink('@text', 2.5) });
    q.draw(`M${cx - 9 * k} ${cy + 86 * k}L${cx} ${cy + 66 * k}L${cx + 9 * k} ${cy + 86 * k}Z`, color);
    q.draw(`M${cx} ${cy + 74 * k}C${cx - 40 * k} ${cy + 56 * k} ${cx - 62 * k} ${cy + 12 * k} ${cx - 62 * k} ${cy - 20 * k}C${cx - 62 * k} ${cy - 58 * k} ${cx - 34 * k} ${cy - 80 * k} ${cx} ${cy - 80 * k}S${cx + 62 * k} ${cy - 58 * k} ${cx + 62 * k} ${cy - 20 * k}C${cx + 62 * k} ${cy + 12 * k} ${cx + 40 * k} ${cy + 56 * k} ${cx} ${cy + 74 * k}Z`, color);
    q.draw(`M${cx - 38 * k} ${cy - 18 * k}C${cx - 38 * k} ${cy - 40 * k} ${cx - 26 * k} ${cy - 54 * k} ${cx - 10 * k} ${cy - 58 * k}`, undefined, { stroke: ink('#ffffffb0', 8 * k) });
  });
}

/** Falling paper, thrown from above and turning as it drops. Loops for as long as the slide is open. */
function confetti(p: Page, count: number, seed: number): void {
  const roll = dice(seed);
  for (let i = 0; i < count; i++) {
    const x = roll(20, 1260), w = roll(10, 20), piece = i % 3 ? p.rect(x, -40, w, w * 0.5, BRIGHT[i % 5]) : p.dot(x, -34, w * 0.42, BRIGHT[i % 5]);
    const drift = roll(-90, 90), ms = roll(4200, 7600);
    p.keys(piece, { y: [[0, 0], [1, 820]], x: [[0, 0], [0.3, drift, 'sineInOut'], [0.65, -drift * 0.7, 'sineInOut'], [1, drift * 0.4, 'sineInOut']], rotate: [[0, roll(0, 180)], [1, roll(500, 1100)]] }, { ms, at: roll(0, 5200), repeat: LOOP });
  }
}

function cake(p: Page, cx: number, base: number): void {
  const layer = (w: number, y: number, h: number, body: string, cream: string) => {
    p.round(cx - w / 2, y, w, h, 18, body);
    const n = Math.round(w / 52), step = w / n;
    let d = `M${cx - w / 2} ${y + 14}C${cx - w / 2} ${y} ${cx - w / 2 + 8} ${y} ${cx - w / 2 + 18} ${y}H${cx + w / 2 - 18}C${cx + w / 2 - 8} ${y} ${cx + w / 2} ${y} ${cx + w / 2} ${y + 14}`;
    for (let i = n; i > 0; i--) { const x = cx - w / 2 + i * step, drop = 26 + ((i * 17) % 5) * 9; d += `V${y + 22}C${x} ${y + 22 + drop} ${x - step} ${y + 22 + drop} ${x - step} ${y + 22}`; }
    p.draw(`${d}Z`, cream);
  };
  p.dot(cx, base + 6, 330, '#25205c22', {}, undefined, 18);
  layer(520, base - 150, 150, '@accent1', '#ffffff'); layer(380, base - 272, 124, '@accent2', '@accent4'); layer(240, base - 376, 106, '@accent3', '#ffffff');
  [-72, -24, 24, 72].forEach((dx, i) => {
    p.round(cx + dx - 7, base - 440, 14, 66, 5, BRIGHT[(i + 3) % 5]);
    const x = cx + dx, y = base - 446;
    const glow = p.dot(x, y - 14, 34, { type: 'radial', cx: 0.5, cy: 0.5, r: 0.5, stops: [{ at: 0, color: '#ffc928aa' }, { at: 1, color: '#ffc92800' }] });
    const flame = p.draw(`M${x} ${y}C${x - 16} ${y - 4} ${x - 13} ${y - 24} ${x} ${y - 42}C${x + 13} ${y - 24} ${x + 16} ${y - 4} ${x} ${y}Z`, '@accent1');
    const core = p.draw(`M${x} ${y}C${x - 8} ${y - 2} ${x - 7} ${y - 13} ${x} ${y - 24}C${x + 7} ${y - 13} ${x + 8} ${y - 2} ${x} ${y}Z`, '@accent3');
    for (const el of [flame, core]) p.keys(el, { scaleY: [[0, 1], [0.2, 1.14], [0.45, 0.92], [0.7, 1.1], [1, 1]], skewX: [[0, 0], [0.3, 7], [0.6, -6], [1, 0]] }, { ms: 900 + i * 130, repeat: LOOP, origin: { x: 0.5, y: 1 } });
    p.keys(glow, { opacity: [[0, 0.7], [0.5, 1], [1, 0.7]], scale: [[0, 0.95], [0.5, 1.1], [1, 0.95]] }, { ms: 1100 + i * 90, repeat: LOOP });
  });
}

function cover(): Page {
  const p = new Page(theme);
  const list = [balloon(p, 128, 250, 1.15, '@accent2'), balloon(p, 262, 420, 0.9, '@accent3'), balloon(p, 1156, 232, 1.2, '@accent1'), balloon(p, 1032, 428, 0.86, '@accent5'), balloon(p, 1236, 470, 0.8, '@accent6')];
  p.text(t('Happy birthday', 'สุขสันต์วันเกิด'), 240, 56, 800, { font: '@heading', size: 104, weight: 700, color: '@accent1', align: 'center', curve: { type: 'arc', amount: 26 } });
  cake(p, 640, 690);
  list.forEach((b, i) => {
    p.enter(b, 'flyIn', { options: { direction: 'down' }, ms: 1500 + i * 200, at: i * 180, ease: 'cubicOut' });
    p.stress(b, 'float', { ms: 3400 + i * 350, delay: 1500 + i * 200, options: { distance: 14 } });
  });
  return p;
}

function wishes(): Page {
  const p = new Page(theme);
  p.text(t('Open your presents, Beam', 'แกะของขวัญเลย บีม'), 72, 46, 1136, { font: '@heading', size: 62, weight: 700, align: 'center' });
  p.text(t('Click a box. The order is up to you.', 'คลิกที่กล่อง จะเปิดกล่องไหนก่อนก็ได้'), 72, 132, 1136, { size: 30, align: 'center', color: '@text2' });
  const gifts = [
    { color: '@accent2', bow: '@accent4', from: t('From Mom', 'จากแม่'), text: t('You make this house loud in the best way.', 'บ้านเราสนุกเพราะมีลูก') },
    { color: '@accent1', bow: '@accent3', from: t('From the class', 'จากเพื่อนในห้อง'), text: t('Thanks for lending us your notes, again.', 'ขอบคุณที่ให้ยืมสมุดจดตลอด') },
    { color: '@accent5', bow: '#ffffff', from: t('From Grandpa', 'จากคุณตา'), text: t('One year older, still faster than me.', 'โตขึ้นอีกปี วิ่งแซงตาแล้ว') },
  ];
  const opening = gifts.map(({ color, bow, from, text }, i) => {
    const x = 96 + i * 378, w = 332, y = 392;
    const card = p.group(q => { q.round(x + 10, 214, w - 20, 214, 20, '#ffffff', { rotation: (i - 1) * 3 }); q.text(text, x + 38, 238, w - 76, { size: 31, align: 'center', lh: 1.32 }); q.text(from, x + 38, 372, w - 76, { size: 22, align: 'center', color: '@text2' }); });
    p.group(q => { q.round(x + 12, y + 56, w - 24, 214, 10, color); q.rect(x + w / 2 - 22, y + 56, 44, 214, bow); });
    const lid = p.group(q => {
      q.round(x, y, w, 66, 10, color); q.rect(x, y + 58, w, 8, '#25205c26'); q.rect(x + w / 2 - 22, y, 44, 66, bow);
      q.draw(`M${x + w / 2} ${y + 4}C${x + w / 2 - 30} ${y - 70} ${x + w / 2 - 110} ${y - 60} ${x + w / 2 - 82} ${y - 14}C${x + w / 2 - 66} ${y + 6} ${x + w / 2 - 20} ${y + 6} ${x + w / 2} ${y + 4}C${x + w / 2 + 20} ${y + 6} ${x + w / 2 + 66} ${y + 6} ${x + w / 2 + 82} ${y - 14}C${x + w / 2 + 110} ${y - 60} ${x + w / 2 + 30} ${y - 70} ${x + w / 2} ${y + 4}Z`, bow);
    });
    p.stress(lid, 'shake', { at: 800 + i * 900, ms: 500, options: { amount: 5 } });
    const area = p.button(x, y - 60, w, 330, from);
    // Listed after all the lids have shaken: everything behind a click on an object belongs to that click.
    return () => {
      const opened = p.keys(lid, { y: [[0, 0], [0.4, -250, 'cubicOut'], [1, 520, 'cubicIn']], x: [[0, 0], [1, 260]], rotate: [[0, 0], [1, 260]] }, { on: area, ms: 1300 });
      p.enter(card, 'floatIn', { on: opened, delay: 200, ms: 800, options: { direction: 'down', distance: 190 }, ease: { type: 'spring', bounce: 0.4 } });
    };
  });
  opening.forEach(add => add());
  return p;
}

function photos(): Page {
  const p = new Page(theme);
  const frames = [[84, 176, 360, 420, -5, '@accent2'], [420, 92, 440, 340, 3, '@accent3'], [836, 188, 360, 410, 6, '@accent1'], [452, 418, 396, 262, -3, '@accent5']] as const;
  const captions = [t('Age 3', 'สามขวบ'), t('First goal', 'ประตูแรก'), t('Last year', 'ปีที่แล้ว'), t('The whole gang', 'แก๊งเรา')];
  frames.forEach(([x, y, w, h, turn, color], i) => {
    const print = p.group(q => {
      q.rect(x, y, w, h, '#ffffff'); q.rect(x + 16, y + 16, w - 32, h - 76, color);
      q.dot(x + w / 2, y + (h - 76) * 0.42, 38, '#ffffff55'); q.draw(`M${x + w / 2 - 82} ${y + h - 60}C${x + w / 2 - 82} ${y + (h - 76) * 0.62} ${x + w / 2 + 82} ${y + (h - 76) * 0.62} ${x + w / 2 + 82} ${y + h - 60}Z`, '#ffffff55');
      q.text(captions[i], x + 16, y + h - 54, w - 32, { size: 30, align: 'center' });
    }, undefined, { rotation: turn, shadow: { dx: 0, dy: 8, blur: 22, spread: -4, color: '#25205c44' } });
    p.enter(print, 'zoomIn', { at: 250 + i * 260, ms: 600, options: { from: 1.5 } });
  });
  p.text(t('Put your own photos here', 'ใส่รูปของคุณแทนได้เลย'), 72, 34, 420, { size: 26, color: '@text2' });
  return p;
}

function party(): Page {
  const p = new Page(theme);
  confetti(p, 34, 5);
  p.text(t('Party at our place', 'เจอกันที่บ้าน'), 72, 82, 1136, { font: '@heading', size: 104, weight: 700, align: 'center', color: '@accent2', lh: 1.1 });
  const facts = [[t('Saturday', 'วันเสาร์'), t('14 June, from 5 p.m.', '14 มิ.ย. ตั้งแต่ 17.00 น.')], [t('Hot pot', 'หมูกระทะ'), t('Bring something to drink', 'เอาเครื่องดื่มมาคนละอย่าง')], [t('Dress code', 'ธีมชุด'), t('One color, head to toe', 'สีเดียวทั้งตัว')]];
  facts.forEach(([big, small], i) => {
    const x = 90 + i * 376, card = p.group(q => { q.round(x, 286, 348, 214, 28, ['@accent1', '@accent3', '@accent5'][i]); q.text(big, x + 20, 324, 308, { font: '@heading', size: 48, weight: 600, align: 'center', color: i === 1 ? '@text' : '#ffffff' }); q.text(small, x + 24, 404, 300, { size: 28, align: 'center', color: i === 1 ? '@text' : '#ffffff', lh: 1.3 }); });
    p.enter(card, 'bounceIn', { at: 300 + i * 180 });
  });
  p.text(t('Tell Mom if you are coming, so there is enough pork.', 'ใครมาบอกแม่ก่อนนะ จะได้ซื้อหมูพอ'), 72, 572, 1136, { size: 34, align: 'center' });
  return p;
}

export function birthday(): Deck {
  return deckOf(t('Happy birthday, Beam', 'สุขสันต์วันเกิด บีม'), theme, [
    cover().slide({ notes: t('Leave this on while people arrive. The candles keep burning.', 'เปิดค้างไว้ตอนรอคนมา เทียนจะติดไปเรื่อย ๆ') }),
    wishes().slide({ transition: { type: 'iris', duration: 800, direction: 'out' }, notes: t('Click the boxes in any order. Click beside them to go on.', 'คลิกกล่องไหนก่อนก็ได้ คลิกที่ว่างเพื่อไปต่อ') }),
    photos().slide({ transition: { type: 'push', duration: 700, direction: 'up' } }),
    party().slide({ transition: { type: 'cover', duration: 800, direction: 'down' } }),
  ]);
}
