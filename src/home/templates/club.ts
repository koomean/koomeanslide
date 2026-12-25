import type { Deck, SlideElement } from '../../model/types';
import { deckOf, ink, LOOP, makeTheme, Page, t } from './kit';

const theme = makeTheme('Workshop', {
  colors: ['#e8eaed', '#20242b', '#ffffff', '#5d6570', '#ff5a1f', '#20242b', '#2f8fdd', '#b4bac3', '#2fa36b', '#f5b700'], heading: 'Chakra Petch', body: 'Chakra Petch',
});
const card = (p: Page, x: number, y: number, w: number, h: number, fill = '@bg2') => p.shape('snipRect', x, y, w, h, fill, {}, { s: 22 / Math.min(w, h) });

/** A jointed arm that keeps picking parts off the belt. Groups inside groups, so each joint carries what hangs on it. */
function robot(p: Page): void {
  const baseX = 1010, baseY = 566;
  p.rect(530, 618, 750, 26, '@text'); for (let i = 0; i < 10; i++) p.dot(562 + i * 76, 631, 8, '@accent4');
  for (let i = 0; i < 4; i++) { const part = p.shape('gear', 560 + i * 200, 562, 56, 56, i % 2 ? '@accent3' : '@accent4', {}, { teeth: 8 }); p.keys(part, { x: [[0, 0], [0.35, 0], [0.65, 200, 'cubicInOut'], [1, 200]] }, { ms: 3600, repeat: LOOP }); }
  const hand = (q: Page) => { q.round(baseX - 262, 296, 62, 40, 8, '@text'); q.draw(`M${baseX - 256} 332v34l12 12M${baseX - 206} 332v34l-12 12`, undefined, { stroke: ink('@text', 11) }); };
  const arm = p.group(q => {
    q.draw(`M${baseX - 26} ${baseY - 12}L${baseX - 18} 262H${baseX + 34}L${baseX + 36} ${baseY - 12}Z`, '@accent1');
    const fore = q.group(r => { r.draw(`M${baseX + 20} 224L${baseX - 236} 268V304L${baseX + 24} 292Z`, '@accent1'); hand(r); r.dot(baseX + 8, 258, 42, '@text'); r.dot(baseX + 8, 258, 16, '@accent1'); });
    q.keys(fore, { rotate: [[0, 0], [0.2, -20, 'cubicInOut'], [0.35, -20], [0.6, 14, 'cubicInOut'], [0.8, 10], [1, 0, 'cubicInOut']] }, { ms: 3600, repeat: LOOP, origin: { x: 0.9, y: 0.34 } });
  });
  p.draw(`M${baseX - 92} 618C${baseX - 92} ${baseY - 20} ${baseX - 52} ${baseY - 44} ${baseX + 6} ${baseY - 44}S${baseX + 104} ${baseY - 20} ${baseX + 104} 618Z`, '@text');
  p.dot(baseX + 6, baseY, 18, '@accent1');
  p.keys(arm, { rotate: [[0, 0], [0.2, -9, 'cubicInOut'], [0.35, -9], [0.6, 11, 'cubicInOut'], [0.8, 11], [1, 0, 'cubicInOut']] }, { ms: 3600, repeat: LOOP, origin: { x: 0.86, y: 0.98 } });
}

function cover(): Page {
  const p = new Page(theme);
  robot(p);
  const a = p.text(t('Robot club', 'ชมรมหุ่นยนต์'), 64, 64, 900, { size: 116, weight: 700, lh: 1.1 }), b = p.text(t('Meeting 4', 'ประชุมครั้งที่ 4'), 68, 206, 600, { size: 50, color: '@accent1', weight: 600 });
  p.text(t('Wednesday 12 November\nRoom 324, 15:40', 'พุธที่ 12 พฤศจิกายน\nห้อง 324 เวลา 15.40 น.'), 68, 560, 420, { size: 28, lh: 1.5 });
  p.enter(a, 'wipe', { ms: 700, options: { direction: 'left' } }); p.enter(b, 'wipe', { delay: 200, options: { direction: 'left' } });
  return p;
}

function agenda(): Page {
  const p = new Page(theme);
  p.text(t('40 minutes, four things', '40 นาที สี่เรื่อง'), 64, 46, 1100, { size: 62, weight: 700 });
  // Widths are minutes, so the plan shows at a glance where the time goes.
  const items: [number, string, string][] = [[5, t('Check-in', 'เช็กชื่อ'), t('Who is here, who is late', 'ใครมา ใครมาช้า')], [15, t('Test drive', 'ทดสอบวิ่ง'), t('Line follower on the new track', 'หุ่นเดินตามเส้นบนสนามใหม่')], [12, t('Budget', 'งบประมาณ'), t('Vote on the motor order', 'โหวตสั่งซื้อมอเตอร์')], [8, t('Jobs', 'แบ่งงาน'), t('One job each before Friday', 'คนละหนึ่งงานก่อนวันศุกร์')]];
  let x = 64;
  items.forEach(([min, name, what], i) => {
    const w = (1152 - 36) * (min / 40), on = i === 1, block = card(p, x, 186, w, 300, on ? '@accent1' : i === 0 ? '@accent4' : '@accent2'), light = i === 0 ? '@text' : '#ffffff';
    const time = p.text(String(min), x + 20, 204, w - 30, { size: 84, weight: 700, color: on ? '@text' : light, lh: 1.2 }), unit = p.text(t('min', 'นาที'), x + 22, 312, w - 30, { size: 24, color: on ? '@text' : light });
    const label = p.text(name, x, 512, Math.max(w, 210), { size: 32, weight: 600 }), text = p.text(what, x, 560, i ? w - 12 : 132, { size: 23, color: '@text2', lh: 1.42 });
    p.enter(block, 'wipe', { at: i * 330, ms: 350 + min * 25, options: { direction: 'left' } }); [time, unit, label, text].forEach((el, k) => p.enter(el, 'fade', { at: i * 330 + 220 + k * 70, ms: 350 }));
    x += w + 12;
  });
  return p;
}

function board(): Page {
  const p = new Page(theme);
  p.text(t('Where we are', 'งานถึงไหนแล้ว'), 64, 46, 1100, { size: 62, weight: 700 });
  const columns: [string, string, string[]][] = [
    [t('To do', 'ยังไม่เริ่ม'), '@accent4', [t('Paint the shell', 'พ่นสีตัวถัง'), t('Spare battery', 'แบตเตอรี่สำรอง')]], [t('Doing', 'กำลังทำ'), '@accent1', [t('Gripper version 2', 'มือจับรุ่น 2'), t('Contest form', 'ใบสมัครแข่ง'), t('Tune the PID', 'ปรับค่า PID')]],
    [t('Done', 'เสร็จแล้ว'), '@accent5', [t('Chassis', 'โครงหุ่น'), t('Line sensors', 'เซนเซอร์จับเส้น'), t('Practice track', 'สนามซ้อม')]],
  ];
  let tuned: SlideElement | undefined;
  columns.forEach(([name, color, jobs], c) => {
    const x = 64 + c * 392;
    p.rect(x, 170, 360, 8, color); p.text(name, x, 192, 260, { size: 32, weight: 600 });
    jobs.forEach((job, i) => {
      const item = p.group(q => { card(q, x, 262 + i * 104, 360, 88); q.text(job, x + 24, 262 + i * 104, 320, { size: 27, h: 88, v: 'middle' }); });
      p.enter(item, 'floatIn', { delay: 70, options: { direction: 'down', distance: 30 }, ms: 450 });
      if (c === 1 && i === 2) tuned = item;
    });
  });
  // The robot was tuned this week: on a click the card travels to done.
  p.move(tuned!, 'M0 0C60 -90 300 -60 392 104', { on: 'click', ms: 1100, ease: 'cubicInOut' });
  p.text(t('Click to move “Tune the PID” to done.', 'คลิกเพื่อย้าย “ปรับค่า PID” ไปที่เสร็จแล้ว'), 64, 646, 700, { size: 22, color: '@text2' });
  return p;
}

function budget(): Page {
  const p = new Page(theme);
  p.text(t('5,000 baht, three ways to spend it', 'เงิน 5,000 บาท ใช้ได้สามทาง'), 64, 46, 1150, { size: 58, weight: 700 });
  const plans: [string, [string, number, string][], string][] = [
    [t('Plan A', 'แผน A'), [[t('Motors', 'มอเตอร์'), 2800, '@accent1'], [t('Battery', 'แบตเตอรี่'), 1200, '@accent2'], [t('Travel', 'ค่าเดินทาง'), 1000, '@accent4']], t('Fast robot, nothing left for repairs', 'หุ่นเร็ว แต่ไม่เหลือเงินซ่อม')],
    [t('Plan B', 'แผน B'), [[t('Motors', 'มอเตอร์'), 1900, '@accent1'], [t('Battery', 'แบตเตอรี่'), 1200, '@accent2'], [t('Travel', 'ค่าเดินทาง'), 1000, '@accent4'], [t('Spares', 'อะไหล่'), 900, '@accent3']], t('Slower, but we can fix it on site', 'ช้ากว่า แต่ซ่อมหน้างานได้')],
    [t('Plan C', 'แผน C'), [[t('Sensors', 'เซนเซอร์'), 2300, '@accent5'], [t('Battery', 'แบตเตอรี่'), 1200, '@accent2'], [t('Travel', 'ค่าเดินทาง'), 1000, '@accent4'], [t('Spares', 'อะไหล่'), 500, '@accent3']], t('Best on curves, old motors stay', 'เข้าโค้งดีสุด ใช้มอเตอร์เดิม')],
  ];
  plans.forEach(([name, parts, why], i) => {
    const y = 178 + i * 160;
    p.text(name, 64, y + 14, 150, { size: 36, weight: 700 });
    let x = 220;
    parts.forEach(([what, cost, color], j) => {
      const w = cost * 0.198, bar = p.rect(x, y, w - 4, 78, color), label = p.text(`${what}\n${cost.toLocaleString('en')}`, x + 14, y, w - 20, { size: 21, weight: 600, h: 78, v: 'middle', lh: 1.25, color: color === '@accent4' ? '@text' : '#ffffff' });
      p.enter(bar, 'wipe', { on: j ? 'with' : 'click', delay: j ? 120 : 0, ms: 420, options: { direction: 'left' } }); p.enter(label, 'fade', { delay: 150, ms: 250 });
      x += w;
    });
    p.enter(p.text(why, 220, y + 88, 980, { size: 25, color: '@text2' }), 'fade', { delay: 80 });
  });
  p.text(t('Raise your hand for A, B or C', 'ยกมือโหวต A, B หรือ C'), 64, 654, 800, { size: 27, weight: 600, color: '@accent1' });
  return p;
}

function jobs(): Page {
  const p = new Page(theme);
  p.rect(0, 0, 1280, 720, '@text');
  p.text(t('Before Friday', 'ก่อนวันศุกร์'), 64, 46, 1100, { size: 78, weight: 700, color: '#ffffff' });
  const list = [['Boss', t('Order the motors', 'สั่งมอเตอร์')], ['Mint', t('Film the test run', 'ถ่ายวิดีโอตอนทดสอบ')], ['Tong', t('Print gripper parts', 'พิมพ์ชิ้นส่วนมือจับ')], ['Fern', t('Send the contest form', 'ส่งใบสมัครแข่ง')]];
  list.forEach(([who, what], i) => {
    const x = 64 + (i % 2) * 584, y = 200 + Math.floor(i / 2) * 196;
    const box = p.group(q => { card(q, x, y, 560, 168, '#2d333c'); q.rect(x + 26, y + 30, 34, 34, undefined, { stroke: ink('@accent1', 5, { join: 'miter' }) }); q.text(who, x + 86, y + 22, 440, { size: 34, weight: 700, color: '#ffffff' }); q.text(what, x + 86, y + 78, 440, { size: 29, color: '@accent4', lh: 1.35 }); });
    p.enter(box, 'flipIn', { delay: i * 120, options: { direction: 'down' } });
  });
  p.text(t('Next meeting: Wednesday, same room', 'ประชุมครั้งหน้า: วันพุธ ห้องเดิม'), 64, 634, 1000, { size: 28, color: '#ffffff' });
  return p;
}

export function club(): Deck {
  return deckOf(t('Robot club, meeting 4', 'ชมรมหุ่นยนต์ ประชุมครั้งที่ 4'), theme, [
    cover().slide({ notes: t('Keep this up until everyone has a seat.', 'เปิดค้างไว้จนทุกคนนั่งครบ') }),
    agenda().slide({ transition: { type: 'wipe', duration: 500, direction: 'left' } }),
    board().slide({ transition: { type: 'wipe', duration: 500, direction: 'left' }, notes: t('One click moves the finished card. Ask the group if anything else is done.', 'คลิกหนึ่งครั้งการ์ดที่เสร็จจะย้าย ถามว่ามีงานอื่นเสร็จอีกไหม') }),
    budget().slide({ transition: { type: 'wipe', duration: 500, direction: 'left' }, notes: t('Show one plan at a time. Vote at the end, not in between.', 'เปิดทีละแผน โหวตตอนจบ ไม่ใช่ระหว่างทาง') }),
    jobs().slide({ transition: { type: 'split', duration: 600, direction: 'out' } }),
  ]);
}
