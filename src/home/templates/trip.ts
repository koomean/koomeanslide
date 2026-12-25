import type { Deck, Paint } from '../../model/types';
import { deckOf, dice, ink, lin, makeTheme, MORPH, Page, rad, t } from './kit';

const theme = makeTheme('Nan', {
  colors: ['#eef6f3', '#12343c', '#ffffff', '#4a6a6e', '#e8742c', '#2c7378', '#f7b267', '#8bbcb8', '#b5413c', '#5f8f4e'], heading: 'Mitr', body: 'Anuphan',
});
const SHOTS = 6, STEP = 520;

/** One long ridge. Every slide shows another part of it, and morph slides the layers past at different speeds. */
function ridge(seed: number, base: number, rise: number, step: number): string {
  const roll = dice(seed), end = 1280 + STEP * SHOTS, pts: [number, number][] = [];
  for (let x = -60; x < end; x += step * roll(0.7, 1.3)) pts.push([x, base - rise * roll(pts.length % 2 ? 0.55 : 0, pts.length % 2 ? 1 : 0.4)]);
  return `M-60 760L${pts[0].join(' ')}` + pts.slice(1).map(([x, y], i) => { const [px, py] = pts[i], mid = (x - px) * 0.48; return `C${px + mid} ${py} ${x - mid} ${y} ${x} ${y}`; }).join('') + `L${pts.at(-1)![0]} 760Z`;
}
const LAYERS = [{ d: ridge(11, 470, 210, 300), speed: 0.25 }, { d: ridge(5, 540, 190, 250), speed: 0.45 }, { d: ridge(23, 610, 150, 210), speed: 0.72 }, { d: ridge(7, 690, 110, 260), speed: 1 }];
/** The hills take their colour from the hour, far to near. */
const HILLS = {
  day: ['#a9cdca', '#6fa5a4', '#2f7277', '#123c45'], evening: ['#c98a86', '#94606f', '#573f5c', '#2a2440'], night: ['#3d3f72', '#2c305c', '#1d2247', '#111531'],
};
const mist = lin(90, '#ffffff00', [0.5, '#ffffffb0'], '#ffffff00');

/** The view at one stop: sun first, then the ridges with mist lying between them. */
function view(p: Page, shot: number, sun: { x: number; y: number; color: string; glow: string }, hour: keyof typeof HILLS = 'day'): void {
  p.dot(sun.x, sun.y, 260, rad(0.5, 0.5, 0.5, sun.glow, `${sun.glow.slice(0, 7)}00`), {}, 'glow');
  p.dot(sun.x, sun.y, 62, sun.color, {}, 'sun');
  LAYERS.forEach(({ d, speed }, i) => {
    const layer = p.draw(d, HILLS[hour][i], {}, `ridge${i}`);
    layer.x -= shot * STEP * speed;
    if (i === 0 || i === 1) p.dot(520 + i * 560 - shot * 130, 520 + i * 60, 760, mist, { opacity: hour === 'day' ? 0.8 : 0.16 }, `mist${i}`, 54);
  });
}
const sky = (...colors: string[]): Paint => lin(90, ...colors);

function cover(): Page {
  const p = new Page(theme);
  view(p, 0, { x: 930, y: 300, color: '#ffdf9e', glow: '#ffd9a0cc' });
  p.text(t('Nan', 'น่าน'), 72, 66, 700, { font: '@heading', size: 190, weight: 600, color: '@text', lh: 1.05 });
  p.text(t('Three days with a van, six friends and no plan B', 'สามวัน รถตู้หนึ่งคัน เพื่อนหกคน ไม่มีแผนสำรอง'), 82, 276, 800, { size: 32, lh: 1.42 });
  p.text(t('6 to 8 February', '6–8 กุมภาพันธ์'), 82, 640, 600, { size: 28, color: '#ffffff', weight: 600 });
  const [glow, sun] = p.elements;
  p.enter(sun, 'floatIn', { ms: 2200, options: { direction: 'down', distance: 150 } }); p.enter(glow, 'fade', { ms: 2600 });
  return p;
}

function route(): Page {
  const p = new Page(theme);
  view(p, 1, { x: 1090, y: 150, color: '#fff3cf', glow: '#fff0c0aa' });
  p.text(t('The loop', 'เส้นทางวนรอบ'), 72, 48, 700, { font: '@heading', size: 62, weight: 600 });
  p.text(t('About 190 km of mountain road', 'ถนนขึ้นเขาราว 190 กม.'), 74, 132, 700, { size: 28 });
  const path = 'M190 560C330 600 370 440 480 430S640 520 720 440S800 270 920 290S1090 420 1080 520';
  const road = p.draw(path, undefined, { stroke: ink('#ffffff', 15) }), dash = p.draw(path, undefined, { stroke: ink('@accent1', 4, { dash: 'dash' }) });
  const stops: [number, number, string, string, number][] = [[190, 560, t('Nan town', 'เมืองน่าน'), t('Start', 'ออกเดินทาง'), 0], [480, 430, t('Pua', 'ปัว'), '60 km', 1], [920, 290, t('Doi Phu Kha', 'ดอยภูคา'), '25 km', 2], [1080, 520, t('Bo Kluea', 'บ่อเกลือ'), '25 km', 3]];
  const start = p.enter(road, 'draw', { on: 'click', ms: 3600 });
  p.enter(dash, 'draw', { ms: 3600 });
  stops.forEach(([x, y, name, km, i]) => {
    const pin = p.dot(x, y, 15, '#ffffff', { stroke: ink('@accent1', 7) }), up = i === 1 || i === 2;
    const label = p.group(q => { q.round(x - 88, up ? y - 128 : y + 34, 176, 78, 12, '#ffffff'); q.text(name, x - 80, up ? y - 121 : y + 41, 160, { font: '@heading', size: 25, weight: 600, align: 'center', lh: 1.25 }); q.text(km.replace('km', t('km', 'กม.')), x - 80, up ? y - 87 : y + 75, 160, { size: 20, align: 'center', color: '@text2' }); });
    const delay = [0, 1150, 2700, 3400][i];
    p.enter(pin, 'zoomIn', { at: delay, ms: 350 }); p.enter(label, 'floatIn', { at: delay, ms: 450, options: { direction: up ? 'down' : 'up', distance: 20 } });
  });
  const van = p.group(q => {
    q.round(150, 512, 84, 40, 10, '@accent1'); q.draw('M210 512h12c8 0 14 12 14 22h-26z', '#dff1f2'); q.round(158, 518, 20, 14, 3, '#dff1f2'); q.round(183, 518, 20, 14, 3, '#dff1f2');
    q.dot(170, 553, 9, '@text'); q.dot(216, 553, 9, '@text');
  });
  p.move(van, 'M0 0C140 40 180 -120 290 -130S450 -40 530 -120S610 -290 730 -270S900 -140 890 -40', { on: start, ms: 3600, ease: 'sineInOut' });
  return p;
}

interface Stop { time: string; what: string }
function day(n: number, place: string, line: string, stops: Stop[], sun: Parameters<typeof view>[2], hour: keyof typeof HILLS = 'day'): Page {
  const p = new Page(theme), color = hour === 'day' ? '@text' : '#ffffff';
  view(p, n + 1, sun, hour);
  p.text(t('Day {n}', 'วันที่ {n}', { n }), 74, 48, 400, { size: 30, weight: 600, color });
  p.text(place, 72, 88, 640, { font: '@heading', size: 82, weight: 600, lh: 1.15, color });
  p.text(line, 74, 196, 460, { size: 27, lh: 1.45, color });
  // The plan lies on the front ridge, dark behind light text.
  stops.forEach(({ time, what }, i) => {
    const x = 72 + i * 392;
    const card = p.group(q => { q.round(x, 496, 366, 158, 18, hour === 'day' ? '#0c2c34e0' : '#1c1730d8'); q.text(time, x + 24, 512, 200, { font: '@heading', size: 30, weight: 600, color: '@accent3' }); q.text(what, x + 24, 560, 322, { size: 25, lh: 1.42, color: '#ffffff' }); });
    p.enter(card, 'floatIn', { on: i ? 'with' : 'click', ...(i && { at: i * 140 }), options: { direction: 'down', distance: 50 } });
  });
  return p;
}

function costs(): Page {
  const p = new Page(theme);
  view(p, 5, { x: 980, y: 520, color: '#ffe9c4', glow: '#f7b26766' }, 'night');
  p.text(t('For each of us', 'ค่าใช้จ่ายต่อคน'), 72, 48, 700, { font: '@heading', size: 62, weight: 600, color: '#ffffff' });
  const rows: [string, string][] = [[t('Van and fuel', 'รถตู้และน้ำมัน'), '1,450'], [t('Two nights', 'ที่พักสองคืน'), '1,200'], [t('Food', 'อาหาร'), '900'], [t('Entry and extras', 'ค่าเข้าและอื่น ๆ'), '350']];
  rows.forEach(([name, cost], i) => {
    const y = 160 + i * 58;
    p.text(name, 74, y, 320, { size: 28, color: '#ffffff' }); p.text(cost, 380, y, 160, { size: 28, color: '#ffffff', align: 'right' });
    p.line(74, y + 47, 540, y + 47, ink('#ffffff55', 1.5));
  });
  p.text(t('3,900 baht', '3,900 บาท'), 74, 408, 480, { font: '@heading', size: 60, weight: 600, color: '@accent3' });
  p.text(t('Bring', 'สิ่งที่ต้องเตรียม'), 700, 96, 480, { font: '@heading', size: 34, weight: 600, color: '#ffffff' });
  p.text(t('A warm jacket, 12 °C at night\nMotion sickness pills\nCash, few ATMs after Pua\nPower bank', 'เสื้อกันหนาว กลางคืน 12 °C\nยาแก้เมารถ\nเงินสด หลังปัวมีตู้ ATM น้อย\nแบตสำรอง'), 700, 156, 500, { size: 28, color: '#ffffff', lh: 1.4, gap: 8 });
  return p;
}

export function trip(): Deck {
  const go = MORPH(1400);
  return deckOf(t('Nan in three days', 'น่าน 3 วัน 2 คืน'), theme, [
    cover().slide({ back: sky('#ffe3c2', '#ffd0a6', '#f3e6d3') }),
    route().slide({ back: sky('#cfe8ee', '#eef6f3'), transition: go, notes: t('Click once and the van drives the whole loop.', 'คลิกหนึ่งครั้ง รถจะวิ่งตามเส้นทางทั้งหมด') }),
    day(1, t('Nan town', 'เมืองน่าน'), t('Slow start. Everything is within walking distance.', 'วันแรกสบาย ๆ เดินถึงกันหมด'), [
      { time: '10:00', what: t('Wat Phumin and its whispering mural', 'วัดภูมินทร์ ดูภาพกระซิบรัก') }, { time: '13:00', what: t('Khao soi, then coffee by the river', 'ข้าวซอย ต่อด้วยกาแฟริมน้ำ') }, { time: '17:00', what: t('Walking street, dinner on mats', 'ถนนคนเดิน นั่งเสื่อกินขันโตก') },
    ], { x: 960, y: 190, color: '#fffbe9', glow: '#fff6d0bb' }).slide({ back: sky('#a9dbe8', '#e3f3f1'), transition: go }),
    day(2, t('Pua', 'ปัว'), t('Rice fields, a weaving village and one long view.', 'ทุ่งนา หมู่บ้านทอผ้า และวิวไกลสุดตา'), [
      { time: '08:30', what: t('Breakfast over the fields at Wat Phuket', 'มื้อเช้า ชมทุ่งนาที่วัดภูเก็ต') }, { time: '11:00', what: t('Tai Lue weaving at Ban Thung', 'ผ้าทอไทลื้อที่บ้านทุ่ง') }, { time: '16:30', what: t('Up to Doi Phu Kha for the sunset', 'ขึ้นดอยภูคาดูพระอาทิตย์ตก') },
    ], { x: 700, y: 250, color: '#fff0c4', glow: '#ffdf9ecc' }).slide({ back: sky('#ffd9a8', '#ffe9cf', '#eef6f3'), transition: go }),
    day(3, t('Bo Kluea', 'บ่อเกลือ'), t('Salt wells in the mountains, boiled the old way.', 'บ่อเกลือบนภูเขา ต้มเกลือแบบโบราณ'), [
      { time: '09:00', what: t('Salt wells, buy a bag for home', 'ชมบ่อเกลือ ซื้อกลับบ้านคนละถุง') }, { time: '11:30', what: t('Fried chicken with makhwaen pepper', 'ไก่ทอดมะแขว่น') }, { time: '14:00', what: t('Drive back, stop at the sky road', 'ขับกลับ แวะถนนลอยฟ้า') },
    ], { x: 830, y: 330, color: '#ffe2b0', glow: '#ff9d5ccc' }, 'evening').slide({ back: sky('#b4506a', '#ee8a62', '#ffd09a'), transition: go }),
    costs().slide({ back: sky('#0f1a3c', '#2b2f63', '#8a5a7c'), transition: go, notes: t('Sample prices. Change them, the total too.', 'ราคาตัวอย่าง อย่าลืมแก้ยอดรวมด้วย') }),
  ]);
}
