import type { TextBody, TextEffects, TextElement } from '../../../model/types';
import { makeText, makeTextElement } from '../../../model/factory';
import type { Label } from '../../../ui/i18n';

export interface TextSample {
  id: string;
  label: Label;
  /** a dark tile for styles that glow */
  dark?: boolean;
  build(words: string): TextElement;
}

const W = 760;
/** Width of a new text box, so a line of ordinary length stays on one line. */
const box = (body: TextBody, w = W): TextElement => makeTextElement(body, 0, 0, w, body.style.size * 1.5);

export const PLAIN: TextSample[] = [
  { id: 'heading', label: { en: 'Add a heading', th: 'เพิ่มหัวเรื่อง' }, build: words => box(makeText(words, { font: '@heading', size: 72, weight: 700 }, { lineHeight: 1.2 })) },
  { id: 'subheading', label: { en: 'Add a subheading', th: 'เพิ่มหัวเรื่องรอง' }, build: words => box(makeText(words, { font: '@heading', size: 42, weight: 600 }, { lineHeight: 1.3 })) },
  { id: 'body', label: { en: 'Add body text', th: 'เพิ่มเนื้อความ' }, build: words => box(makeText(words, { size: 26 }, { lineHeight: 1.5 }), 560) },
  { id: 'list', label: { en: 'Add a bulleted list', th: 'เพิ่มรายการหัวข้อย่อย' }, build: words => box(makeText(words, { size: 26 }, { lineHeight: 1.5, spaceAfter: 6, bullet: { type: 'char', char: '•' } }), 560) },
];

interface Look { font: string; size?: number; weight?: number; italic?: boolean; color?: string; spacing?: number; effects?: TextEffects; curve?: TextBody['curve']; h?: number; w?: number }
const styled = (id: string, en: string, th: string, look: Look, dark = false): TextSample => ({
  id, label: { en, th }, dark,
  build: words => {
    const body = makeText(words, { font: look.font, size: look.size ?? 96, weight: look.weight ?? 700, italic: !!look.italic, color: look.color ?? '@text', letterSpacing: look.spacing ?? 0 },
      { align: 'center', lineHeight: 1.25 }, { effects: structuredClone(look.effects ?? {}), ...(look.curve ? { curve: { ...look.curve }, fit: 'none' as const, wrap: false, vAlign: 'middle' as const } : {}) });
    return makeTextElement(body, 0, 0, look.w ?? W, look.h ?? body.style.size * 1.45);
  },
});

/** Ready-made looks. Sizes of effects belong to the 96 px letters here; the inspector's sliders change them later. */
export const STYLED: TextSample[] = [
  styled('neon', 'Neon sign', 'ป้ายไฟนีออน', { font: 'Mitr', weight: 400, color: '#ffffff', effects: { neon: { color: '#ff3d8b', intensity: 0.75 } } }, true),
  styled('neonBlue', 'Electric glow', 'แสงไฟฟ้า', { font: 'Kanit', weight: 600, italic: true, color: '#ffffff', effects: { neon: { color: '#21c7ff', intensity: 0.6 } } }, true),
  styled('glass', 'Glass', 'กระจกใส', { font: 'Prompt', weight: 900, size: 108, effects: { glass: { tint: '#8fc4ff', opacity: 0.5, shine: 0.85 } } }, true),
  styled('sticker', 'Sticker outline', 'สติกเกอร์ขอบขาว', { font: 'Mitr', weight: 700, color: '#f0682f', effects: { outline: { color: '#ffffff', width: 12, hollow: false }, shadow: { dx: 0, dy: 6, blur: 14, color: '#16233a66' } } }),
  styled('retro', 'Retro block', 'ตัวหนาย้อนยุค', { font: 'Kanit', weight: 900, color: '#ffd84d', effects: { outline: { color: '#7a2318', width: 4, hollow: false }, extrude: { depth: 16, angle: 45, color: '#d0453c' } } }),
  styled('longShadow', 'Long shadow', 'เงายาว', { font: 'Prompt', weight: 900, color: '#ffffff', effects: { extrude: { depth: 40, angle: 45, color: '#1b49c4' }, outline: { color: '#245beb', width: 3, hollow: false } } }),
  styled('glitch', 'Glitch', 'สัญญาณรบกวน', { font: 'Chakra Petch', weight: 700, color: '#ffffff', spacing: 0.02, effects: { glitch: { offset: 5, colorA: '#00e5ff', colorB: '#ff2d6f' } } }, true),
  styled('hollow', 'Hollow outline', 'ตัวโปร่ง', { font: 'Kanit', weight: 900, spacing: 0.02, effects: { outline: { color: '@accent1', width: 3, hollow: true } } }),
  styled('echo', 'Echo', 'เงาซ้อน', { font: 'Prompt', weight: 900, color: '@accent1', effects: { echo: { dx: 7, dy: 7, count: 4, color: '@accent6' } } }),
  styled('sunset', 'Sunset gradient', 'ไล่สีพระอาทิตย์ตก', { font: 'Kanit', weight: 700, effects: { fill: { type: 'linear', angle: 90, stops: [{ at: 0, color: '#ffb02e' }, { at: 0.55, color: '#f2486f' }, { at: 1, color: '#7a4fd6' }] } } }),
  styled('gold', 'Gold', 'ทอง', { font: 'Trirong', weight: 900, effects: {
    fill: { type: 'linear', angle: 90, stops: [{ at: 0, color: '#fff3b8' }, { at: 0.45, color: '#e2ac3a' }, { at: 0.55, color: '#a66a12' }, { at: 1, color: '#f6d77a' }] }, shadow: { dx: 0, dy: 4, blur: 8, color: '#4a2c0580' } } }, true),
  styled('tag', 'Highlighter', 'ปากกาเน้นข้อความ', { font: 'Sriracha', weight: 400, size: 80, color: '#16233a', effects: { background: { color: '#f7dc4a', padding: 14, radius: 6 } } }),
  styled('pill', 'Label', 'ป้ายชื่อ', { font: 'Mitr', weight: 600, size: 72, color: '#ffffff', effects: { background: { color: '@accent1', padding: 26, radius: 60 } } }),
  styled('soft', 'Soft shadow', 'เงานุ่ม', { font: 'Prompt', weight: 700, effects: { shadow: { dx: 0, dy: 10, blur: 22, color: '#16233a73' } } }),
  styled('arc', 'Arched title', 'ชื่อเรื่องโค้ง', { font: 'Kanit', weight: 700, size: 84, color: '@accent1', curve: { type: 'arc', amount: 38 }, w: 620, h: 250 }),
  styled('smile', 'Curved down', 'โค้งลง', { font: 'Sriracha', weight: 400, size: 84, color: '@accent4', curve: { type: 'arc', amount: -34 }, w: 620, h: 250 }),
  styled('wave', 'Wave', 'ลูกคลื่น', { font: 'Mitr', weight: 600, size: 84, color: '@accent6', curve: { type: 'wave', amplitude: 0.35, cycles: 1 }, w: 620, h: 220 }),
  styled('rise', 'Rising', 'พุ่งขึ้น', { font: 'Kanit', weight: 900, italic: true, size: 84, color: '@accent4', curve: { type: 'rise', angle: -10 }, w: 620, h: 250 }),
];
