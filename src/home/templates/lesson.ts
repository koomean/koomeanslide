import type { Deck, SlideElement } from '../../model/types';
import { deckOf, ink, makeTheme, MORPH, Page, t } from './kit';

const theme = makeTheme('Board', {
  colors: ['#1f4b43', '#f6fbf4', '#275a51', '#a9cbbf', '#ffd55e', '#ff8f7a', '#8fd3f4', '#c5e89a', '#e3c3f7', '#ffffff'], heading: 'Itim', body: 'Noto Sans Thai',
});
const chalk = (color = '@text', width = 5) => ink(color, width);
/** The triangle in the proof: legs a and b, 32 px a unit. */
const A = 192, B = 256, S = A + B, X = 84, Y = 136;

function tri(p: Page, points: [number, number][], key: string): SlideElement {
  return p.draw(`M${points.map(q => q.join(' ')).join('L')}Z`, '#8fd3f43d', { stroke: chalk('@accent3', 5) }, key);
}
const letter = (p: Page, s: string, x: number, y: number, color: string, size = 44) => p.text(s, x - 40, y - size * 0.7, 80, { font: '@heading', size, align: 'center', color, lh: 1.35 });

function cover(): Page {
  const p = new Page(theme), ox = 850, oy = 420, u = 40;
  const [a, b] = [4 * u, 3 * u];
  // squares on the sides of a 3-4-5 triangle
  const shapes = [
    p.draw(`M${ox} ${oy}h${a}v${a}h${-a}Z`, '#ffd55e33', { stroke: chalk('@accent1') }), p.draw(`M${ox} ${oy}v${-b}h${-b}v${b}Z`, '#ff8f7a33', { stroke: chalk('@accent2') }),
    p.draw(`M${ox} ${oy - b}L${ox + b} ${oy - b - a}L${ox + a + b} ${oy - a}L${ox + a} ${oy}Z`, '#c5e89a33', { stroke: chalk('@accent4') }), p.draw(`M${ox} ${oy}h${a}L${ox} ${oy - b}Z`, '#ffffff22', { stroke: chalk('@text', 6) }),
  ];
  shapes.forEach((s, i) => p.enter(s, 'draw', { delay: i ? 250 : 200, ms: 1300 }));
  p.text(t('Why does\na² + b² = c²?', 'ทำไม\na² + b² = c²'), 84, 150, 700, { font: '@heading', size: 100, lh: 1.24 });
  p.text(t('Mathematics, grade 8\nPythagoras by cutting and moving', 'คณิตศาสตร์ ชั้น ม.2\nทฤษฎีบทพีทาโกรัส พิสูจน์ด้วยการตัดและเลื่อน'), 88, 452, 680, { size: 28, color: '@text2', lh: 1.55 });
  return p;
}

function puzzle(): Page {
  const p = new Page(theme);
  p.text(t('Will the ladder reach the window?', 'บันไดจะถึงหน้าต่างไหม'), 72, 48, 1100, { font: '@heading', size: 58 });
  p.line(96, 640, 820, 640, chalk('@text2', 5));
  p.rect(560, 170, 260, 470, '#ffffff10', { stroke: chalk() }); p.rect(628, 236, 116, 92, '#ffd55e44', { stroke: chalk('@accent1') }); p.line(686, 236, 686, 328, chalk('@accent1', 4)); p.line(560, 170, 820, 170, chalk());
  const ladder = p.group(q => {
    q.line(268, 640, 560, 250, chalk('@accent2', 7)); q.line(300, 664, 592, 274, chalk('@accent2', 7));
    for (let i = 1; i < 10; i++) { const k = i / 10; q.line(268 + 292 * k, 640 - 390 * k, 300 + 292 * k, 664 - 390 * k, chalk('@accent2', 5)); }
  });
  ladder.y -= 14;
  const base = p.text(t('6 m', '6 ม.'), 370, 652, 100, { size: 28, align: 'center' }), side = p.text(t('10 m', '10 ม.'), 330, 390, 100, { size: 28, color: '@accent2' }), high = p.text('?', 500, 400, 60, { font: '@heading', size: 64, color: '@accent1', align: 'center' });
  p.keys(ladder, { rotate: [[0, -42], [0.75, 3, 'cubicInOut'], [1, 0, 'sineOut']] }, { on: 'click', ms: 1500, origin: { x: 0, y: 1 } });
  [base, side, high].forEach((el, i) => p.enter(el, 'fade', { on: i ? 'with' : 'after', delay: i * 200 }));
  p.text(t('The ladder is 10 m long. Its foot stands 6 m from the wall. The window is 8 m up.\n\nTalk to the person next to you for two minutes.', 'บันไดยาว 10 เมตร วางห่างกำแพง 6 เมตร หน้าต่างสูงจากพื้น 8 เมตร\n\nคุยกับเพื่อนข้าง ๆ สองนาที'), 880, 190, 330, { size: 28, lh: 1.6 });
  return p;
}

/** The same four triangles in the same frame, first around c², then in two corners with a² and b² left over. */
function proof(stage: 1 | 2): Page {
  const p = new Page(theme), x = X, y = Y, k = S;
  if (stage === 1) {
    const c = p.draw(`M${x + A} ${y}L${x + k} ${y + A}L${x + B} ${y + k}L${x} ${y + B}Z`, '#ffd55e55', { stroke: chalk('@accent1') });
    tri(p, [[x, y], [x + A, y], [x, y + B]], 't1'); tri(p, [[x + k, y], [x + k, y + A], [x + A, y]], 't2'); tri(p, [[x + k, y + k], [x + B, y + k], [x + k, y + A]], 't3'); tri(p, [[x, y + k], [x, y + B], [x + B, y + k]], 't4');
    p.enter(c, 'fade', { on: 'click' }); p.enter(letter(p, 'c²', x + k / 2, y + k / 2, '@accent1', 64), 'zoomIn');
  } else {
    const a = p.rect(x, y, A, A, '#ff8f7a55', { stroke: chalk('@accent2') }), b = p.rect(x + A, y + A, B, B, '#c5e89a44', { stroke: chalk('@accent4') });
    // Only slid, never turned, so the morph moves them like pieces of paper.
    tri(p, [[x, y + A], [x + A, y + A], [x, y + k]], 't1'); tri(p, [[x + k, y], [x + k, y + A], [x + A, y]], 't2'); tri(p, [[x + A, y + k], [x, y + k], [x + A, y + A]], 't3'); tri(p, [[x + A, y + A], [x + A, y], [x + k, y + A]], 't4');
    [[a, letter(p, 'a²', x + A / 2, y + A / 2, '@accent2', 52)], [b, letter(p, 'b²', x + A + B / 2, y + A + B / 2, '@accent4', 62)]].forEach(([sq, name], i) => { p.enter(sq, 'fade', { on: 'click' }); p.enter(name, 'zoomIn', { delay: 60 * i }); });
  }
  p.rect(x, y, k, k, undefined, { stroke: chalk('@text', 6) }, 'frame');
  const words = stage === 1
    ? [t('Four equal triangles in a square', 'สามเหลี่ยมเท่ากันสี่รูปในกรอบเดียว'), t('The empty space in the middle is a tilted square. Each side is c, so its area is c².', 'ที่ว่างตรงกลางเป็นสี่เหลี่ยมจัตุรัสเอียง ยาวด้านละ c พื้นที่จึงเท่ากับ c²')]
    : [t('Slide the triangles', 'เลื่อนสามเหลี่ยม'), t('Same frame, same triangles. Now the empty space is a² and b². Nothing was added or taken away.', 'กรอบเดิม สามเหลี่ยมชุดเดิม ที่ว่างกลายเป็น a² กับ b² โดยไม่ได้เพิ่มหรือตัดอะไรออก')];
  p.text(words[0], 600, 132, 610, { font: '@heading', size: 56, lh: 1.25 }, 'heading'); p.text(words[1], 602, 290, 600, { size: 31, lh: 1.6, color: '@text2' });
  if (stage === 2) p.enter(p.text('a² + b² = c²', 600, 488, 640, { font: '@heading', size: 80, color: '@accent1' }), 'typewriter', { on: 'click', ms: 60 });
  return p;
}

function answer(): Page {
  const p = new Page(theme);
  p.text(t('Back to the ladder', 'กลับมาที่บันได'), 72, 48, 1100, { font: '@heading', size: 58 });
  ['6² + h² = 10²', '36 + h² = 100', 'h² = 64', t('h = 8 m', 'h = 8 เมตร')].forEach((line, i) => {
    const el = p.text(line, 110, 172 + i * 116, 640, { font: '@heading', size: i === 3 ? 86 : 60, color: i === 3 ? '@accent1' : '@text' });
    p.enter(el, 'wipe', { on: 'click', ms: 700, options: { direction: 'left' } });
  });
  const ring = p.draw('M92 566C150 508 470 500 520 566S420 660 260 656S40 620 92 566Z', undefined, { stroke: chalk('@accent2', 6) });
  p.enter(ring, 'draw', { on: 'after', ms: 900 });
  p.draw('M800 600h300v-400z', '#8fd3f422', { stroke: chalk('@accent3', 6) }); p.draw('M1064 600v-36h36', undefined, { stroke: chalk('@accent3', 4) });
  p.text(t('6 m', '6 ม.'), 890, 612, 120, { size: 30, align: 'center' }); p.text(t('10 m', '10 ม.'), 840, 350, 100, { size: 30, color: '@accent2' }); p.text('h', 1118, 370, 100, { font: '@heading', size: 40, color: '@accent1' });
  return p;
}

function quiz(): Page {
  const p = new Page(theme);
  p.text(t('Your turn: a = 5, b = 12. What is c?', 'ลองทำ: a = 5, b = 12 แล้ว c เท่ากับเท่าไร'), 72, 60, 1136, { font: '@heading', size: 56 });
  p.text(t('Click an answer.', 'คลิกเลือกคำตอบ'), 74, 146, 700, { size: 28, color: '@text2' });
  ['13', '17', '7'].forEach((n, i) => {
    const x = 72 + i * 392, right = n === '13', card = p.group(q => { q.round(x, 236, 352, 220, 22, '@bg2', { stroke: chalk('@text2', 4) }); q.text(n, x, 280, 352, { font: '@heading', size: 104, align: 'center', lh: 1.2 }); });
    const mark = right ? p.draw(`M${x + 116} 536l44 44l84 -92`, undefined, { stroke: chalk('@accent4', 14) }) : p.draw(`M${x + 134} 494l84 84M${x + 218} 494l-84 84`, undefined, { stroke: chalk('@accent2', 12) });
    const why = p.text(right ? '25 + 144 = 169 = 13²' : n === '17' ? t('That is a + b. Square first.', 'นั่นคือ a + b ต้องยกกำลังสองก่อน') : t('That is b − a. Add the squares.', 'นั่นคือ b − a ต้องนำกำลังสองมาบวกกัน'), x, 612, 352, { size: 24, align: 'center', color: right ? '@accent4' : '@accent2' });
    const area = p.button(x, 236, 352, 220, n), shown = p.enter(mark, 'draw', { on: area, ms: 500 });
    p.stress(card, right ? 'tada' : 'shake', { on: shown }); p.enter(why, 'fade', { on: shown, delay: 400 });
  });
  return p;
}

export function lesson(): Deck {
  const next = { type: 'push', duration: 600, direction: 'left' } as const;
  return deckOf(t('Pythagoras by cutting and moving', 'ทฤษฎีบทพีทาโกรัส'), theme, [
    cover().slide({ notes: t('Ask who has heard of this before. Do not explain yet.', 'ถามว่าใครเคยได้ยินบ้าง ยังไม่ต้องอธิบาย') }),
    puzzle().slide({ transition: next, notes: t('Let them guess and vote. Write the guesses on the board.', 'ให้เดาและยกมือโหวต จดคำตอบไว้บนกระดาน') }),
    proof(1).slide({ transition: next, notes: t('Hand out the paper triangles now.', 'แจกสามเหลี่ยมกระดาษตอนนี้') }),
    proof(2).slide({ transition: MORPH(1600), notes: t('Go back and forth between this slide and the last one. The movement is the proof.', 'ย้อนไปมาระหว่างสไลด์นี้กับสไลด์ก่อน การเคลื่อนที่คือบทพิสูจน์') }),
    answer().slide({ transition: next }),
    quiz().slide({ transition: next, notes: t('Each answer can be clicked. Wrong answers explain the mistake.', 'คลิกได้ทุกคำตอบ คำตอบที่ผิดจะบอกว่าพลาดตรงไหน') }),
  ]);
}
