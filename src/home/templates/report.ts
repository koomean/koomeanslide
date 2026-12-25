import type { Deck, SlideElement } from '../../model/types';
import { deckOf, ink, LOOP, makeTheme, MORPH, Page, t } from './kit';

const theme = makeTheme('Klong', {
  colors: ['#ffffff', '#123b44', '#e4f0ee', '#55727a', '#0b5563', '#f2a922', '#4e9a51', '#8f7cc3', '#8cc4c0', '#d9572f'], heading: 'Prompt', body: 'Sarabun',
});
const TABS = () => [t('Why', 'ที่มา'), t('How', 'วิธีทำ'), t('Results', 'ผล'), t('Summary', 'สรุป')];

/** Index tabs on the right edge, like a ring binder. The open one slides out, and morph moves it on. */
function tabs(p: Page, open: number): void {
  TABS().forEach((name, i) => {
    const y = 96 + i * 136, on = i === open;
    p.round(on ? 1112 : 1166, y, 200, 112, 16, on ? '@accent2' : '@bg2', {}, `tab${i}`);
    p.text(name, on ? 1134 : 1184, y, 120, { size: on ? 27 : 20, weight: on ? 700 : 400, color: on ? '@text' : '@text2', font: '@heading', h: 112, v: 'middle' }, `tabname${i}`);
  });
}
const head = (p: Page, words: string, w = 960) => p.text(words, 72, 60, w, { font: '@heading', size: 50, weight: 700, color: '@accent1', lh: 1.25 });

/** A water hyacinth: bulbous stalks, round glossy leaves and one flower. cx, y is where it meets the water. */
function plant(p: Page, cx: number, y: number, k: number, flower = true): void {
  const at = (x: number, dy: number) => `${cx + x * k} ${y + dy * k}`;
  const leaf = (x: number, dy: number, w: number, h: number, tone: string, turn: number) =>
    p.draw(`M${at(x, dy)}C${at(x - w, dy - h * 0.1)} ${at(x - w * 0.9, dy - h)} ${at(x, dy - h)}C${at(x + w * 0.9, dy - h)} ${at(x + w, dy - h * 0.1)} ${at(x, dy)}Z`, tone, { rotation: turn });
  const stalk = (x: number, dy: number, bend: number) =>
    p.draw(`M${at(0, 6)}C${at(bend, -20)} ${at(x - 4, dy + 50)} ${at(x, dy)}`, undefined, { stroke: ink('#7fb069', 13 * k) });
  stalk(-92, -86, -40); stalk(96, -78, 46); stalk(-40, -150, -14); stalk(48, -142, 20);
  if (flower) {
    p.draw(`M${at(4, 0)}C${at(2, -80)} ${at(10, -160)} ${at(6, -236)}`, undefined, { stroke: ink('#6a9a58', 9 * k) });
    [[-26, -214, -38], [36, -220, 36], [4, -262, 0], [-30, -258, -20], [40, -262, 22]].forEach(([x, dy, r]) => leaf(x, dy, 26, 58, '@accent4', r));
    p.draw(`M${at(4, -272)}C${at(-6, -284)} ${at(-2, -302)} ${at(4, -306)}C${at(10, -302)} ${at(14, -284)} ${at(4, -272)}Z`, '@accent2');
  }
  leaf(-106, -62, 62, 96, '#3f8a4c', -52); leaf(112, -54, 62, 96, '#4e9a51', 54); leaf(-46, -128, 58, 104, '#5fae5b', -18); leaf(56, -122, 56, 100, '#3f8a4c', 22);
}

function cover(): Page {
  const p = new Page(theme);
  p.draw('M0 566C200 540 380 590 640 566S1080 540 1280 566V720H0Z', '@accent5');
  const plants = [p.group(q => plant(q, 1060, 580, 1.18)), p.group(q => plant(q, 800, 592, 0.72, false)), p.group(q => plant(q, 1236, 596, 0.6))];
  p.draw('M0 604C260 574 420 636 700 606S1120 584 1280 606V720H0Z', '@accent1', {}, 'water');
  p.text(t('Plates from water hyacinth', 'จานจากผักตบชวา'), 72, 84, 640, { font: '@heading', size: 82, weight: 700, color: '@accent1', lh: 1.16 }, 'title');
  p.text(t('Science project, grade 11', 'โครงงานวิทยาศาสตร์ ชั้น ม.5'), 72, 318, 620, { size: 30, color: '@text2' });
  p.text(t('Ploy, Win and Mek\nAdvisor: Mr. Anan', 'พลอย วิน และเมฆ\nครูที่ปรึกษา: ครูอนันต์'), 72, 396, 560, { size: 27, lh: 1.5 });
  plants.forEach((g, i) => { p.enter(g, 'floatIn', { options: { direction: 'down', distance: 90 }, ms: 1000, at: i * 160 }); p.stress(g, 'swing', { delay: 1000, ms: 5200 + i * 700, repeat: LOOP, options: { degrees: 2 }, origin: { x: 0.5, y: 1 } }); });
  return p;
}

function why(): Page {
  const p = new Page(theme);
  tabs(p, 0);
  head(p, t('One plant becomes sixteen in two months', 'ต้นเดียวกลายเป็นสิบหกต้นในสองเดือน'), 1136);
  p.text(t('Water hyacinth can double about every two weeks. It covers the canal, blocks boats and takes the oxygen out of the water.', 'ผักตบชวาเพิ่มจำนวนเป็นสองเท่าได้ในราวสองสัปดาห์ จนเต็มคลอง ขวางเรือ และทำให้น้ำขาดออกซิเจน'), 72, 148, 900, { size: 27, lh: 1.5 });
  const spots = [[0, 0], [-34, 26], [30, -30], [-28, -38], [42, 22], [2, 50], [-58, -8], [60, -10], [4, -62], [-46, 54], [48, 56], [-64, -46], [70, 34], [36, -64], [-74, 24], [-14, 74]];
  [1, 2, 4, 8, 16].forEach((n, i) => {
    const cx = 160 + i * 206, r = 92;
    const pond = p.group(q => {
      q.dot(cx, 442, r, '@bg2');
      spots.slice(0, n).map(([x, y]) => [x * 0.88, y * 0.88]).forEach(([x, y], j) => q.draw(`M${cx + x} ${442 + y + 15}C${cx + x - 22} ${442 + y + 12} ${cx + x - 18} ${442 + y - 15} ${cx + x} ${442 + y - 15}S${cx + x + 22} ${442 + y + 12} ${cx + x} ${442 + y + 15}Z`, j % 3 ? '@accent3' : '#79b86a', { rotation: j * 47 }));
    });
    const label = p.text(i ? t('Week {n}', 'สัปดาห์ที่ {n}', { n: i * 2 }) : t('Today', 'วันนี้'), cx - 90, 552, 180, { size: 23, align: 'center', color: '@text2' });
    p.enter(pond, 'zoomIn', { on: i ? 'after' : 'with', delay: i ? 0 : 300, ms: 420 });
    p.enter(label, 'fade', { ms: 300 });
  });
  p.text(t('We asked: can the plant that chokes our canal replace foam plates?', 'คำถามของเรา: พืชที่ทำให้คลองตันจะใช้แทนจานโฟมได้ไหม'), 72, 622, 1010, { size: 28, weight: 700, color: '@accent1' });
  return p;
}

function how(): Page {
  const p = new Page(theme);
  tabs(p, 1);
  head(p, t('Four steps, one school kitchen', 'สี่ขั้นตอนในครัวโรงเรียน'));
  const steps = [
    [t('Cut', 'ตัด'), t('Stalks only, 2 cm pieces, washed three times', 'ใช้เฉพาะก้าน หั่น 2 ซม. ล้างสามน้ำ')], [t('Boil', 'ต้ม'), t('90 minutes with baking soda, then rinse', 'ต้มกับเบกกิ้งโซดา 90 นาที แล้วล้าง')],
    [t('Press', 'อัด'), t('Mix with tapioca starch, press in the mold', 'ผสมแป้งมันสำปะหลัง แล้วอัดลงแม่พิมพ์')], [t('Dry', 'อบแห้ง'), t('Sun for two days, or oven at 80 °C for 3 hours', 'ตากแดดสองวัน หรืออบ 80 °C นาน 3 ชั่วโมง')],
  ];
  const art: ((q: Page, x: number, y: number) => void)[] = [
    (q, x, y) => { [0, 1, 2].forEach(i => { q.round(x + 14 + i * 34, y + 18 + i * 10, 24, 84 - i * 10, 10, i % 2 ? '#79b86a' : '@accent3', { rotation: 24 }); }); },
    (q, x, y) => { q.round(x + 4, y + 46, 112, 70, 18, '@accent1'); q.rect(x - 10, y + 40, 140, 14, '@text'); [22, 58, 94].forEach((dx, i) => q.draw(`M${x + dx} ${y + 28}c-14 -14 14 -20 0 ${-34 - i * 4}`, undefined, { stroke: ink('@accent5', 7) })); },
    (q, x, y) => { q.rect(x + 48, y - 6, 24, 46, '@text2'); q.shape('trapezoid', x + 2, y + 36, 116, 26, '@accent2', {}, { inset: 0.12 }); q.draw(`M${x - 6} ${y + 76}H${x + 126}C${x + 116} ${y + 112} ${x + 96} ${y + 118} ${x + 60} ${y + 118}S${x + 4} ${y + 112} ${x - 6} ${y + 76}Z`, '#b9a97c'); },
    (q, x, y) => { q.shape('sun', x + 6, y - 2, 108, 108, '@accent2', {}, { rays: 10 }); q.dot(x + 60, y + 104, 64, '#cbbd92', {}, undefined, 14); },
  ];
  steps.forEach(([name, text], i) => {
    const x = 72 + i * 262, y = 196;
    const icon = p.group(q => art[i](q, x + 34, y + 46));
    const card: SlideElement[] = [icon, p.text(name, x, y + 200, 220, { font: '@heading', size: 36, weight: 700, color: '@accent1' }), p.text(text, x, y + 256, 226, { size: 25, lh: 1.42 })];
    if (i < 3) card.push(p.line(x + 208, y + 104, x + 246, y + 104, ink('@accent2', 5), { endHead: 'arrow' }));
    card.forEach((el, j) => p.enter(el, j === 0 ? 'zoomIn' : 'fade', { on: j === 0 ? 'click' : 'with', delay: j ? 120 : 0, ms: j ? 350 : 500 }));
  });
  p.text(t('20 plates per batch, about 1.4 baht each', 'ได้ครั้งละ 20 ใบ ต้นทุนราวใบละ 1.40 บาท'), 72, 610, 900, { size: 27, weight: 700, color: '@accent6' });
  return p;
}

function results(): Page {
  const p = new Page(theme);
  tabs(p, 2);
  head(p, t('It holds hot soup for nine hours', 'ใส่แกงร้อนได้นานเก้าชั่วโมง'));
  p.text(t('Hours until the plate leaked, 10 plates of each kind', 'จำนวนชั่วโมงก่อนจานรั่ว ทดสอบชนิดละ 10 ใบ'), 72, 138, 900, { size: 25, color: '@text2' });
  const rows: [string, number, string][] = [[t('Paper plate', 'จานกระดาษ'), 2, '@accent5'], [t('Hyacinth, no starch', 'ผักตบ ไม่ผสมแป้ง'), 4, '@accent5'], [t('Hyacinth with starch', 'ผักตบ ผสมแป้ง'), 9, '@accent2'], [t('Foam plate', 'จานโฟม'), 12, '@accent5']];
  rows.forEach(([name, hours, color], i) => {
    const y = 214 + i * 92, w = hours * 57, best = hours === 9;
    p.text(name, 72, y, 260, { size: 27, weight: best ? 700 : 400, h: 64, v: 'middle' });
    const bar = p.rect(344, y, w, 64, color), value = p.text(String(hours), 344 + w + 16, y, 90, { font: '@heading', size: best ? 42 : 32, weight: 700, color: best ? '@accent1' : '@text2', h: 64, v: 'middle' });
    p.enter(bar, 'wipe', { on: i ? 'with' : 'click', delay: i * 130, ms: 300 + hours * 70, ease: 'cubicOut', options: { direction: 'left' } });
    p.enter(value, 'fade', { delay: 300 + i * 130 + hours * 70, ms: 250 });
  });
  p.text(t('Buried in soil, our plate was gone after 28 days. The foam plate did not change.', 'เมื่อฝังดิน จานของเราย่อยหมดใน 28 วัน ส่วนจานโฟมไม่เปลี่ยนแปลง'), 72, 606, 980, { size: 27, lh: 1.45 });
  return p;
}

function summary(): Page {
  const p = new Page(theme);
  p.draw('M0 604C260 574 420 636 700 606S1120 584 1280 606V720H0Z', '@accent1', {}, 'water');
  tabs(p, 3);
  head(p, t('What we learned', 'สรุปผลโครงงาน'));
  const points = [
    [t('It works', 'ใช้ได้จริง'), t('Strong enough for a full school lunch', 'แข็งแรงพอสำหรับอาหารกลางวันหนึ่งมื้อ')],
    [t('It goes away', 'ย่อยสลายได้'), t('Back to soil in one month', 'กลับเป็นดินในหนึ่งเดือน')],
    [t('Next', 'ขั้นต่อไป'), t('A beeswax coat, and a bigger mold with the welding shop', 'เคลือบขี้ผึ้ง และทำแม่พิมพ์ใหญ่ขึ้นกับแผนกช่างเชื่อม')],
  ];
  points.forEach(([name, text], i) => {
    const y = 176 + i * 122;
    const a = p.text(name, 72, y, 300, { font: '@heading', size: 36, weight: 700, color: i === 2 ? '@accent6' : '@accent3' }), b = p.text(text, 380, y + 4, 640, { size: 30, lh: 1.42 });
    p.enter(a, 'floatIn', { on: 'click', options: { direction: 'left', distance: 40 } }); p.enter(b, 'fade', { delay: 150 });
  });
  p.text(t('Thank you. Questions are welcome.', 'ขอบคุณค่ะ/ครับ ยินดีตอบคำถาม'), 72, 640, 900, { size: 28, color: '#ffffff' });
  return p;
}

export function report(): Deck {
  return deckOf(t('Plates from water hyacinth', 'จานจากผักตบชวา'), theme, [
    cover().slide({ notes: t('Greet the judges. Say each member’s name and what they did.', 'ทักทายกรรมการ แนะนำสมาชิกและหน้าที่ของแต่ละคน') }),
    why().slide({ transition: { type: 'push', duration: 700, direction: 'left' }, notes: t('Point at the ponds from left to right. Each one is two weeks later.', 'ชี้บ่อน้ำจากซ้ายไปขวา แต่ละบ่อห่างกันสองสัปดาห์') }),
    how().slide({ transition: MORPH(700), notes: t('One click for each step. Pass the sample plate around at step three.', 'คลิกทีละขั้น ส่งจานตัวอย่างให้ดูตอนขั้นที่สาม') }),
    results().slide({ transition: MORPH(700), notes: t('These are sample figures. Put in your own measurements.', 'ตัวเลขนี้เป็นตัวอย่าง ให้ใส่ผลการทดลองของคุณเอง') }),
    summary().slide({ transition: MORPH(700) }),
  ]);
}
