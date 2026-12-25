import type { Deck } from '../../model/types';
import { deckOf, ink, LOOP, makeTheme, MORPH, Page, t, through } from './kit';

const theme = makeTheme('Four lights', {
  colors: ['#f2f5f3', '#14181f', '#ffffff', '#5b636e', '#e23b2e', '#2a5bd7', '#1f9d5b', '#e9e4cf', '#ffb62e', '#7b8794'], heading: 'Kanit', body: 'Noto Sans Thai',
});
/** Height after seven days in cm: sample figures. */
const LIGHTS = () => [
  { key: 'red', color: '@accent1', on: '#ffffff', name: t('Red', 'แดง'), cm: 14, days: [0, 1, 3, 6, 9, 12, 14] },
  { key: 'blue', color: '@accent2', on: '#ffffff', name: t('Blue', 'น้ำเงิน'), cm: 9, days: [0, 1, 2, 4, 6, 8, 9] },
  { key: 'green', color: '@accent3', on: '#ffffff', name: t('Green', 'เขียว'), cm: 5, days: [0, 0.5, 1, 2, 3, 4, 5] },
  { key: 'white', color: '#ffffff', on: '#14181f', name: t('White', 'ขาว'), cm: 12, days: [0, 1, 3, 5, 8, 10, 12] },
];
type Light = ReturnType<typeof LIGHTS>[number];

/** The column of light. The same four shapes run through the whole deck, and morph turns each into the next chart. */
const column = (p: Page, l: Light, x: number, y: number, w: number, h: number) => p.rect(x, y, w, h, l.color, {}, `light-${l.key}`);

/** A bean sprout standing on y, h tall. Pale in front of its own light, green in front of white. */
function sprout(p: Page, cx: number, y: number, h: number, l: Light, green = l.key === 'white') {
  const stem = green ? '#4c9a4a' : '#fdf6d8', leaf = green ? '#6ab850' : '#d9f08a', top = y - h, s = Math.min(1, 0.55 + h / 420);
  return p.group(q => {
    q.draw(`M${cx} ${y}C${cx - 22} ${y - h * 0.35} ${cx + 24} ${y - h * 0.65} ${cx} ${top}`, undefined, { stroke: ink(stem, 14 * s) });
    q.draw(`M${cx} ${top + 4}C${cx - 16 * s} ${top - 44 * s} ${cx - 66 * s} ${top - 52 * s} ${cx - 82 * s} ${top - 34 * s}C${cx - 70 * s} ${top + 2} ${cx - 34 * s} ${top + 14 * s} ${cx} ${top + 4}Z`, leaf);
    q.draw(`M${cx} ${top + 4}C${cx + 12 * s} ${top - 56 * s} ${cx + 56 * s} ${top - 74 * s} ${cx + 78 * s} ${top - 62 * s}C${cx + 74 * s} ${top - 22 * s} ${cx + 38 * s} ${top + 8 * s} ${cx} ${top + 4}Z`, leaf);
    q.dot(cx + 5 * s, top + 10 * s, 13 * s, stem);
  }, `sprout-${l.key}`);
}

function cover(): Page {
  const p = new Page(theme), words = [t('Which', 'แสง'), t('light', 'สีไหน'), t('grows', 'ถั่วโต'), t('best?', 'ดีที่สุด')];
  LIGHTS().forEach((l, i) => {
    const x = i * 320;
    column(p, l, x, 0, 320, 720);
    const s = sprout(p, x + 160, 720, l.cm * 27, l), word = p.text(words[i], x + 28, 40, 280, { font: '@heading', size: 78, weight: 900, color: l.on, lh: 1.15 }, `word${i}`);
    p.enter(word, 'floatIn', { at: i * 130, options: { direction: 'up', distance: 50 }, ms: 600 });
    p.enter(s, 'stretch', { at: 400 + i * 130, ms: 1100, options: { direction: 'down' }, ease: 'cubicOut' });
    p.stress(s, 'swing', { delay: 1200, ms: 4200 + i * 500, repeat: LOOP, options: { degrees: 3 }, origin: { x: 0.5, y: 1 } });
  });
  p.text(t('Science fair, booth 12\nFah and Tan, grade 8', 'งานวิทยาศาสตร์ บูท 12\nฟ้า และแทน ชั้น ม.2'), 28, 150, 280, { size: 21, color: '#ffffff', lh: 1.5 });
  return p;
}

function setup(): Page {
  const p = new Page(theme);
  LIGHTS().forEach((l, i) => { column(p, l, i * 320, 0, 320, 236); p.text(l.name, i * 320 + 28, 160, 260, { font: '@heading', size: 36, weight: 700, color: l.on }); });
  p.text(t('We changed only the light', 'เราเปลี่ยนแค่สีของแสง'), 72, 282, 1130, { font: '@heading', size: 62, weight: 900, lh: 1.15 });
  const same = [
    ['20', t('mung beans in each box', 'เมล็ดถั่วเขียวต่อกล่อง')], [t('5 ml', '5 มล.'), t('of water every morning', 'น้ำทุกเช้า')], ['28 °C', t('in the same room', 'ในห้องเดียวกัน')], [t('7 days', '7 วัน'), t('measured at 8 a.m.', 'วัดความสูงตอน 8 โมงเช้า')],
  ];
  same.forEach(([big, small], i) => {
    const x = 72 + i * 290;
    const a = p.text(big, x, 430, 270, { font: '@heading', size: 66, weight: 300, lh: 1.1 }), b = p.text(small, x, 524, 240, { size: 25, color: '@text2', lh: 1.45 });
    p.enter(a, 'rise', { on: i ? 'with' : 'click', ...(i && { at: i * 160 }), options: { direction: 'down' } }); p.enter(b, 'fade', { delay: 200 });
  });
  return p;
}

function growth(): Page {
  const p = new Page(theme), x0 = 132, y0 = 604, w = 880, unit = 29, sx = w / 6;
  p.text(t('Red pulls ahead on day three', 'แสงแดงแซงขึ้นตั้งแต่วันที่สาม'), 72, 44, 1100, { font: '@heading', size: 54, weight: 900 });
  for (const cm of [0, 5, 10, 15]) {
    p.line(x0, y0 - cm * unit, x0 + w, y0 - cm * unit, ink(cm ? '#14181f22' : '@text', cm ? 1.5 : 3));
    p.text(String(cm), 60, y0 - cm * unit - 17, 56, { size: 21, align: 'right', color: '@text2' });
  }
  for (let d = 0; d < 7; d++) p.text(d === 6 ? t('Day 7', 'วันที่ 7') : String(d + 1), x0 + d * sx - 50, y0 + 12, 100, { size: 21, align: 'center', color: '@text2' });
  p.text(t('Height in centimeters', 'ความสูง (เซนติเมตร)'), 72, 666, 400, { size: 20, color: '@text2' });
  const order = [2, 1, 3, 0], lights = LIGHTS();
  order.forEach((n, i) => {
    const l = lights[n], curve = p.draw(through(l.days.map((cm, d) => [x0 + d * sx, y0 - cm * unit] as const)), undefined, { stroke: ink(l.key === 'white' ? '@text' : l.color, 9) });
    const y = y0 - l.cm * unit;
    const block = p.rect(x0 + w + 22, y - 25, 50, 50, l.color, l.key === 'white' ? { stroke: ink('@text', 3) } : {}, `light-${l.key}`);
    const label = p.text(l.name, x0 + w + 86, y - 25, 150, { font: '@heading', size: 27, weight: 700, h: 50, v: 'middle' });
    p.enter(curve, 'draw', { on: i ? 'with' : 'click', ...(i && { at: i * 90 }), ms: 2200 });
    p.enter(block, 'zoomIn', { on: 'with', delay: 2100 }); p.enter(label, 'fade', { delay: 100 });
  });
  return p;
}

function result(): Page {
  const p = new Page(theme);
  LIGHTS().forEach((l, i) => {
    const w = 236, x = 72 + i * 300, h = l.cm * 24, y = 640 - h;
    column(p, l, x, y, w, h);
    const s = sprout(p, x + w / 2, y + 4, 96, l, true), big = p.text(t('{n} cm', '{n} ซม.', { n: l.cm }), x + 20, 640 - 72, w - 30, { font: '@heading', size: 46, weight: 900, color: l.on });
    const name = p.text(l.name, x, 654, w, { size: 25, weight: 700 });
    p.enter(s, 'stretch', { at: 300 + i * 120, options: { direction: 'down' }, ms: 700 }); p.enter(big, 'fade', { delay: 500 }); p.enter(name, 'fade', { delay: 100 });
  });
  p.text(t('After seven days', 'หลังจากเจ็ดวัน'), 372, 52, 836, { font: '@heading', size: 68, weight: 900, lh: 1.12 });
  p.text(t('Average height of 20 sprouts', 'ความสูงเฉลี่ยของ 20 ต้น'), 374, 140, 500, { size: 26, color: '@text2' });
  return p;
}

function conclusion(): Page {
  const p = new Page(theme), [red, blue, green, white] = LIGHTS();
  column(p, red, 0, 0, 1130, 720);
  [blue, green, white].forEach((l, i) => column(p, l, 1130 + i * 50, 0, 50, 720));
  const big = p.text(t('Red wins,\nbut look closer', 'แดงชนะ\nแต่ดูให้ดี'), 72, 60, 1000, { font: '@heading', size: 112, weight: 900, color: '#ffffff', lh: 1.1 });
  const rows = [
    t('Red light makes the stem stretch, so the sprout gets tall quickly.', 'แสงแดงทำให้ลำต้นยืด ต้นจึงสูงเร็ว'),
    t('Sprouts under blue light were shorter, with thicker and darker leaves.', 'ต้นที่ได้แสงน้ำเงินเตี้ยกว่า แต่ใบหนาและเขียวเข้มกว่า'),
    t('Next we will mix red and blue and weigh the plants.', 'ครั้งหน้าเราจะผสมแสงแดงกับน้ำเงิน แล้วชั่งน้ำหนักต้น'),
  ];
  p.enter(big, 'rise', { delay: 300, options: { direction: 'down' } });
  rows.forEach((r, i) => p.enter(p.text(r, 72, 366 + i * 80, 1040, { size: 30, color: '#ffffff', lh: 1.4 }), 'fade', { on: 'click' }));
  p.text(t('Come and touch the plants at our booth', 'มาจับต้นจริงได้ที่บูทของเรา'), 72, 650, 900, { size: 24, weight: 700, color: '#ffffff' });
  return p;
}

export function science(): Deck {
  return deckOf(t('Which light grows the best sprouts?', 'แสงสีไหนทำให้ถั่วงอกโตดีที่สุด'), theme, [
    cover().slide({ notes: t('Works as a poster on the booth screen too: it moves gently until someone stops.', 'ใช้เป็นโปสเตอร์บนจอหน้าบูทได้ ภาพจะขยับเบา ๆ จนกว่าจะมีคนหยุดดู') }),
    setup().slide({ transition: MORPH(800), notes: t('Say what stayed the same. That is what makes the test fair.', 'เน้นสิ่งที่ควบคุมให้เหมือนกัน เพราะทำให้การทดลองยุติธรรม') }),
    growth().slide({ transition: MORPH(700), notes: t('Click once, then let the lines finish before you speak. Replace the sample figures with yours.', 'คลิกหนึ่งครั้ง รอให้เส้นวาดจบแล้วค่อยพูด อย่าลืมเปลี่ยนตัวเลขตัวอย่างเป็นของคุณ') }),
    result().slide({ transition: MORPH(1000) }),
    conclusion().slide({ transition: MORPH(1000), notes: t('Tall is not the same as healthy. Show the two real plants side by side.', 'สูงไม่ได้แปลว่าแข็งแรง ให้ดูต้นจริงสองต้นเทียบกัน') }),
  ]);
}
