import type { Deck } from '../../model/types';
import { deckOf, ink, makeTheme, Page, t } from './kit';

const theme = makeTheme('Folio', {
  colors: ['#ffffff', '#1c1830', '#e4dff6', '#645f7c', '#5b3fd0', '#ff6f59', '#bfb4ec', '#1c1830', '#2c8c7c', '#f4c95d'], heading: 'Trirong', body: 'Anuphan',
});
const serif = { font: '@heading', weight: 900 } as const;

/** Drawn stand-ins for pictures. Each is a small still life in the deck's own colours. */
const ART: ((p: Page, x: number, y: number, w: number, h: number) => void)[] = [
  // a chair by a window
  (p, x, y, w, h) => {
    p.rect(x, y, w, h, '@accent3'); p.rect(x + w * 0.1, y + h * 0.1, w * 0.42, h * 0.52, '#fff6df'); p.rect(x + w * 0.3, y + h * 0.1, 5, h * 0.52, '@accent3'); p.rect(x, y + h * 0.8, w, h * 0.2, '@accent1');
    const cx = x + w * 0.62, s = Math.min(w, h) / 300;
    p.draw(`M${cx} ${y + h * 0.36}L${cx + 14 * s} ${y + h * 0.66}H${cx + 96 * s}M${cx + 12 * s} ${y + h * 0.66}L${cx - 4 * s} ${y + h * 0.88}M${cx + 92 * s} ${y + h * 0.66}L${cx + 104 * s} ${y + h * 0.88}`, undefined, { stroke: ink('@accent2', 13 * s) });
  },
  // a vase and one stem
  (p, x, y, w, h) => {
    p.rect(x, y, w, h, '@accent2'); const cx = x + w / 2, b = y + h * 0.86, s = Math.min(w, h) / 300;
    p.dot(cx, y + h * 0.42, 92 * s, '@accent6');
    p.draw(`M${cx} ${b - 90 * s}C${cx - 10 * s} ${b - 160 * s} ${cx + 30 * s} ${b - 190 * s} ${cx + 8 * s} ${b - 236 * s}`, undefined, { stroke: ink('@text', 6 * s) });
    p.draw(`M${cx + 4 * s} ${b - 160 * s}C${cx + 40 * s} ${b - 196 * s} ${cx + 74 * s} ${b - 180 * s} ${cx + 78 * s} ${b - 158 * s}C${cx + 50 * s} ${b - 142 * s} ${cx + 24 * s} ${b - 142 * s} ${cx + 4 * s} ${b - 160 * s}Z`, '@text');
    p.draw(`M${cx - 20 * s} ${b - 100 * s}H${cx + 20 * s}C${cx + 18 * s} ${b - 74 * s} ${cx + 54 * s} ${b - 62 * s} ${cx + 48 * s} ${b - 26 * s}C${cx + 44 * s} ${b - 4 * s} ${cx + 22 * s} ${b} ${cx} ${b}S${cx - 44 * s} ${b - 4 * s} ${cx - 48 * s} ${b - 26 * s}C${cx - 54 * s} ${b - 62 * s} ${cx - 18 * s} ${b - 74 * s} ${cx - 20 * s} ${b - 100 * s}Z`, '#ffffff');
  },
  // stairs in the sun
  (p, x, y, w, h) => {
    p.rect(x, y, w, h, '@bg2'); let d = `M${x} ${y + h}`; const n = 5; for (let i = 0; i < n; i++) d += `V${y + h - (i + 1) * (h * 0.15)}H${x + ((i + 1) * w) / n}`;
    p.draw(`${d}V${y + h}Z`, '@accent1'); p.dot(x + w * 0.24, y + h * 0.24, Math.min(w, h) * 0.12, '@accent2');
  },
];

function cover(): Page {
  const p = new Page(theme);
  p.rect(0, 0, 1280, 720, '@bg2');
  p.rect(824, 0, 456, 720, '@accent1', {}, 'plane');
  const face = p.group(q => {
    q.draw('M880 720C884 586 950 540 1052 540S1222 586 1228 720Z', '@accent2'); q.draw('M1012 470H1092V560C1092 588 1012 588 1012 560Z', '#e9a98f'); q.dot(1052, 392, 104, '#f3bfa6', {}, undefined, 122);
    q.draw('M934 420C914 270 990 236 1062 240C1160 246 1190 330 1168 440C1160 470 1150 420 1146 388C1096 384 1030 366 1006 330C996 372 960 384 950 420C948 452 938 450 934 420Z', '@text');
    q.draw('M1016 420c8 -8 20 -8 28 0M1082 420c8 -8 20 -8 28 0M1040 462c12 12 30 12 42 0', undefined, { stroke: ink('@text', 5) });
  });
  const first = p.text(t('Napat', 'ณภัทร'), 64, 70, 900, { ...serif, size: 210, lh: 1.05, letterSpacing: -0.02 }, 'name');
  const last = p.text(t('Srisuk', 'ศรีสุข'), 64, 292, 740, { ...serif, size: 120, lh: 1.1, color: '@accent1', weight: 400, italic: true });
  p.text(t('Portfolio for the Faculty of Architecture\nTCAS round 1', 'แฟ้มสะสมผลงาน คณะสถาปัตยกรรมศาสตร์\nTCAS รอบที่ 1'), 72, 570, 700, { size: 30, lh: 1.5 });
  p.enter(first, 'rise', { ms: 900, split: { by: 'letter', stagger: 45, order: 'forward' } }); p.enter(last, 'fade', { delay: 500 }); p.enter(face, 'floatIn', { delay: 300, ms: 1100, options: { direction: 'down', distance: 120 } });
  return p;
}

function about(): Page {
  const p = new Page(theme);
  p.text(t('I draw buildings\nto understand people.', 'ฉันวาดตึก\nเพื่อเข้าใจคน'), 64, 56, 780, { ...serif, size: 62, lh: 1.24 });
  p.text(t('I grew up above my family’s noodle shop. Watching where customers chose to sit taught me more about space than any book.', 'ฉันโตมาบนร้านก๋วยเตี๋ยวของที่บ้าน การสังเกตว่าลูกค้าเลือกนั่งตรงไหน สอนเรื่องพื้นที่ให้ฉันมากกว่าหนังสือเล่มไหน'), 68, 292, 620, { size: 29, lh: 1.6, color: '@text2' });
  const facts: [string, string][] = [[t('School', 'โรงเรียน'), t('Satri Phuket, grade 12', 'สตรีภูเก็ต ชั้น ม.6')], [t('Grades', 'เกรดเฉลี่ย'), '3.82'], [t('Languages', 'ภาษา'), t('Thai, English (B2)', 'ไทย อังกฤษ (B2)')], [t('Tools', 'เครื่องมือ'), t('Pencil, SketchUp, Blender', 'ดินสอ SketchUp Blender')]];
  facts.forEach(([k, v], i) => {
    const y = 90 + i * 112;
    p.line(820, y, 1216, y, ink('@text', 2)); p.text(k, 820, y + 12, 160, { size: 22, color: '@text2' }); p.text(v, 820, y + 42, 396, { size: 30, weight: 600 });
  });
  p.rect(0, 640, 1280, 80, '@accent2', {}, 'plane');
  p.text(t('“Look twice, draw once.”', '“มองสองครั้ง วาดครั้งเดียว”'), 68, 640, 900, { font: '@heading', size: 28, italic: true, h: 80, v: 'middle' });
  return p;
}

function works(): Page {
  const p = new Page(theme);
  const list = [
    { x: 64, y: 64, w: 500, h: 420, name: t('Reading room', 'ห้องอ่านหนังสือ'), note: t('Model, 1:50, 2025', 'โมเดล 1:50, 2568') }, { x: 604, y: 164, w: 280, h: 380, name: t('Quiet things', 'ของเงียบ ๆ'), note: t('Gouache, 2024', 'สีกวอช, 2567') },
    { x: 924, y: 64, w: 292, h: 330, name: t('Stairs, 5 p.m.', 'บันได ห้าโมงเย็น'), note: t('Paper cut, 2025', 'ตัดกระดาษ, 2568') },
  ];
  list.forEach(({ x, y, w, h, name, note }, i) => {
    const pic = p.group(q => ART[i](q, x, y, w, h), `work${i}`), label = p.text(name, x, y + h + 14, w, { font: '@heading', weight: 700, size: 30 }), sub = p.text(note, x, y + h + 58, w, { size: 22, color: '@text2' });
    p.enter(pic, 'wipe', { delay: i * 180, ms: 800, ease: 'cubicInOut', options: { direction: 'down' } }); p.enter(label, 'fade', { delay: 350 }); p.enter(sub, 'fade', { delay: 60 });
  });
  p.text(t('Selected work', 'ผลงานเด่น'), 924, 560, 300, { ...serif, size: 54, lh: 1.12, color: '@accent1' });
  return p;
}

function project(): Page {
  const p = new Page(theme);
  p.group(q => ART[0](q, 0, 0, 720, 720), 'work0');
  p.text(t('A reading room\nfor the market', 'ห้องอ่านหนังสือ\nในตลาด'), 772, 62, 460, { ...serif, size: 46, lh: 1.26 });
  const parts: [string, string][] = [
    [t('Problem', 'โจทย์'), t('Children wait for parents until 7 p.m. with nowhere to sit.', 'เด็ก ๆ รอพ่อแม่จนหนึ่งทุ่ม โดยไม่มีที่นั่ง')], [t('Idea', 'แนวคิด'), t('A bench that turns a corner and becomes a shelf.', 'ม้านั่งที่เลี้ยวมุมแล้วกลายเป็นชั้นหนังสือ')], [t('My part', 'หน้าที่ของฉัน'), t('Survey, drawings, 1:50 model. Team of three.', 'สำรวจ เขียนแบบ ทำโมเดล 1:50 ทีมสามคน')],
  ];
  parts.forEach(([k, v], i) => {
    const y = 236 + i * 142, a = p.text(k, 772, y, 440, { size: 24, weight: 700, color: '@accent1' }), b = p.text(v, 772, y + 34, 440, { size: 27, lh: 1.45 });
    p.enter(a, 'fade', { on: 'click' }); p.enter(b, 'fade', { delay: 100 });
  });
  return p;
}

function years(): Page {
  const p = new Page(theme);
  p.text(t('Beyond class', 'นอกห้องเรียน'), 64, 52, 900, { ...serif, size: 76, color: '#ffffff' });
  const rows: [string, string, string][] = [
    ['2568', t('Second prize, city model contest', 'รองชนะเลิศ ประกวดโมเดลเมือง'), t('48 teams', '48 ทีม')], ['2568', t('Volunteer, old town survey', 'อาสาสำรวจย่านเมืองเก่า'), t('60 hours', '60 ชั่วโมง')],
    ['2567', t('Set design, school play', 'ออกแบบฉาก ละครโรงเรียน'), t('3 shows', '3 รอบ')], ['2566', t('Drawing club, president', 'ประธานชมรมวาดเขียน'), t('24 members', 'สมาชิก 24 คน')],
  ];
  rows.forEach(([year, what, size], i) => {
    const y = 196 + i * 104, shown = t(String(Number(year) - 543), year);
    p.line(64, y, 1216, y, ink('@accent3', 1.5));
    const cells = [p.text(shown, 64, y + 24, 180, { font: '@heading', size: 40, italic: true, color: '@accent3' }), p.text(what, 280, y + 28, 680, { size: 33, color: '#ffffff', weight: 600 }), p.text(size, 966, y + 32, 250, { size: 27, color: '@accent3', align: 'right' })];
    cells.forEach((c, j) => p.enter(c, 'floatIn', { delay: j ? 40 : 90, options: { direction: 'left', distance: 40 } }));
  });
  p.line(64, 612, 1216, 612, ink('@accent3', 1.5));
  return p;
}

function contact(): Page {
  const p = new Page(theme);
  p.rect(0, 0, 420, 720, '@accent1', {}, 'plane');
  p.group(q => ART[1](q, 64, 140, 292, 440), 'work1');
  p.text(t('Thank you\nfor looking.', 'ขอบคุณ\nที่ดูจนจบ'), 484, 116, 760, { ...serif, size: 104, lh: 1.12 });
  p.text('napat.studio@example.com\n08x-xxx-xxxx', 490, 420, 700, { size: 32, lh: 1.6 });
  p.text(t('The original drawings are with me today.', 'วันนี้นำแบบต้นฉบับมาด้วย'), 490, 592, 700, { size: 28, color: '@accent1', weight: 600 });
  return p;
}

export function portfolio(): Deck {
  return deckOf(t('Napat Srisuk, portfolio', 'แฟ้มผลงาน ณภัทร ศรีสุข'), theme, [
    cover().slide({ notes: t('Smile, say your name, wait two seconds.', 'ยิ้ม แนะนำชื่อ แล้วเว้นจังหวะสองวินาที') }),
    about().slide({ transition: { type: 'morph', duration: 900, easing: 'cubicInOut' } }),
    works().slide({ transition: { type: 'wipe', duration: 700, direction: 'left' } }),
    project().slide({ transition: { type: 'morph', duration: 1000, easing: 'cubicInOut' }, notes: t('Tell one honest thing that went wrong.', 'เล่าหนึ่งเรื่องที่ทำพลาดอย่างตรงไปตรงมา') }),
    years().slide({ back: '@text', transition: { type: 'fadeBlack', duration: 900 } }),
    contact().slide({ transition: { type: 'uncover', duration: 800, direction: 'left' } }),
  ]);
}
