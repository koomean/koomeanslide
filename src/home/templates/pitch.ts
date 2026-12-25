import type { Deck, GroupElement } from '../../model/types';
import { deckOf, ink, LOOP, makeTheme, MORPH, Page, t } from './kit';

const theme = makeTheme('Lunch', {
  colors: ['#ffcf24', '#17130b', '#ffffff', '#5e5025', '#ff4a1c', '#17130b', '#ffffff', '#1d9a6c', '#ffe58a', '#2f6fed'], heading: 'Prompt', body: 'Prompt',
});
const big = { font: '@heading', weight: 900, lh: 1.12 } as const;

/** Someone waiting: a head and shoulders in one outline each. */
const person = (p: Page, x: number, y: number, k: number, color: string, key?: string): GroupElement =>
  p.group(q => { q.dot(x, y - 74 * k, 24 * k, color); q.draw(`M${x - 38 * k} ${y}V${y - 18 * k}C${x - 38 * k} ${y - 52 * k} ${x + 38 * k} ${y - 52 * k} ${x + 38 * k} ${y - 18 * k}V${y}Z`, color); }, key);

function cover(): Page {
  const p = new Page(theme);
  const title = p.text(t('Skip\nthe line', 'ไม่ต้อง\nต่อแถว'), 64, 44, 900, { ...big, size: 176, letterSpacing: -0.01 }), sub = p.text(t('Order lunch in class, pick it up in one minute', 'สั่งข้าวจากห้องเรียน ลงมารับในหนึ่งนาที'), 72, 452, 900, { size: 34, weight: 600 });
  p.rect(0, 640, 1280, 80, '@text');
  for (let i = 0; i < 14; i++) {
    const one = person(p, 60 + i * 104, 641, 1, i === 3 ? '@accent1' : '@text');
    // Everybody shuffles forward, one after the other, the way a queue does.
    p.keys(one, { x: [[0, 0], [0.12, -14, 'cubicInOut'], [0.5, -14], [0.62, 0, 'cubicInOut'], [1, 0]], y: [[0, 0], [0.06, -8, 'sineOut'], [0.12, 0, 'sineIn'], [0.5, 0], [0.56, -8, 'sineOut'], [0.62, 0, 'sineIn'], [1, 0]] }, { ms: 5200, at: 900 + i * 110, repeat: LOOP });
  }
  p.enter(title, 'rise', { at: 200, ms: 800, split: { by: 'word', stagger: 120, order: 'forward' } }); p.enter(sub, 'fade', { at: 800 });
  return p;
}

function problem(): Page {
  const p = new Page(theme);
  p.rect(0, 0, 1280, 720, '@accent1', {}, 'stage');
  const n = p.text('18', 48, 10, 700, { ...big, size: 430, color: '#ffffff', letterSpacing: -0.04, lh: 1.1 }), unit = p.text(t('minutes in line.\nLunch is 40.', 'นาทีที่ยืนรอ\nพักแค่ 40 นาที'), 692, 176, 540, { ...big, size: 62, weight: 700, color: '@text' });
  p.rect(72, 548, 1136, 52, '#ffffff'); const wait = p.rect(72, 548, 1136 * 0.45, 52, '@text'), eat = p.text(t('Waiting', 'รอ'), 90, 548, 300, { size: 25, weight: 600, color: '#ffffff', h: 52, v: 'middle' });
  p.text(t('Time left to eat', 'เวลาที่เหลือกินข้าว'), 604, 548, 500, { size: 25, weight: 600, h: 52, v: 'middle' });
  p.text(t('We timed 60 students on three days in our own canteen.', 'เราจับเวลานักเรียน 60 คน สามวัน ในโรงอาหารของเราเอง'), 72, 624, 1100, { size: 25, color: '#ffffff' });
  p.enter(n, 'zoomIn', { ms: 600 }); p.enter(unit, 'fade', { delay: 250 }); p.enter(wait, 'wipe', { on: 'click', ms: 1800, ease: 'linear', options: { direction: 'left' } }); p.enter(eat, 'fade');
  return p;
}

/** The app on a phone. `step` is the screen it shows. */
function phone(p: Page, x: number, y: number, step: 0 | 1 | 2): void {
  p.round(x, y, 300, 600, 44, '@text', {}, 'phone'); p.round(x + 12, y + 12, 276, 576, 34, '#ffffff', {}, 'screen');
  const say = (s: string, dy: number, size: number, color = '@text', weight = 700) => p.text(s, x + 32, y + dy, 236, { size, weight, color, lh: 1.3 });
  if (step === 0) {
    say(t('What looks good?', 'วันนี้กินอะไรดี'), 44, 25);
    [[t('Basil pork rice', 'ข้าวกะเพราหมู'), 45, '@accent1'], [t('Noodle soup', 'ก๋วยเตี๋ยวน้ำ'), 40, '@accent6'], [t('Omelet rice', 'ข้าวไข่เจียว'), 35, '@bg']].forEach(([n, price, c], i) => { const cy = y + 108 + i * 134; p.round(x + 28, cy, 244, 118, 18, '#f3f0e6'); p.dot(x + 76, cy + 59, 34, String(c)); p.text(String(n), x + 122, cy + 20, 146, { size: 21, weight: 600, lh: 1.25 }); p.text(t('{n} baht', '{n} บาท', { n: Number(price) }), x + 122, cy + 76, 140, { size: 19, color: '@text2' }); });
  } else if (step === 1) {
    say(t('Pick-up at', 'รับข้าวเวลา'), 60, 25); say('12:10', 100, 76);
    [0, 1, 2, 3].forEach(i => { const on = i === 1; p.round(x + 32 + (i % 2) * 120, y + 236 + Math.floor(i / 2) * 74, 108, 60, 14, on ? '@accent1' : '#f3f0e6'); p.text(['12:05', '12:10', '12:15', '12:20'][i], x + 32 + (i % 2) * 120, y + 236 + Math.floor(i / 2) * 74, 108, { size: 23, weight: 600, align: 'center', h: 60, v: 'middle', color: on ? '#ffffff' : '@text' }); });
    p.round(x + 32, y + 490, 236, 66, 18, '@text'); p.text(t('Order, 45 baht', 'สั่งเลย 45 บาท'), x + 32, y + 490, 236, { size: 23, weight: 600, color: '#ffffff', align: 'center', h: 66, v: 'middle' });
  } else {
    p.round(x + 12, y + 12, 276, 576, 34, '@accent4'); say(t('Ready, window 2', 'รับที่ช่อง 2'), 60, 25, '#ffffff'); p.text('A27', x + 32, y + 150, 236, { ...big, size: 110, align: 'center', color: '#ffffff' });
    p.draw(`M${x + 104} ${y + 402}l34 34l64 -72`, undefined, { stroke: ink('#ffffff', 16) }); 
  }
}

function solution(step: 0 | 1 | 2): Page {
  const p = new Page(theme), copy = [
    [t('Choose', 'เลือก'), t('The menu closes at 11:00, so the kitchen knows how much to cook.', 'เมนูปิดรับ 11.00 น. ครัวจึงรู้ว่าต้องทำเท่าไร')], [t('Pick a time', 'เลือกเวลา'), t('Each five minutes has 40 places. Nobody arrives together.', 'ทุกห้านาทีรับ 40 คน จึงไม่มีใครมากระจุกกัน')], [t('Collect', 'รับข้าว'), t('Show the number, take the tray, sit down.', 'โชว์หมายเลข รับถาด แล้วไปนั่งได้เลย')],
  ][step];
  phone(p, 860 - step * 40, 60, step);
  p.text(copy[0], 64, 190, 720, { ...big, size: 124 }, 'word'); p.text(copy[1], 70, 368, 600, { size: 35, lh: 1.5, weight: 400 }, 'copy');
  for (let i = 0; i < 3; i++) p.round(70 + i * 62 + (i > step ? 40 : 0), 602, i === step ? 90 : 48, 16, 8, i === step ? '@accent1' : '#17130b40', {}, `step${i}`);
  return p;
}

function ask(): Page {
  const p = new Page(theme);
  p.text(t('What we need', 'สิ่งที่เราขอ'), 64, 48, 1100, { ...big, size: 86 });
  const cards: [string, string, string, string][] = [['1', t('window', 'ช่องบริการ'), t('for pick-up only, for one month', 'ไว้รับข้าวอย่างเดียว หนึ่งเดือน'), '@text'], ['200', t('students', 'นักเรียน'), t('grade 10 joins the first test', 'ม.4 ร่วมทดลองกลุ่มแรก'), '@accent1'], [t('3,500', '3,500'), t('baht', 'บาท'), t('for a tablet stand and printed numbers', 'ค่าขาตั้งแท็บเล็ตและป้ายหมายเลข'), '@accent4']];
  cards.forEach(([n, unit, why, color], i) => {
    const w = [260, 380, 460][i], x = [64, 344, 744][i], h = 400, y = 236;
    const box = p.group(q => { q.round(x, y, w, h, 30, color); q.text(n, x + 28, y + 24, w - 40, { ...big, size: 132, color: '#ffffff', letterSpacing: -0.03 }); q.text(unit, x + 30, y + 178, w - 50, { size: 38, weight: 700, color: '#ffffff' }); q.text(why, x + 30, y + 250, w - 56, { size: 26, lh: 1.42, color: '#ffffff' }); });
    p.enter(box, 'flyIn', { on: 'click', options: { direction: 'down' }, ms: 700 });
  });
  return p;
}

function close(): Page {
  const p = new Page(theme);
  p.rect(0, 0, 1280, 720, '@text');
  const line = p.text(t('Give us\none window.', 'ขอแค่\nช่องเดียว'), 64, 84, 1100, { ...big, size: 168, color: '@bg' });
  p.text(t('Try it today: scan the code at our table', 'ลองได้วันนี้ สแกนโค้ดที่โต๊ะของเรา'), 72, 508, 900, { size: 34, color: '#ffffff' });
  const runner = person(p, 1130, 641, 1.5, '@accent1'); p.rect(0, 640, 1280, 80, '@bg');
  p.move(runner, 'M0 0C-60 -90 -120 -90 -180 0', { at: 1300, ms: 700, repeat: LOOP, auto: true });
  p.enter(line, 'rise', { at: 100, ms: 800, split: { by: 'word', stagger: 140, order: 'forward' } });
  return p;
}

export function pitch(): Deck {
  return deckOf(t('Skip the line', 'ไม่ต้องต่อแถว'), theme, [
    cover().slide({ notes: t('Ask: who stood in line today? Wait for hands.', 'ถามว่าวันนี้ใครต่อแถวบ้าง รอให้ยกมือ') }),
    problem().slide({ transition: { type: 'push', duration: 500, direction: 'up' }, notes: t('Say the number, then stay silent while the bar fills. Use your own measurements.', 'พูดตัวเลข แล้วเงียบตอนแถบวิ่ง ใช้ตัวเลขที่วัดเองจริง') }),
    solution(0).slide({ transition: { type: 'push', duration: 500, direction: 'up' } }), solution(1).slide({ transition: MORPH(600) }), solution(2).slide({ transition: MORPH(600) }),
    ask().slide({ transition: { type: 'push', duration: 500, direction: 'up' } }),
    close().slide({ transition: { type: 'cover', duration: 500, direction: 'up' }, notes: t('Stop here. Do not add anything after the last line.', 'จบตรงนี้ ไม่ต้องพูดต่อหลังประโยคสุดท้าย') }),
  ]);
}
