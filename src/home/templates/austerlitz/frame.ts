import type { Slide } from '../../../model/types';
import { dice, ink, lin, LOOP, Page, rad, t, through } from '../kit';
import { getLang } from '../../../ui/i18n';
import { ALLIED, FRENCH, theme } from './map';

/** A column of soldiers on a ridge, all in one outline. */
function column(n: number): string {
  const roll = dice(21);
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = i * 17 + roll(-2, 2), y = Math.sin(i * 0.16) * 3 + roll(-1, 1);
    d += `M${x - 3} ${y - 21}h6v-7h-6ZM${x - 4.5} ${y - 19}h9l1 13l-3 1l1 12h-3l-1.5 -10l-2.5 10h-3l1 -12Z`; // cap, body
    d += `M${x + 3.4} ${y - 8}l2.2 -.4l3.6 -31l-1.2 -.2Z`; // musket
  }
  return d;
}

export function cover(): Slide {
  const p = new Page(theme);
  const sun = p.dot(884, 330, 300, rad(0.5, 0.5, 0.5, [0, '#fff6d8ff'], [0.22, '#ffe7a8d8'], [0.6, '#ffe0a040'], [1, '#ffe0a000'])), disc = p.dot(884, 330, 62, '#fffbe9');
  p.draw(`${through([[-20, 430], [160, 396], [340, 420], [560, 372], [760, 398], [980, 356], [1300, 404]])}V730H-20Z`, '#a9bccb');
  p.draw(`${through([[-20, 506], [200, 470], [420, 498], [700, 446], [900, 440], [1120, 474], [1300, 452]])}V730H-20Z`, '#7f97ab');
  const men = p.draw(column(56), '#33475b'); men.x = 220; men.y = 520;
  p.draw(`${through([[-20, 566], [220, 556], [520, 566], [860, 556], [1300, 566]])}V730H-20Z`, '#33475b');
  p.keys(men, { x: [[0, 0], [1, 170]] }, { ms: 60000, repeat: LOOP });
  const banks = [[180, 520, 420, 90, 60], [640, 470, 460, 84, -70], [1080, 520, 420, 92, 64], [420, 640, 560, 100, -50], [980, 654, 520, 96, 56]] as const;
  banks.forEach(([x, y, rx, ry, drift], i) => {
    const bank = p.dot(x, y, rx, rad(0.5, 0.5, 0.5, [0, '#f4f7f7e0'], [0.5, '#eef3f58c'], [1, '#e9f0f200']), {}, undefined, ry);
    p.keys(bank, { x: [[0, 0], [0.5, drift, 'sineInOut'], [1, 0, 'sineInOut']] }, { ms: 15000 + i * 2200, repeat: LOOP });
  });
  const title = p.text(t('Austerlitz', 'เอาสเทอร์ลิทซ์'), 64, 52, 900, { font: '@heading', size: getLang() === 'th' ? 116 : 156, weight: 700, lh: 1.14, letterSpacing: getLang() === 'th' ? 0 : -0.02 });
  const date = p.text(t('2 December 1805', '2 ธันวาคม พ.ศ. 2348'), 72, title.y + title.h + 2, 640, { font: '@heading', size: 38, weight: 400, italic: true });
  p.text(t('An animated map of the battle. Click to move through the day.', 'แผนที่เคลื่อนไหวของสมรภูมิ คลิกเพื่อเดินเวลาไปข้างหน้า'), 72, 646, 900, { size: 24, color: '#ffffff' });
  p.enter(sun, 'fade', { ms: 3200 }); p.enter(disc, 'floatIn', { ms: 3200, ease: 'cubicOut', options: { direction: 'down', distance: 90 } });
  p.enter(title, 'fade', { delay: 200, ms: 1400 }); p.enter(date, 'fade', { delay: 900, ms: 1000 });
  return p.slide({
    back: lin(90, '#a9bfd0', '#d3dde0', [0.62, '#f3e6c8'], [1, '#f3e6c8']),
    notes: t('A story you can tell in five minutes. Each click plays one part of the day, and you can go back to see a move again.', 'เรื่องนี้เล่าจบได้ในห้านาที หนึ่งคลิกคือหนึ่งช่วงของวัน ถ้าอยากดูการเคลื่อนทัพซ้ำก็ย้อนกลับได้'),
  });
}

/** One mark for a thousand men, the same mark as on the map. */
export function losses(): Slide {
  const p = new Page(theme);
  p.text(t('What the day cost', 'ราคาของวันเดียว'), 64, 44, 1100, { font: '@heading', size: 68, weight: 700 });
  p.text(t('One mark is 1,000 soldiers.', 'หนึ่งช่องคือทหาร 1,000 นาย'), 66, 142, 700, { size: 24, color: '@text2' });
  const rows = [
    { y: 214, n: 73, lost: 9, side: FRENCH, name: t('French', 'ฝรั่งเศส'), text: t('about 9,000 killed, wounded or captured', 'เสียชีวิต บาดเจ็บ หรือถูกจับ ราว 9,000 นาย') }, { y: 392, n: 85, lost: 27, side: ALLIED, name: t('Allies', 'สัมพันธมิตร'), text: t('about 27,000, and most of their guns', 'ราว 27,000 นาย กับปืนใหญ่ส่วนมาก') },
  ];
  rows.forEach(({ y, n, lost, side, name, text }) => {
    const cols = 43, at = (i: number) => [66 + (i % cols) * 26.8, y + 50 + Math.floor(i / cols) * 34] as const, mark = (i: number) => { const [x, top] = at(i); return `M${x} ${top}h14v24h-14Z`; };
    p.text(name, 64, y, 400, { size: 30, weight: 700, color: side });
    p.draw(Array.from({ length: n - lost }, (_, i) => mark(i)).join(''), side);
    const gone = Array.from({ length: lost }, (_, i) => p.draw(mark(n - lost + i), side));
    const ghosts = p.draw(Array.from({ length: lost }, (_, i) => mark(n - lost + i)).join(''), undefined, { stroke: ink(side, 1.8, { join: 'miter' }), opacity: 0.75 });
    const words = p.text(text, 470, y + 2, 742, { size: 25, align: 'right' });
    let first = p.enter(ghosts, 'fade', { on: 'click', ms: 300 });
    gone.forEach((el, i) => { const go = p.leave(el, 'sink', { on: first, delay: 120 + i * 90, ms: 700 }); if (!i) first = go; });
    p.enter(words, 'fade', { delay: 200 });
  });
  const after = [[t('26 December 1805', '26 ธันวาคม 1805'), t('Austria signs peace at Pressburg.', 'ออสเตรียลงนามสงบศึกที่เพรสบูร์ก')], [t('6 August 1806', '6 สิงหาคม 1806'), t('The Holy Roman Empire ends after eight centuries.', 'จักรวรรดิโรมันอันศักดิ์สิทธิ์สิ้นสุดลงหลังแปดร้อยปี')]];
  after.forEach(([when, what], i) => {
    const x = 64 + i * 590, a = p.line(x, 582, x + 560, 582, ink('@text', 2)), b = p.text(when, x, 594, 560, { font: '@heading', size: 27, weight: 700 }), c = p.text(what, x, 636, 560, { size: 23, color: '@text2' });
    p.enter(a, 'draw', { on: i ? 'with' : 'click', delay: i * 300, ms: 700 }); p.enter(b, 'fade', { delay: 150 }); p.enter(c, 'fade', { delay: 100 });
  });
  return p.slide({
    transition: { type: 'fade', duration: 1200 },
    notes: t('Figures are rounded and differ from source to source.\n\nEnd with a question: the Allies saw the weak wing with their own eyes. What should have made them suspicious?', 'ตัวเลขเป็นค่าประมาณและต่างกันไปตามแหล่งข้อมูล\n\nจบด้วยคำถาม: สัมพันธมิตรเห็นปีกที่อ่อนแอด้วยตาตัวเอง แล้วอะไรบ้างที่ควรทำให้เอะใจ'),
  });
}
